# R13 — How do the Go shell and the Rust STF meet?

**Status:** Decided 2026-11-18, from spike E02-03: keep the Go domain worker and run the Rust STF worker as its child; talk over the frame format the executor already uses, with canonical bytes inside the frames and one frame group per input; one crate with a `no_std` core for the worker and the guest. The spike also found two values the proof did not bind (§ 8); `InputRecord` now carries them. The eight decisions are in § Decisions.
**Spec:** `../../phase-2/SPEC.md` §3, §4.8, §7, §13, §14, §21.9, Part B, Part C §C.3, Part D §D.2, §D.3; `../../phase-2/EXECUTOR.md` §2–§4, §8–§12
**Read for this record:** zeno-executor `feature/phase-2` at `176ef66` (`internal/ipc`, `internal/simipc`, `internal/workerproc`, `internal/batch/driver.go`, `worker/`, `runtime/`, `domain/`); go-zenon `vm/embedded/definition/settlement.go` (`InputRecord`) and `chain/nom/momentum.go` (`ComputeHash`); `zeno-proving-bench/programs/` (the SP1 guest workspace of R2)

## Summary

- **Boundary.** The split of `EXECUTOR.md` §2 stands. It keeps about 6 800 lines of reviewed Go pipeline and recovery code, and it puts the interpreter that runs contract code in a process that holds no key and no bundle.
- **Transport.** The frame format of `internal/ipc` on descriptor 3. Consensus objects travel as their canonical §21 bytes. `apply_batch` runs as a session — begin, one frame group per input, end — because a batch's cut points depend on what its inputs do.
- **One driver.** The worker runs the same checks as the guest. They differ in where state comes from and nothing else.
- **L1 reads are callbacks.** Which withdrawal caps an input needs is known only after it has run, so they cannot arrive with the input.
- **Two unbound values.** `globalInputIndex` and the chain value before a batch are not bound by the proof, so a prover can skip inputs. `InputRecord` needs the index. `chain_id` needs a stated source.

## Findings

### 1. Process boundary

| | E — Go domain worker, Rust STF worker as its child (`EXECUTOR.md` §2) | a — Rust is the whole per-domain process | b — STF linked into the Go worker |
|---|---|---|---|
| Phase 1 code that carries | `runtime`, `internal/ledger`, `internal/recovery`, `internal/batch`, `internal/ipc`: 6 800 lines and 15 400 lines of tests | none of it; all rewritten in Rust | all of it |
| Replaced | `plugins/wasm` (7 500 lines), the `domain` seam, the store inside the worker | the same, plus the pipeline | the same as E |
| Where contract code runs | a process with the state database and one channel | the per-domain process | the process that owns bundles, cursor and recovery files |
| A fault in the interpreter | ends the STF worker; the pair restarts | ends the domain process | ends the Go worker mid-write unless every entry point catches it |
| Simulate mode | the same binary | the same binary | a second build target |
| Build | two toolchains, two binaries | two toolchains | cgo: static linking and cross-compilation in every CI job |

**E is the boundary.** Option a rewrites the code the security review has just closed, for no gain in proving. Option b removes the channel but keeps the interpreter in the process that owns the domain's files. The security review found the barrier around contract-executing code thin (ZR-EXEC-H09); E gives that code a process with less in it.

How E works:

- **Start.** The domain worker starts the STF worker with one socket pair. The STF worker reads and writes descriptor 3, as every worker does today (`worker/worker.go`).
- **Lifetime.** The STF worker exits when its channel closes. The domain worker treats the STF worker's exit as its own failure and exits. The supervisor's rules then apply to the pair unchanged (`../phase-1/EXECUTOR.md` §1.5).
- **Limits.** The child inherits the domain worker's uid, session and cgroup, and the network restriction E01-15 adds. The domain's cgroup already sets `memory.oom.group` (`internal/workerproc/workerproc_linux.go`), so an out-of-memory kill takes the pair together.
- **Untrusted bytes.** L1 payloads are decoded in the Go domain worker, as today. Modules and contract output are decoded only in the STF worker. The supervisor, which holds the key, still reads nothing larger than a 64 KiB frame from a worker.
- **Heartbeat.** The frame that ends each input is the progress signal. No timer sends it, so a hung interpreter stops the frames and trips the deadline. One input is bounded by `max_input_gas`, and E01-15 sizes the deadline above the worst single input.

### 2. Transport and encoding

- **Framing.** `u32 length ‖ u8 type ‖ payload`, big-endian, as `internal/ipc/frame.go`.
- **Encoding.** A frame's payload is fixed-width fields and length-prefixed byte strings. Every consensus object inside it is its canonical §21 encoding: `InputRecord`, the canonical input, `RuntimeConfig`, `ExecutionResult`, the receipt, `WitnessEntry`. Both sides already have that codec, and no second decoder for untrusted bytes is added.
- **Frame cap.** 2 MiB in each direction. No frame carries more than one item bounded by `MaxRuntimeValueCeiling` (1 MiB): a chunked payload, an `ExecutionResult` or a value.
- **Streaming.** Results stream per input. A whole batch's result can reach the 134 MiB bundle bound of SPEC §14, and each witness entry is its own frame.

`apply_batch(prev_root, inputs, submitter)` is a session on the wire. A batch the executor builds is closed by rules that depend on execution: the modules it loads and its withdrawals against `MaxBatchWithdrawal` (`EXECUTOR.md` §5.1). The domain worker therefore learns where the batch ends while it runs.

| Frame | Direction | Carries |
|---|---|---|
| `Open` | worker → STF | domain, network name, state directory; the first frame, which selects the mode as § 7's does |
| `Hello` | STF → worker | the answer to `Open`: crate revision, guest program key hash, genesis root, anchor root |
| `Begin` | worker → STF | `batchId`, `prev_root`, `submitter`, the chain value before the batch |
| `Input` | worker → STF | the `InputRecord`, the `runtimeConfig` its hash names, and for kind 8 the assembled payload |
| `L1ReadRequest` / `L1Read` | STF → worker / reply | § 4 below |
| `Result`, `Witness` × n, `InputEnd` | STF → worker | the `ExecutionResult`, the receipt, each `WitnessEntry` (SPEC §14) |
| `End` | worker → STF | `lastInputSeq`: inputs applied after it are undone |
| `BatchResult` | STF → worker | `postStateRoot`, `receiptRoot`, `outboxRoot`, `assetFlowSummary`, `feeTotal`, the chain value after, the `PublicOutputs` bytes, a reference to the witness file |
| `Accept` / `Accepted` | worker → STF / reply | § 6 below |
| `Read` / `Value`, `Prove` / `Proofs` | worker → STF / reply | `read(root, path)`, `prove(root, paths)` |
| `Progress` | STF → worker | nothing; before `Hello` and `Accepted`, after every 8 MiB of state loaded or written |
| `Failed` | STF → worker | a kind and a message; a consistency fault halts the domain |

The session computes exactly what `apply_batch` over the inputs up to `lastInputSeq` computes. The fee credit to `submitter` (SPEC §9.3) is applied at `End`, so the batch's post-state root is the root in `BatchResult`, not the last input's.

### 3. Crate layout

```
zeno-stf/                      one workspace, native targets
├── core/           lib        codec (§21), smt-v2, state trait, driver, Runtime trait, commitments,
│                              InputRecord and chain, PublicOutputs, L1 read checks, witness types
├── runtime-wasm/   lib        validation, instrumentation, wasmi, host functions, gas, effects
├── worker/         bin        database-backed state, the channel, simulate mode, the witness writer
└── guest/                     its own workspace, SP1 target
    └── wasm/       bin        witness-backed state, sp1-zkvm entry point
```

- **`guest` is a separate workspace.** The SHA3 precompile patch is a `[patch.crates-io]` entry that must apply to guest builds only. R2's bench is laid out the same way (`zeno-proving-bench/programs/Cargo.toml`).
- **`core` and `runtime-wasm` are `#![no_std]` with `alloc`.** SPEC §3 forbids clocks, I/O, randomness and hash-map iteration on the consensus path. Without `std` none of them compiles, so the ban is a build error and not a lint. Floats stay a lint (`clippy::float_arithmetic`). The SP1 target does offer `std`, and R2's harness used it, so `no_std` is a choice. E02-04 question 6 confirms wasmi without its `std` feature; the fallback is `std` with `clippy::disallowed_types` and `disallowed_methods`.
- **The codec and the SMT are modules of `core`,** not crates. Nothing else consumes them yet.
- **One driver.** `core`'s driver is generic over three traits: state, L1 reads and code. The worker backs them with the database, the channel and the code store. The guest backs all three with the witness. Simulate mode backs them with the gateway's channel.
- **Build manifest.** The build records the crate revision and the guest's program key hash and embeds them in the worker, which sends them in `Hello`. The supervisor compares the hash with the registry entry (`EXECUTOR.md` §6).

The state trait is `read`, `len`, `apply(diff)` and `root`. The form of each witness entry (SPEC §14: absent, value, length and hash) is decided in the driver above the trait, so the worker and the guest cannot disagree on it.

### 4. `apply_batch` inputs

An `Input` frame carries what SPEC §4.8 and §8.2 fix: the record, the config and, for a chunked input, the payload. The STF worker checks the config against `runtime_config_hash` and the payload against `chunks_hash`, as the guest does.

**Withdrawal caps do not arrive with the input.** Step 5a reads the `AssetConfig` of each asset the input withdraws (SPEC §21.9). That set is known only after the contract has run; the Go driver asks for it after `Apply` returns (`internal/batch/driver.go`, `withdrawalCaps`). `EXECUTOR.md` §3 says the caps arrive with the input, which cannot hold.

- The STF worker sends `L1ReadRequest{momentum_hash, assets}`, at most once per input.
- The domain worker answers with the momentum's header fields and, per asset, the `AssetConfig` value or its absence, each with an `smt-v2` proof. It gets them from the supervisor, as it gets Phase 1's cap reads.
- The STF worker recomputes the momentum hash from the header fields, compares it with the record's `momentum_hash`, and verifies each proof against the header's state root. go-zenon's hash covers the state root for state-root momentums (`chain/nom/momentum.go`, `ComputeHash`).
- The verified read goes into the guest's witness. The guest runs the same check.

A wrong answer from the Go side is therefore refused at once, not found twenty minutes later by the prover. `core` holds one builder for the L1 path of `AssetConfig(domainId, asset)`, pinned by a fixture from go-zenon.

### 5. `apply_batch` outputs and the witness

Two kinds of proof material leave one execution, for two readers.

| | Bundle (`WitnessEntry`, SPEC §14) | Guest witness |
|---|---|---|
| Reader | anyone replaying from DA; the gateway | the prover, on the same crate revision |
| Scope | per input | per batch |
| Proofs | each key against the input's pre-state root | one partial tree against `prev_root`; a key is opened once |
| Format | canonical, consensus-visible through `DAHash` | private to `zeno-stf`, versioned by the crate revision |
| Path | frames to the domain worker, which builds the bundle | a file the STF worker writes under `witnesses/`; the Go side passes its name on and never parses it |

- **One partial tree per batch for the guest.** A read of a key that an earlier input of the batch already opened or wrote needs no proof. For 64 transfer-like inputs at 10⁵ leaves that is roughly 4 100 SHA3 calls against 7 300 with a proof per input (an estimate from R12's counts, not measured).
- **The guest witness holds:** the inputs with their configs and payloads; the partial tree; the value bytes for each `storage_read`, checked against the leaf's value hash; each module, checked against its code hash; the L1 reads of § 4.
- **`PublicOutputs` come back in `BatchResult`,** so the supervisor can compare them with the bytes it rebuilds before it verifies a proof (`EXECUTOR.md` §5.4).
- **A dry run before proving.** The prover executes the guest's logic natively over the witness and compares the public outputs before it starts a proof. A bad witness then costs milliseconds.

### 6. Roots held

The STF worker holds one durable root, the **anchor**, and any number of pending roots built on it.

- `Begin{prev_root}` names the anchor or a pending root. Anything else is `Failed{UnknownRoot}`.
- `End` makes the batch's post-state root a pending root.
- `Accept{root}` makes a pending root the anchor and writes it durably. The answer says that it is durable. Every root not built on it is dropped.
- `Read` and `Prove` name the anchor or a pending root.

That covers every case of `EXECUTOR.md` §4 and §9. Batches built ahead are mostly a chain of pending roots. A superseded chain is dropped when the accepted batch, applied from the anchor, is accepted. After a crash only the anchor exists, and unaccepted batches are applied again (below). An accepted batch is final, so no call returns to a root before the anchor.

**A root is a state, not a batch** (added 2026-12-27). Take the anchor R, a batch that writes a new key and leads to S, and a batch that deletes it and leads back to R. A batch on that R is built on S. If the worker keeps one entry per root, R is only the anchor, and `Accept{S}` drops the R that the third batch needs. So it keeps the batches as edges from root to root. A root is held while a run of them leads to it from the anchor, and any run gives the same state.

**When the anchor moves** (added 2026-12-28). A [prototype](https://github.com/edgepillar/zeno-executor/blob/stf-worker/docs/stf-worker.md) of the Go side found four things the rules above leave open.

- A root does not say which batch it belongs to. The domain worker writes down the batch before it sends `Accept`. After a crash the STF worker is at that batch or at the one before.
- The anchor cannot go back, and `-rollback-reorg` (`EXECUTOR.md` §9) has to. So the anchor moves to a batch only when the batch's last input is `confirmationDepth` momenta below the cursor, and Settlement had accepted the batch in the state of the momentum at that depth: a reorg can take back an acceptance too. Asked there, and not at the latest state, the answer is as old as it has to be, also for a batch that was accepted long ago. That covers one reorg, whose rollback lowers the cursor as far as the anchor. A second one before the cursor is back where it was can take back the cursor's own momentum, or only an acceptance. The domain halts then, as it does today when a fork is below every momentum it has a record of.
- Batches after the anchor are not cut anew after a crash but applied again as they were. One of them may be on its way to Settlement, and if another were in its place, its acceptance would look like a fault of this executor.
- L1 may no longer have what they were applied from. A go-zenon node that is not an archive drops states after about two days, and the anchor of a domain with a few inputs a week is older than that. So the domain worker keeps the inputs after the anchor, with the `runtimeConfig` and the proven caps each ran under, until the anchor passes them.

At `Hello` the domain worker compares the anchor with its own cursor. An anchor behind the cursor is caught up by applying the batches between the two, from the inputs the domain worker kept. An anchor ahead of it is a consistency fault. What the anchor and the pending roots ask of the database is E02-05's.

### 7. Simulate mode

The gateway starts the same binary and sends a simulate configuration as the first frame, which selects the mode, as `worker.dispatch` does today.

- The message set of `internal/simipc` carries: `Config`, `Simulate`, `ReadRequest` / `Value`, `CodeRequest` / `Code`, `CapRequest` / `Caps`, `Result`, `Failed`, `Ready`, `Unavailable`.
- `Simulate` carries an `InputRecord` and a `runtimeConfig` in place of the Phase 1 context fields.
- State, code and caps are served by the gateway, and caps come unproven: a simulation is never `verified` (`../phase-1/EXECUTOR.md` §21.8).
- Nothing is opened on disk and nothing is written.

### 8. Values the proof does not bind

Question 4 asks what an input carries. Checking each value of the execution context (SPEC §7) against what the guest can authenticate found two that it cannot.

**`globalInputIndex`, and the start of the chain.**

- `InputRecord` (SPEC §4.8; go-zenon `InputRecord.Encode`) holds the canonical input, the momentum fields, the sender, the plasma, the fee and, after E01-14, the config hash. It does not hold the input's `globalInputIndex`.
- `PublicOutputs` (SPEC §D.3) hold `firstInputSeq`, `lastInputSeq` and the chain value **after** the batch. They do not hold the chain value before it.
- Settlement checks that the two bounds match its own records and that the chain value after matches its record at `lastInputSeq` (SPEC §13, steps 4 and 8).

So a prover can run the guest over only the last `m` of a batch's `n` inputs, starting from the true chain value before those `m`. The chain ends at the right value, the proof verifies, and Settlement consumes all `n` records. The first `n − m` inputs are never executed. A deposit among them is held on L1 and never credited on L2. Honest executors compute a different root and halt, and the accepted batch is final.

The indices of a batch's middle inputs are unbound too, and `ContractID`, every receipt and every outbox message depend on them (SPEC §C.8, §C.9).

**Fix.** `InputRecord` gains `global_input_index : u64`. The guest requires the first record's index to equal `firstInputSeq`, the last to equal `lastInputSeq`, and the indices to rise. A prover that drops a prefix must then supply a first record with the index `firstInputSeq` that hashes into the true chain, which is a preimage of SHA3-256. The chain value before the batch needs no place in the public outputs.

**`momentum_input_ordinal`.** SPEC §4.8 derives it from consecutive records. The first input of a batch has no previous record inside the guest, so its ordinal is the prover's choice. `InputRecord` gains `momentum_input_ordinal : u32`. Settlement computes it at the receive from two values kept per domain: the last input's momentum height and ordinal.

```
InputRecord := canonical_input_encoding : Bytes (§21.5)
            || global_input_index : u64 || momentum_input_ordinal : u32
            || momentum_height : u64 || momentum_time : u64 || momentum_hash : bytes32
            || l1_sender : Address(20) || used_plasma : u64 || fee : u256
            || runtime_config_hash : bytes32
```

**`chain_id`.** The WASM runtime's `chain_id` is `SHA3-256("ZENON_WASM_L2:" ‖ network_name)` (SPEC §C.3) and enters every `ContractID`. Nothing in the public outputs or the input chain carries the network name, and Settlement must not learn a runtime's constants (Part B). `chain_id` is therefore a constant of the guest build: a network has its own guest program and its own program key. SPEC §C.3 and §D.2 should say so.

Every other context value is bound: the input fields, sender, plasma, fee and momentum fields by the chain; `runtimeConfig` and the chunked payload by their hashes; the caps by `momentum_hash`; `submitter` and `domainId` by the public outputs.

## Decisions

Decided 2026-11-18, each as recommended.

**The boundary**

1. **Process.** Go domain worker with the Rust STF worker as its child (§ 1). Alternatives: Rust as the whole per-domain process; the STF linked into the Go worker.
2. **Transport.** The `internal/ipc` frame format, canonical bytes inside, a 2 MiB frame cap, a session per batch with results streamed per input (§ 2).
3. **Crate.** Workspace `core`, `runtime-wasm`, `worker`; `guest` as its own workspace; `core` and `runtime-wasm` without `std` (§ 3).
4. **L1 reads.** By callback, verified in the worker with the guest's code (§ 4).
5. **Witness and roots.** One partial tree per batch for the guest, written by the STF worker as a private file; the bundle keeps per-input proofs (§ 5). One durable anchor and pending roots, moved only by `Begin`, `End` and `Accept` (§ 6).

**Binding**

6. **`global_input_index` in `InputRecord`.** Closes the skipped-input gap (§ 8).
7. **`momentum_input_ordinal` in `InputRecord`.** The alternative was to remove it from the execution context of SPEC §7; the WASM runtime does not read it today.
8. **`chain_id` is a constant of the guest build,** one program key per network (§ 8).

## Consequences

- **SPEC:** §4.8 holds the new `InputRecord`, the two values Settlement keeps per domain and the guest's index and ordinal checks; §7 takes both context values from the record; §C.3 and §D.2 state where `chain_id` comes from.
- **`EXECUTOR.md`:** §2 and §3 state the boundary, the session, the callback, the crate and the roots; §8 names the per-input frame as the progress signal; §10 says who writes `witnesses/`.
- **E01-14 run 3** adds the two fields (item 21a). **E01-15 run 0** moves the executor's record and chain (item 0i). **E01-17** and **E01-21** follow in the client codec and the vectors.
- **E02-03's build** takes the layout of § 3. E02-05, E02-06, E03-01 and E03-02 take §§ 2, 5 and 6.

## Not done in this spike

- No code. `core` and the no-op runtime that proves the boundary are the `/develop` run that follows.
- wasmi without `std` is not confirmed (E02-04 question 6).
- The saving of one partial tree per batch is an estimate; the real guest measures it (E03-04).
- The database behind the anchor and the pending roots is E02-05's.
