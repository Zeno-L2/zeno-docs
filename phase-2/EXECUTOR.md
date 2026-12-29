# Executor — Phase 2 Architecture

**Document status:** Architecture specification for the Phase 2 executor — working copy for the build. Sections marked **Normative** bind the build; an `[OPEN · ticket]` marker names the spike or ticket that settles a rule.
**Version:** 2.0.0
**Upstream:** `SPEC.md` v2.0.0 defines every consensus-visible byte and governs on any conflict.
**Carries:** `../phase-1/EXECUTOR.md` v0.12.5. Its sections apply unless §13 of this document says otherwise; this document states only what Phase 2 adds or replaces.
**Revision history:** `CHANGELOG.md`.

> **Consensus orders. Executors compute and prove. Settlement verifies and anchors.**

---

## 1. Scope

The Phase 2 executor is the Phase 1 executor with two things changed: the state-transition function moves from a Go plugin into the Rust crate `zeno-stf`, and every batch is proven before it is submitted. The shell around them — L1 sync, the input pipeline, bundles, submission, recovery, the gateway — stays Go and stays in `zeno-executor`.

It is not the Settlement contract, it defines no protocol rule, and it does not verify proofs on behalf of the network: Settlement does (`SPEC.md` §13).

**Terms.** The *domain worker* is the per-domain Go process of `../phase-1/EXECUTOR.md` §1.5. The *STF worker* is the native build of `zeno-stf` that a domain worker drives; `SPEC.md` calls it "the worker". A *proving slot* is one prover process, able to prove one batch at a time.

---

## 2. Processes

| Process | Language | One per | Owns | Holds the executor key |
|---|---|---|---|---|
| Supervisor | Go | executor | The `znnd` frontier, Settlement reads, entitlement, the proving slots, every Settlement transaction, the single-instance lease | yes |
| Domain worker | Go | domain | The domain directory: input pipeline, chunk assembly, batch cut points, bundles and receipt sidecars, batch records, the cursor | no |
| STF worker | Rust (`zeno-stf/worker`) | domain, as a child of its domain worker | The domain's state database; `apply_batch`, `read`, `prove` | no |
| Prover | Rust (SP1 SDK and the guest) | proving slot | Turning a batch's witness into a proof | no |
| Gateway | Go | deployment | Client reads, bundle serving, simulation; its own state store | no |

**Normative:**

- Every domain **MUST** run in its own domain worker and STF worker, and every executor **MUST** run them for every registered domain (`SPEC.md` §3, §16). The process-isolation rules of `../phase-1/EXECUTOR.md` §1.5 apply to the pair and, in the same terms, to provers: a prover's crash, hang or memory exhaustion **MUST NOT** affect the supervisor, a domain or another prover.
- An STF worker lives and ends with its domain worker. If either ends, the other is ended, and the supervisor's restart rules apply to the pair as they did to the Phase 1 worker.
- The supervisor and the domain worker **MUST NOT** read or write executor state except through the STF worker's interface (§3). The Go STF and its plugin interface (`../phase-1/EXECUTOR.md` §5.2, §5.3, §7) are retired once the STF worker reproduces every conformance vector (`SPEC.md` §23); until then a build flag selects between them.
- A domain worker, an STF worker and a prover **MUST NOT** hold key material or be able to read it. A domain worker hands the supervisor an unsigned commitment, a reference to its persisted bundle and a reference to the batch's witness; a prover hands the supervisor a proof. The supervisor signs and sends.
- A prover **MAY** run on another machine. Nothing it returns is trusted: the supervisor verifies every proof before submitting it (§5.4).

The domain worker starts its STF worker with one socket pair. The STF worker reads and writes descriptor 3 and exits when the channel closes; the domain worker treats the STF worker's exit as its own failure. The child inherits the domain worker's uid, session and cgroup, so the isolation and limits of `../phase-1/EXECUTOR.md` §1.5 cover the pair, and an out-of-memory kill takes both. This split changes the least: the Phase 1 pipeline, storage layout and recovery machine carry as they are, the interpreter that runs contract code sits in a process with no bundle and no cursor, and untrusted input bytes are never decoded in the process that holds the key. Record: `../research/proving/R13-stf-worker-boundary.md`.

---

## 3. STF worker interface

What the interface does:

| Call | Does |
|---|---|
| `apply_batch(prev_root, inputs, submitter)` | Applies the inputs in order through the domain's runtime. Returns the post-state root, each input's `ExecutionResult`, receipt and witness set, the batch's `receiptRoot`, `outboxRoot`, `assetFlowSummary` and `feeTotal`, and the witness the guest needs to repeat the batch |
| `read(root, path)` | Returns the value at a state path under a root the worker holds |
| `prove(root, paths)` | Returns the SMT proofs for a set of paths under a root the worker holds |

**Transport (normative).**

- A message is a frame, `u32 length ‖ u8 type ‖ payload`, big-endian, of at most 2 MiB. Every consensus object inside a frame is its canonical encoding (`SPEC.md` §21); no frame carries more than one item bounded by `MaxRuntimeValueCeiling`.
- The domain worker's first frame is `Open`: the domain, the network name and the state directory (§10), which the STF worker needs before it has an anchor to report. The STF worker answers with `Hello`: the crate revision, the guest's program key hash, its genesis root and its anchor (below). Before `Hello` and before the answer to `Accept` it sends an empty `Progress` frame after every 8 MiB of state it has loaded or written, which the domain worker passes on (§8).
- `apply_batch` is a session, because where a batch ends depends on what its inputs do (§5.1). `Begin` carries `batchId`, `prev_root`, `submitter` and the input chain value before the batch. Each `Input` is answered by a `Result`, one `Witness` frame per witness entry (`SPEC.md` §14) and an `InputEnd`. `End{lastInputSeq}` is answered by `BatchResult`: the roots, `assetFlowSummary`, `feeTotal`, the chain value after, the `PublicOutputs` bytes and the name of the batch's witness file. Inputs applied after `lastInputSeq` are undone. The session computes exactly `apply_batch` over the inputs up to `lastInputSeq`.
- The STF worker writes the witness the guest needs to a file under `witnesses/` (§10). Its format is private to `zeno-stf` and the Go side never parses it.

**Crate.** `zeno-stf` is one workspace of `core`, `runtime-wasm` and `worker`, with `guest` as its own workspace for the zkVM target. `core` and `runtime-wasm` build without `std` (`[OPEN · E02-04]` confirms wasmi without it on the zkVM target; the fallback is `std` with lints that deny clocks, I/O and hash-map iteration), so the driver, the codec, the SMT and the runtime are the same code in the worker and in the guest, which differ only in what backs the state, the L1 reads and the code store.

**Engine.** `runtime-wasm` runs contracts on wasmi `=2.0.1` with the features `validate`, `portable-dispatch`, `indirect-dispatch` and `prefer-btree-collections`, and with every `Config` setting written out (`../research/proving/R14-wasmi-runtime-configuration.md` §1): Core 1.0 integer only, wasmi's fuel off, eager compilation at deployment, recursion depth `2 × MaxStackDepth`, value stack `2 × 8 × MaxOperandStackValues` bytes. Deployment validation is a port of the Go structural validator, then wasmi's validator on the raw module and on the instrumented module.

**Normative:**

- The STF worker and the guest **MUST** be built from the same `zeno-stf` crate at the same revision, so that the batch the worker applied is the batch the guest proves (`SPEC.md` §3). The build embeds the crate revision and the guest's program key hash in the STF worker, which reports them in `Hello`.
- `apply_batch` is deterministic in its three arguments and the domain's `runtimeConfig`. The STF worker reads no clock, no network, no L1 and no configuration that could change a result.
- An `Input` carries its per-input record, the `runtimeConfig` that record's hash names (`SPEC.md` §4.8) and the assembled payload of a chunked input (`SPEC.md` §8.2). The withdrawal caps an input reads are known only once its contract has run, so the STF worker asks for them, at most once per input: an `L1ReadRequest` is answered with the momentum's header fields and, per asset, the `AssetConfig` value or its absence with its proof (`SPEC.md` §21.9). The STF worker **MUST** verify the answer against the record's `momentum_hash`, with the code the guest uses, before it uses it. The domain worker gathers all of this from the supervisor, as it did the Phase 1 assignment and cap reads (`../phase-1/EXECUTOR.md` §5.1).
- `submitter` is part of the transition: a runtime that charges layer-two fees credits the operator share to the submitter's identity at batch end (`SPEC.md` §9.3). The post-state root of a batch can therefore depend on who submits it and on where the batch ends.
- The STF worker holds one durable root, the **anchor**, and the pending roots built on it. `Begin` names the anchor or a pending root; `End` adds the batch's post-state root as a pending root; `Accept{root}` makes a pending root the anchor, is answered once that is durable, and drops every root not built on it. A root names a state and not a batch: a batch that takes back what an earlier one wrote leads to a root the worker already holds, which can be the anchor. So a root is built on another when some run of batches leads to it from there, and it is held as long as one does from the anchor. `read` and `prove` name the anchor or a pending root. A batch can therefore be discarded and the state returned to the last accepted root (§4, §9). At `Hello` the domain worker compares the anchor with its cursor: an anchor behind it is caught up with the inputs the domain worker kept (below), and an anchor ahead of it is a consistency fault.
- The domain worker **MUST** write down which batch it is about to accept, and where on L1 the inputs after it begin, before it sends `Accept`. A root alone says neither, and after a crash the STF worker can be at that batch or still at the one before. It **MUST** also keep every input after the anchor, with the `runtimeConfig` and the caps it ran under, until the anchor has passed it: a restart applies them again, and a node that is not an archive no longer has states that are older than about two days.
- Let `M` be the momentum `confirmationDepth` below the domain worker's cursor. The domain worker **MUST NOT** move the anchor to a batch whose last input is above `M`, nor to one that Settlement had not accepted in the state of `M`. `-rollback-reorg` (§9) returns to a state that old, the reorg can take back the acceptance as well, and the STF worker holds no state before its anchor. Asked for the state of `M` and not for the latest one, Settlement's answer also lets the anchor follow a domain worker that applies batches accepted long ago. This covers one reorg. Its rollback lowers the cursor, as far as the anchor, and another reorg can come before the cursor is back. One that takes back the cursor's own momentum is below every momentum the domain worker has a record of, and it halts, as in Phase 1. One that only takes back an acceptance the anchor rests on leaves nothing to roll back, and the domain halts too. The remedy of both is a re-sync. No rollback goes below the anchor.
- A domain worker **MUST** validate `genesisStateRoot` against its STF worker's own genesis and refuse the domain on a difference (`SPEC.md` §6).
- The STF worker binary also runs in simulate mode for the gateway (§12). In that mode it opens no state database and reads state, code and caps through the gateway, over the message set of the Phase 1 simulate channel (`internal/simipc`); the mode is selected by the first frame.

---

## 4. Following the chain

With more than one executor (`SPEC.md` §6.2), most batches a domain applies were built by someone else.

**Normative:**

- A domain's committed state **MUST** follow the accepted batches of that domain. For each accepted batch the domain worker takes its bounds and its submitter from the supervisor's Settlement read, has the STF worker apply exactly those inputs with that submitter, and compares the resulting root with the accepted `postStateRoot`. `[OPEN · E02-06]` Where the submitter's address comes from: Settlement's entry holds the pillar's name (`SPEC.md` §13), a pillar can replace its executor address, and for a permissionless batch the name is empty. The send that carried the batch has the address.
- A mismatch is a consistency fault and the domain goes `HALTED` (§9). An accepted batch carries a verified proof, so the fault is local — a build that does not match the domain's program key, or corrupt state — until shown otherwise.
- The domain worker fetches no bundle to follow: it derives every batch from L1 inputs (`SPEC.md` §14). It writes its own bundle and receipt sidecar for an accepted batch it did not build, from its own application of that batch. Their `DAHash` **MUST** equal the accepted one; a difference is a consistency fault.
- A batch the executor builds itself is applied with its own executor address as `submitter`. It is speculative until Settlement accepts it. If Settlement accepts a different batch over any of the same inputs first, the domain worker **MUST** discard its own batch and everything built on it, return to the last accepted root, and apply the accepted batch.
- **Following is a re-cut while the STF takes no submitter.** The Go STF the executor runs today takes no `submitter`, so a batch's post-state root depends on neither its submitter nor where it ends. Until the STF worker takes one (§3), the domain worker follows another member's accepted batch with no re-execution and no halt: it rebuilds each accepted batch from the records of the inputs it already executed and checks it against the accepted entry (the protocol version, the input range, the four roots, `DAHash` and `DAMode`, `assetFlowSummary`, `feeTotal` and the proof data). It then re-cuts its own later batches: the rest of the batch that held the accepted batch's last input forms one batch, and each later batch keeps its inputs under the next id. An accepted batch that ends past its last executed input is continued from L1 inputs. An accepted batch that differs from the rebuild and names this executor's own pillar is a consistency fault.
- **Relays of another member's batch.** A batch another member submitted is that member's to relay. The supervisor relays the batch's remaining `L1_WITHDRAWAL` and `L1_BURN` messages only once its lowest unregistered message has stayed unregistered for `confirmationDepth × 10` momenta, timed from the batch's acceptance, or from when the supervisor's own relays reached it if that is later. Whatever that member registers meanwhile, the supervisor takes the batch over once `3 × confirmationDepth × 10` momenta have passed since the same start, so a member that registers one message per wait cannot hold the batch longer. Once the supervisor has taken over a member's batch, that member's later overdue batches are taken over at once, until one of its messages is registered while the supervisor waits.

---

## 5. Batch lifecycle

```
CUT ─▶ APPLIED ─▶ PROVING ─▶ PROVEN ─▶ SUBMITTED ─▶ ACCEPTED
                      │           │           │
                      └── retry ──┘           └── superseded / rejected ─▶ DISCARDED
```

### 5.1 Cutting a batch

The supervisor asks a domain worker for its next batch when it expects to be entitled (§5.2), a proving slot is free and the domain's backlog is non-empty. It does not wait for a batch to fill: latency is bounded by proving time, not by traffic.

**Normative:** a batch is a contiguous run of the domain's backlog, at most `MaxBatchInputs` inputs (`SPEC.md` §4.6). Within that the domain worker closes a batch early by the executor's proving budget (`SPEC.md` §16.5):

- the sum of `plasma_limit` over the batch does not exceed `maxBatchGas` (default `2 × max_input_gas`);
- the distinct modules the batch loads do not exceed `maxBatchModules` (default `8`);
- a single input always forms a batch.

For an embedded-owned asset the batch **MUST** also keep its contract-emitted withdrawals and burns within `MaxBatchWithdrawal`, or Settlement rejects it (`SPEC.md` §21.9); the domain worker closes the batch before the input that would exceed the cap.

The domain worker also closes a batch before the input that would pass either of two bounds of its own. They are this executor's policy, not protocol rules: Settlement checks neither, and a batch rebuilt to follow an accepted entry (§4) ignores both. A batch's first input is admitted whatever it carries.

- **The gateway check budget.** The bytes a gateway's check of the batch hashes in proportion to the bundle and its witnesses do not exceed `MaxBatchCheckBytes`, 256 MiB: about 1.3 s of SHA3-256 at 200 MB/s, and below the gateway's 1 GiB bundle ceiling.
- **The withdrawal count.** The withdrawals and burns the batch hands to the supervisor do not exceed `MaxBatchHandOff`, `MaxBatchInputs × (MaxOutboxPerExecution + 1)`, 2 112 at the Phase 1 value of 32. A closed batch therefore hands off at most the larger of that and `max_outbox_per_execution + 1` messages.

The domain worker builds the bundle, verifies the `DAHash` round-trip and writes the batch record as in Phase 1 (`../phase-1/EXECUTOR.md` §5.4, §16), and writes the batch's witness beside them (§10).

### 5.2 Proving only when entitled

A proof names its submitter, so a proof one executor produced cannot be submitted by another (`SPEC.md` §16.3). Proving a batch that somebody else will submit is wasted work.

**Normative:**

- The supervisor starts proving a batch only if it expects to be entitled when the proof completes: it is the domain's primary for the epoch of the expected completion height, or the fallback of §5.3 applies.
- The expected completion height is computed from the batch's `plasma_limit` sum and the operator's measured proving rate (§7). Near the end of its epoch a primary therefore stops starting proofs it cannot finish in time, and the next epoch's primary starts before its epoch begins.

### 5.3 Fallback

`[OPEN · E04-05]` The reference policy, to be fixed with the implementation:

- After `T` any ACTIVE member may submit (`SPEC.md` §6.2). A non-primary member starts proving the oldest unproven batch at `backlogSinceHeight + T`, not before, so that a primary that is merely slow costs the others nothing.
- Members start in the order of the eligible list, each `fallbackStagger` momentums after the one before, so that the fallback is one member's proof and not every member's.
- A member marked timed-out is not a primary until its mark lapses or one of its batches is accepted (`SPEC.md` §6.2). It takes the first fallback it is entitled to, ahead of the stagger.
- After `T₂` anyone may submit. An executor has no special role there; it is one more party that can prove.

### 5.4 Submitting

**Normative:**

- The supervisor **MUST** verify a proof locally, against the domain's registry entry and the public outputs Settlement will rebuild, before it submits. A proof that fails local verification is a prover fault (§9) and is never sent.
- Batches are submitted in order. Consecutive batches **MAY** be applied and proven ahead of acceptance, on separate proving slots, up to `maxPendingBatches` above Settlement's `nextBatchId`.
- `SubmitBatch` is sent with the wire `submittedAtHeight` of `0` and the supervisor's executor address as `executorId` (`SPEC.md` §13). The pre-checks of `../phase-1/EXECUTOR.md` §5.5 carry.
- A submission Settlement rejects after local verification passed is a consistency fault, except where Settlement's state moved first: a batch superseded by another member's is discarded (§4), and one refused under `PAUSE_SUBMIT` waits for the pause to end (`SPEC.md` §17).

### 5.5 After acceptance

An accepted batch is final (`SPEC.md` §13). There is no finalization to wait for and no `ReleaseWithdrawals` to send.

- The supervisor **SHOULD** relay each `L1_WITHDRAWAL` and `L1_BURN` of a batch it submitted, one `RelayMessage` per message, as soon as the batch is accepted. Relaying is permissionless, so a user or another executor may do it first; a relay of a processed message is rejected and is not a fault.
- A relay refused by the withdrawal window (`SPEC.md` §21.9) or by `PAUSE_RELAY` is retried when the window rolls or the pause ends.
- The bundle is served as in Phase 1 (`SPEC.md` §14); a kind-8 record carries the assembled payload.

---

## 6. Prover

A proving slot takes one batch at a time: the batch's witness, the input chain value before the batch and the submitter go in; a proof in the verifier's format comes out (`SPEC.md` Part D).

| Stage | What runs | Peak memory | Time on `R2` |
|---|---|---|---|
| Core | SP1 proves the guest's execution, shard by shard | ≈ 15 GiB with the settings below | ≈ 140 s plus ≈ 35.5 s per million `sp1_gas` |
| Wrap | Recursion down to one proof, then Groth16 over BN254 | 27.5 GiB system-wide | ≈ 12 min, whatever the batch |

Figures are from `../research/proving/R2-wasm-proving-cost.md`, measured with a wasmi harness on the Phase 1 vectors; the real guest is re-measured (E03-04).

**Normative:**

- The prover **MUST** run the SP1 version the domain's verifier was activated for, with the guest built from the STF worker's `zeno-stf` revision. At start the supervisor compares the guest's program key hash with the domain's registry entry (`SPEC.md` §5.5) and refuses the domain on a mismatch.
- Core proving **MUST** run with bounded memory: `ELEMENT_THRESHOLD` at most `2²⁶` and every `SP1_WORKER_*` pool at `1`. At SP1's defaults memory grows with the batch and a batch of typical size does not fit 32 GB. On a 16 GB machine `ELEMENT_THRESHOLD` is `2²⁵`.
- A slot proves one batch at a time. Two core proofs, or a core proof beside a wrap, do not fit the reference machine.
- The Groth16 proving key and circuit artefacts **MUST** be the ones the domain's verifier names, checked by hash before use: on mainnet the output of the pillar ceremony, on a test network Succinct's published artefacts (`SPEC.md` Part D §D.1). They are fetched once.
- A prover network **MAY** stand behind the same interface as a local slot. It is an operator's choice and never a protocol dependency (`SPEC.md` §16.5).

`[OPEN · E03-03]` Whether the Groth16 step runs in SP1's Docker image or natively through gnark, and how the artefacts are distributed.

`[OPEN · E03-07]` Aggregating several batches' compressed proofs under one wrap, which would move the fixed 12 minutes from every batch to every k batches.

---

## 7. Hardware

| Tier | Machine | Completes a proof | Capacity |
|---|---|---|---|
| Reference `R2` | 8 vCPU, 32 GB | yes | ≈ 24 min for a 64-input batch of typical inputs; ≈ 60 batches a day per slot |
| Minimum | 4 vCPU, 16 GB, 16–24 GB swap | yes, with `ELEMENT_THRESHOLD = 2²⁵` | ≈ 37 min for the smallest batch; ≈ 40 batches a day per slot; `T` is not sized for it |
| — | 4 vCPU, 16 GB, no swap | no: the wrap does not fit | — |

- One proving machine serves every domain an executor runs; domains queue on it. A second machine doubles capacity and lets consecutive batches prove in parallel. Throughput scales with machines; latency does not.
- `T` and `T₂` are sized on `R2` (`SPEC.md` §6.2). An operator below `R2` may lose batches to the fallback under load.
- The supervisor keeps a running estimate of its own proving rate — seconds per unit of `plasma_limit`, plus the fixed wrap time — and uses it for §5.2.
- The executor node itself — supervisor, domain workers, gateway, and the `znnd` it reads — is sized as in Phase 1 and may share the proving machine or not.

Operators carry the cost of proving (`SPEC.md` §9.3).

---

## 8. Liveness and supervision

The supervision rules of `../phase-1/EXECUTOR.md` §1.5 and §15 apply, with the liveness model below (`SPEC.md` §22).

**Normative:**

- Liveness **MUST** be measured on progress, never on silence of the channel. An STF worker's `InputEnd` frame is its progress signal, sent after each applied input and never from a timer; its domain worker passes the progress on, and a prover reports each stage it enters; the supervisor treats a process as live while heartbeats or progress arrive.
- A process that makes no progress for longer than its deadline is killed and restarted. For a prover the deadline is a multiple of the stage's estimate, not a fixed interval, since a core proof legitimately runs for many minutes.
- **Per-input allowance.** One input within its gas **MUST NOT** trip a domain's deadline. The deadline is at least 100 ns per unit of the highest `max_input_gas` among the domain's `runtimeConfig` at start and every `runtimeConfig` the supervisor has served it since (10 s at 10⁸), divided by the worker's `cpuLimit` when that is below 1.
- **Progress through commit, boot and rollback.** The stretches that apply no input report progress too: after every 8 MiB of state written at a commit or loaded at boot or a rollback, after every 4 096 batch records read or deleted at boot, and after every 4 096 entries of a directory listed at boot. Neither a large state nor a long batch history makes them silent.
- A liveness kill **MUST NOT** reset the failure count. The interval after which a process counts as stable, and its failure count is cleared, is a separate setting from the liveness deadline and **MUST** be longer than it.
- A domain that fails repeatedly without committing a new position is reported `HALTED` and not restarted. A prover that fails repeatedly on the same batch is reported, and the batch is offered to another slot if one exists. A batch no slot can prove stops that domain's submissions without halting the domain, which keeps following accepted batches (§4).

`[OPEN · E02-05]` Whether the STF worker keeps compiled modules across batches. The guest compiles each distinct module once per batch (`SPEC.md` §16.5); the STF worker may cache across batches as a node-local memo, under the purity rule of `../phase-1/EXECUTOR.md` §2.

---

## 9. Recovery and failure

The recovery state machine of `../phase-1/EXECUTOR.md` §14 applies with one change: the anchor is the most recent **accepted** batch, since every accepted batch is final. Replay after the anchor is §4.

| Failure | Behaviour |
|---|---|
| Root or `DAHash` mismatch against an accepted batch (§4) | `HALTED` |
| Guest program key differs from the domain's registry entry (§6) | The domain is refused at start |
| Prover crash, out-of-memory kill or missed deadline | The batch is proven again; repeated failure is reported (§8) |
| Proof fails local verification (§5.4) | Prover fault: proven again, on another slot if one exists; never submitted |
| Own batch superseded by an accepted one (§4) | Discard, return to the last accepted root, apply the accepted batch |
| Submission rejected with unchanged Settlement state (§5.4) | `HALTED` |
| Restart with batches that are not accepted | They are applied again from the anchor, each up to the last input in its record, so the same batches come out and a finished proof stays valid. A batch that was sent before the restart can still be accepted, and one that differs then is a fault, since it names this executor's own pillar (§4) |
| Relay refused by the window or a pause (§5.5) | Retried later; never a fault |
| Relay rejected by Settlement 5 consecutive times | That message is skipped until the executor restarts, with an error naming it, and the next one is relayed. Anyone can still relay it with the gateway's outbox proof. A restart tries it up to 5 more times |
| An unconfirmed send whose fused plasma is below the fusion price of the frontier momentum, once dynamic plasma is active | Rebuilt at the same account height and previous hash from the data recorded when it was signed, and published to replace it; checked once per frontier momentum. It spends plasma capacity only, never ZNN or QSR |

**Reorg deeper than `confirmationDepth` (normative).** The executor reads a momentum only once it is `confirmationDepth` momenta deep, so a reorg that retracts a momentum a domain has consumed is deeper than that. Any such retraction, at any depth, **MUST** halt the domain; the live loop never rolls back. Only an explicit operator action rolls back: an executor started with `-rollback-reorg <domainId>:<momentumHash>` (§11), naming the momentum the domain's committed cursor holds, rolls that domain back once, at boot, to its newest state at or below the fork parent, and re-follows the new chain. An entry acts only while the cursor holds that exact momentum. A fork below every momentum the domain still has a record of (its last `confirmationDepth` + 1 committed momenta) halts at boot with or without an entry, and the remedy is a re-sync from an empty domain directory.

Every other row of `../phase-1/EXECUTOR.md` §15 stands, reading "finalized" as "accepted", "worker" as the domain worker and its STF worker, and the deploy rows as `WASM_DEPLOYER` operations (`SPEC.md` Part C §C.8). The runtime keeps no pending deploy record, so the reorg caveat about a plugin's pending records does not apply.

---

## 10. Storage

The layout of `../phase-1/EXECUTOR.md` §16 carries, with these changes per domain:

```
<storagePath>/<domainId>/
├── state/             # the STF worker's state database and code store; replaces snapshots/ and wasm-code/   [OPEN · E02-05]
├── witnesses/         # one witness per batch not yet accepted; removed on acceptance or discard
└── bundles/ receipts/ batches/ cursor momentum_hashes/ worker.lock meta.json                                 # as Phase 1
```

Only the STF worker opens `state/`. It also writes each witness; the domain worker removes it on acceptance or discard, and the prover reads it. Proofs are kept under `<storagePath>/supervisor/` until their batch is accepted or discarded. Bundle retention carries, reading "finalized" as "accepted".

---

## 11. Configuration

Added to the supervisor's configuration (`../phase-1/EXECUTOR.md` §17):

```
provers             : one entry per proving slot (below)
maxBatchGas         : default 2 × the domain's max_input_gas       # §5.1
maxBatchModules     : default 8                                    # §5.1
fallbackStagger     : momentums between fallback members           # §5.3
livenessDeadline, stableAfter                                      # §8; stableAfter > livenessDeadline
relayOwnBatches     : default true                                 # §5.5
```

Per proving slot:

```
kind                : LOCAL | NETWORK
elementThreshold    : default 2^26                                 # §6
artefactsPath, artefactsHash                                       # §6
endpoint            : NETWORK only
```

Per domain worker, added: `stfWorkerBinary`, the STF worker executable. `maxPendingBatches` keeps its meaning (§5.4). The supervisor hands a domain worker `maxBatchGas` and `maxBatchModules` with the rest of its entry.

In the gateway's configuration, `workerBinary` names the STF worker executable, and the `simulation.maxGas` default is the domain's `max_input_gas`.

Carried from the Phase 1 configuration (`../phase-1/EXECUTOR.md` §17, §21.8) and binding the Phase 2 processes:

- `allowPlaintextZnndEndpoint`, default `false`, beside `znndEndpoint` in the supervisor's and the gateway's configuration. Without it an `http://` endpoint **MUST** name a loopback IP address (`127.0.0.0/8` or `::1`); `localhost` is a name, so it does not qualify.
- `allowUnisolatedWorkers` in the supervisor's configuration and `simulation.allowUnisolated` in the gateway's, default `false`. Without the first, the supervisor refuses to start workers on a host that cannot give each its own uid, cgroup v2 memory, CPU and pids limits and a network namespace, or whose delegated cgroup's `pids.max` is too low for them; the STF worker inherits its domain worker's uid and cgroup (§2). Without the second, the gateway refuses to run simulators where it cannot give them cgroup v2 memory, CPU and pids limits and a network namespace of their own. Each worker and simulator runs in an empty network namespace whose only interface, loopback, is down.
- `-rollback-reorg <domainId>:<momentumHash>`, a repeatable command-line flag of the executor (§9).
- **The start-up chain check.** At start, after the node answers and before any worker or simulator starts, the supervisor and the gateway read the node's frontier momentum: `networkName` `mainnet` requires chain identifier 1, and any other name requires another; a mismatch exits 78. The check trusts the chain identifier the node reports, so it catches a misnamed configuration or endpoint, not a node or network path that lies. On `mainnet` both binaries refuse to start with `allowUnisolatedWorkers`, `simulation.allowUnisolated` or `allowPlaintextZnndEndpoint` set.

---

## 12. Gateway

The gateway of `../phase-1/EXECUTOR.md` §21 carries: its own binary, its own state store rebuilt from bundles, no connection to a domain worker. Its Go applier re-derives every `postStateRoot` from the bundle, which checks the STF worker's roots with a second implementation. Four things change:

- The commitment has no `inputRoot` and no batch `eventRoot` (`SPEC.md` §13). The gateway serves an input proof as the receipt under `receiptRoot`, and an event proof as the event under its receipt's `eventRoot` followed by that receipt under `receiptRoot`.
- A batch is final when accepted, so the gateway reports two states for a batch, pending and accepted, and no finalization height. The `finalized` tag names the latest accepted batch.
- A bundle record of kind 8 carries `chunkData`, and the gateway enforces the record bounds of `SPEC.md` §14 before it stores or serves a record.
- Simulation runs the STF worker binary in simulate mode (§3) in place of the Phase 1 worker binary.

Three rules the Phase 1 gateway gained carry unchanged:

- **An archive node.** The gateway's node **MUST** keep every state-tree version (`StateTreeArchive = true`). The gateway proves each accepted batch's inputs against Settlement state at the height below the momentum that accepted the batch, and a rebuild reads from batch 0. A default node keeps about two days of state: a gateway on one stalls once a domain's history passes that window, and a rebuild is refused with a message naming the requirement.
- **The admitted-input binding.** Each input is bound to its L1 send before its batch is indexed. The record's input data **MUST** be, byte for byte, the canonical encoding of the input that send made, read from `znnd` and accepted only from a user send to Settlement that names the domain; a chunked finalize's fields come from the attempt Settlement consumed. The batch's records **MUST** be, in order, the inputs Settlement admitted: each record's global input index and send hash equal Settlement's per-input record at its ordinal. An accepted batch that fails either marks the domain `INCONSISTENT`, and a pending one stays unpublished.
- **The `runtimeConfig` timeline.** The gateway checks each record against the `runtimeConfig` Settlement held when it admitted the input. It reads the domain record and the input counter proven at heights at most half of `MinRuntimeUpgradeDelay` apart and bisects where two reads differ, so it finds every distinct `runtimeConfig` between two reads. It cannot see a change and its reversal that both land between two reads, or two changes that complete in one momentum; Settlement completes changes at least `MinRuntimeUpgradeDelay` momenta apart, so either needs Settlement's receives to stall for more than about a day. A record checked under the wrong neighbour then affects availability only.

The gateway's store and the proofs it serves use the `smt-v2` tree of `common/trie` (`SPEC.md` §10), the same Go core as the L1 state root.

---

## 13. What carries from the Phase 1 document

| `../phase-1/EXECUTOR.md` | Phase 2 |
|---|---|
| §1.4 packaging and code sharing | Carries for the Go shell; the plugin-linking rules go with the plugin |
| §1.5 process isolation | Carries; extended to the STF worker and provers (§2) |
| §2 principles | Carry |
| §3, §6, §8, §10, §18 context, activation pattern, input sources, determinism, grounding | Carry |
| §4, §12 roles, relay role | Carry (relay reserved) |
| §5.1 input pipeline | Carries; the per-input record and the input hash chain replace the assigned-index record (`SPEC.md` §4.8) |
| §5.2 STF driver, §5.3 state store | Replaced by the STF worker (§3) |
| §5.4 commitment and bundle builder | Carries, fed by `apply_batch`; no `inputRoot` and no batch `eventRoot` |
| §5.5 Settlement client | Carries with §5.4 and §5.5 of this document; `ReleaseWithdrawals` is gone |
| §5.6 DA layer | Carries |
| §7 domain plugin interface | Replaced by the `Runtime` trait (`SPEC.md` Part B) |
| §9 execution loop | Replaced by §4 and §5 |
| §13 proposer selection | Replaced by `SPEC.md` §6.2 and §5.2–§5.3; the single-instance lease carries |
| §14 recovery, §15 failure handling | Carry with §9 |
| §16 storage layout | Carries with §10 |
| §17 configuration | Carries with §11 |
| §19 conformance | Carries; the STF worker is gated on every suite (`SPEC.md` §23) |
| §21 gateway | Carries with §12 |

---

## 14. Open items

| Item | Settled by |
|---|---|
| Instrumentation parity, the cost of lazy compilation, wasmi without `std` on the zkVM target | E02-04 (spike) |
| State database, code store, compiled-module cache | E02-05 |
| Groth16 step in Docker or native; artefact distribution | E03-03 (spike) |
| Fallback proving policy, `fallbackStagger` | E04-05 |
| Proof aggregation | E03-07 (spike) |
| Figures of §6 and §7 with the real guest | E03-04 follow-up, on the next reference machine |
