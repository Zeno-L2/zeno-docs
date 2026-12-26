# Phase 2 — Validity-Proven Multi-Runtime Execution with On-Chain Settlement

**Document status:** Specification — working copy for the Phase 2 build. Sections marked **Normative** bind the build; sections marked **Open** name the research item or question that closes them.
**Version:** 2.0.0
**Phase scope:** Phase 2 is the mainnet release. Every batch of every domain carries a validity proof that Settlement verifies before it accepts the batch. Two contract runtimes are specified: WASM (Part C) and an EVM runtime (its own specification, Part B being the interface both satisfy). Settlement executes no runtime.
**Supersedes:** `OUTLINE.md` (the Phase 2 outline). `../phase-1/SPEC.md` v1.18.0 stays the record of the testnet system; this document carries its text forward, edited where the Phase 2 rules differ.
**Improvement drafts absorbed:** IMP-01 to IMP-07 (IMP-08 is executor-only). The DA commitment and `inputSource` are kept, reserved for future domains and non-L1 inputs (S4).
**Revision history:** `CHANGELOG.md` (Phase 2 entries from 2.0.0).

---

## Conventions

- **MUST / MUST NOT / MAY** as in RFC 2119. *Informative* text explains; it binds nothing.
- **Disposition markers.** A section or rule opens with one marker where it differs from Phase 1 or is not settled:
  - `[CHANGED phase-1 §N · IMP-NN / S-n / R-n]` — the full Phase 2 text is below; the named draft, simplification or research item is the reason.
  - `[NEW]` — no Phase 1 counterpart.
  - `[REMOVED phase-1 §N · reason]` — the Phase 1 requirement does not exist in Phase 2.
  - `[OPEN · item]` — the rule waits on that item; the current leaning is stated.
- **Carried text.** A block introduced by *Carried verbatim from phase-1 §N* is Phase 1 text with only its section references remapped to this document; nothing in it differs under Phase 2. A block introduced by *Carried from phase-1 §N, reconciled* is Phase 1 text edited to state the Phase 2 rule: every sentence that described the attested testnet profile, the withdrawal delay, the submitted/finalized split or the deploy methods now states what this document requires. Sub-headings inside a carried block are unnumbered; a `§N` reference always names a section of this document. Where a carried block and a Phase 2 paragraph in the same section still differ, the Phase 2 paragraph governs and the difference is a defect in this document.
- **`ATTESTATION`.** The attested profile exists for test networks only (§6.3). Unless a rule names the proof, every rule here applies to it unchanged.
- **Runtime-neutral by construction.** A rule that names `runtimeKind` outside Part B's dispatch points and §21.11's encoding is a defect in this document.
- Identifiers: `Settlement` is the embedded contract; a *domain* is one `(runtimeKind, stfSpecHash, genesisStateRoot, runtimeConfig, …)` record; the *STF* is the domain's state transition function; the *guest* is the STF compiled for the zkVM; the *worker* is the STF compiled natively behind the executor.

---

## 0. Decisions taken

`[CARRIED OUTLINE §3 · DT-8 restated]`

| # | Decision |
|---|---|
| DT-1 | Two phases. Phase 1 stays testnet only; Phase 2 is the mainnet target |
| DT-2 | go-zenon and the executor shell stay in Go. Only the provable state transition is Rust |
| DT-3 | One Rust STF crate runs both natively, behind the executor, and inside the zkVM guest |
| DT-4 | All L1 data reaches a domain only as Settlement inputs. A new node replays any domain from L1 alone |
| DT-5 | Settlement verifies proofs and never executes a runtime: no WASM, EVM or other VM on L1 |
| DT-6 | One verifying key per domain, held in the verifier registry. A new runtime is a crate, a guest and a key registration |
| DT-7 | No watcher role and no challenger mechanics |
| DT-8 | Executors are pillars. Fees have two layers (§9.3): Settlement fees per input in ZNN, 30% burned and 70% to the operator, on every runtime; runtime-internal fees are custody movements credited to the batch submitter. Calls stay free to users in ZNN |
| S1 | Acceptance is finality: no submitted/finalized split, no withdrawal delay |
| S2 | Round-robin primary per epoch and domain, open fallback after `T`; proofs bind to the submitter |
| S3 | Permissionless fallback after `T₂ > T`; holds only if proving is open to anyone |
| S4 | The DA commitment and `inputSource` are kept, reserved for future domains and non-L1 inputs |

---

# Part A — Protocol

## 1. Trust model

`[CHANGED phase-1 §1 · DT-5, DT-7, S1]`

**Normative:**

- Correctness of every accepted batch rests on the proof system and the guest program, never on an executor, a committee, a watcher or the administrator.
- Settlement **MUST** reject a batch whose proof does not verify against the domain's registered verifying key (§5.5, Part D). It **MUST NOT** execute any runtime and **MUST NOT** carry a replay or dispute path.
- Liveness rests on the executor set (§16): a round-robin primary, an open fallback among members after `T` momentums, and a permissionless fallback after `T₂ > T` (S3). Censorship resistance is inherited from L1: every input is an account-block Settlement accepts in canonical order (§4).
- Per-account correctness rests on the proof together with the per-contract custody ledger (§12.1a): a contract can emit only withdrawals of value it received.
- Bug containment (a defect in the guest or the zkVM, which no proof can catch) rests on §12.3's conservation guards, the pause scopes of §17, the per-batch and per-window withdrawal caps on embedded-owned assets (§12.3), the runtime-upgrade delay and verifying-key rotation under the administrator delay.
- The administrator **MUST NOT** be able to move custody, change an accepted root, or accept an unproven batch. Its powers are the lifecycle and emergency controls of §17 only.

> *Informative.* Phase 1's trust in a single attested executor is gone; so is the withdrawal delay as a safety mechanism (S1). What remains administrator-controlled is what no proof system can decide: which runtimes and keys the network adopts, and whether payouts pause while a bug is investigated.

## 2. Goal and scope

`[CHANGED phase-1 §2 · DT-1]`

Run Zeno on mainnet with every batch's state transition proven valid before Settlement accepts it, for any registered runtime, with no Settlement code per runtime.

### 2.1 Non-goals
Synchronous cross-domain calls; an optimistic or fraud-proof mode (the prove-on-challenge fallback of §24 is the only alternative kept open); Ethereum-side bridge contracts (R6, R7 are tracked for the zkVM they share); a protocol-level L2 balance ledger.

### 2.2 Phase roadmap

| Phase | Network | `execProfile` | Finality | Correctness rests on |
|---|---|---|---|---|
| 1 | Testnet | `ATTESTATION` | Withdrawal delay | The registered executor |
| 2 | Mainnet | `ZK_VALIDITY` | Proof verified at `SubmitBatch` | The proof system and the guest |

There is no Phase 3. Mainnet starts from a fresh genesis; no Phase 1 state carries over (Q-12).

## 3. Architecture

`[CHANGED phase-1 §3 · DT-2, DT-3]`

| Component | Repository | Language | Owns |
|---|---|---|---|
| Settlement | go-zenon | Go | Input acceptance and the input hash chain, domain and executor registries, proof verification, custody, outbox and withdrawals, layer-one fees |
| `common/trie` | go-zenon | Go | L1's momentum state root; the SMT the L2 state shares |
| Executor shell | zeno-executor | Go | L1 sync, chunk assembly, batch cut points, submission, persistence, supervisor, gateway |
| STF crate | `zeno-stf` | Rust | Codec, executor-state SMT, driver, `Runtime` trait and runtimes, commitments, read-API proofs |
| Prover | zkVM SDK | Rust | Runs the guest over the witness and wraps the result into the verifier's proof format |

**Normative:**

- One STF crate **MUST** serve both the native worker and the guest, so that a batch the worker applied is the batch the guest proves. The Go shell **MUST NOT** read or write executor state except through the worker's interface: `apply_batch(prev_root, inputs, submitter)`, `read(root, path)`, `prove(root, paths)`.
- `core` of the crate **MUST NOT** use floating point, wall-clock time, randomness, hash-map iteration on the consensus path, or I/O other than the state trait.
- Every domain **MUST** run in its own worker process (process isolation), and every executor **MUST** run every registered domain (§16).

## 4. Canonical input stream

> *Carried from phase-1 §4.1–§4.7, reconciled: input kinds per §8, per-input storage per §4.8.*

### 4.1 Origination

**Normative:**

- All inputs **MUST** originate as account-blocks sent to the Settlement embedded contract on L1, carrying a `{domainId, payload}` envelope (data + plasma only; pillars order them, never execute them). Data availability is inherited from L1.
- **Envelope encoding.** Each input method is a typed Settlement ABI method whose first argument is `domainId : uint32`; its remaining arguments are the payload. For example, `Deposit(domainId uint32, targetContract hash, plasmaLimit uint64)`. The ABI encoding is the transport only: the executor decodes it and re-encodes the input in its canonical form (§21.5), which is what the input hash chain (§4.8), receipts and the DA bundle commit to.
- The valid input kinds are exactly those of §21.5: `CallL2` (`0`), `Deposit` (`1`), `BuyStorage` (`7`) and `ChunkedInputFinalize` (`8`). `ChunkedInputStart` and `ChunkedInputChunk` stage a payload in Settlement storage and are not inputs (§8.2). (All are domain-scoped by `domainId`; the methods are listed in §5.3.)
- **Paused domains.** `[CHANGED · security review ZR-ADM-H04]` For a domain whose `status` is `PAUSED` (§6) Settlement **MUST** reject at its receive every input method except a `CallL2` with no attached value, and **MUST** reject `ChunkedInputStart` and `ChunkedInputChunk`. A value-less `CallL2` stays admitted so that a contract's withdrawal call, and with it the exit path, is never closed by a status change. A rejected call is not an input (§4.6), and the standard embedded rollback returns any attached value. While `PAUSE_SUBMIT` is in force for a domain every input method is rejected the same way (§17).
- An input becomes part of the canonical stream when, and only when, the account-block carrying it is included in a confirmed momentum (§4.3).
- The executor **MUST NOT** process inputs from any source other than the canonical stream and **MUST NOT** treat any privately observed transaction as an input until it appears in a confirmed momentum.

### 4.2 Force inclusion is native

**Normative:**

- Force inclusion requires no additional mechanism. A user who submits any valid input to Settlement and has the account-block included in a confirmed momentum has force-included it.
- The executor **MUST** process that input in canonical order. A batch omitting a canonical input fails contiguity verification at Settlement (§4.6) and **MUST** be rejected.

> The Settlement contract *is* the force-inclusion mechanism. The only residual censorship surface is L1 censorship — preventing an account-block from entering a momentum at all — an L1 consensus concern outside this scope.

### 4.3 Confirmed-momentum requirement

**Normative:**

- The executor **MUST** consume inputs only from momenta at or below the node's confirmation frontier, so ordering cannot be altered by an L1 reorganization.
- The executor **MUST NOT** include in a batch any input whose containing momentum is not yet confirmed.

### 4.4 Canonical ordering

**Normative:** the canonical order of inputs **MUST** be:

1. **Momentum height ascending.**
2. **Within a momentum, the existing `MomentumContent` order committed by go-zenon** — the ascending lexicographic order of `AccountHeader.Bytes()`, where

   ```
   AccountHeader.Bytes() = Address (20B) || Height (8B big-endian) || Hash (32B)
   ```

- The executor **MUST** reproduce this exact order and **MUST NOT** apply any alternative (by account-block hash alone, fee, plasma, input type, or originator).

> This reflects go-zenon reality and is L1-verifiable with no new derivation: `common/types/account_header.go` defines `Bytes()` as `Address ‖ Height ‖ Hash`, and `chain/nom/momentum_content.go` sorts content by `bytes.Compare(a.Bytes(), b.Bytes())`. That ordering is already committed inside the momentum hash via `MomentumContent.Hash()`.

### 4.5 Global input index

**Normative:**

- Each input **MUST** be assigned a `globalInputIndex`: a `uint64`, zero-based, strictly monotonically increasing across the entire stream, never reset, assigned in canonical order.
- Assignment **MUST** be deterministic: any party reconstructing the canonical stream **MUST** compute identical values.
- `globalInputIndex` is bounded by `2^64 − 1`. Reaching that value is outside operational scope; an implementation **MUST** halt input admission (it **MUST NOT** wrap to `0`) if the next index would overflow, and the condition **MUST** be treated as a protocol-version migration trigger, never a reset.
- For generality across input sources (§6.1), a domain's ordered inputs form its **input sequence**, whose ordinal is the **input sequence number**; batch bounds and the per-domain cursor are named over it (`firstInputSeq`/`lastInputSeq`, §4.6, §13). Every input source is L1-anchored (§6.1), so the input sequence number **MUST** equal the `globalInputIndex` defined above.

> `globalInputIndex` is assigned over the global stream; per-domain filtering does not renumber. A domain's batch covers a contiguous slice of the global index (§4.6); indices belonging to other domains simply do not appear in this domain's batches, and contiguity is checked per domain against that domain's own cursor.

### 4.6 Batch contiguity and momentum splitting

**Normative:**

- A batch **MUST** be a contiguous slice of its domain's canonical input subsequence: the inputs for `domainId` with `globalInputIndex` values strictly increasing, beginning at the successor of that domain's previous batch's last index, with at most `MaxBatchInputs` (§19) inputs.
- A batch **MUST** contain at least one input.
- Batch boundaries **MAY** fall between two inputs originating in the same momentum. Momentum splitting across batches is permitted; there is no atomic-per-momentum requirement.
- Settlement **MUST** verify, per domain at acceptance, that `batch.firstInputSeq` is the successor of the domain's stored input-sequence cursor over that domain's inputs, with no gap, overlap, replay, non-canonical ordering, or count exceeding `MaxBatchInputs`. (For L1-sourced domains `firstInputSeq == firstGlobalInputIndex`; §4.5.)
- **Settlement assigns the input sequence on-chain, on acceptance.** An account-block sent to Settlement **MUST** be assigned the next global input index at its embedded receive, folded into its domain's input hash chain and recorded (§4.8), if and only if the addressed method **accepts** it: the envelope decodes to a valid `{domainId, payload}` for a registered domain (§4.1) **and** every check that method performs at receive passes. A send the method rejects — an undecodable envelope, an unregistered domain, or a failed semantic check such as an absent, expired, incomplete or already-consumed chunked-input record — is **not** an input: it consumes no index, produces no receipt, and is not folded into the input hash chain. The embedded receive fails and any attached value is refunded by the standard embedded rollback. The executor does not re-evaluate this predicate: it reads Settlement's assignment from L1 state (**Executor reads the assignment**, below), so the two numberings coincide by construction.
- **Receive height (normative).** Every height-dependent check or record Settlement makes at an embedded receive — chunked-input record start height and expiry (§8.2), the fee price in force (§9.3), a batch's `submittedAtHeight` (§13), the fallback clocks (§6.2), a withdrawal cap or window in force (§21.9) — **MUST** use the **receive height**: the height of the frontier momentum in the receive's VM context, which is the height of the receive block's `MomentumAcknowledged` (`context.GetFrontierMomentum()`, `vm/supervisor.go`). It is not the height of the momentum that later contains the receive block, which the receive cannot know. For a receive by an embedded contract, consensus fixes `MomentumAcknowledged` to the momentum that confirmed the send — the producer sets it from the send's confirmation height and every verifier rejects another value (`vm/supervisor.go`, `verifier/account_block.go`) — so the receive height is the height of the send's confirming momentum. The executor evaluates none of these checks itself; it reads their outcome from Settlement's assignment.
- Because acceptance governs assignment, every input the executor is asked to execute has already passed its method's receive-time checks. A runtime that observes an input whose on-chain precondition does not hold — a chunked-input finalize whose chunk account-blocks it cannot find — differs from the network rather than from the protocol, and **MUST** halt rather than commit any receipt status for it. An `input_kind` outside the §21.5 kinds is not such an input: its receipt is `UNSUPPORTED_OPERATION` (§11.2, §21.5). A payload whose hash or length does not match its record (§8.2), or a failure of a runtime's own pipeline over it (for WASM, validation and instrumentation, §C.8), is not such an input either: its receipt is `VALIDATION_FAILED`. Settlement **MUST** verify batch bounds against its own assignment: `firstInputSeq` **MUST** be the domain's earliest assigned-but-unconsumed index; `lastInputSeq` **MUST** be an index assigned to that domain and **MUST NOT** exceed the highest index Settlement has assigned; and the count of the domain's assigned indices in `[firstInputSeq, lastInputSeq]` **MUST NOT** exceed `MaxBatchInputs`.
- **Per-domain ordinal (normative).** Alongside its global index, every accepted input **MUST** receive the next per-domain ordinal (`0, 1, 2, …`), and its per-input record (§4.8) — `globalInputIndex`, `source_account_block_hash` and the chain value after the input — **MUST** be stored under `(domainId, ordinal)`, reachable with one key lookup, so the assignment names the send it accepted. A batch's inputs are then the ordinals `[consumedInputCount, consumedInputCount + n)` for some `n` in `[1, MaxBatchInputs]`: `firstInputSeq` **MUST** equal the `globalInputIndex` of ordinal `consumedInputCount`, and `lastInputSeq` that of ordinal `consumedInputCount + n − 1`. Settlement reads at most `MaxBatchInputs` records per batch, by key, without scanning the global index range, which other domains' inputs can make arbitrarily long.
- **Executor reads the assignment (normative).** For each confirmed momentum `C`, the executor **MUST** read each of its domains' received-input count from Settlement state at `C`, and for every ordinal the count adds, the `(domainId, ordinal)` entry, both proven against `C`'s state root. Those entries are the domain's inputs, in `globalInputIndex` order. A count changes only at a Settlement receive, so a momentum whose content holds no Settlement account-block adds no input and needs no read. The executor keeps, per domain, the next ordinal it expects; the ordinals a momentum adds **MUST** start there, and anything else is a consistency fault. A momentum that holds a Settlement account-block but carries no state root (below version 3) cannot be read and is a consistency fault. The executor takes each input's data from the send the entry names, found by hash in hash-checked momentum content (the momentum holding the send may precede `C` by any distance), and re-encodes the canonical input (§21.5). A named send it cannot find or decode, or one whose envelope names another domain, is a consistency fault and **MUST** halt the executor. Reading at `C` needs the node to retain state for `C`: an executor that lags its node, or re-syncs from genesis, needs a node that retains state that far back (an archive node for genesis).
- **Record lifecycle (normative).** A per-input record is kept until the batch that consumes its input is accepted: `SubmitBatch` deletes the records of the ordinals it consumes, at most `MaxBatchInputs` per call (§4.8, §13). Every node deletes identically, since Settlement storage feeds `ChangesHash` (§5.1). Storage therefore holds records only for inputs not yet in an accepted batch, and there is no deferred sweep.

> *Informative.* Assigning on acceptance rather than on decodability is what keeps chunked inputs safe to serve. Under the alternative, any account could submit a finalize naming another account's `payload_hash` and turn that account's finalize into a network-wide halt, because every executor would be obliged to produce a receipt for an input whose record it was never party to. Acceptance removes the class: a call Settlement rejects never reaches the executor at all.

> *Informative.* Embedded receives replay the committed send order — the per-contract sequencer is FIFO over `MomentumContent` order (`chain/account/sequencer.go`, consumed by `pillar/worker_contract_generator.go`) — so the receive-time assignment reproduces the §4.5 derivation exactly. This also closes the receive-lag race: a batch covering inputs whose receives have not yet been processed refers to indices Settlement has not assigned and is rejected; the executor resubmits once the receives land.

> **Contiguity is per-domain over the domain's subsequence, not over the raw global index.** When two domains (A and B) are both active, the global stream might carry inputs at indices: 5(A), 6(B), 7(A), 8(B), 9(A). Domain A's subsequence is `{5, 7, 9}`. A valid first batch for domain A covering indices 5 and 7 has `firstInputSeq = 5`, `lastInputSeq = 7` (equal to `firstGlobalInputIndex`/`lastGlobalInputIndex` for this L1-sourced domain) — the raw jump from 5 to 7 is correct and expected. Domain A's stored cursor advances to 7; the next batch must start at the domain A input whose `globalInputIndex` immediately follows 7 in domain A's subsequence (i.e., 9). Implementations **MUST NOT** check raw `globalInputIndex` contiguity; they **MUST** track each domain's last-consumed index independently and verify only that the incoming batch begins at the next index in that domain's own sequence.

> Momentum boundaries are irrelevant to contiguity. Allowing momentum splitting prevents a large momentum from forcing an oversized batch.

### 4.7 No executor sequencing authority

**Normative:** the executor **MUST NOT** reorder, skip, privately insert, or otherwise sequence inputs outside the canonical stream. There is no skip mechanism — omission produces a non-contiguous batch rejected on-chain.

---

### 4.8 Input hash chain

`[NEW · Q-1, IMP-06]`

**Normative:**

- Settlement **MUST** keep, per domain, a running `inputChainValue : bytes32`, initially the zero hash. On admitting an input with index `i` it **MUST** set
  `inputChainValue ← SHA3-256(inputChainValue || InputRecord_i)`, where

  ```
  InputRecord := canonical_input_encoding : Bytes (§21.5)
              || global_input_index : u64 || momentum_input_ordinal : u32
              || momentum_height : u64 || momentum_time : u64 || momentum_hash : bytes32
              || l1_sender : Address(20) || used_plasma : u64 || fee : u256
              || runtime_config_hash : bytes32
  ```

  `global_input_index` is the input's `globalInputIndex` (§4.5). `momentum_input_ordinal` is `0` for the domain's first input with this `momentum_height` and one more for each later one (§7); Settlement computes it at the receive from the `momentum_height` and ordinal of the domain's last admitted input, which it keeps per domain. `l1_sender` is the source account-block's sender (§7). `used_plasma` is the source account-block's `UsedPlasma` (`TotalPlasma`, consensus-committed through the momentum `ChangesHash`). Settlement builds the record at the receive from its own VM context: the receive's frontier momentum is, by the verifier's `MomentumAcknowledged` rule, the momentum that confirmed the send, and `sendBlock` carries the sender and plasma (E01-04 spike). `fee` is the layer-one fee the input paid at its receive (§9.3), `0` for an input that pays none; it is the send's attached ZNN, which Settlement accepted only because it equals the fee due, so the executor and the guest know it without reading Periphery state. `momentum_*` are those of the confirmed momentum containing the source account-block (§4.3). `runtime_config_hash` is `SHA3-256` of the canonical encoding (§21.13) of the domain's `runtimeConfig` at the receive that admits the input. An input **MUST** be executed under exactly that `runtimeConfig`: the worker and the guest take the config as supplied data and **MUST** refuse one whose hash differs. A reconfiguration (§6) therefore applies from the first input admitted after it, whatever batch that input lands in, and a validity proof commits to the config each input ran under.
- **Stored per-input state.** Settlement **MUST** store, per admitted input, one record keyed `(domainId, ordinal)` carrying `globalInputIndex : u64 ‖ source_account_block_hash : bytes32 ‖ inputChainValue_after : bytes32`, and per domain the current chain value `inputChainHead` and the `momentum_height` and `momentum_input_ordinal` of the last admitted input. It stores no deposit and no fee per input: deposit credits and the fee total are proof-bound through the chain and the public outputs (Part D §D.3). `SubmitBatch` deletes the records of the inputs it consumes on acceptance (§13); there is no deferred sweep. Record: `../research/proving/R9-input-chain-records.md`.
- The guest **MUST** recompute the chain over the batch's inputs from the value at `firstInputSeq − 1` and commit the result (Part D §D.3). Settlement **MUST** reject a batch whose committed chain value differs from its stored value at `lastInputSeq`.
- The guest **MUST** require the first record's `global_input_index` to equal `firstInputSeq`, the last record's to equal `lastInputSeq`, and the indices to rise strictly from record to record. The chain value before the batch is supplied data and is not in the public outputs. With the index in every record it need not be: a chain that ends at Settlement's value and starts at the record whose index is `firstInputSeq` covers the whole range, so no input of a batch can be left out of its proof, and no input's index can be changed.
- The guest **MUST** take each input's `input_index` and `momentum_input_ordinal` (§7) from its record. Within a batch it **MUST** also check the ordinal against the previous record: `0` when `momentum_height` rose, the previous ordinal plus one when it did not. A `momentum_height` below the previous record's **MUST** be rejected.

## 5. Settlement embedded contract

### 5.1 Activation

Mainnet activates Settlement with its own spork; the rules are those of the testnet activation.

> *Carried from phase-1 §5.1, reconciled.*

**Normative:**

- Settlement **MUST** be a Zenon embedded contract gated behind a dedicated **`OffchainExecutionSpork`**.
- `OffchainExecutionSpork` **MUST NOT** be activated before `StateRootSpork`: the executor reads Settlement's input assignment through state proofs (§4.6), which exist only for version-3 momenta.
- Settlement resolves only while `OffchainExecutionSpork`, `StateRootSpork` and `EmbeddedRefundSpork` are all enforced; at any other height its address resolves to no contract. This is a code rule. Without `EmbeddedRefundSpork` the Token contract's refund of a burn it refuses (§11.4) fails, and the refused burn stalls the Token contract's queue. Enforcing `DynamicPlasmaSpork` before `StateRootSpork` is an activation-order rule for governance, which no code enforces.
- Before activation, all Settlement methods **MUST** reject inputs; after activation they become live per this spec. Before activation the Settlement address resolves to no contract, so calls fail with `constants.ErrContractDoesntExist` — distinguishable from a method-level rejection.

> This uses the established extension pattern. A new embedded contract is registered by adding a base entry plus a spork-gated diff layer, exactly as the HTLC contract was added. In `vm/embedded/embedded.go`, `GetEmbeddedMethod` builds the active contract map by applying `applyXDiffs` layers gated by `context.IsXSporkEnforced()`. A new `applySettlementDiffs(...)` layer, gated by a new `IsOffchainExecutionSporkEnforced()` in `vm/vm_context/spork.go`, mirrors `applyHtlcDiffs` / `IsHtlcSporkEnforced`:
>
> ```go
> // vm/vm_context/spork.go — new accessor, mirroring IsHtlcSporkEnforced
> func (ctx *accountVmContext) IsOffchainExecutionSporkEnforced() bool {
>     active, err := ctx.cacheStore.IsSporkActive(types.OffchainExecutionSpork)
>     common.DealWithErr(err)
>     return active
> }
>
> // vm/embedded/embedded.go — new gate inside GetEmbeddedMethod
> if context.IsOffchainExecutionSporkEnforced() {
>     applySettlementDiffs(contractsMap)
> }
> ```
>
> The contract address is `z1qxemdeddedxsettlementxxxxxxxxxxqtmqrx9` (`types.SettlementContract`), added to `EmbeddedContracts` in `common/types/address.go` (via `parseEmbedded`, alongside `HtlcContract`). The spork id follows the placeholder-hash release flow in `common/types/spork.go` (precedents: `HtlcSpork`, `DynamicPlasmaSpork`, `StateRootSpork`): the symbol `types.OffchainExecutionSpork` carries the placeholder hash `…0005` and is registered in `ImplementedSporksMap`.

This is a **contract-activation spork** (like `HtlcSpork`), **not** a momentum-version bump (like `StateRootSpork`, which advances momentums to version 3 to carry a header `StateRoot`). Commitments anchor through the existing `ChangesHash` path, so the momentum header is unchanged: any value an embedded contract writes via `context.Storage()` is folded into `ChangesHash` (`block.ChangesHash = db.PatchHash(changes)` in `vm/supervisor.go`), committed into the momentum hash (`chain/nom/momentum.go`), signed by the producing pillar, and re-verified by every node. **No momentum or account-block format change; no hard fork beyond the spork.**

> *Informative.* The L2 root-sharing foundation is gated by its own independent spork: `chain/nom/momentum.go` defines `StateRootMomentumVersion = 3` with a `StateRoot` header field folded into `ComputeHash` from version 3; `verifier/momentum.go` enforces it (`verifyStateRoot`, `ErrMStateRootInvalid`, `ErrMStateRootMustBeZero`); `common/types/spork.go` carries `StateRootSpork` (placeholder hash, safe-by-default until governance activation); and `chain/state_tree.go` drives a `trie.NodeTree`. The Settlement spork (`OffchainExecutionSpork`) is independent of `StateRootSpork` and adds **no** momentum-version bump of its own; it anchors via `ChangesHash` as described above.

### 5.2 Core and Periphery

> *Carried from phase-1 §5.2, reconciled.*

**Normative:**

- **SettlementCore** is node-binary embedded logic, changeable only by a coordinated node release gated behind a spork or hard fork. The administrator (and any Periphery method) **MUST NOT** be able to alter Core logic through any on-chain method or storage write. There is **no on-chain upgrade proxy** and no bytecode replacement; "immutable core" means binary logic only a sanctioned release can change.
- **SettlementPeriphery** is administrator-controlled configuration in contract storage, modified through dedicated admin methods (the network administrator, §17) and bounded by Core's immutable hard bounds (§17).
- Periphery **MUST NOT** write Core state directly; Core reads Periphery values as inputs to its own enforcement and **MUST** reject any value outside its hard bounds (`ErrForbiddenParam`) rather than silently clamping it.

**Core responsibilities (node-binary):** batch acceptance — entitlement, contiguity, commitment size and proof verification (§13); the input hash chain (§4.8); the domain registry and lifecycle; the executor set and the fallback clocks (§6.2, §16); per-(domain, asset) custody and conservation (§12); withdrawal release on relay and its caps (§12.2, §21.9); the chunked-input state machine (§8.2); the built-in verifiers (§5.5); emergency pause (§17); hard bounds on all Periphery values.

> Maps onto existing patterns: time-windowed administration mirrors the `TimeChallenge` machinery used across the bridge and liquidity contracts (`vm/embedded/implementation/common.go`, `liquidity.go`); executor identity reads the pillar registry through `context.MomentumStore().GetActivePillars()` (precedent: `vm/embedded/implementation/accelerator.go`); per-epoch reward settlement mirrors `UpdateEmbeddedPillarMethod` / `checkAndPerformUpdateEpoch` and the `RewardDeposit` / `CollectReward` bookkeeping (`vm/embedded/implementation/common.go`).

**Periphery responsibilities (administrator-controlled storage), at three scopes:**

- **Network-wide:** the layer-one fee prices `znnPerByteOfPayload` and `znnPerByteOfState` (within hard bounds, §9.3), the fallback windows `T` and `T₂` (§6.2), and the verifier registry (§5.5).
- **Per domain:** the runtime-upgrade delay (at or above the §6 floor) and the approved `DAMode` set (§14).
- **Per (domain, asset):** `MaxBatchWithdrawal` and `MaxWindowWithdrawal` (within hard bounds, §21.9). For an embedded-owned asset the administrator configures them, and configuring them is what makes the asset custodyable for the domain; for a user-issued asset Settlement writes them at the first deposit (§12.1).

Periphery carries **no address fields**: administration and emergency pause are both exercised by the same single network administrator address (§17), which lives in the node binary, not in Settlement storage.

### 5.3 Method list

`[CHANGED phase-1 §5.3 · IMP-04, S1, S2, IMP-02, §5.5 activation]`

| Method | Who | Scope | Purpose |
|---|---|---|---|
| `RegisterDomain` | Admin | core | Register or reconfigure a domain (§6), including `runtimeConfig`, `genesisStateRoot` and the `verifyingKeyId` in `profileConfig`; `stfSpecHash` is derived, not passed |
| `SetDomainConfig`, `SetPeripheryConfig`, `SetAssetConfig`, `SetApprovedDAModes` | Admin | periphery | Time-challenged configuration (§17); `SetAssetConfig` accepts embedded-owned assets only (§12.1) |
| `SetPause` | Admin | core | Emergency pause, immediate and self-expiring (§17) |
| `RegisterVerifyingKey` | Admin | periphery | Create a write-once verifier entry (§5.5), time-challenged at `AdministratorDelay` |
| `RegisterExecutor` | Pillar producer address | core | Register or replace the pillar's executor address (§16.2) |
| `CallL2` | Anyone | contract runtime | A call with `payload ≤ max_call_payload` (§8.1) |
| `Deposit` | Anyone | contract runtime | Value to a target with no payload (§8.1) |
| `ChunkedInputStart`, `ChunkedInputChunk` | Anyone | core, not inputs | Stage a payload larger than one account-block (§8.2) |
| `ChunkedInputFinalize` | The starter | contract runtime | Deliver the assembled payload as a call; carries the per-byte fee (§8.2, §9.3) |
| `BuyStorage` | Anyone | contract runtime | Storage quota on `storageFees = SETTLEMENT_QUOTA` domains (§9.3) |
| `SubmitBatch` | Entitled executor, or anyone after `T₂` | core | Commitment plus proof; verified and final on acceptance (§13) |
| `RelayMessage` | Anyone | core | Relay one outbox message against an accepted batch's `outboxRoot`; an `L1_WITHDRAWAL` is paid and an `L1_BURN` burned by the same call (§11.4, §12.2) |
| `Update`, `CollectReward` | Anyone | core | Fee settlement per epoch and collection (§16.4) |

`DeployContractStart`, `DeployContractChunk`, `DeployContractFinalize`, `UpgradeContract` and `TransferContractOwnership` do not exist; the WASM runtime carries deploy, upgrade and ownership transfer behind its reserved target (Part C §C.8). `ReleaseWithdrawals` does not exist: acceptance is finality, so there is nothing to wait for between relay and release (§12.2). `InitiateEscapeHatch` does not exist: a stalled domain is advanced by the permissionless fallback (§6.2), and no administrator action moves custody (§1, §17). Settlement **MUST NOT** branch on `runtimeKind` when accepting any contract-runtime input.

### 5.4 Storage responsibilities

`[CHANGED phase-1 §5.4 · IMP-04, R9, S1, S2]`

**Normative:** Settlement **MUST** maintain at least, all keyed by `domainId` where domain-scoped:

- The domain registry: `DomainRecord` per `domainId` (§6), including `backlogSinceHeight` (§6.2).
- The batch commitment chain per domain: one entry per `(domainId, batchId)` carrying `protocolVersion` and the commitment's remaining fields, with the submitting pillar's name in place of the wire commitment's `executorId` — empty for a permissionless-fallback batch (§13). A stored batch is final; the entry has no state field and no finalization height.
- The per-domain cursor: `consumedInputCount` (how many of the domain's inputs accepted batches have consumed) and `nextBatchId` (the `batchId` the next accepted batch must carry). A domain with no accepted batch has `nextBatchId = 0`; no index value is reserved as a sentinel (§4.6, §13).
- The input assignment (§4.6, §4.8): the global received-input counter; per domain, the received-input count, `inputChainHead` and the last admitted input's `momentum_height` and `momentum_input_ordinal`; and one record per not-yet-consumed input, keyed `(domainId, ordinal)`, carrying `globalInputIndex`, `source_account_block_hash` and `inputChainValue_after`. No deposit and no fee is stored per input.
- Per-(domain, asset) `totalDeposited` and `totalReleased` (§12.3), the `AssetConfig` (§12.1) and the withdrawal-window record (§21.9).
- Pending chunked-input records keyed by `(domainId, caller, payload_hash)`, each a fixed-size header; one chunk-hash entry per received chunk, keyed by `(domainId, caller, payload_hash, startHeight, chunk_index)`; and the FIFO start queue of `(record key, startHeight)` entries that drives the expiry sweep (§8.2).
- The processed-outbox set for replay protection (§11.4).
- The network executor set: one record per registered pillar — pillar name, executor address, registration height, status and the epoch of its timed-out mark, if any (§6.2, §16).
- Layer-one fee accounting (§16.4): per-(epoch, pillar) pending amounts; the queue of epochs that hold pending amounts, oldest first; the network-wide counters `totalFeesCollected`, `totalFeesBurned`, `totalFeesCredited` and `totalRewardsCollected`; and a `RewardDeposit` per reward address.
- The verifier registry: write-once `VerifierEntry` records keyed by `verifyingKeyId`, each naming a built-in verifier and a program key (§5.5).
- Pause state: the `PAUSE_SUBMIT` and `PAUSE_RELAY` flags, globally and per `domainId`, each with the height at which it was set and the height at which it last lapsed (§17).
- Pending time challenges, keyed by method and scope, each with its start height and parameter hash (§17).
- Periphery configuration, carrying no address fields (§17): one network-wide record (`znnPerByteOfPayload`, `znnPerByteOfState`, `T`, `T₂`); one record per domain (`runtimeUpgradeDelay`); the `AssetConfig` per (domain, asset); and one approved-`DAMode` set per domain, under its own key prefix (§14).
- **(reserved, gated)** The per-(domain, asset) `AssetRegistry`: `custodyMode` (`ESCROW`/`MINTED`) and, for `MINTED`, the `(foreignChainId, foreignAssetRef, decimalsPolicy)` binding and the counters `provenForeignLocks`, `mintedSupply`, `burnedSupply`, `authorizedForeignRelease` (§12.3). Absent, and every asset `ESCROW`, until the bridge framework activates.
- **(reserved, gated)** Per-`outboxId` `MessageState` for outbox messages carrying a timeout/ack policy (§11.4); fire-and-forget messages need only `processedOutbox` membership.

### 5.5 Verifier registry and dispatch

`[CHANGED phase-1 §5.5 · activated; R1, R4, R8]`

> *Carried from phase-1 §5.5, reconciled: the registry is active, a registry entry holds the program key, and the wrapping key belongs to the built-in verifier.*

Zenon L1 runs no user-deployed code: every contract is embedded Go logic in the node binary. A proof verifier therefore cannot be deployed on-chain the way an EVM verifier contract is; every verifier Settlement can call is compiled into the node.

**Normative:**

- **Built-in verifiers.** Core **MUST** carry a fixed table of verifier implementations, each identified by `verifierId : u16` and typed by `verifierKind` (§21.11): `VALIDITY`, `FOREIGN_CONSENSUS` or `FOREIGN_COMMITTEE`. Adding or changing a verifier is a node release activated by spork. No on-chain method installs verifier code. `VALIDITY` has one activated verifier per supported proof wrap and zkVM circuit version (Part D §D.4); the foreign kinds stay reserved until the bridge framework activates.
- **What a verifier embeds.** A `VALIDITY` verifier **MUST** carry, in the node binary, the wrapping-circuit verifying key and the recursion `vk_root` of its zkVM circuit version: they are the same for every program proved at that version and change only with a node release. A registry entry therefore holds only what differs per domain, the program key.
- **Registry entries.** The Periphery registry holds write-once entries keyed by `verifyingKeyId : u32`, assigned sequentially from `0`:

  ```
  VerifierEntry := verifierId : u16 ; verifyingKey : Bytes (≤ MaxVerifyingKeySize) ; verifyingKeyHash : bytes32
  ```

  `verifyingKeyHash` **MUST** be `SHA3-256(verifyingKey)`. For a `VALIDITY` verifier `verifyingKey` is the 32-byte program verifying-key hash of the domain's guest (`vkey_hash`, Part D §D.4). `RegisterVerifyingKey` (admin, §17) creates an entry, time-challenged at `AdministratorDelay`; Core **MUST** reject it when `verifierId` names no activated verifier or the verifier's own key check rejects `verifyingKey`. An entry **MUST NOT** be overwritten or deleted.

  For a `VALIDITY` verifier whose parameters come from a circuit-specific trusted setup (the Groth16 wrap), the built-in verifier **MUST** carry the ceremony transcript hash of the setup its wrapping key rests on, published with the node release that activates that `verifierId`, so the trust assumption behind every accepted proof is auditable from the chain. A universal-setup verifier (the PLONK backup) carries the hash of its reference string's transcript the same way.
- **Binding and rotation.** A domain names its entries in `profileConfig` (§6.3, §6.4); every `*VerifierRef` and `verifyingKeyId` there is a `verifyingKeyId`, and the entry's `verifierKind` **MUST** match the profile arm naming it. Pointing a domain at a different entry changes `profileConfig`, so it is a `stfSpecHash` change under the domain's runtime-upgrade delay (§6, Part D §D.5). A key is rotated by registering a new entry and repointing, never by editing one.
- **Dispatch.** Core invokes a verifier as `Verify(verifierId, verifyingKey, publicInputs, proof) → accept | reject`. Every built-in verifier **MUST** be pure and deterministic, **MUST** declare a maximum `proof` size and a fixed plasma cost charged to the calling account-block, and **MUST** reject rather than error on malformed input. `publicInputs` is fixed per kind:
  - `VALIDITY`: the `PublicOutputs` encoding of Part D §D.3, which Settlement rebuilds from the commitment and its own state (§13).
  - `FOREIGN_CONSENSUS` and `FOREIGN_COMMITTEE`: the relayed foreign fact's canonical encoding, fixed per chain by `chainBinding.chainVerifierId` (§6.6).

  The format of `proof` is fixed by each verifier's own specification (Part D §D.4 for `VALIDITY`), not here.

---

## 6. Domain model

`[CHANGED phase-1 §6 · IMP-03, IMP-05, IMP-07, S2]`

```
DomainRecord {
    domainId          // u32, assigned at RegisterDomain
    domainClass       // EXECUTION | BRIDGE | MESSAGING (§6.5)
    runtimeKind       // WASM | EVM (§21.11)
    stfSpecHash       // pins the STF implementation and version, and folds every semantics-defining field below
    genesisStateRoot  // bytes32; the first batch's preStateRoot (IMP-05)
    runtimeConfig     // RuntimeConfig (§21.13): the runtime's envelope bounds and storageFees (IMP-03, IMP-07)
    inputSource       // L1_NATIVE | L1_RELAYED (§6.1; S4 keeps it)
    execProfile       // ZK_VALIDITY on mainnet; ATTESTATION on test networks only (§6.3)
    foreignProfile    // NONE | COMMITTEE | LIGHT_CLIENT | ZK_CONSENSUS (§6.4)
    profileConfig     // tagged union: the profiles' parameters, including the verifying key (§6.3, §6.4)
    chainBinding      // ChainBinding | null (§6.6)
    proposerPolicy    // ROUND_ROBIN; SINGLE for a size-1 set (§6.2)
    finalityModel     // PROOF_VERIFIED; derived from execProfile (§6.3)
    status            // ACTIVE | PAUSED; PAUSED admits value-less CallL2 only (§4.1)
    backlogSinceHeight // u64; the open-fallback clock (§6.2)
}
```

**Normative:**

- `stfSpecHash` is **derived by Settlement**, not supplied: `stfSpecHash = SHA3-256(runtimeKind:u8 ‖ genesisStateRoot:bytes32 ‖ len:u32 ‖ runtimeConfig ‖ domainClass:u8 ‖ inputSource:u8 ‖ execProfile:u8 ‖ foreignProfile:u8 ‖ len:u32 ‖ profileConfig ‖ len:u32 ‖ chainBinding)`, each `len` the big-endian byte length of the field that follows it. `profileConfig` names the program `verifyingKeyId`. `chainBinding` is hashed whole and is empty for every domain this specification activates; the bridge framework decides which part of it stays outside the hash when it activates (§18). It is not a `RegisterDomain` argument. A change to any folded field changes it and is a runtime-semantics change under the domain's runtime-upgrade delay (below); repointing `profileConfig.verifyingKeyId` is the runtime upgrade (Part D §D.5). The STF implementation itself is pinned by the program key the record names, not by an administrator-typed hash. Executors and the gateway read the derived value from the record (snapshot tags, `zeno_chainInfo`). Record: `../research/proving/R8-verifying-key-versioning.md`.
- `RegisterDomain` **MUST** decode `runtimeConfig` (§21.13) and reject values outside the Core bounds of §19.1; it **MUST NOT** judge what the runtime can execute within them.
- Settlement **MUST NOT** derive or validate `genesisStateRoot`; it only compares the first batch's `preStateRoot` against it (§13). The executor **MUST** validate it: a worker whose plugin derives a different genesis root **MUST** refuse the domain.
- The mainnet profile clamp: Core **MUST** reject `execProfile ≠ ZK_VALIDITY` on mainnet. `ATTESTATION` **MAY** be registered on test networks only. `domainClass`, `foreignProfile`, `chainBinding` stay clamped to `EXECUTION` / `NONE` / `null` until the bridge framework activates by spork.
- Domain ids, reconfiguration rules, the initial delay and `status` are carried below. There is no withdrawal delay: the per-domain Periphery record holds `runtimeUpgradeDelay` only.
- Adopting a runtime: a new runtime is a new executor plugin (or STF crate runtime) plus a `RegisterDomain`; `znnd` carries no runtime handler. Every executor runs every registered domain from the activation height after the grace period of §16.

#### Carried text (phase-1 §6)

> *Carried from phase-1 §6, reconciled: the record above replaces Phase 1's; the Phase 1 profile clamp, the withdrawal delay and the escape hatch are gone.*

Settlement anchors **domains**; a domain is the unit of runtime + STF + input source + execution profile + foreign-fact profile + proposer policy + state-root lineage + optional foreign-chain binding. Domains do not own executors: one network executor set, bound to pillars, serves every domain (§6.2, §16).

A domain carries a `domainClass` — `EXECUTION` (general computation), `BRIDGE` (moves value to/from a foreign chain, with custody), or `MESSAGING` (moves cross-chain data only, no custody). `EXECUTION` is the only class activated; `BRIDGE`/`MESSAGING` are reserved (§6.5).

```
ChainBinding {                 // present only for BRIDGE / MESSAGING domains (§6.6)
    foreignChainId    // canonical foreign-chain identifier
    chainVerifierId   // pins the ChainVerifier implementation (foreign-fact verification, §6.6)
    genesisAnchor     // light-client checkpoint: header / sync-committee root / bank hash
    releaseAdapterRef // foreign-side ReleaseAdapter identifier (addr / script / graph id, §6.6)
    finalityParams    // per-chain confirmation depth / finality predicate (pre-mainnet, §6.4)
}
```

The numeric encoding of every enumerated field of the record — and of executor status and pause scope — is normative in §21.11. `profileConfig` and `chainBinding` are carried as byte strings. The `ZK_VALIDITY` arm of `profileConfig` is fixed in §6.3; the inner encodings of the reserved arms and of `chainBinding` are an open implementation item (§22).

**Normative:**

- A new domain's approved `DAMode` set (§14) **MUST** start as `{0}`, so a domain that can admit a deposit can also accept a batch.
- `RegisterDomain` is **admin-only** (the network administrator, §17). `domainClass`, `runtimeKind`, `genesisStateRoot`, `inputSource`, `execProfile`, `foreignProfile`, `chainBinding`, `proposerPolicy` and `finalityModel` are fixed at registration.
- **Domain ids and reconfiguration.** `domainId` values are assigned sequentially from `1`; `0` names no domain. The caller passes `domainId`: a value equal to the next unassigned id registers a new domain, a lower value reconfigures that registered domain, and a higher value **MUST** be rejected. A reconfiguration **MUST** reject any change to a field fixed at registration, and one identical to the stored record changes nothing and **MUST** likewise be rejected, so an exact repeat fails rather than silently succeeding. A reconfiguration may change only: `runtimeConfig` and `profileConfig`, each a runtime-semantics change that changes the derived `stfSpecHash` and is time-challenged at the domain's runtime-upgrade delay (below, §18, Part D §D.5); and `status`, which takes effect at once on every reconfiguration that is not rejected. `status` is outside the runtime-semantics challenge: the challenge's parameter hash covers the domain, the derived `stfSpecHash` and the delays, never `status`. A call that changes `status` and `runtimeConfig` together applies the status at once and starts or advances the challenge, and a later call that repeats the same runtime change with another `status` still completes it. The initial `runtimeUpgradeDelay` is accepted at registration only and changed afterwards through `SetDomainConfig`: a reconfiguration whose delay differs from the stored one **MUST** be rejected.
- **Initial delay.** At registration Core **MUST** validate the initial `runtimeUpgradeDelay` against the floor below. Registration needs no time challenge: a new domain has no depositors to protect.
- **No `minExecutors`.** `[REMOVED phase-1 §6 · S3]` The record has no minimum executor count. Acceptance never depends on the size of the executor set: a proof is valid whoever submits it, and the permissionless fallback keeps the domain live (§6.2).
- **Domain `status`.** A `PAUSED` domain admits only value-less `CallL2` inputs (§4.1): no deposit, chunked input or storage purchase enters it, while calls, and so withdrawals, still do. It is otherwise unaffected: inputs it has accepted are still batched and its outbox messages still relayed, under the two pause scopes of §17 like any domain. `status` is an administrator lifecycle setting, set through `RegisterDomain`; it is not an emergency pause scope.
- All conservation, commitment, deposit, and withdrawal accounting **MUST** be keyed by `domainId` (and, for asset accounting, by `(domainId, asset)`). This per-domain keying is what gives **domain isolation**: a faulty domain can never pay out beyond its own deposits, and a batch for one domain can never reach another domain's custody.
- Routing: inputs reach a domain as a `{domainId, payload}` envelope sent to Settlement — never via an off-chain channel, so DA stays inherited. Value-bearing operations (deposits, withdrawals) always route through Settlement because escrow lives there. The executor filters the confirmed momentum stream by `domainId`, once per domain it serves — which is every registered domain (§6.2).

**What Settlement governs (domain lifecycle):** `RegisterDomain`; the network executor set (§16); runtime upgrades under a mandatory delay, which gives users an exit window; and domain `status`. There is no escape hatch: a domain whose executors stall is advanced by any party through the permissionless fallback (§6.2), and no administrator action moves custody (§1).

**Reconfiguring `runtimeConfig` (normative).** A reconfiguration **MAY** raise or lower any `runtimeConfig` field within the Core bounds (§19.1), with one exception: `max_state_value_size` **MUST NOT** be lowered while the domain is registered, because values written under the old bound stay in state and every decoder bounds a witnessed value by the current one (§14). Each input is executed under the `runtimeConfig` in force when it was admitted (§4.8), so a change applies from the first input admitted after it and no executor has to stop.

**Runtime-upgrade delay (normative).** `[CHANGED phase-1 §6 · S1; security review ZR-SPEC-16]` Every runtime-semantics change — a `RegisterDomain` reconfiguration that changes `runtimeConfig` or `profileConfig`, and with it the derived `stfSpecHash` — **MUST** be time-challenged at the domain's `runtimeUpgradeDelay`. The delay is the users' exit window: a withdrawal is paid as soon as the batch carrying it is accepted and relayed (S1), so a user who rejects an announced upgrade exits inside it. For an embedded-owned asset the withdrawal window (§21.9) bounds that: value held from before a window leaves at no more than `MaxWindowWithdrawal` per `WithdrawalWindow`, so the delay lets a domain's whole custody of the asset exit only when `MaxWindowWithdrawal × floor(runtimeUpgradeDelay / WithdrawalWindow)` covers it. The three values are set together (§19.3).

- **Floor.** Core **MUST** enforce `runtimeUpgradeDelay ≥ MinRuntimeUpgradeDelay` as a hard bound the administrator cannot configure below. `MinRuntimeUpgradeDelay = 2 × MomentumsPerEpoch`, the value of `MinAdministratorDelay`: it exceeds `T₂` plus a proving time many times over, so a user can exit even when only the permissionless fallback serves the domain.
- **The announced window never shrinks.** A pending runtime-semantics change matures at its start height plus the `runtimeUpgradeDelay` in force at its start. A `SetDomainConfig` that lowers `runtimeUpgradeDelay` takes effect only after the delay in force when it was initiated, not after `SoftDelay`; one that raises it takes effect after `SoftDelay`. Core **MUST** reject a `SetDomainConfig` initiated while a runtime-semantics change is pending for the domain, and a runtime-semantics change initiated while a `SetDomainConfig` is pending for it.

**What lives inside the domain's STF (not Settlement):** the meaning of a call, the contract registry, per-contract code, version and owner, and the state layout — all defined by the runtime. "The executor ran the wrong code or version" is therefore a batch for which no valid proof exists, not a special Settlement failure mode.

> **Open to other runtimes.** A new runtime is a runtime in the STF crate, a guest, a program-key registration and a `RegisterDomain`; `znnd` carries no runtime handler (DT-5, DT-6). Adopting a domain is a network decision, so every executor runs it from the activation height, after the grace period of §16. Cross-domain interaction, when it exists, is asynchronous: outbox, acceptance, relay into the other domain's inbox.

### 6.1 Input-source descriptor

Kept under S4.

> *Carried from phase-1 §6.1, reconciled.*

**Normative:** every domain **MUST** declare `inputSource` ∈ `{ L1_NATIVE, L1_RELAYED }`. The value is binding on how the executor and any verifier establish the canonical input stream, and on the data-availability and censorship guarantees the domain offers; it **MUST** be surfaced to users and integrators as part of the domain's trust profile.

| `inputSource` | Inputs originate as | Canonical order | Data availability | Censorship-resistance |
|---|---|---|---|---|
| `L1_NATIVE` | Settlement account-blocks (§4.1) | L1 momentum order (§4.4) | Inherited from L1 | Native force-inclusion (§4.2) |
| `L1_RELAYED` | External data submitted to Settlement as account-blocks | L1 momentum order of the relaying account-blocks | Inherited from L1 | Permissionless relay + force-inclusion |

- For `L1_NATIVE` and `L1_RELAYED`, the canonical order **MUST** be the L1 order of the originating account-blocks (§4.4); the executor **MUST NOT** apply any other order. For `L1_RELAYED`, the domain STF **MUST** establish input validity and canonicity (e.g. external-chain linkage, proof-of-work, confirmation depth) and **MUST** reject any relayed datum that does not extend the domain's canonical view; relaying **MUST** be permissionless.
- For both kinds the executor **MUST NOT** reorder, skip, or privately insert inputs (§4.7). Every input is an L1 account-block, so completeness is enforced by the same per-domain input-sequence contiguity as force-inclusion (§4.6).

**Normative:** only `L1_NATIVE` **MAY** be activated. `L1_RELAYED` is reserved; Core **MUST** reject a `RegisterDomain` selecting it until the bridge framework activates by spork (§6).

Every input of every domain is therefore an L1 account-block, and canonical order, data availability and completeness are L1's in every profile. A foreign source whose raw data is too large to relay reaches a domain through a compact foreign-fact proof — a `ZK_CONSENSUS` proof or a `COMMITTEE` signature (§6.4) — relayed as an `L1_RELAYED` account-block. No input source lets the executor select inputs off-chain.

> *Informative.* `L1_RELAYED` makes an external domain a strict special case of an internal one: inputs are ordinary L1 account-blocks, so they receive a `globalInputIndex`, inherit L1 DA, and are ordered and committed by the §4/§13 machinery. The only new logic is inside the STF (e.g. SPV header validation). External bridges are light-client-shaped (headers + inclusion proofs, not whole chains), so the L1 data cost is small.

### 6.2 Executor set and proposer policy

`[CHANGED phase-1 §6.2 · IMP-02, S2, S3]`

**Normative:**

- One network executor set serves every domain (§16).
- `proposerPolicy = ROUND_ROBIN` (ordinal `3`, §21.11). For domain `d` at fee epoch `E = height / FeeEpochMomentums` (§19.1): `eligible` is the ACTIVE members not marked timed-out, ordered by storage key ascending. When every ACTIVE member is marked, `eligible` is all ACTIVE members in the same order. `primary(d, E) = eligible[(E + d) mod len(eligible)]`. With no ACTIVE member the domain has no primary. `E` is taken from the current height, not from the batch's inputs.
- **Open fallback.** `backlogSinceHeight` is set to the receive height when an input is admitted to an empty backlog, reset to the acceptance height by `SubmitBatch` when inputs remain, and cleared when none remain. When `height ≥ backlogSinceHeight + T`, any ACTIVE member **MAY** submit. On accepting a fallback batch Core **MUST** mark the primary entitled at that height as timed-out, recording the epoch `M` of that height, but only when that primary has held the role for `T`: `height − max(backlogSinceHeight, epochStart(height), rotationChangedHeight) ≥ T`. `rotationChangedHeight` is one network-wide height, set whenever the eligible set changes by a Settlement write: a member is created, a mark is set, or a mark still in effect is cleared. Replacing a member's executor address and clearing a lapsed mark leave it unchanged. The fallback batch itself is accepted either way. Without the tenure condition a member could hold a backlog open across an epoch boundary and mark a successor that never had a turn. A pillar revocation changes the eligible set without a Settlement write and is not covered; it costs the revoker its pillar. A member is marked while `E ≤ M + 1`: the mark lapses at the start of epoch `M + 2`, after one full epoch out of the rotation, and no write is needed for it to lapse. A batch that member submits before then clears the mark at once. A member that is still not serving is marked again at the cost of one `T` on one domain.
- **Permissionless fallback.** When `height ≥ backlogSinceHeight + T₂`, `T₂ > T`, any address **MAY** submit a batch whose proof verifies. Fee attribution then goes to no pillar; the batch's layer-one fees are burned in full. On an `ATTESTATION` domain (§6.3) there is no proof to verify, so Core **MUST** reject a caller that is not an ACTIVE member at every height.
- `SINGLE` **MAY** be used only while the set has one member.
- **Clocks under pause.** `[NEW · security review ZR-SPEC-14]` While `PAUSE_SUBMIT` is in force for the domain no input is admitted (§17), so the backlog cannot grow, and the fallback clocks do not run: when the pause ends Core **MUST** set `backlogSinceHeight` to that height if inputs remain. A pause therefore never hands a paused primary's batches to the fallbacks.
- `T`, `T₂` in momentum heights, Periphery values within Core bounds (§19.3): **`T = 180`** (≈ 30 min at 10 s momentums) and **`T₂ = 540`** (3 `T`). Sizing: an honest primary's worst case is a one-input batch at `max_input_gas` — ≈ 12 M sp1_gas under the proving-weighted table (§C.4), ≈ 9.5 min of core proving plus ≈ 12 min of Groth16 wrap on the reference tier `R2` (§16.5) ≈ 22 min, inside `T` with margin for queueing behind another domain's proof. `T₂ − T = 2T` gives a fallback member time to run and prove the same batch before anyone may. Core bounds: `T ≥ 60`, `T₂ ≥ 2T`. Re-measured when the real guest exists (E03-04 follow-up) and when the tier changes.

### 6.3 Execution-profile ladder

`[CHANGED phase-1 §6.3 · DT-5, S1, R8]`

> *Carried from phase-1 §6.3, reconciled: `ZK_VALIDITY` is the activated profile.*

`execProfile` determines what `SubmitBatch` verifies, the `finalityModel`, and the contents of `proofData` (§13).

```
profileConfig (execProfile arm) :=
  ZK_VALIDITY  { verifyingKeyId : u32 }      // a §5.5 registry entry of kind VALIDITY: the domain's program key
  ATTESTATION  { }                           // test networks only
```

The `ZK_VALIDITY` arm is the registry id alone, a big-endian `u32`. The entry already names its verifier (§5.5) and the public-output layout is fixed by `public_outputs_version` (Part D §D.3), so the Phase 1 sketch's `validityVerifierRef` and `publicInputSchema` carried nothing further.

| `execProfile` | `SubmitBatch` verifies | `proofData` carries | `finalityModel` | Correctness rests on |
|---|---|---|---|---|
| `ZK_VALIDITY` | entitlement, contiguity, size, root chaining, the public outputs and the validity proof against `verifyingKeyId` (§13) | the proof, in the verifier's format (Part D §D.4) | `PROOF_VERIFIED`: final on acceptance | the proof |
| `ATTESTATION` (test networks only) | the same, without the proof | nothing: the zero-length encoding | final on acceptance, on the submitter's word. Registration is open to every pillar (§16.2), so every registered pillar is trusted for the state it submits and for the `feeTotal` it claims (§16.4) | nothing beyond conservation (§12.3) |

**Normative:**

- A single batch transition **MUST** satisfy `postStateRoot = F(preStateRoot, input_data, code_hash)` in every profile; the profile changes only who checks it, never the function. A validity proof **MUST** cover the identical canonical applier (§10.3), including the deposit-settlement step (§12.2) and the custody ledger (§12.1a).
- Under `ZK_VALIDITY`, Settlement **MUST** verify the validity proof before it accepts a batch and **MUST** reject a batch whose proof does not verify against the program key the domain names.
- **`ATTESTATION`.** Core **MUST** reject it on mainnet (§6). On a test network its commitments carry the zero-length `proofData`, Core **MUST** reject a non-empty one, no proof is verified, and every other rule of this document applies unchanged — acceptance is finality there too. The Phase 1 withdrawal delay and submitted/finalized split are not part of this specification; an attested test network therefore offers conservation (§12.3) and nothing more, which is the reason it is never mainnet. Its `finalityModel` keeps the encoded value `0` (§21.11).
- `OPTIMISTIC` (`1`) is a reserved ordinal: it names no profile, and Core **MUST** reject it (§21.11).

### 6.4–6.6 Foreign-fact profiles, domain classes, bridge abstractions (reserved)

> *Carried from phase-1 §6.4–§6.6, reconciled. Reserved, not activated: every rule here binds only once the bridge framework activates by spork.*

#### 6.4 Foreign-fact profile ladder (secures external-chain truth)

For `BRIDGE` and `MESSAGING` domains, `foreignProfile` determines how the `ChainVerifier` (§6.6) establishes that a foreign event happened and is final. This ladder is **orthogonal** to §6.3: it secures the *truth of a foreign fact consumed as input*, not the *correctness of the batch's computation*.

```
profileConfig (foreignProfile arm) :=
  NONE         { }                                   // non-bridge EXECUTION domains
  COMMITTEE    { attesterSet, threshold }            // relayer/oracle quorum
  LIGHT_CLIENT { clientKind, finalityRule }          // PoW | sync-committee | tower-bft | … (per chain)
  ZK_CONSENSUS { consensusVerifierRef, verifyingKeyId }
```

| `foreignProfile` | Foreign truth established by | Tolerable adversary |
|---|---|---|
| `COMMITTEE` | a quorum of foreign attesters signs the event; Core or the STF checks the threshold signature | `< threshold` colluding attesters |
| `LIGHT_CLIENT` | foreign consensus + inclusion verified from relayed headers/proofs inside the STF | `< foreign safety threshold` |
| `ZK_CONSENSUS` | a succinct proof of foreign consensus + inclusion | `< foreign safety threshold` + proof soundness |

**Normative:**
- `foreignProfile = NONE` iff `domainClass = EXECUTION`.
- Under `LIGHT_CLIENT` and `ZK_CONSENSUS`, the `ChainVerifier` **MUST** reject any relayed datum that does not extend the verified light-client view; a dishonest relayer **MUST** be unable to advance the foreign view to a state the foreign chain did not reach (Rail 2).
- `finalityRule` and `chainBinding.finalityParams` are pre-mainnet per chain and **MUST** be chosen so that no Zenon-side release is ever accepted over a re-organizable foreign event.
- Only `NONE` **MAY** be activated; `COMMITTEE`/`LIGHT_CLIENT`/`ZK_CONSENSUS` are reserved.

> The two ladders compose. A Bitcoin bridge is naturally `(execProfile = ZK_VALIDITY, foreignProfile = LIGHT_CLIENT)`: the BTC lock is SPV-verified inside the proven STF. An Ethereum bridge is `(ZK_VALIDITY, LIGHT_CLIENT)`; a high-assurance target is `(ZK_VALIDITY, ZK_CONSENSUS)`. Settlement mandates no pairing; §6.5 constrains only the legal combinations.

#### 6.5 Domain classes, legal combinations, and custody modes

`domainClass` classifies a domain (informative, but load-bearing for the rules below): `EXECUTION` runs general computation; `BRIDGE` moves value across a foreign-chain boundary with custody; `MESSAGING` moves cross-chain data only, with no custody. Each `(domain, asset)` also carries a **custody mode** — `ESCROW` (a real ZTS held 1:1 in Settlement custody, §12.1) or `MINTED` (a representation asset backed by attested foreign locks, §12.3).

**Normative:** Core **MUST** reject a `RegisterDomain` violating any of:
1. `chainBinding = null` ⟺ `domainClass = EXECUTION` ⟺ `foreignProfile = NONE`.
2. `MESSAGING` domains **MUST** define no `custodyMode` for any asset and **MUST NOT** emit `kind=1` withdrawal authorizations (§11.4); they emit only `kind=0` cross-domain/cross-chain messages.
3. `custodyMode = MINTED` **MUST** satisfy the §12.3 floor (`execProfile = ZK_VALIDITY` and a `MaxBatchMint` cap) and **MUST** reconcile through `MintFlowSummary` (§12.4), which requires the later `protocol_version` that adds it to the commitment (§13). A Core-verifiable `foreignProfile` (`COMMITTEE`, `ZK_CONSENSUS`) strengthens the mint side but does not replace the floor: burns and per-account balances are still enforced only by the validity proof.
4. `execProfile = ZK_VALIDITY` requires a `VALIDITY` registry entry (§5.5). Core **MUST** reject a domain whose `verifyingKeyId` names no entry of that kind.

**Migration** along the foreign-fact ladder is a runtime-semantics change under the domain's runtime-upgrade delay (§6) and a **strict strengthening**; it changes no custody accounting. A migration **MUST NOT** alter any accepted root, receipt, or conservation counter, and the replacement's first batch `preStateRoot` **MUST** equal the last accepted `postStateRoot`.

#### 6.6 Bridge abstractions and the peg-out authorization

A `BRIDGE`/`MESSAGING` domain is still an ordinary domain served by an ordinary runtime (Part B); the bridge-specific logic lives entirely inside its STF and in two per-chain seams. Settlement is unaware which class a domain is — it anchors batches and enforces custody/conservation identically (Rail-independent, §3).

- **`ChainVerifier` (read seam, foreign → Zenon).** The per-chain foreign-fact verifier that implements `foreignProfile` inside the STF: verifies foreign headers/finality and event inclusion. Pure and deterministic (no live foreign reads inside the STF — `../phase-1/EXECUTOR.md` §10). Its Phase 1 shape is `../phase-1/EXECUTOR.md` §7.
- **`SourceAdapter` (relay seam).** The per-chain reader the relay role uses to post foreign data (headers + inclusion proofs) to Settlement as `L1_RELAYED` account-blocks. Permissionless and trustless — the STF re-validates everything (§6.1, §4.2). Its Phase 1 shape is `../phase-1/EXECUTOR.md` §7 (`Source`).
- **`BridgeLedger` (shared STF library).** The chain-neutral state machine (mint/burn/pool/conservation/peg-out/replay/fraud) a bridge domain's `Apply` delegates to; only the injected `ChainVerifier` and the asset differ between chains. A library, not a second Settlement.
- **`ReleaseAdapter` (write seam, on the foreign chain).** Consumes an accepted Zenon peg-out authorization and releases the real foreign asset. Settlement defines the authorization object and the obligations, **not** the adapter's code.

**Peg-out authorization (normative).** A bridge withdrawal is expressed as an ordinary `kind=1` outbox message (§11.4) — there is **no** per-chain withdrawal contract on Zenon. Once its batch is accepted the message is the authorization a `ReleaseAdapter` consumes on the foreign chain:

```
PegOutAuthorization := { domainId, outboxId, asset, amount, recipient(foreign), burnRef }
```

A conformant `ReleaseAdapter` deployment **MUST**: release at most once per `outboxId` (foreign-side replay protection mirroring `processedOutbox`, §11.4); verify a proof of Zenon consensus and of Settlement storage showing the authorization in the `outboxRoot` of an accepted batch (Settlement has already verified the batch's validity proof, so the adapter does not re-verify it); and release exactly `amount` of `asset` to `recipient`. The Zenon side **MUST NOT** depend on `ReleaseAdapter` liveness for safety — Settlement only emits the authorization; a withheld or buggy releaser delays but cannot over-release, since the authorization is one-per-`outboxId` and conservation-bounded (§12.3). Per-chain instantiations (BitVM graph / covenant script for BTC; verifier contract for EVM; program for SVM) and the exact proof object are out of scope here and specified per chain (`../research/bridges.md` §4.5).

---

## 7. Execution context

`[CHANGED phase-1 §9 · IMP-06]`

**Normative:** every runtime receives, per input, these protocol-defined values and **MUST NOT** let a contract set or override any of them:

| Value | Definition |
|---|---|
| `input_index` | `globalInputIndex` (§4.5), carried in the input's record (§4.8) |
| `input_kind` | §21.5 ordinal |
| `l1_sender` | The raw 20-byte L1 address of the source account-block's sender |
| `momentum_height`, `momentum_time`, `momentum_hash` | Of the confirmed momentum containing the source account-block; the hash is grindable by its producer and **MUST NOT** be used as unbiased randomness |
| `momentum_input_ordinal` | `0` for the domain's first input in the momentum, then `+1`; carried in the input's record (§4.8) |
| `used_plasma` | The source account-block's `UsedPlasma`, bound by §4.8 |
| `target_contract`, `plasma_limit`, `payload`, `deposit_asset`, `deposit_amount` | From the input (§8) |

Everything derived from these is the runtime's: its `caller` forms for L1 senders and for contract-originated executions (which **MUST NOT** collide), its contract identity and how a 32-byte `target_contract` maps to it (the mapping **MUST** be total), its `chain_id` if any, and any native address form. A runtime **MAY** use `l1_sender` directly as a native identity; its stated collision bound is then the address space. The WASM runtime's derivations are Part C §C.3.

A runtime with a block model **MUST** close a block on the first input whose `momentum_height` exceeds the open block's, and **MUST NOT** treat a batch boundary as a block boundary. There is no per-momentum input count (IMP-06 §4).

## 8. Inputs

### 8.1 `CallL2` and `Deposit`

Arguments per §21.5 with IMP-03 bounds.
`payload ≤ runtimeConfig.max_call_payload`; `plasma_limit ≤ runtimeConfig.max_input_gas`. The domain's bounds are checked at the receive, where Settlement reads the domain record: an input that breaks one is rejected there and its attached value is returned. Only the protocol-wide bounds (§19.1) reject at send validation (`ErrForbiddenParam`). Attached ZTS is a deposit to `target_contract` (§12.2).

### 8.2 Chunked input

`[NEW · IMP-04]`

```
ChunkedInputStart(domainId, target_contract, plasma_limit, payload_hash, total_size, chunk_count)
ChunkedInputChunk(domainId, payload_hash, chunk_index, chunk_hash, chunk_data)
ChunkedInputFinalize(domainId, payload_hash)
```

**Normative:**

- Start and Chunk change Settlement storage and are not inputs. The record is keyed `(domainId, caller, payload_hash)` and carries `target_contract`, `plasma_limit`, `total_size`, `chunk_count`, start height and received count. `total_size ≤ runtimeConfig.max_chunked_payload`, `plasma_limit ≤ max_input_gas`, `chunk_count = ceil(total_size / MaxChunkData)`; every chunk but the last exactly `MaxChunkData`; `chunk_hash = SHA3-256(chunk_data)` checked at the receive. Expiry after `ChunkedInputExpiryWindow`; the start-queue sweep is below.
- Finalize is admitted as `input_kind = 8` only when the record is complete and unexpired, and only from the starter. Its canonical encoding (§21.5) carries `target_contract`, `plasma_limit`, `payload_hash`, `total_size` copied from the record, and `chunks_hash = SHA3-256(chunk_hash_0 ‖ … ‖ chunk_hash_{n−1})`, which Settlement computes at the receive from the record's stored chunk hashes in index order, `n = chunk_count`. The record is consumed on acceptance. At the receive Settlement **MUST** check the record's `total_size` and `plasma_limit` again, against the domain's `max_chunked_payload` and `max_input_gas` at that height, since a reconfiguration can lower them between Start and Finalize; a record that no longer fits is rejected.
- Finalize **MUST** carry `total_size × znnPerByteOfPayload` as attached ZNN (§9.3); a chunked input therefore carries no deposit.
- The runtime receives the finalize as a call to `target_contract` with the assembled bytes as `payload`. The executor assembles the bytes from the chunk account-blocks; the guest takes them as witness. The STF **MUST** first split the supplied bytes into `MaxChunkData` pieces, hash each, and require the hash of that list to equal `chunks_hash`. Bytes that fail are not the input Settlement admitted: the worker **MUST** treat them as a consistency fault and the guest **MUST NOT** produce a proof, so a prover cannot substitute a payload. The STF **MUST** then check `SHA3-256(assembled) == payload_hash` and `len == total_size`; a mismatch there is the sender's, and is `VALIDATION_FAILED` with no state change.

#### Expiry and sweep

> *Carried from phase-1 §11.5, reconciled: the record is the chunked-input record of this section.*

**Normative:** a pending record **MUST** expire if not finalized within `ChunkedInputExpiryWindow` (§19.1) heights of its `ChunkedInputStart`: it is expired at every receive height `h` with `h ≥ startHeight + ChunkedInputExpiryWindow`, both heights being receive heights (§4.6), so it is live for exactly `ChunkedInputExpiryWindow` heights; an expired record **MUST** be treated as nonexistent and its `(domainId, caller, payload_hash)` key freed; plasma spent on start/chunk **MUST NOT** be refunded on expiry.

The expiry clock runs through a pause. A `PAUSE_SUBMIT` (§17) rejects `ChunkedInputChunk` and `ChunkedInputFinalize`, and a `PAUSED` status (§6) rejects the value-bearing `ChunkedInputFinalize`, but neither moves a record's start height. A pause or `PAUSED` status that lasts until a blocked record's `startHeight + ChunkedInputExpiryWindow` therefore voids that record, and the plasma spent on its start and chunks is not refunded.

**Expiry sweep (normative).** Expired records are removed from storage so that an unfinalized start leaves no permanent state. Every node **MUST** perform exactly the same deletions, because Settlement storage is part of `ChangesHash` (§5.1).

- Each accepted `ChunkedInputStart` appends `(record key, startHeight)` to a per-contract FIFO start queue. Starts are accepted in receive-height order, so the queue is also in expiry order.
- At each accepted `ChunkedInputStart`, before creating its own record, Core **MUST** examine at most `MaxChunkSweepPerStart = 2` entries from the queue head, stopping at the first one that is not expired at the current receive height. For each expired entry it **MUST**: delete every chunk-hash entry under `(domainId, caller, payload_hash, startHeight, ·)`; delete the record under `(domainId, caller, payload_hash)` only if that record still exists **and** its start height equals the entry's `startHeight`; and pop the entry.
- An entry whose record was already consumed leaves nothing to delete but its queue slot. A record restarted after expiry carries a different start height, so the sweep of its predecessor's entry never deletes it.
- Each start adds one entry and removes up to two expired ones, so storage holds at most the records started within the last `ChunkedInputExpiryWindow` heights plus a bounded backlog, and the sender of each new start pays for the cleanup.

The sweep never changes an acceptance outcome: an expired record is already treated as nonexistent, and a consumed one is already deleted. An executor's acceptance predicate (§4.6) needs no knowledge of it.

---

### 8.3 `BuyStorage`

Per §9.3; rejected at the receive for a domain with `storageFees = RUNTIME`. Ownership transfer is a runtime operation (Part C §C.8 for WASM), not a Settlement input.

### 8.4 Input admission

Per §4.6, with the chain update of §4.8.

## 9. Plasma, gas and fees

### 9.1 Two ledgers

> *Carried from phase-1 §10.1, reconciled: the ceiling is the domain's `max_input_gas` (`runtimeConfig`, §19.2), and a chunked input carries a budget.*

**Normative:**

- **L1 plasma** pays for account-block admission and is governed entirely by Zenon L1 rules. It **MUST NOT** be conflated with L2 gas.
- **Settlement send plasma.** The required plasma of a send to the Settlement contract **MUST** be `max(P_method, AccountBlockBasePlasma + len(data) × ABByteDataPlasma)`, where `P_method` is the method's own `GetPlasma` value and `data` is the account-block's data field. A Settlement send therefore never costs less than a plain send carrying the same bytes. Other embedded contracts keep their flat per-method prices, which replace the per-byte charge (`GetBasePlasmaForAccountBlock`, `vm/plasma.go`); Settlement differs because its sends carry up to `MaxDataLength` bytes that stay in the momentum chain permanently. The rule is evaluated in `GetBasePlasmaForAccountBlock`, since `GetPlasma` does not see the block, and every path that computes a send's required plasma **MUST** apply it. It changes only blocks addressed to Settlement, which exist only once `OffchainExecutionSpork` is active (§5.1).
- **L2 execution gas** is a separate ledger metered and enforced by the executor off-chain; it never touches L1 plasma consensus.
- `CallL2.plasma_limit` is an **L2 execution budget** authorized by the submitter and enforced by the executor — **not** L1 fused plasma.
- `CallL2`, `Deposit` and `ChunkedInputFinalize` inputs carry a `plasma_limit` (§21.5); a chunked input's is fixed by its `ChunkedInputStart` (§8.2). `BuyStorage` carries no L2 execution budget: it is not subject to L2 gas accounting in any form, and its receipt **MUST** carry `gasUsed = 0` (§11.2, §21.7).
- The L2 gas budget for an input that carries a `plasma_limit` **MUST** be derived from it one-for-one — one unit of budget per unit of `plasma_limit`, with no scaling factor and no conversion constant.
- `plasma_limit` **MUST NOT** exceed the domain's `max_input_gas` (§19.2). Settlement **MUST** reject a `CallL2`, `Deposit` or `ChunkedInputStart` whose `plasma_limit` exceeds it at send validation with `ErrForbiddenParam`, reading the domain record, so such a send never becomes an input (§4.6) and carries no receipt. `max_input_gas` bounds the work a single input can compel an honest executor to execute and to prove; how many inputs share a batch is the executor's choice (§16.5).
- `max_input_gas` **MUST** be below the representable range of a signed 64-bit counter, so every conformant budget fits one; `RegisterDomain` **MUST** reject a `runtimeConfig` that breaks this. No clamping, truncation or saturating behaviour is defined, and an implementation **MUST NOT** introduce one: a runtime that observes a budget above the domain's `max_input_gas` differs from the network rather than from the protocol and **MUST** halt rather than commit any receipt status.

> Submitting a `CallL2` costs L1 plasma to enter a momentum; executing the resulting input costs L2 gas, accounted off-chain and never paid for in tokens. The only token-denominated charges are the layer-one fees of §9.3. L1 cannot meter a runtime without running it, which this specification forbids. Embedded addresses have unlimited L1 plasma (`vm/vm.go`); a Settlement send costs at least `21000 + 68/byte` (the rule above), so a full 16 KiB input (≈1.14M plasma) exceeds the PoW-only ceiling (`MaxPoWPlasmaForAccountBlock`, 94,500) and requires fused QSR, while a small call stays at its method's flat price — L2 inputs are feeless-but-rate-limited exactly like all L1 traffic. The same holds for the executor's `SubmitBatch`, whose commitment can approach 15 KiB, so an executor needs fused plasma.

### 9.2 Execution bounds

`[NEW · IMP-03]`

**Normative:** the runtime, the codec and the gateway **MUST** enforce `runtimeConfig`'s bounds (§21.13) for the domain: `max_call_payload`, `max_input_gas`, `max_return_data`, `max_execution_result`, `max_state_value_size`, `max_events_per_execution`, `max_event_data_size`, `max_topics_per_event`, `max_outbox_per_execution`, `max_chunked_payload`. Each input runs under the `runtimeConfig` whose hash its record carries (§4.8), so a change takes effect at the first input admitted after it and halts nothing; a change arrives only as a runtime upgrade. Bounds that stay protocol constants are listed in §19.1.

### 9.3 Fees

`[CHANGED phase-1 §10.7 · IMP-04, IMP-07]`

**Normative:**

- **Layer one — Settlement fees, per input, every runtime.** `ChunkedInputFinalize`: `total_size × znnPerByteOfPayload`. `BuyStorage`: `bytes × znnPerByteOfState`, on `storageFees = SETTLEMENT_QUOTA` domains only. Fees are checked at the receive, kept whatever the receipt, never deposits, never refunded; `FeeBurnShare` burned and the rest to the pillar whose accepted batch carries the input, settled per epoch (§16.4). Prices are Periphery values within Core bounds; a zero fee is never accepted.
- **Layer two — runtime fees are custody movements.** A runtime that charges fees in L2 balances charges custodied assets inside §12.3's conservation. (1) Operator revenue accrues in runtime state and is credited at batch end to the L2 identity of the executor address passed to `apply_batch` as `submitter`. (2) A runtime burn leaves custody through a system `L1_BURN` outbox message (kind 2, §11.4); on relay Settlement sends `Burn` to the token contract, as it does for its own fee share. (3) The fee rule is part of the STF, pinned by `stfSpecHash`; Settlement does not read it.
- Users pay no token fee for a `CallL2` or `Deposit`: plasma only.
- Proving carries no fee of its own: executor operators bear the prover's cost (≈ one 8 vCPU / 32 GB machine per operator, shared across domains; ≈ $0.14 per batch) out of pillar rewards and the operator share of the layer-one fees. Backup if that proves insufficient at mainnet volume: a per-domain proving budget paid to the submitting executor at `SubmitBatch` (R5 option C), a Periphery change. No withdrawal fee. Record: `../research/proving/R5-proving-economics.md`.

### 9.4 WASM metering

Moved to Part C §C.4.

## 10. State commitment

### 10.1 Off-chain SMT, shared pure layer

The Rust SMT in `zeno-stf/core`, which the worker and the guest share, **MUST** pass `common/trie/testdata` byte-for-byte. The function names below are the Go layer in `common/trie`, which L1 and the Go shell use; the Rust crate implements the same path-native operations and is bound by the vectors, not by the Go API.

> *Carried from phase-1 §13.1, reconciled.*

**Normative:**

- Execution-layer state **MUST** be a Sparse Merkle Tree maintained off-chain by the executor, with a fixed 256-bit key space and non-inclusion proofs for absent keys.
- L1 **MUST** store only SMT roots (within batch commitments); it **MUST NOT** store SMT contents or traverse the SMT.
- The SMT **MUST** be byte-for-byte deterministic across compliant implementations, verified against the conformance suite (§10.3).

**Shared library — scope (normative):** the L2 executor's SMT and the L1 momentum state root are one tree format, `smt-v2` (§10.3). They **MUST** be byte-identical for identical leaf sets and **MUST** be produced by the same consensus-frozen hashing/routing/proof core in `common/trie`: `LeafHash`, the node hash and MSB-first routing (`hash.go`); the root computation (`compute.go`); and the proof codec and verification (`proof.go`). These bytes are conformance-bound by `common/trie/conformance_test.go`, which loads `smt-v2-test-vectors.json` and governs **both** layers from a single vector set. The incremental `CompactTree` (`compact.go`, listed below) hashes with the same `hash.go` primitives and encodes with the same `proof.go` codec. It **MUST** reproduce `compute.go`'s roots and proofs byte for byte for the same leaf set, and `conformance_test.go` gates it against the same vectors.

**The L2 executor operates on 32-byte paths directly and MUST NOT route through any key-hashing entry point.** The L2 derived key (§C.5) is *already* a 32-byte `SHA3-256` output and is the SMT path directly; passing it to any function that internally applies `types.NewHash` would compute `sha3(path) ≠ path` and **double-hash**, producing a divergent tree. The following existing functions hash a key into a path and are **L1-only** — the L2 executor **MUST NOT** call any of them: `VerifyProof(root, key, …)`, `VerifyAbsence(root, key, …)`, `NodeTree.Prove(id, key)`, and the write-set methods `NodeTree.Update`, `NodeTree.AccumulateFrom` and `NodeTree.ComputeRoot`, which hash each key of their patch that `foldKeep` admits through `stagedApplier` and skip every other key.

**Path-native public API (normative).** `common/trie` exports the following path-native functions, which perform **no** key hashing; the L2 executor **MUST** use only these for root computation, proof generation, and proof verification. Each reproduces the exact bytes locked by the conformance suite and adds only the path-vs-key distinction:

- `RootOfLeaves(paths []Path, values [][]byte) (Hash, error)` — the root over 32-byte paths and raw values; a repeated path returns `ErrDuplicatePath`.
- `ProveByPath(paths []Path, values [][]byte, targetPath Path) (present bool, value []byte, proof []byte, err error)` — a proof for a target supplied as a path, never a key.
- `VerifyProofByPath(root Hash, path Path, value, proof []byte) (bool, error)`: an `smt-v2` proof carries no path, so the supplied `path` drives the walk. A kind 1 proof starts from `LeafHash(path, value)`, and at each level the proof's bitmap names, the bit of `path` at that level places the running node left or right of that level's sibling. The result is true only when the walk ends at `root`. `VerifyProof` is this function after `types.NewHash(key)`.
- `VerifyAbsenceByPath(root Hash, path Path, proof []byte) (bool, error)`: the absence analogue, likewise driven by the supplied `path`. A kind 0 proof holds only against the empty root. A kind 2 proof names another leaf, whose path **MUST** differ from `path` and agree with it at every level the proof names; the walk starts from that leaf's hash.
- `NewCompactTree() *CompactTree` — an empty in-memory tree that keeps its internal hashes across writes, so a root or proof costs `O(log N)` in the leaf count rather than a full recomputation.
- `CompactTree.Insert(path Path, value []byte)` — sets the leaf at `path`, which is the position itself and is never hashed. A zero-length `value` stores a present-empty leaf (§10.3) and is never folded into a deletion.
- `CompactTree.Delete(path Path)` — removes the leaf at `path`; deleting an absent path is a no-op.
- `CompactTree.Root() Hash` — equal to `RootOfLeaves` over the tree's current leaf set.
- `CompactTree.ProveByPath(path Path) (present bool, value []byte, proof []byte)` — byte-identical to `ProveByPath` over the tree's current leaf set.

The L1 maintenance adapter (`nodestore.go`, with its fold rule in `momentum_fold.go`) and the L1-only verifiers `VerifyProof` and `VerifyAbsence` are the only `common/trie` code that hashes a key, and the adapter alone applies the empty-value fold rule (§10.3, caveat 1).

> **What is NOT shared (normative caveat).** The L1 *maintenance* adapter (`common/trie/nodestore.go`: `NodeTree.Update`/`Commit`/`Prove`; and `momentum_fold.go`: `stagedApplier`) is L1-momentum-specific and **MUST NOT** be reused by the L2 executor, for two reasons:
>
> 1. **Empty-value-as-deletion.** The L1 adapter collapses an empty value to a deletion (`stagedApplier.Put`: `if len(value) == 0 { del }`) — correct for L1 storage, which has no present-empty values. The L2 model **requires** a *present-empty* leaf distinct from an absent key (§10.3). The L2 executor **MUST** implement its own `StateDiff` application per the canonical algorithm in §10.3, honoring the `EMPTY` deletion sentinel (§21.2) and never folding empty→delete. The core supports a present-empty leaf: `LeafHash(path, [])` is a leaf with `value_len = 0`, and a tree that holds it has a different root from the tree without the key (`SMT-010`).
> 2. **Key pre-hashing.** The L1 adapter derives the leaf position by hashing the supplied db key (`types.NewHash(key)`), because L1 keys are arbitrary-length. The L2 derived key (§C.5) is *already* a 32-byte SHA3 output and is the path directly. The L2 executor **MUST** pass the derived key as the path into the path-native API (`RootOfLeaves`, `ProveByPath`, `CompactTree`, `VerifyProofByPath`, `VerifyAbsenceByPath`) and **MUST NOT** route through `NodeTree.Update` or any key-hashing verifier/prover, or it will double-hash.

**Second implementation (normative).** The shared-library requirement of this section binds Go code: L1's state root and any Go component that touches executor state. The Rust SMT in `zeno-stf/core` is conformant only if it reproduces every root, leaf hash and proof byte of `smt-v2-test-vectors.json` (§10.3, §23). It also applies an input's writes from its witnesses alone, as the guest must (`smt-v2-proof-format.md` §8; `CV-STATELESS-1` to `-3`).

### 10.2 Hash function

SHA3-256 stays: for the L1 state root, for every single-item hash, and for the L2 executor SMT. The tree is `smt-v2` on both layers (§10.3): only branch nodes exist, so a proof is about log₂ n hashes instead of 256. In the SP1 guest a precompiled SHA3-256 hash costs 575 cycles, and a witnessed read is 12–26 hashes between 10³ and 10⁷ leaves, ≈ 7 k–15 k cycles against 148 k for a full-depth tree. Poseidon2 for the L2 tree only is the follow-up if the proving budget still needs it. Records: `../research/proving/R3-smt-hash.md`, `../research/proving/R12-l2-smt-compaction.md`.

> *Carried from phase-1 §13.2, reconciled.*

**Normative:**

- The SMT **MUST** use `SHA3-256` for leaves, nodes and roots. A leaf is `SHA3-256(0x00 || path || value_len || SHA3-256(value))`, with `value_len` a big-endian `u32`. A node is `SHA3-256(0x01 || level || left || right)`, with `level` the one-byte index of the bit the node splits on. The root of a tree with no leaf is 32 zero bytes, and no node has an empty child (§10.3).
- The SMT hash **MUST** be isolated behind a single interface, so that a later change of the L2 tree's hash (above) touches one component. §10.1 makes the L1 momentum state root and the L2 SMT one tree format.
- All non-SMT commitments (`eventRoot`, `outboxRoot`, `receiptRoot`, `DAHash`, `CodeHash`, `code_hash`, `payload_hash`, `ContractID`, `stateDiffHash`, `returnHash`, the input hash chain) **MUST** use `SHA3-256` and are not subject to that decision.

> `common/trie` implements exactly these hashes, gated by `conformance_test.go` against `smt-v2-test-vectors.json`. The tag bytes keep a leaf from being read as a node, and the level keeps a node's hashes from being placed at another bit (`smt-v2-proof-format.md` §6).

### 10.3 Tree structure and proofs, StateDiff application, absent vs present-empty, conformance

> *`StateDiff` application, absent versus present-empty and the suite's scope are carried from phase-1 §13.5–§13.7, reconciled. The tree structure and the proof are `smt-v2`; record `../research/proving/R12-l2-smt-compaction.md`.*

#### Tree structure and proof shape

**Normative (these govern routing and proof bytes and match `common/trie` exactly):**

- The SMT **MUST** be the `smt-v2` tree of `smt-v2-proof-format.md`. A node exists exactly where two non-empty subtrees split, and its level is the first bit on which the paths below it differ. The root of a set of leaves is the empty root for no leaf, the leaf hash for one leaf, and otherwise the node at the first bit on which the paths differ, over the roots of the two halves. The root **MUST** depend on the leaf set alone, never on the order of writes.
- Descent **MUST** be most-significant-bit-first: bit `i` of a path is `(path[i/8] >> (7 - (i mod 8))) & 1`. Bit `0` routes left, `1` routes right. The walk for a key takes, at a node of level `L`, the child its bit `L` selects, and ends at a leaf.
- A key is present when its walk ends at its own leaf. It is absent when the walk ends at another key's leaf, or the tree is empty.
- A proof **MUST** be the canonical encoding of `smt-v2-proof-format.md`: a kind byte, a 256-bit bitmap of the levels the walk passes, one sibling per level deepest-first, and for an absent key the path, value length and value hash of the leaf the walk ends at. Verification **MUST** follow that document, including the comparison of the key with that leaf at every level of the walk. Exactly one byte string is a valid proof for a given tree and key.

#### StateDiff application

**Normative:**

- A `StateDiff` is a canonical list of `(key, new_value)` sorted ascending by derived key, exactly one valid encoding (§21.2). Deletion uses the `EMPTY` sentinel, distinct from a present empty value.
- State changes **MUST** be staged and applied to the SMT only after the input succeeds and the post-execution effect charge is covered. On any failure (`REVERT`, `OUT_OF_GAS`, `RUNTIME_FAULT`, `RESULT_TOO_LARGE`, `STORAGE_QUOTA_EXCEEDED`, validation failure) no entries are applied.
- After applying a `StateDiff`, the resulting root **MUST** equal a fresh full recomputation over accumulated state (incremental == full recompute).

#### Canonical L2 StateDiff applier

**Normative:** the L2 executor **MUST** compute the post-state leaf set exactly as defined here. Given a prior leaf set `S` (a map of 32-byte derived keys → raw values) and a canonical `StateDiff` whose entries are sorted ascending by derived key with no duplicates (§21.2), the post-state leaf set `S'` is computed as:

1. `S' := S`.
2. For each entry `(key, new_value)` in `StateDiff` order:
   - If `new_value` carries the `EMPTY` sentinel length prefix `0xFFFFFFFF` (§21.2): **remove** `key` from `S'`. Deleting a `key` that is not in `S'` is a well-formed no-op that leaves the root unchanged.
   - Otherwise `new_value` has a length `L` in `[0x00000000, MaxStateValueSize]`: **set** `S'[key] = new_value`. This **includes** the present-empty case `L = 0x00000000`, which stores a zero-length value whose leaf has `value_len = 0` — distinct from absence (§10.3). The applier **MUST NOT** fold a zero-length present value into a deletion.
3. `postStateRoot := RootOfLeaves(S')` using the path-native API (§10.1).

The empty→delete fold of the L1 adapter (`stagedApplier` in `momentum_fold.go`, which the `NodeTree` write-set methods use) is L1-only and **MUST NOT** be used here; the only deletion trigger at L2 is the explicit `EMPTY` sentinel. The post-state root produced by this incremental applier **MUST** equal a fresh `RootOfLeaves` recomputation over `S'` (the incremental == full-recompute invariant, §10.3, §10.3 SMT-014). On any input failure (`REVERT`, `OUT_OF_GAS`, `RUNTIME_FAULT`, `RESULT_TOO_LARGE`, `STORAGE_QUOTA_EXCEEDED`, validation failure) the applier **MUST** leave state unchanged (`S' := S`, no entries applied).

> *Informative.* This algorithm is the consensus-critical bridge between §21.2's wire-level sentinel discrimination and §10's tree. The two distinctions it locks — `0xFFFFFFFF` ⇒ delete vs. `0x00000000` ⇒ present-empty, and "delete-absent is a no-op" — are exactly the points two independent implementers would otherwise resolve differently, silently changing the post-state root. A validity proof under `ZK_VALIDITY` proves this identical applier.

#### Absent versus present-empty

**Normative:** the runtime **MUST** distinguish three observable conditions (see §C.9 for exact return semantics):

- **Absent** (non-inclusion): `storage_len → -1`; `storage_read → -1`, writes nothing.
- **Present-empty** (inclusion, zero-length value): `storage_len → 0`; `storage_read → 0`, writes zero bytes.
- **Present non-empty** (length `L>0`): `storage_len → L`; `storage_read → L` if buffer ≥ L (writes L), else `-2`.

A key deleted via the `EMPTY` sentinel is **absent** (`-1`), not present-empty. Every key observed (including absent observations) **MUST** be recorded in the input's witness set (§14).

> Conflating absent and present-empty would make a non-inclusion proof indistinguishable from an empty-value inclusion proof, letting a dishonest executor swap one for the other undetectably. This is a correctness requirement. (It is also exactly why the L2 executor cannot reuse the L1 adapter's empty==delete fold rule (`stagedApplier`) — §10.1.)

#### Conformance suite

**Normative:** the canonical SMT vector suite (`smt-v2-test-vectors.json` + `smt-v2-proof-format.md`) is a normative companion. It **MUST** cover at minimum: empty-tree root; single-key insertion across the key space; long-shared-prefix keys; deletion of an existing key; deletion of a non-existent key (no-op); update to a new value; update to the current value (root unchanged); inclusion proofs; non-inclusion proofs through populated subtrees; present-empty inclusion (root distinct from absence); batch `StateDiff` application equal to full recompute; a delete whose sibling is a subtree; an insert above and between existing nodes; a path of 256 nodes; proofs that **MUST** be rejected; and an input applied from its witnesses alone. Each vector specifies expected roots and proof bytes; an implementation **MUST** reproduce every value byte-for-byte. (The L1 pure layer is gated on this suite via `conformance_test.go`.)

The suite **MUST** additionally lock the L2-specific behaviors that the L1 layer does not exercise:

- **Path-native API equivalence (CV-PATH-1/2):** `VerifyProofByPath`/`VerifyAbsenceByPath`/`RootOfLeaves`/`ProveByPath` reproduce the exact roots and proof bytes of the SMT vectors when the SMT key is supplied as a **path** (no key hashing); the key-hashing `VerifyProof(root, path-as-key, …)` rejects the same path.
- **L2 applier (CV-APPLY-1/2):** a `StateDiff` mixing a present-empty write (`L=0x00000000`) and an `EMPTY` delete (`L=0xFFFFFFFF`) with expected post-root; and the incremental==full-recompute invariant of §10.3 applied step-by-step.

### 10.4 State-key derivation and storage quota

Runtime-defined; the WASM rules are Part C §C.5 and §C.6.

## 11. Execution results, receipts, events, outbox

### 11.1 ExecutionResult

Size bounds come from `runtimeConfig`; the returned-blob rule (`MaxResultBlob`) is WASM-internal (Part C). Wire format: Part C §C.9 for the WASM `ContractEffects`; the `ExecutionResult` encoding is runtime-neutral and carried there.

> *Carried from phase-1 §14, reconciled: `MaxExecutionResult` and `MaxReturnData` are the domain's `max_execution_result` and `max_return_data` (§19.2).*

#### Canonical binary serialization

**Normative:** `ExecutionResult` and all sub-structures **MUST** use a custom canonical binary format: integers fixed-width big-endian unsigned (`u8`/`u16`/`u32`/`u64`/`u256`); hashes/IDs/addresses/asset-ids fixed 32-byte (L1 `Address` is 20 bytes, used only in `caller` preimages, `ContractID` preimages (§C.8), withdrawal recipients, `executorId`, `l1_sender` (§4.8), the new owner of a `TRANSFER_OWNERSHIP` op (§C.8) and the `owner` field of §C.9); fields in the exact order specified; `Bytes` = `u32` length prefix + raw bytes; lists = `u32` count + elements (sorted where required); exactly one valid encoding. JSON, protobuf, and SSZ **MUST NOT** be used. Full wire formats in §21.

#### Two objects

**Normative:** execution produces two related objects sharing the same field encodings:

- The contract returns a **`ContractEffects`** blob from `run` (§C.9; byte grammar §C.9) — it cannot compute state roots. In order: `executionresult_version`, `globalInputIndex`, `StateDiff`, `Events`, `OutboxMessages`, `ReturnData`, `claimed_deposit`.
- The runtime assembles the canonical **`ExecutionResult`** (byte grammar §C.9) by inserting `preStateRoot`, `postStateRoot` immediately after `globalInputIndex`: `executionresult_version`, `globalInputIndex`, `preStateRoot`, `postStateRoot`, `StateDiff`, `Events`, `OutboxMessages`, `ReturnData`, `claimed_deposit`.

`claimed_deposit` is a `u256` (§12.2): the amount of the input's `deposit_amount` the contract accepts into its own accounting. It **MUST** be `0` when the input carries no deposit, and **MUST NOT** exceed `deposit_amount` (else `RUNTIME_FAULT`). It is the only contract-returned field that is not a state/event/message effect; it is an instruction to the runtime's deposit-settlement step (§12.2).

The contract **MUST NOT** emit `preStateRoot`/`postStateRoot`; a `ContractEffects` blob that includes them **MUST** cause `RUNTIME_FAULT`. The runtime **MUST** compute `postStateRoot` itself and **MUST NOT** trust any root from the contract.

#### Failure semantics and size limits

**Normative:** on failure, `StateDiff`/`Events`/`OutboxMessages`/`ReturnData` **MUST** be discarded (empty) and `claimed_deposit` treated as `0`, with one exception: on `REVERT`, `ReturnData` is the revert data (§11.2), supplied by the runtime's abort path rather than by a returned blob. `ReturnData` is committed through `returnHash` (§11.2, §21.7), so an implementation retaining it on a failure path that holds a decoded blob (`RESULT_TOO_LARGE`, `UNAUTHORIZED`, a post-decode `RUNTIME_FAULT`) would commit a different `receiptRoot` for an identical batch. (The runtime-emitted deposit-refund outbox of §12.2 is appended independently of contract effects and is **not** subject to this discard rule.) The returned blob **MUST NOT** exceed `MaxResultBlob` (§C.7). The runtime **MUST** check its length **before** decoding it and **MUST** yield `RESULT_TOO_LARGE` with full rollback when the bound is exceeded, so no decode, no per-entry key derivation and no other length-proportional work is performed on an over-long blob. This check precedes every other check on the blob's contents; an over-long blob therefore carries `RESULT_TOO_LARGE` whether or not it is also malformed.

`STORAGE_QUOTA_EXCEEDED` (§C.6) likewise discards all four and keeps only the deposit refund.

A malformed returned blob within the bound (length-prefix inconsistency, trailing bytes, out-of-order fields, non-canonical list order) **MUST** cause `RUNTIME_FAULT` with full rollback; the runtime **MUST NOT** repair it. `ReturnData` **MUST NOT** exceed `MaxReturnData` and the total serialized `ExecutionResult` **MUST NOT** exceed `MaxExecutionResult`; violating **either** bound **MUST** yield `RESULT_TOO_LARGE` with full rollback (§19).

---

### 11.2 Receipts

Encoding: §21.7.

> *Carried from phase-1 §15, reconciled: a chunked input's receipt is a call receipt; the deploy, upgrade and ownership rules moved to the WASM runtime (§C.8).*

**Normative:** each input **MUST** produce exactly one receipt (canonical encoding §21.7) containing, in order: `inputIndex`; `inputHash` (SHA3-256 of the canonical input encoding, §21.5); `batchId`; `contractId`; `codeHash`; `status`; `gasUsed`; `abortCode`; `stateDiffHash` (or zero if empty); `returnHash` (or zero); `eventRoot` (or zero); `eventCount`; `outboxRoot` (or zero); `outboxCount`.

**`contractId`/`codeHash` per input kind.** `contractId` is the contract the receipt concerns and `codeHash` is that contract's code identity as it stands when the receipt is assembled; both are zero when there is neither:

- `CallL2`, `Deposit` and `ChunkedInputFinalize` (kinds 0, 1, 8): `contractId` **MUST** be the input's `target_contract` on every outcome; `codeHash` **MUST** be that contract's current `CodeHash`, or zero if `target_contract` is not deployed. A runtime **MAY** reserve a target that names no contract and define both fields for calls to it; the WASM runtime's `WASM_DEPLOYER` rule is §C.8.
- `BuyStorage` (kind 7): `contractId` **MUST** be the input's `contract_id` on every outcome; `codeHash` **MUST** be the contract's current `CodeHash`, or zero when `contract_id` names no deployed contract.

**`stateDiffHash`/`returnHash` preimages.** Both are `SHA3-256` (§10.2) over the corresponding committed value as it stands after §11.1, and `bytes32(0)` when that value is empty.

- `stateDiffHash` **MUST** be `SHA3-256` of the canonical `List<StateDiffEntry>` encoding of the `ExecutionResult`'s `StateDiff` (§C.9, §21.2): §21.0's `u32` count prefix, then every entry in ascending derived-key order, each entry `key:bytes32 || new_value:Bytes` carrying §21.2's `EMPTY` sentinel (`L = 0xFFFFFFFF`, no bytes) for a deletion and `L = 0x00000000` for a present-empty value. It **MUST** be `bytes32(0)` when the list is empty. The local-key form of §21.2 **MUST NOT** be hashed: it is explicitly unordered, which would make a committed field depend on the contract's own emission order.
- `returnHash` **MUST** be `SHA3-256(ReturnData)` over the raw return bytes, with no length prefix and no framing. It **MUST** be `bytes32(0)` when `ReturnData` is empty.

Both rules apply to every receipt of every input kind. A non-`SUCCESS` status discards both values (§11.1), so every non-`SUCCESS` receipt **MUST** carry `stateDiffHash = bytes32(0)`, and `returnHash = bytes32(0)` except on `REVERT`, where `returnHash` is `SHA3-256` of the revert data, or `bytes32(0)` when it is empty.

**`abortCode` and revert data.** Every runtime reports a contract's refusal the same way: status `REVERT`, an `i32` `abortCode`, and revert data of at most `MaxReturnData` bytes, carried as the `ExecutionResult`'s `ReturnData` and committed through `returnHash`. Each runtime defines how a contract supplies the pair (§C.1 for WASM); their meaning is the contract's, and clients decode them through the contract's interface. Every receipt whose status is not `REVERT` **MUST** carry `abortCode = 0`. The code is committed beside the data so a refusal can be classified without decoding the data.

**Status codes (exhaustive; ordinals fixed, §21.7):** `SUCCESS=0`, `REVERT=1`, `OUT_OF_GAS=2`, `RUNTIME_FAULT=3`, `VALIDATION_FAILED=4`, `RESULT_TOO_LARGE=5`, `UNAUTHORIZED=6`, `UNSUPPORTED_OPERATION=7`, `STORAGE_QUOTA_EXCEEDED=8`. Once the activation spork has fixed this list, additional codes **MUST NOT** be introduced without a `receipt_version` increment. `UNSUPPORTED_OPERATION` is the status of an input whose `input_kind` is outside those defined in §21.5. Such a receipt **MUST** carry `gasUsed = 0`, zero `contractId` and `codeHash`, and no outbox message — no deposit refund is possible, because `deposit_asset` and `deposit_amount` live in the kind-specific tail the kind does not define (§21.5).

**Failed-input outbox invariant:** a non-`SUCCESS` receipt has `outboxCount = 0` and `outboxRoot = bytes32(0)` **except** for a single runtime-emitted deposit refund (§12.2, §21.4). When a deposit refund is emitted on a failed input, the receipt **MUST** carry `outboxCount = 1` and `outboxRoot` computed over that one message. This is the only outbox content permitted on a non-`SUCCESS` receipt; all contract-emitted outbox messages are discarded on failure (§11.1). The refund message **MUST** appear in the input's bundle entry and witness set on a par with any success-path outbox message.

The batch `receiptRoot` **MUST** be a binary Merkle root (§21.3 construction) over all receipts ordered by `globalInputIndex`, and **MUST** be in the batch commitment (§13).

---

### 11.3 Events

Bounds from `runtimeConfig` (§19.2); encoding §21.3.

> *Carried verbatim from phase-1 §16.*

**Normative:**

- Events are execution metadata, **not** state: they **MUST NOT** influence the state root and **MUST NOT** be readable by contracts.
- Each event contains `contractId`, up to `MaxTopicsPerEvent` 32-byte topics, a `data` field ≤ `MaxEventDataSize`, the enclosing `inputIndex`, and a monotonic `eventIndex` (§21.3).
- Events from one input **MUST** appear in emission order; per-input count ≤ `MaxEventsPerExecution`. The per-input `eventRoot` is a Merkle root over the input's events and is carried in the input's receipt (§11.2). Events are included on success, discarded on failure.
- There is no batch-level event root. An event is proven in two steps: its inclusion under the per-input `eventRoot` of its receipt, and that receipt's inclusion under the batch's `receiptRoot`, which the validity proof binds (Part D §D.3). Wallets and indexers **MUST** be able to build both proofs from the data bundle.

---

### 11.4 Outbox and `RelayMessage`

`[CHANGED phase-1 §17 · S1, IMP-07]`

> *Carried from phase-1 §17, reconciled: a message is relayable once its batch is accepted, and relaying a withdrawal pays it.*

#### Asynchronous only

**Normative:** the protocol defines no synchronous call between domains (§2.1): cross-domain interaction **MUST** be expressed as asynchronous outbox messages processed in a later batch. Whether contracts of one domain call each other synchronously is the runtime's to define. The WASM runtime does not: a WASM contract **MUST NOT** invoke another contract within its own execution, and there is no host function that executes one (§C.2).

> Deferred, not banned. A later version of the WASM runtime **MAY** introduce synchronous calls only if they preserve the single-input transition invariant `postStateRoot = F(preStateRoot, input_data, code_hash)`, introduce no nondeterminism, and do not disturb canonical ordering.

#### Format and commitment

**Normative:** an outbox message (encoding §21.4) contains source `contractId`, `inputIndex`, monotonic `outboxIndex`, `kind`, the kind-specific fields, and a `payload` ≤ `MaxOutboxPayloadSize`:

| `kind` | Name | Kind-specific fields | Consumed by |
|---|---|---|---|
| `0` | `L2_DELIVERY` | target `ContractID` | reserved: no delivery path is defined |
| `1` | `L1_WITHDRAWAL` | recipient address, `AssetID`, amount | `RelayMessage` on Zenon (§12.2); a `ReleaseAdapter` on a foreign chain for a bridge peg-out (§6.6, reserved) |
| `2` | `L1_BURN` | `AssetID`, amount; no destination | `RelayMessage`: Settlement debits custody and sends `Burn` to the token contract (§9.3) |

The per-input `outboxRoot` and the batch `outboxRoot` (over all messages ordered by `(inputIndex, outboxIndex)`) are Merkle roots; the batch root is in the batch commitment and in the proof's public outputs (Part D §D.3). An `L1_BURN` is emitted by a runtime for a layer-two fee burn, or by a contract against its own custody balance (§12.1); it counts against `max_outbox_per_execution`.

A `kind = 1` message is the single authorization object for every withdrawal: a Zenon-native ZTS release and a bridge peg-out are the same object with different consumers, and there is no per-chain withdrawal path on Zenon. **`MESSAGING` domains MUST emit only `kind = 0`; `BRIDGE` and `EXECUTION` domains MAY emit every kind (§6.5).** A `kind = 0` message from any domain is inert until a delivery path is defined (below).

#### Replay protection and RelayMessage

**Normative:**

- Each outbox message **MUST** have a globally unique `outboxId = SHA3-256(domainId || batchId || inputIndex || outboxIndex)`. Settlement **MUST** maintain a `processedOutbox` set; a `RelayMessage` whose `outboxId` is already present **MUST** be rejected. Messages **MUST** be processed at most once.
- `RelayMessage` is permissionless and processes exactly one message per call. It **MUST** supply the message and an inclusion proof (`MerkleProof`, §21.3) against the committed `outboxRoot` of an accepted batch; Settlement **MUST** verify the proof before acting. **Settlement MUST additionally verify that the `domainId` and `batchId` supplied with the message match the domain and batch whose committed `outboxRoot` is used to verify the inclusion proof**; a relay presenting a valid proof against a mismatched domain or batch **MUST** be rejected.
- **Relay is release.** For an `L1_WITHDRAWAL` the same call **MUST** pay the recipient with one descendant send, under the conservation rule (§12.3) and the withdrawal window (§21.9); for an `L1_BURN` it **MUST** burn the amount under the same two rules. Settlement performs no burnability check: a check at the relay could not hold against a change to the token before the burn is received. If the token contract refuses the burn, the amount returns to Settlement's balance, where no counter covers it and no method can release it. The effect is a lock, which leaves the token's reported supply unchanged; conservation is unaffected. A contract that burns a token the token contract will not burn therefore locks that amount of its own custody and touches no other contract's balance; the runtime does not fault such a burn, since it reads no token state and the token's owner can change burnability before the relay. Settlement **MUST** record the `outboxId` in the same receive. There is no release queue and no second method: an accepted batch is final, so nothing remains to wait for.
- A relay that a pause (§17) or the withdrawal window (§21.9) rejects **MUST** fail without recording the `outboxId`, so the same message can be relayed again once the pause lapses or the window allows it.
- `RelayMessage` **MUST** reject, and record nothing for, these messages, so their `outboxId` stays unprocessed:
  - a `kind = 0` message, because no L2 delivery path is defined;
  - a `kind = 1` or `kind = 2` message whose `amount` is `0`;
  - a `kind = 1` message whose `recipient_l1` is an embedded-contract address (`types.IsEmbeddedAddress`): a descendant send cannot target one;
  - a message whose `input_index` lies outside the batch's input range, `firstInputSeq` to `lastInputSeq`;
  - a message whose `outbox_index` exceeds the highest `max_outbox_per_execution` the domain has held. The index equal to that value is the deposit refund's slot, and lowering the field never strands a message of a batch accepted under a higher value.

  The runtime faults an input whose contract emits the second or third of these (§21.4), so an accepted batch carries none from a contract; Settlement's rejection is the independent check behind that rule. A `kind = 0` message is the one inert message a contract can emit.

> Inter-batch outbox ordering (a total order across batches for L2-to-L2 delivery) is **Deferred**; replay protection and at-most-once processing are sufficient while no delivery path is defined.

#### Timeouts and acknowledgements (reserved)

**Normative (reserved, gated):** the outbox is fire-and-forget with replay protection only. A generalized messaging profile — used by `MESSAGING` domains and optionally by `BRIDGE`/`EXECUTION` cross-chain delivery — **MAY** attach a `timeout` (a destination height/time or source height deadline) and an `ackPolicy` (`NONE` / `ON_DELIVERY` / `ON_EXECUTION`) to a message, with a `MessageState` per `outboxId` (§5.4). When present: the destination **MUST** refuse delivery past the timeout, and the source becomes eligible for a **refund/rollback** on a proof of non-delivery by the deadline; the timeout path and delivery **MUST** be mutually exclusive (the `outboxId` is consumed by whichever lands first); an ack is itself a `kind=0` message replay-protected by its own `outboxId`. Timeout and ack windows are pre-mainnet per channel and **MUST** be ordered against destination finality so no refund races a valid delivery. None of this is activated until the bridge framework activates by spork. Lifecycle walkthrough in `../research/bridges.md` §5.3–§5.4.

**Proof of non-delivery (reserved, gated).** A timeout is proved against the destination's processed set, the same set that makes delivery at-most-once:

- **Zenon destination (another domain).** Settlement holds the destination's processed set (`processedOutbox`, §11.4), so no proof is needed. `TimeoutMessage(domainId, batchId, message, inclusionProof)` **MUST** verify the message's inclusion in an accepted batch, that the current momentum height is at or past its source-height deadline, and that its `outboxId` is not in `processedOutbox`. On acceptance Settlement **MUST** add the `outboxId` to `processedOutbox` marked timed out, so a later delivery is rejected, and **MUST** deliver the timed-out message back to the source contract as an input so the source domain's STF performs the refund or rollback.
- **Foreign destination.** The `ReleaseAdapter` **MUST** keep its processed set as an authenticated map keyed by `outboxId` whose root is committed in foreign-chain state, and **MUST** refuse delivery past the deadline. Non-delivery is proved by relaying, as an `L1_RELAYED` input, a non-membership proof of the `outboxId` against that root at a finalized foreign block whose height or time is at or past the deadline; the source domain's `ChainVerifier` verifies it inside the STF, which performs the refund. Because the adapter refuses late delivery, absence at such a block is permanent, so delivery and timeout are mutually exclusive.

---

## 12. Asset model and conservation

### 12.1 Custody and asset classes

`[CHANGED phase-1 §18.1, §18.5, §5.2 · IMP-01]`

**Normative:** an asset is *embedded-owned* when its ZTS owner is an embedded contract address (ZNN, QSR, and tokens a bridge contract mints); its withdrawal caps `MaxBatchWithdrawal` and `MaxWindowWithdrawal` (§21.9) are administrator-configured through `SetAssetConfig`, and it is custodyable for a domain only once they are. Every other asset is *user-issued*: on the first accepted deposit of it into a domain Settlement writes that `(domain, asset)`'s `AssetConfig` with both caps at `MaxU256`; `SetAssetConfig` rejects a user-issued asset. The class is fixed at first deposit. An asset never deposited and never configured has no record and caps of `0`. For a user-issued asset conservation (§12.3) and the custody ledger (§12.1a) are the only bounds: its issuer, not the network, carries the risk of a defect.

#### Carried text (phase-1 §18.1)

> *Carried from phase-1 §18.1, reconciled.*

**Normative:** each `(domain, asset)` has a **custody mode** (§6.5):

- **`ESCROW`** — a real ZTS asset held 1:1 in Settlement custody. **The only mode activated.** Aggregate solvency is enforced on-chain independently of the proof system (§12.3).
- **`MINTED`** (reserved, gated) — a representation asset (e.g. `zBTC`) whose supply is minted against attested foreign-chain locks and burned to authorize foreign release; it has no L1 deposit event behind it, so its conservation is enforced differently and its activation is gated on the §12.3 profile floor and the §12.4 reconciliation.

**No `MINTED` representation asset is issued until the bridge framework activates; every execution-layer asset MUST be `ESCROW`, backed 1:1 by L1 assets in Settlement custody.** An `AssetID` **MUST** be the canonical 32-byte encoding of a 10-byte ZTS identifier: bytes `[0:22]` (the leading 22 bytes) are zero, and bytes `[22:32]` are the ZTS identifier in its native byte order. This map is bijective and is the **only** valid `AssetID` encoding; it **MUST NOT** be a hash of the ZTS and **MUST NOT** use any alternative alignment (e.g. the ZTS bytes at `[0:10]`). Settlement **MUST** reject any `AssetID` with a non-zero byte in `[0:22]` (a `SubmitBatch`, `RelayMessage` or `SetAssetConfig` naming one is rejected at send validation) and **MUST** reject any non-canonical alignment. All conservation counters (§12.3) and `AssetFlowSummary` entries (§12.4, §21.6) are keyed by this canonical `AssetID`, so the single encoding guarantees one custody pot per real asset.

### 12.1a Per-contract custody ledger

`[NEW · security review C3 (ZR-SPEC-H01)]`

**Normative:** the STF **MUST** keep, for every contract and asset, a reserved balance leaf `custody[contract_id][asset]` in the domain's state tree, credited by each `claimed_deposit` delivered to the contract (§12.2) and debited by every `L1_WITHDRAWAL` and `L1_BURN` the contract emits. An input whose emitted debits exceed the emitting contract's balance **MUST** yield `RUNTIME_FAULT` with full rollback, in a post-execution step that precedes the `MaxBatchWithdrawal` check. A contract can therefore withdraw only value it received. No protocol message moves value between contracts; a runtime that offers one **MUST** move it through this ledger. The leaf is part of the state root, so a validity proof covers it; Settlement needs no change. Part B lists the ledger as a requirement on every runtime; for an EVM runtime its native balances satisfy it, with the bridge predeploy as the emitting contract.

> *Informative.* With one undivided pot per `(domain, asset)`, any deployed contract could withdraw other contracts' deposits under an honest executor, and a validity proof would attest such a batch, because the STF would have allowed it. The ledger is what makes the proof mean per-contract correctness: per-account correctness rests on this ledger and the proof together, not on any contract's honesty.

### 12.2 Deposits, withdrawals, delivery, claim and refund

`[CHANGED phase-1 §18.1a, §18.2, §18.5 · S1, §12.1a]`

> *Carried from phase-1 §18.1a, reconciled.*

**Normative:**

- Settlement custody is a single aggregate pot per (domain, asset). Settlement/Core **MUST** track only the aggregate custody counters `totalDeposited` and `totalReleased` (§12.3); it **MUST NOT** maintain a per-account or per-contract balance ledger of custodied assets.
- **Per-contract balances are STF state; per-account balances are contract state.** The STF keeps each contract's custody balance per asset (§12.1a). Who owns what inside a contract is recorded by the contract in its own state (§10). The WASM runtime has no protocol-level spendable balance and no balance or transfer host function (the host ABI is exactly the three imports of §C.2): value moves between accounts of a contract only by contract logic writing its own `StateDiff`.
- Value enters L2 only by being **delivered to a contract** that claims it: a `Deposit` (value, no application call) or a payable `CallL2` (value and call). A withdrawal leaves L2 only by a contract emitting an `L1_WITHDRAWAL` outbox message (§11.4), which the STF debits from that contract's custody balance; the message carries the L1 recipient, asset and amount and has **no protocol source-account field**, because the emitting contract is the source of truth for whose balance within it was debited.

> Settlement bounds the aggregate, the STF's ledger bounds each contract, and the contract accounts for its users; the proof covers the last two (§1, §12.1a). The **reference vault contract** is the minimal example of the contract side: a payable deposit credits `caller`, and a withdraw call debits it and emits the outbox message. It is example code to build on; it has no protocol role.

> *Carried from phase-1 §18.2, reconciled: relaying a withdrawal pays it (S1).*

**Normative:**

- A `Deposit` is a user send of a ZTS asset to Settlement carrying `{domainId, target_contract}` (§21.5) — value with no application call. Settlement **MUST** reject a `Deposit` carrying no value at send validation (`ErrInvalidTokenOrAmount`): with nothing attached it would only duplicate a `CallL2` with an empty payload. On the embedded receive, Core **MUST** increase `totalDeposited[domainId][asset]` (final on L1, so safe). The deposit is a canonical input that the runtime delivers to `target_contract` by running it with an empty application payload and the deposit in the input frame (`deposit_asset`/`deposit_amount`, §C.9); the contract accepts it via `claimed_deposit` and credits the depositor (`caller`) — or its own treasury — in its own state, and any unclaimed amount is refunded automatically (§12.2). Token burn/mint and descendant `ContractSend` mechanics already exist (`vm/vm.go`). If `target_contract` resolves to no deployed contract (no code at that `ContractID`), the input **MUST** fail `VALIDATION_FAILED`, and the full `deposit_amount` **MUST** be auto-refunded to the depositor per the §12.2 failure path; a deposit therefore can never strand against a non-existent or undeployed target. The same rule applies to a payable `CallL2` whose `target_contract` is undeployed. In the WASM runtime, for a `CallL2`, a `Deposit` or a `ChunkedInputFinalize` whose target is not reserved (§C.8), the runtime **MUST** read the target's executable `CodeHash` leaf (`0x0001`) and then its pre-instrumentation `code_hash` leaf (`0x0002`, §C.5), unconditionally and before deciding whether the target is deployed or looking up its code in the code store. An undeployed target's witness set (§14) is therefore exactly those two absent observations.
- A withdrawal is initiated by a contract emitting an L1-withdrawal outbox message (§11.4); the contract **MUST** debit the withdrawing account in its own state at emission, and the STF debits the contract's custody balance and faults the input if it is insufficient (§12.1a). Double-spend is therefore prohibited at the execution layer and proven.
- On `RelayMessage` of an `L1_WITHDRAWAL` from an accepted batch (§11.4), Core **MUST**, within that one receive: apply the withdrawal window (§21.9); increase `totalReleased[domainId][asset]` by the amount; check the conservation invariant (§12.3); and transfer the asset to the recipient with one descendant send. Acceptance of the batch is the only gate. There is no withdrawal delay, no release queue, no `pendingWithdrawalReserve` and no `ReleaseWithdrawals`: each relay is one account-block with one descendant send, so fan-out per L1 action is bounded by construction, and exits are ordered by who relays first. An `L1_BURN` follows the same steps with a `Burn` send to the token contract in place of the transfer.

> *Carried from phase-1 §18.5, reconciled.*

> Both value-entry methods deliver an attached ZTS value to a target contract. `Deposit` is the no-application-payload form (fund a contract / credit me, e.g. a contract owner funding their contract); payable `CallL2` is the with-payload form (invoke a method, optionally with value). Both are mechanically supported by the existing VM — an embedded `ReceiveBlock` already observes `sendBlock.TokenStandard` and `sendBlock.Amount` alongside the ABI call data (e.g. `LiquidityStakeMethod`), so one send can carry both value and a call.

**Normative:**

- A `Deposit` or `CallL2` account-block **MAY** carry an attached ZTS value (`sendBlock.TokenStandard`, `sendBlock.Amount`); a non-zero amount is a deposit for the input's `domainId` and `target_contract`. Settlement **MUST** reject at its receive an attached asset that is not custodyable for that domain: an embedded-owned asset with no `AssetConfig` for that (domain, asset) (§12.1). A user-issued asset is always custodyable. A rejected call is not an input (§4.6). A `ChunkedInputFinalize` carries no deposit: its attached ZNN is its fee (§8.2).
- On the embedded receive, Core **MUST** increase `totalDeposited[domainId][asset]` by the attached amount. This custody increase is **unconditional and final** (the L1 transfer has already settled) and is independent of the outcome of the off-chain call.
- The runtime **MUST** populate the input frame's `deposit_asset`/`deposit_amount` (§C.9) from the on-chain send (`zero32`/`0` when none) and route execution to `target_contract`.
- **Explicit claim.** The contract declares, in its returned `ContractEffects`, a `claimed_deposit : u256` (§11.1) — how much of `deposit_amount` it accepts into its own accounting and **MUST** credit in its own `StateDiff`. The runtime **MUST** cause `RUNTIME_FAULT` if `claimed_deposit > deposit_amount`, or if `claimed_deposit > 0` when `deposit_amount == 0`. A contract that claims `0`, ignores the deposit, or fails claims nothing. `claimed_deposit` is always present in the effects blob; a contract that does not set it emits `0`, and a blob that omits the field is `RUNTIME_FAULT` (§C.9).
- **Automatic refund of the unclaimed remainder.** After execution the runtime **MUST** refund `deposit_amount − claimed_deposit` (on `SUCCESS`) or the full `deposit_amount` (on any failure — the contract's effects, including any claim, are discarded per §11.1) to the depositor. The refund is a runtime-emitted `L1_WITHDRAWAL` outbox message (§21.4) with `recipient_l1 = the source account-block's L1 sender`, `asset_id = deposit_asset`, `amount = the unclaimed remainder`; it is appended to the input's outbox set and committed in `outboxRoot`, then paid by `RelayMessage` once its batch is accepted, conservation-bounded (§12.3) and replay-protected like any withdrawal (§11.4). A refund debits no contract's custody balance: the unclaimed amount was never credited to one (§12.1a). No refund outbox is emitted when the remainder is `0`.
- A contract therefore **cannot silently strand the unclaimed portion of a deposit**: anything it does not explicitly claim — because it failed, has no deposit logic, or claimed only part — is returned to the depositor automatically. The claimed portion is credited to the contract's custody balance (§12.1a), and the contract's own logic decides whose it is; the safe default (`claimed_deposit = 0`) is the do-nothing default.

> *Informative.* The L1 tokens never move during execution — they sit in Settlement custody throughout. "Claim" is bookkeeping: `claimed_deposit` is the amount the contract takes responsibility for (and must credit in its own state); the remainder has no owner in the contract-managed model (§12.2) and is therefore refunded out of the custody it already occupies, once its batch is accepted and the refund relayed. The only residual trust is a contract that *explicitly* claims and then mishandles the funds — equivalent to any contract bug over money it has accepted, which no settlement-layer rule can prevent. A heavier alternative (a persistent per-account *landing-zone balance* that accrues unclaimed deposits for the depositor to reclaim at will, rather than auto-refunding per input) is recorded in §22 should it ever be wanted; the per-input auto-refund here is the lighter form and needs no protocol balance ledger.

> **Validity-proof scope (normative).** The deposit-settlement step (frame population, claim evaluation, the custody-ledger credit, refund outbox emission) is part of the runtime's STF, not the contract's effects blob. The validity proof **MUST** cover this step: it is not sufficient to prove only "module + inputs ⇒ effects blob." The proof **MUST** additionally establish that `claimed_deposit` is within bounds, that the runtime correctly computed `deposit_amount − claimed_deposit`, and that the resulting refund outbox message (if any) is present at the correct `outbox_index` in the committed `outboxRoot`. All inputs to this check are available without new commitment structure: `deposit_asset`/`deposit_amount` are in the input frame (part of `input_data`), `claimed_deposit` is in the committed `ContractEffects`, and the refund outbox message is in the DA bundle.

---

### 12.3 Conservation invariant

`[CHANGED phase-1 §18.3 · S1, IMP-07; security review ZR-SET-H02]` Layer-two fee credits and burns are balance moves inside the per-`(domain, asset)` invariant; an `L1_BURN` debits custody like a withdrawal (§11.4).

> *Carried from phase-1 §18.3, reconciled: no pending reserve (S1), and a window cap beside the batch cap.*

**Custody mode `ESCROW`.** For every `ESCROW` (domain, asset), after every state-modifying Settlement operation the following **MUST** hold, and Core **MUST** revert any operation that would violate it:

```
totalReleased[domainId][asset] <= totalDeposited[domainId][asset]
```

> Implementation sketch (Core, every mutating path):
>
> ```go
> // pseudocode — runs after applying any deposit or release effect
> rel := store.TotalReleased(domainId, asset)
> dep := store.TotalDeposited(domainId, asset)
> if rel.Cmp(dep) > 0 {
>     return constants.ErrSettlementConservationViolated // revert; refund attached value via embedded rollback
> }
> ```

- **Containment caps.** For an embedded-owned asset two administrator-configured caps bound what a defect in the guest or the zkVM, which no proof can catch, can take before the administrator pauses (§17). `MaxBatchWithdrawal` bounds the contract-emitted withdrawals and burns of one batch: the STF applies it to each input and Settlement to the batch's proof-bound `assetFlowSummary` at `SubmitBatch` (§21.9). `MaxWindowWithdrawal` bounds the net outflow of the (domain, asset) within one withdrawal window and is applied at each release (§21.9). A defective batch can therefore release at most `MaxBatchWithdrawal + depositCredit` per asset, and any run of batches at most `MaxWindowWithdrawal` net per window. No bond covers that loss: the caps limit exposure, and the window is the time the administrator has to pause. A user-issued asset has neither cap (§12.1).
- Layer-one fees (§9.3) are held outside these counters. They never raise `totalDeposited`, and paying or burning them never touches `totalReleased`; their own guard is §16.4. Fee ZNN therefore can never back a withdrawal, and custody can never fund a fee payout.
- Aggregate over-withdrawal **MUST NOT** be possible and does not depend on the proof system or on any executor. Per-contract and per-account correctness rest on the validity proof and the custody ledger (§12.1a).

**Custody mode `MINTED` (representation asset, reserved, gated).** For a `MINTED` (domain, asset), three coupled invariants **MUST** hold after every mutating operation:

```
(peg-in backing)     mintedSupply[d][a]             <= provenForeignLocks[d][a]
(peg-out authority)  authorizedForeignRelease[d][a] <= burnedSupply[d][a]
(L1 circulation)     totalReleased[d][a] <= totalDeposited[d][a] + mintedSupply[d][a] - burnedSupply[d][a]
```

The third replaces the `ESCROW` invariant. A `MINTED` asset also circulates on L1 as a ZTS whose sole issuer is Settlement: a `kind=1` withdrawal to a Zenon address is released by `RelayMessage` minting the ZTS rather than transferring it from custody, and a `Deposit` or payable `CallL2` carrying the ZTS burns it at the receive. Both legs use the `ESCROW` counters and `AssetFlowSummary` reconciliation unchanged (§12.4); the invariant bounds L1 circulation by the representation supply still live in L2.

`provenForeignLocks` increases only on a replay-checked, verified foreign lock (§12.4); `mintedSupply` increases by an accepted batch's mint credit, never exceeding `provenForeignLocks`. `burnedSupply` increases by an accepted batch's burn debit; `authorizedForeignRelease` increases when `RelayMessage` processes a foreign peg-out authorization, never exceeding `burnedSupply`; a foreign release consumes exactly one `outboxId` (§11.4). Mint and burn **MUST** be gated on accepted batches only.

**Where the backing fact becomes Core-checkable.** `ESCROW` backing is an L1 `Deposit` event Core reconciles against natively (§12.4); a `MINTED` mint is backed by a *foreign* lock verified inside the STF, which Core never sees, so Core cannot reconcile a mint by deposit-event correspondence. The predicates above are well-defined safety properties, but the layer that *enforces* them depends on where the backing fact first becomes Core-checkable. Core **MUST** reject `custodyMode = MINTED` unless at least (a)+(b) hold:

- **(a) Economic floor.** A per-(domain, asset) `MaxBatchMint` cap (§19, Core hard-bounded, symmetric to `MaxBatchWithdrawal`) **MUST** bound per-batch mint exposure. No bond covers an over-mint; the cap bounds what one batch can mint, and (b) means a batch with an unbacked mint is never accepted (§6.3, §12.4).
- **(b) Proven execution.** `MINTED` **MUST** have `execProfile = ZK_VALIDITY` (§6.3): because the foreign-lock check is part of the STF, no validity proof exists for a batch with an unbacked mint, so Settlement rejects the batch. Pure `ATTESTATION` **MUST NOT** back a `MINTED` asset's aggregate solvency.
- **(c) Core-direct enforcement (strongest).** When `foreignProfile ∈ {COMMITTEE, ZK_CONSENSUS}` — a foreign fact Core can cheaply verify — Core **MUST** maintain `provenForeignLocks` itself by verifying the quorum signature or succinct proof when the lock is relayed (§12.4), making the mint side honesty-independent, as `ESCROW` deposits are; burns remain STF state secured by (b). This is unavailable under `LIGHT_CLIENT` (too heavy for Core), which is why `LIGHT_CLIENT` `MINTED` relies on (a)+(b).

> The honest statement: **`MINTED` aggregate solvency is only as strong as the layer that makes the foreign backing fact checkable to Core** — cap-bounded and proven under `LIGHT_CLIENT` + `ZK_VALIDITY`; under `COMMITTEE`/`ZK_CONSENSUS` the mint side becomes honesty-independent while burns stay proven by the validity proof. The foreign legs reconcile through `MintFlowSummary` (§12.4); the L1 legs through `AssetFlowSummary` (§12.4).

### 12.4 AssetFlowSummary, MintFlowSummary

`[CHANGED phase-1 §18.4 · R9]`

> *Carried from phase-1 §18.4, reconciled: the summary is proof-bound, so Settlement stores no deposit per input.*

**Normative:** each batch commitment **MUST** include a bounded `AssetFlowSummary` of ≤ `MaxAssetsPerBatch` entries `(AssetID, depositCredit, withdrawalDebit)` (encoding §21.6). Both columns are proof-bound: the guest derives `depositCredit` from the inputs it folds into the input hash chain (§4.8) and `withdrawalDebit` from the outbox it commits, and the summary is part of the public outputs (Part D §D.3). On `SubmitBatch`, Core **MUST** verify the summary's structure (§21.6) and apply the batch cap to it (§21.9); it compares nothing per input.

**`depositCredit` is the on-chain deposited amount** — the value locked into Settlement custody by the corresponding L1 `Deposit` or payable `CallL2` account-block, independent of whether the receiving contract claimed any or all of it. This definition reconciles against the L1 deposit events the input hash chain commits and does not depend on contract behaviour or execution outcome. `withdrawalDebit` includes all outbox withdrawals from the batch, including runtime-emitted deposit refunds (§12.2). The per-asset conservation identity is:

```
depositCredit − withdrawalDebit(incl. refunds) = net amount that stayed in L2
```

Settlement **MUST** also keep, per (domain, asset), the sum of `depositCredit` over all accepted batches, and reject a batch that would take it above the amount actually deposited for that domain and asset. Refunds are bounded by `depositCredit` and sit outside the batch cap (§21.9), so without this bound a commitment could claim credit that no deposit backs. Under `ATTESTATION` it is the only check on `depositCredit`; under `ZK_VALIDITY` the proof binds each batch's value as well.

This identity holds by construction across all deposit scenarios (success-partial, fail-full, partial-claim with refund) and **MUST** be stated explicitly in implementation documentation. Per-contract flows are bound inside the proof by the custody ledger (§12.1a), not by Settlement.

> *Carried from phase-1 §18.4a, reconciled. Reserved.*

**Normative:** a batch commitment at the later `protocol_version` that activates `MINTED` assets (§13) carries a `MintFlowSummary` of ≤ `MaxAssetsPerBatch` entries `(AssetID, mintCredit, burnDebit)` (encoding §21.6a), one per `MINTED` asset whose foreign legs the batch touched. `mintCredit` is the representation the batch created in L2 state against proven foreign locks; `burnDebit` is the representation the batch destroyed in L2 state to back its foreign peg-out authorizations (`kind=1`, §6.6). A domain holding any `MINTED` asset **MUST** submit commitments at that version. `AssetFlowSummary` keeps its meaning — L1 legs only — and **MAY** list a `MINTED` asset for its L1 deposits and withdrawals.

- **At `SubmitBatch`,** Core **MUST** verify that every entry names an asset registered `MINTED` for the domain, that `mintCredit` does not exceed that asset's `MaxBatchMint` (§19.3), and — under a Core-verifiable `foreignProfile` (`COMMITTEE`, `ZK_CONSENSUS`) — that the domain's cumulative accepted `mintCredit` does not exceed its cumulative Core-verified foreign locks, the `MINTED` counterpart of §12.4's deposit correspondence.
- **Core-verified locks.** Under a Core-verifiable `foreignProfile`, a foreign lock reaches the domain through `RelayForeignLock(domainId, asset, amount, foreignEventId, proof)`. Core **MUST** verify `proof` at the receive through the domain's registered verifier (§5.5), **MUST** reject a `foreignEventId` it has already recorded for the domain, and on acceptance **MUST** increase `provenForeignLocks` by `amount` and assign the account-block an input index like any input (§4.6). Under `LIGHT_CLIENT` the lock is verified only inside the STF, and `provenForeignLocks` increases by `mintCredit` when the batch is accepted; `MaxBatchMint` and the validity proof are then the only bounds, as (a) and (b) of §12.3 state.
- **At acceptance,** Core **MUST** apply the batch's `MintFlowSummary` — `mintedSupply += mintCredit`, `burnedSupply += burnDebit`. `RelayMessage` of a foreign peg-out authorization **MUST** increase `authorizedForeignRelease` and **MUST** be rejected if the peg-out-authority invariant (§12.3) would fail.
- Foreign peg-out authorizations count toward `MaxBatchWithdrawal` exactly as L1 withdrawals do (§21.9).

## 13. Batches and proofs

`[CHANGED phase-1 §19 · S1, S2, S3, R8, R9, Part D]`

> *Carried from phase-1 §19, reconciled.*

**Batch commitment (normative).** A batch commitment at `protocol_version = 2` contains, in canonical order: `protocol_version`, `outbox_version`, `damode_version` (the three version fields of §18, `u16` each, in this order); `domainId`; `batchId` (`u64`); `firstInputSeq` (`u64`), `lastInputSeq` (`u64`) (the batch's input-sequence bounds, §4.5); `preStateRoot`, `postStateRoot`; `receiptRoot`; `outboxRoot`; `DAHash`; `DAMode` (`u8`); `executorId` (`Address`, 20 bytes — the submitter, §21.0); `submittedAtHeight` (`u64`); `assetFlowSummary`; `feeTotal` (`u256`); `proofData`.

**Wire format (normative).** The commitment is encoded in the field order above using §21.0 primitives, with `assetFlowSummary` per §21.6 and `proofData : Bytes` in the verifier's format (Part D §D.4). The version fields are encoded **first**; an unrecognized `protocol_version` **MUST** be rejected before any other field is interpreted. This specification recognizes `protocol_version = 2` only: `1` is the Phase 1 testnet layout and **MUST** be rejected. Settlement **MUST** reject an `outbox_version` other than the one its `RelayMessage` parser implements and a `damode_version` other than the one fixed for the batch's `DAMode` (§18). `proofData` is never omitted: under `ZK_VALIDITY` it **MUST** be non-empty and at most the verifier's maximum proof size; under `ATTESTATION` (test networks, §6.3) it **MUST** be the zero-length `Bytes` encoding. A later `protocol_version` inserts `mintFlowSummary` between `feeTotal` and `proofData` and is reserved until a `MINTED` asset can be registered (§12.4). Core **MUST** reject any commitment with trailing bytes after `proofData`. The commitment has exactly one valid encoding. The self-versioned structures (`ExecutionResult`, receipts, the input frame, contract metadata) keep their in-band `u16`s for off-chain clients.

**Size and bounds.** A commitment **MUST** fit `MaxOnChainCommitmentSize` (15 KiB, §19.1 — sized so the commitment plus its ABI envelope fits `MaxDataLength`): roots, bounded metadata and the proof only. A batch **MUST NOT** exceed `MaxBatchInputs` and **MUST** be contiguous per domain (§4.6).

**SubmitBatch (normative).** The caller **MUST** be entitled under §6.2 at the receive height: the executor address of the domain's primary, whose pillar is active; after `T`, the executor address of any ACTIVE member; after `T₂`, on a `ZK_VALIDITY` domain, any address. Core **MUST** then verify, in this order:

1. no `PAUSE_SUBMIT` is in force for the domain (§17);
2. `protocol_version` and the two other version fields (above); `executorId` equals the caller; the wire `submittedAtHeight` is `0`;
3. `batchId` equals the domain's `nextBatchId` (`0` for the first batch, then one more per accepted batch), so no accepted batch can be overwritten;
4. contiguity against the stored cursor and Settlement's own assignment (§4.6): the batch consumes the ordinals `[consumedInputCount, consumedInputCount + n)` for some `n` in `[1, MaxBatchInputs]`, `firstInputSeq` and `lastInputSeq` equal the `globalInputIndex` of the first and last of them, read from the per-input records and never trusted from the wire;
5. commitment size;
6. `preStateRoot` equals the previous accepted `postStateRoot` of the domain, or the domain's `genesisStateRoot` for `batchId = 0`;
7. `assetFlowSummary` is well formed (sorted, no duplicates, no zero rows, §21.6) and within the batch cap for every capped asset (§21.9);
8. the public outputs (Part D §D.3) rebuilt from the commitment and Settlement's own state — `inputChainValue_after` read from the record at `lastInputSeq`, the caller as `submitter` — and `Verify(verifierId, verifyingKey, publicOutputs, proofData) = accept` for the domain's registry entry (§5.5). Under `ATTESTATION` this step is absent.

**Acceptance is finality (S1).** An accepted batch is final: its roots cannot be changed or removed by anyone, its outbox messages are relayable at once (§11.4), and there is no submitted state, no finalization height and no withdrawal delay. On acceptance Core **MUST**, in the same receive:

- store the batch entry (below), with the receive height (§4.6) as its `submittedAtHeight`. The executor cannot know that height when it encodes the commitment, so it sends `0`, and Core **MUST** reject any other wire value;
- advance the cursor: `consumedInputCount` by the batch's input count, `nextBatchId` by one;
- delete the per-input records of the consumed ordinals, at most `MaxBatchInputs` (§4.8);
- accrue `feeTotal` to the submitting pillar for the epoch of the acceptance height (§16.4), or burn it when the batch was submitted under the permissionless fallback;
- update `backlogSinceHeight` and the timed-out mark (§6.2).

Acceptance heights never decrease, which is the ordering the fee-epoch queue relies on (§16.4).

**Stored batch entry (normative).** An accepted commitment is stored as one entry per `(domainId, batchId)` (§5.4). `domainId` and `batchId` are its storage key rather than fields inside it. Of the three version fields the entry retains only `protocolVersion`. It carries `firstInputSeq`, `lastInputSeq`, the four roots, `DAHash`, `DAMode`, `submittedAtHeight`, `assetFlowSummary`, `feeTotal`, and `executorPillar` — the submitting executor's pillar name (§16.1), empty for a permissionless-fallback batch — in place of the wire `executorId`. Core **MUST** resolve `executorPillar` at `SubmitBatch` from the caller address it has already verified; recording the pillar rather than a position in the executor set keeps fee attribution exact however the set changes later. `proofData` is not stored: the proof was verified at acceptance and stays readable in the account-block that carried it. The stored entry is not a wire structure and has no state field.

**What the proof binds.** Every field of the commitment except `DAHash` and `DAMode` is bound by the proof, directly or through Settlement's own state: the public outputs (Part D §D.3) cover the sequence bounds, both state roots, the input chain value, `outboxRoot`, `receiptRoot`, the submitter, `feeTotal` and `assetFlowSummary`. `DAHash` and `DAMode` are outside the proof by decision (S4). The commitment carries no `inputRoot` and no batch `eventRoot`: an input is proven by the receipt that carries its `inputHash`, and an event by its receipt's per-input `eventRoot` (§11.2, §11.3), each under the proven `receiptRoot`.

---

## 14. Data availability

`[CHANGED phase-1 §20 · S4, IMP-04; security review ZR-SPEC-70]` The DA commitment and `inputSource` stay (S4); the bundle is the prover's witness source and the gateway's serving object. It is outside the proof.

> *Carried from phase-1 §20, reconciled.*

**Normative:**

- DA is commitment-only: Settlement **MUST** record `DAHash` and `DAMode` per batch and **MUST NOT** verify on-chain that the bundle is available. `DAHash` **MUST** be `SHA3-256` of the canonical execution data bundle, encoded exactly as defined below.
- The bundle for a batch **MUST** contain, per input: the canonical input data, the SMT witnesses for all keys read or written (including absent observations), and the per-input `ExecutionResult`. It **MUST NOT** be submitted on-chain; it is published off-chain and committed via `DAHash`.
- **Canonical bundle layout (normative).** The bundle is the concatenation, in **ascending `globalInputIndex` order**, of one `BundleInputRecord` per input in the batch, with no separators and no framing other than that defined here:

  ```
  BundleInputRecord :=
      globalInputIndex : u64
      inputData        : Bytes                          // canonical input encoding (§21.5)
      witnessCount     : u32
      witnesses        : witnessCount × WitnessEntry     // ascending by derivedKey, no duplicates
      executionResult  : Bytes                           // canonical ExecutionResult (§C.9), u32-length-prefixed
      chunkData        : Bytes                           // input_kind = 8 only: the assembled payload (§8.2); absent otherwise

  WitnessEntry :=
      derivedKey : bytes32                               // the §C.5 derived SMT key
      form       : u8                                    // 0 = absent · 1 = value · 2 = length and hash
      value      : Bytes                                 // form 1 only: the key's value in the input's pre-state
      valueLen   : u32                                   // form 2 only: the length of that value
      valueHash  : bytes32                               // form 2 only: SHA3-256 of that value
      proof      : Bytes                                 // §10.3 proof bytes against the input's pre-state root:
                                                         // presence for forms 1 and 2, absence for form 0
  ```

  Witnesses **MUST** cover every key observed during the input — every key read or written, and every absent observation (§C.9) — sorted ascending by `derivedKey` with no duplicates. The set of observed keys **MUST** be a deterministic function of the input and the pre-state alone. An implementation **MUST NOT** let a local cache, memoization, or any other node-local state change which keys are observed: a read the runtime performs on a cold node **MUST** also be recorded as an observation on a warm one, or two honest nodes would commit different `DAHash` values for the same batch. `DAHash = SHA3-256(concat(BundleInputRecord for each input, in ascending globalInputIndex order))`. The bundle has exactly one valid encoding; any reorder of records, omission of a witnessed key, or duplicate witness yields a different `DAHash` and is non-conformant. `chunkData` is present if and only if the record's `inputData` carries `input_kind = 8`, and holds exactly the payload assembled from the chunks Settlement accepted, which matches the input's `chunks_hash` and has its `total_size` as length; for a finalize that is `VALIDATION_FAILED` on its hash it does not hash to `payload_hash` (§8.2); every other record ends at `executionResult`. A decoder reads `input_kind` from `inputData` before reading past `executionResult`, so every record stays self-delimiting and a replayer holding the bundles needs no chunk account-block. The `form` of a `WitnessEntry` is fixed by the input's execution. It is `0` when the key is absent in the pre-state. It is `1` when the key is present and either the runtime read it itself (§C.4, §C.6, §C.8) or a `storage_read` of it paid its value-proportional charge in this input (§C.4). It is `2` for every other present key: one observed only by `storage_len`, one written without being read, and one whose `storage_read` ran out of gas at the value-proportional charge. A present-empty value (§10.3) is a zero-length `value` in form 1 and `valueLen = 0` in form 2, so it stays distinct from an absent key. A decoder **MUST** reject any other `form`, and a verifier **MUST** reject an entry whose form is not the one this rule gives. A leaf hash covers the value's length and hash (§10.2), so a form 2 entry is verified against its proof without the value. Nothing a replayer needs is missing from it: `storage_len`, the quota step (§C.6) and the write of a key use the length and the hash only. A replayer holding the bundle and the batch's `preStateRoot` can therefore re-execute every input from DA alone, verifying each entry against its proof before use.
- `DAMode` **MUST** be an explicit `u8`. The only approved value is `DAMode = 0`: best-effort off-chain publication, content-addressed by `DAHash` (the gateway serves bundles over HTTP, `EXECUTOR.md` §12), retrievable in chunks ≤ `MaxDAChunkSize`. Settlement **MUST** verify `DAMode` is in the batch domain's approved `DAMode` set (§5.2).

- **Bounds (normative).** A bundle record is bounded by what its input can pay for. An input witnesses at most `floor(max_input_gas / WitnessKeyGas) + 5 + (max_outbox_per_execution + 1) + floor((max_execution_result − 58) / 36)` keys. The terms are the keys its gas buys; the five fixed-size protocol leaves the WASM runtime reads itself (the code hash, pre code hash, owner, upgrade policy and quota keys, §C.4, §C.5), which an input with less gas than `WitnessKeyGas`, such as a `WASM_DEPLOYER` upgrade or deploy at gas 0, does not pay for; the custody-balance leaves of §C.4 step 4a, one per asset of the contract's withdrawals and burns plus the deposit asset, which carry no witness charge; and the most `StateDiff` entries `max_execution_result` can hold, where 58 is the encoded size of an `ExecutionResult` with no entry, event, outbox message or return data, and 36 the smallest `StateDiff` entry. The terms overlap for a key that is paid for, read and written, so the sum never falls below an honest record. Each entry is at most a 32-byte key, a value of `max_state_value_size` and one proof of at most 8 293 bytes (§10.3). The values of its form 1 entries total at most `32 × floor(max_input_gas / g) + 113 + 32 × (max_outbox_per_execution + 1)` bytes, where `g` is the per-32-byte price of `storage_read` in the domain's gas table. The 113 bytes are the fixed-size protocol leaves the WASM runtime reads itself: the code hash, pre code hash and owner at 32 bytes each, the upgrade policy at 1 and the quota at 16. The last term is the custody-balance leaves at 32 bytes each, a `runtimeConfig` term and not a constant. Its `executionResult` is at most `max_execution_result`, its `inputData` at most `max_call_payload` plus the fixed fields, and its `chunkData` at most `max_chunked_payload`. A decoder **MUST** reject a record that exceeds any of these for the domain's `runtimeConfig` before allocating for it, and the gateway **MUST NOT** serve one. Under `metering_version = 2` the proofs of one record hold at most `floor(max_input_gas / WitnessLevelGas) + 512` siblings (§C.4). With the WASM defaults (§19.2) and the starting values of §C.4 a record is at most ≈ 2.1 MiB and a 64-input bundle ≈ 134 MiB; the executor's batch budget (§16.5) keeps real bundles far below that.

> Limitation (**MUST** be disclosed): nothing on-chain enforces availability. Under `ZK_VALIDITY` an unavailable bundle cannot make an accepted batch wrong — the proof stands without it — but it withholds the state a successor needs: another executor can no longer build on the batch without re-deriving the domain's state from L1 inputs, which is always possible (DT-4) and takes a replay.

---

## 15. Finality

`[REMOVED phase-1 §21 · S1]` Acceptance is finality (§13): there is no finalization height, no submitted state and no withdrawal delay. The users' exit window before a runtime change is the runtime-upgrade delay (§6).

## 16. Executor model

### 16.1 Identity

> *Carried verbatim from phase-1 §22.1.*

**Normative:**

- An executor is a pillar registered in the pillar contract, identified by its **pillar name**, together with an **executor address** the pillar chooses. The executor address signs `SubmitBatch`. It **MAY** differ from the pillar's `BlockProducingAddress`, so executor software never needs the producer key.
- One pillar holds at most one registration.
- A member is **ACTIVE** — eligible to submit — only while its pillar is active in the pillar contract and its registration has not been removed. Core **MUST** re-check pillar activity at every `SubmitBatch` (`context.MomentumStore().GetActivePillars()`), and **MUST** reject a batch from the executor address of a revoked pillar.
- Operator rewards are credited to the pillar's `RewardWithdrawAddress`, read from the pillar contract at settlement (§16.4). They are never credited to the executor address or the producer address.

### 16.2 Registration

`[CHANGED phase-1 §22.2]` The Phase 2 form is active: `RegisterExecutor(executorAddress)` from the pillar's `BlockProducingAddress`, no administrator. A pillar has at most one executor address and **MAY** replace it; the member keeps its timed-out mark. An executor address **MUST** be rejected when another pillar's member holds it, including a revoked pillar's, so the first registration of an address wins and an executor **MUST** check that the member naming its address is its own pillar's before it submits. Members are ordered by storage key, that is, by the SHA3-256 of the pillar name (§6.2). No method removes a member; a revoked pillar's member stops being ACTIVE (§16.1). A domain's activation height — its registration, or its return from `PAUSED` to `ACTIVE` — is followed by a grace period of `DomainActivationGrace` momentums during which a fallback batch on that domain marks no member timed-out.

### 16.3 Submission and attribution

`[CHANGED phase-1 §22.3 · S2, S3]` Proofs bind to the submitter (Part D §D.3).

> *Carried from phase-1 §22.3, reconciled.*

**Normative:**

- `SubmitBatch` **MUST** come from an address entitled under §6.2: the primary's executor address, any ACTIVE member's after `T`, any address after `T₂` on a `ZK_VALIDITY` domain. The wire commitment's `executorId` **MUST** equal the caller, and so **MUST** the proof's `submitter` (Part D §D.3): a proof one party produced cannot be submitted by another.
- Core **MUST** record the submitting pillar's name in the stored batch entry, or leave it empty for a permissionless-fallback batch (§13). Fee attribution reads that field, so it stays exact across later registration changes.

### 16.4 Fee settlement

`[CHANGED phase-1 §22.4 · S1, R9, S3]`

> *Carried from phase-1 §22.4, reconciled: an epoch settles once it has ended, and the amount accrued is the batch's proof-bound `feeTotal`.*

Layer-one fees (§9.3) are earned by the batch that carries the input, recorded per epoch, and paid once the epoch has ended. There is no separate locked balance.

**Normative:**

- **Under `ATTESTATION`.** No proof binds `feeTotal`. Core **MUST** cap accrual at the fees collected and not yet accrued, network-wide, so `burned + credited ≤ accrued ≤ collected` holds whatever a commitment claims. Within that cap a submitter can over-claim: it can take fees collected for inputs of other domains that no batch has consumed yet, and the shortfall falls on the next honest batch. The loss is bounded by the fees collected and ends when validity proofs bind `feeTotal`.
- **Accrual.** On accepting a batch, Core **MUST** add the batch's `feeTotal` (§13; bound by the proof to the fees its inputs paid, Part D §D.3) to the pending amount for `(E, pillar)`, where `E = submittedAtHeight / FeeEpochMomentums` (integer division, §19.1; a height-based epoch, independent of the time-based epochs of emission rewards) and `pillar` is the submitting pillar. For a permissionless-fallback batch, which has no pillar, Core **MUST** add `feeTotal` to `E`'s burn amount instead (§6.2). Core **MUST** append `E` to the queue of pending epochs when `E` is newer than the queue's last entry. `submittedAtHeight` is the acceptance height Core records (§13), and acceptance heights never decrease, so the queue stays in ascending epoch order without sorting.
- **The `Update` crank.** `Update()` takes no argument, is permissionless, and is rate-limited by `UpdateMinNumMomentums` like every embedded `Update`. Each accepted call settles at most one epoch: the epoch at the head of the pending queue. Epochs with no accruals are never queued, so periods without batches cost nothing to crank through. The head epoch `E` is settleable once `E` has ended: every batch it holds is final from its acceptance (§13). An unsettleable head holds back every later epoch.
- **When `Update` does not settle.** If the head is not settleable, the queue is empty, a global `PAUSE_RELAY` is in force, or the guard below would be broken, `Update` **MUST NOT** settle, and **MUST** still succeed and consume its rate limit. An error would roll the rate limit back and invite a resend every momentum.
- **Settling an epoch.** For each pillar with a pending amount `P` in `E`, Core **MUST** compute `burn = floor(P × FeeBurnShare / 100)`, credit `P − burn` to the `RewardDeposit` of that pillar's current `RewardWithdrawAddress`, and add `burn` to the epoch's burn total, which starts at the epoch's fallback burn amount. When the pillar is not active at settlement (absent from `GetActivePillars()`), the whole of `P` is burned: a pillar that revokes forfeits its unsettled fees. Core **MUST** then burn the epoch's burn total with a single descendant ZNN burn send, delete `E`'s pending records and remove `E` from the queue. Apart from the fallback burn amount it starts from, the burn total is computed and spent within the call and is not stored. The work is bounded by the size of the executor set (§6.2).
- **Collection.** `CollectReward()` **MUST** pay the caller's accrued ZNN `RewardDeposit` from Settlement's own balance with one descendant send, then zero it. It **MUST NOT** mint: these rewards are paid from fees already collected, unlike the emission rewards other embedded contracts mint.
- **Conservation guard (always in force).** Core **MUST** maintain `totalFeesCollected`, `totalFeesBurned`, `totalFeesCredited` and `totalRewardsCollected`, and **MUST NOT** perform any settlement or collection after which `totalFeesBurned + totalFeesCredited > totalFeesCollected` or `totalRewardsCollected > totalFeesCredited`. A blocked settlement leaves the epoch at the head of the queue for a later `Update`; a blocked collection fails with an error. Together with §12.3 this means fee payouts can never draw on custodied funds, whatever the administrator does.
- **Pause.** While a global `PAUSE_RELAY` is in force (§17), `Update` **MUST NOT** settle and `CollectReward` **MUST** fail with an error. A per-domain `PAUSE_RELAY` halts neither: fees accrue per epoch and pillar, not per domain. Pause **MUST NOT** cancel, reduce or redirect any pending or credited amount. Once the global `PAUSE_RELAY` has ended, epochs settle in ascending order exactly as before.

> *Informative.* Pillars send `Update` to every contract in `types.EmbeddedWUpdate` automatically (`pillar/worker_updater.go`); listing Settlement there makes settlement run without anyone having to crank it. A bug that every implementation shares is invisible to cross-checks between them; the pause lets the administrator stop payouts and burns — both irreversible — while it is investigated. The guard is the backstop that needs no administrator: it catches any bug that would pay out more than was collected.

### 16.5 Proving

Each executor proves its own batches on CPU hardware; the S3 reference tier and `T₂` are set by R2 (Part D §D.1). Prover networks are an operator convenience, not a protocol dependency. Reference tier `R2` = 8 vCPU / 32 GB (one 64-input batch of typical inputs ≈ 24 min end to end, ≈ 0.045 tx/s per prover); 4 vCPU / 16 GB with a 16–24 GB swapfile is the minimum that completes a Groth16 proof. Consecutive batches may be proved on separate machines in parallel; only submission is ordered, so throughput scales with prover count and latency does not. Prover settings `ELEMENT_THRESHOLD ≤ 2²⁶` and single `SP1_WORKER_*` pools bound core-proof memory at ≈ 15 GiB.

**Batch sizing is the executor's proving budget, not a protocol rule.** Settlement bounds a batch by `MaxBatchInputs` and the order of the backlog (§4.6); within that the executor **MAY** close a batch early. The reference policy (`EXECUTOR.md` §5.1): close the batch when adding the next input would take the sum of `plasma_limit` over the batch above `maxBatchGas = 2 × max_input_gas`, or the distinct modules it loads above `maxBatchModules = 8`; a single input always fits because `max_input_gas ≤ maxBatchGas`. Under the proving-weighted table a full budget is ≈ 25 M sp1_gas ≈ 15 min of core proving on `R2`, so a batch always proves within `T`. The guest compiles each distinct module once per batch, so the compile cost of a popular contract is paid once per batch in proving terms however many inputs call it (gas still charges `CodeGas` per call, §C.4). Both values are executor configuration and may differ per operator; they are not in `runtimeConfig` and not checked by Settlement.

## 17. Administration and emergency controls

`[CHANGED phase-1 §23 · S1, S3, R8; security review ZR-ADM-H01, ZR-SPEC-06, ZR-SPEC-14, ZR-SPEC-16]`

> *Carried from phase-1 §23, reconciled: no escape hatch and no withdrawal delay; time challenges and pauses expire.*

> Zenon L1 has no on-chain multisig primitive, so a `k`-of-`n` authority cannot be expressed on-chain. Settlement's administrator is therefore a **single network administrator address** — the `types.NetworkAdmin` symbol carried in the node binary — the address Settlement gates its admin-only methods on today, and the address other administrator-gated contracts are intended to consolidate onto once the network-admin design lands there; that consolidation has not shipped, and bridge, liquidity and the spork contract still gate on their own separate addresses (§19.3). Settlement holds no administrator of its own: it gates directly on that global symbol from its first block, so it has no per-contract key to lose, compromise, or recover, and exposes no method of its own that installs, replaces, or recovers an administrator. **The stated goal remains to move this control to a multisig or governance contract once one exists**; because the authority is one address rather than per-contract storage, that migration repoints the address and needs no Settlement change.

**Normative:**

- Settlement Periphery **MUST** be controlled by the **network administrator address** (`types.NetworkAdmin`, `common/types/address.go`). Admin-gated methods **MUST** verify that the sending address equals the network administrator address and otherwise reject with `ErrPermissionDenied`. This authority check **MUST** be enforced at receive time, before any state write, and implementations **MUST NOT** move it after one. Settlement **MUST NOT** store an administrator address of its own, and **MUST NOT** expose a method that changes the network administrator. The administrator controls Periphery only; Core is node-binary and unreachable by the administrator (§5.2).
- Periphery changes **MUST** be time-challenged (`settlementTimeChallenge`, `vm/embedded/implementation/settlement.go`), so users can observe a pending change and exit before it activates:
  - after `SoftDelay`: `SetPeripheryConfig`, an asset's first `SetAssetConfig` and any later one that leaves `MaxBatchWithdrawal` as it is, `SetApprovedDAModes`, and a `SetDomainConfig` that raises the runtime-upgrade delay;
  - after `AdministratorDelay`: `RegisterVerifyingKey`, and a later `SetAssetConfig` that raises `MaxBatchWithdrawal`;
  - after the domain's runtime-upgrade delay (§6): a `RegisterDomain` reconfiguration that changes `runtimeConfig` or `profileConfig`, and a `SetDomainConfig` that lowers the runtime-upgrade delay.

  Initial registration of a domain carries no prior depositors and is exempt, and a change of `status` takes effect at once (§6). `SoftDelay` and `AdministratorDelay` are **fixed Core constants** — `MinSoftDelay` (one epoch of momentum heights) and `MinAdministratorDelay` (twice that) — applied directly by the method. Settlement holds no Periphery delay field for them, offers no per-method delay configuration, and gives the administrator no lever over either value. Emergency pause is the single exception and **MUST** take effect immediately (below).
- A pending time challenge **MUST** be keyed by method and scope, so changes to different scopes never restart each other: the method name alone for network-wide methods (`SetPeripheryConfig`, `RegisterVerifyingKey`); the method name and `domainId` for `SetDomainConfig`, `SetApprovedDAModes` and a `RegisterDomain` reconfiguration; the method name, `domainId` and `AssetID` for `SetAssetConfig`. Within one scope, at most one change is pending: re-invoking with different parameters restarts the challenge rather than queueing a second one.

> *Informative.* Settlement keys a challenge by the hash of its scope string (`settlementChallengeKey`, `vm/embedded/definition/settlement.go`): the method name, suffixed with its scope, for example `SetAssetConfig/<domainId>/<assetId>`.

- **Challenge validity window.** `[NEW · security review ZR-ADM-H01]` A pending challenge that started at height `s` with delay `D` can be completed only at a height `h` with `s + D ≤ h ≤ s + D + ChallengeValidityWindow`. After that it has lapsed: Core **MUST** treat it as absent, so the next call with the same parameters starts a new challenge instead of completing the old one. `ChallengeValidityWindow = MinSoftDelay` (one epoch). A change that was announced and then left pending therefore cannot be completed long after anyone stopped watching it.
- **Challenges under pause.** A pending challenge **MUST NOT** complete while a pause of either scope covers it: a global pause covers every challenge, and a domain's pause covers the challenges of that domain. Its due height is its delay counted from the later of its start height and the end of every covering pause, a pause still in force counting with its end at its set height plus `MaxPauseDuration`. Its notice period therefore runs again in full from the end of the last such pause, and its validity window follows from that due height. When `SetPause` accepts a set, Core **MUST** first delete every stored challenge the pause's target covers that is no longer pending, so a later pause cannot make a lapsed challenge pending again.
- Core **MUST** enforce immutable hard bounds on Periphery values, independent of the administrator: a non-zero floor and a ceiling on `MaxBatchWithdrawal` and on `MaxWindowWithdrawal`, with `MaxWindowWithdrawal ≥ MaxBatchWithdrawal`, and the rule that a new `MaxBatchWithdrawal` below the value in force **MUST** be rejected for as long as the domain is registered, whatever its `status` (§21.9); the floor on the runtime-upgrade delay (§6); the bounds on `T` and `T₂` (§6.2); the floors and ceilings on the fee prices (§9.3); and the bounds on `runtimeConfig` (§19.1). The predicates and their bound holders live in `vm/constants/settlement.go`. An out-of-bounds value **MUST** be rejected at send validation with `ErrForbiddenParam`, never silently clamped. Concrete bound values are pre-mainnet (§19.3); the existence and enforcement of bounds are normative — **even a compromised administrator cannot exceed them**.
- The administrator **MUST NOT**: alter accepted roots, receipts or balances; alter canonical input order or `globalInputIndex`; move custody; cause an unproven batch to be accepted on a `ZK_VALIDITY` domain; move collected fees other than by the §16.4 settlement rules; or change SMT structure, key derivation, serialization formats, status-code semantics, or contract-identity derivation (Core, protocol and program constants, changeable only by a release or a runtime upgrade). These prohibitions hold by construction: `SetPeripheryConfig`, `SetDomainConfig`, `SetAssetConfig`, `SetApprovedDAModes` and `SetPause` write only the Periphery configuration records, the approved-`DAMode` sets and the pause-state records; `RegisterVerifyingKey` appends a registry entry; `RegisterDomain` writes the domain registry, within the bounds and delays this section and §6 state. No admin-gated method writes the batch chain, the input cursors, chain values and counters, the conservation counters, the withdrawal-window records, the chunked-input records, the processed-outbox set, the executor set, the fee accounting, or any `RewardDeposit`. `RegisterExecutor` is not an administrator method: a pillar registers its own executor address (§16.2).

**No escape hatch.** `[REMOVED phase-1 §23 · S3]` Phase 1 let the administrator initiate forced withdrawals for a stalled domain. No such method exists. A domain whose executors stall is advanced by any member after `T` and by anyone after `T₂` (§6.2), each with a proof, and a withdrawal needs only that its batch be accepted and the message relayed. Liveness of exits therefore rests on proving being open to anyone (S3, Part D §D.1), not on the administrator.

**Emergency pause (normative).** `[CHANGED · security review ZR-SPEC-06, ZR-SPEC-14]` An emergency pause **MUST** exist in Core, activatable by the network administrator through `SetPause` — mirroring the bridge `Halt`/`Unhalt` pattern — and **MUST** take effect immediately, with no time-challenge. It has two independently settable scopes, each applicable globally or per domain:

- `PAUSE_SUBMIT` halts `SubmitBatch` and input admission. While it is in force for a domain, Settlement **MUST** reject at the receive every input method, `ChunkedInputStart` and `ChunkedInputChunk` addressed to that domain; a rejected call is not an input and its attached value is returned (§4.6). No backlog can therefore build behind a pause, no deposit can enter a domain whose batches are halted, and the fallback clocks do not run (§6.2). A chunked input's expiry clock does run, so a pause that outlasts a pending record's window voids it (§8.2).
- `PAUSE_RELAY` halts `RelayMessage` — and with it every withdrawal and burn — and, when set globally, fee settlement by `Update` and `CollectReward` (§16.4). It is reserved for an active asset-safety defect (§21.10).

Each call names exactly one scope, one target (global, or a single `domainId`) and one activation state; a scope is in force for a domain when it is in force globally **or** for that domain. `PAUSE_RELAY` **MUST NOT** be implied by `PAUSE_SUBMIT`: messages of accepted batches **MUST** remain relayable until `PAUSE_RELAY` is explicitly set. Pause **MUST NOT** rewrite history or alter roots, receipts, balances, conservation counters or canonical order. Both scopes at both granularities **MUST** be durable, publicly readable on-chain records, with the height each was set, so activation, deactivation and expiry are observable. Closing a domain to new value while its exits stay open is its `PAUSED` status, not a pause scope (§4.1, §6).

- **Expiry.** A pause set at height `p` is in force only while `height < p + MaxPauseDuration`; it lapses by itself and needs no call to end. Setting a scope that is already in force for the target **MUST** be rejected, so a pause cannot be extended. A record whose pause of a scope has ended, lifted or lapsed, **MUST NOT** be set again for that scope until `PauseCooldown` momentums have passed. A set for a domain checks the global record and the domain's own record; a global set checks the global record only, so it **MAY** be set while a domain's own pause of the scope is in force or cooling down, and it leaves the domain's record and end height unchanged. One domain can therefore stay halted under one scope for up to `2 × MaxPauseDuration` momentums in a row: a domain pause, then a global pause set at the first momentum after it lapses. `MaxPauseDuration = 7 × MomentumsPerEpoch` and `PauseCooldown = MomentumsPerEpoch` are Core constants (pre-mainnet values, §19.3). A halt longer than that is a node release behind a spork, which is the only authority that can hold exits closed.

> *Informative: how the administrator address changes, and what bounds it meanwhile.* The network administrator address is a build-time value in the node binary, in the same class as the network's spork addresses. Rotating it (after key loss, after key compromise, or to hand control to a multisig or governance contract address) is a node release that changes the value plus an activation spork. Because the administrator gate is evaluated when an administrator call is executed, and execution results are re-derived when a node syncs, a rotation **MUST** select the authority by the height at which the new value takes effect, so that calls authorised by the previous address still re-execute to the same result. There is no on-chain break-glass and no on-chain rotation ceremony, which is why Settlement exposes no method that changes the address and stores nothing to recover. Until a migration lands, only one of the constraints on the single key is fully custody-independent: the **Core hard bounds**, which no administrator value can exceed regardless of key custody. The **time-locks** are not: `PAUSE_RELAY` takes effect with no delay (above) and halts `RelayMessage`, so a compromised key can suspend the exit window the time-locks are meant to guarantee, and delay, though never redirect, executor pay (§16.4). Pause expiry bounds that: one domain is halted for at most `2 × MaxPauseDuration` momentums in every `2 × MaxPauseDuration + PauseCooldown`, never indefinitely (`../research/bridges.md` §C.2). Neither rotation nor migration requires a Settlement storage migration: Settlement keeps no administrator record to migrate.

---

## 18. Versioning

The domain's program key binds the STF and every encoding behind `postStateRoot`, `receiptRoot` and `outboxRoot`. Settlement therefore enforces three version fields: `protocol_version` (the commitment's own layout, parsed before the proof), `outbox_version` (its `RelayMessage` parser decodes outbox messages on-chain) and `damode_version` (the bundle is outside the proof under S4). `runtime_profile_version`, `metering_version`, `serialization_version`, `statediff_version`, `executionresult_version` and `receipt_version` leave the commitment; where a structure carries its own `u16` it keeps it for off-chain decoders. A change to any of the six is a program-key change (Part D §D.5), not a Settlement release.

> *Carried from phase-1 §24, reconciled.*

**Normative:**

- The batch commitment **MUST** carry three explicit `u16` version fields, first in its canonical encoding: `protocol_version`, `outbox_version`, `damode_version` (§13). At mainnet activation `protocol_version = 2`, `outbox_version = 1` and `damode_version = 1`. Nothing is deployed before the activation spork, so a format change made before it updates the format in place and bumps no version; versions count changes after activation only.
- The structures the proof binds keep their own `u16` where they have one — `executionresult_version`, `receipt_version`, the input frame's and contract metadata's version, `runtime_config_version` (§21.13), `public_outputs_version` (Part D §D.3) — and `metering_version` names the gas table a program implements (§C.4). None of them is in the commitment and Settlement checks none.
- The semantics-defining domain fields of §6 — `runtimeKind`, `genesisStateRoot`, `runtimeConfig`, `domainClass`, `inputSource`, `execProfile`, `foreignProfile`, `profileConfig` and `chainBinding` — are folded into the derived `stfSpecHash`; changing any that can change is a runtime-semantics change under the domain's runtime-upgrade delay (§6).
- Settlement **MUST** reject a batch commitment whose `protocol_version` it does not recognize, and one whose `outbox_version` or `damode_version` differs from the value fixed for the recognized `protocol_version`. Clients and the executor **MUST NOT** silently interpret an unknown-version structure (unknown == reject).
- A version increment that changes any on-chain-committed format **MUST** be accompanied by a migration specification. A change of the L2 tree's hash or shape after activation (§10.2) **MUST** be a one-time versioned state migration; before activation it is a change in place.

---

## 19. Constants

`[CHANGED phase-1 §25 · IMP-03, IMP-04, S1; security review]`

### 19.1 Protocol constants (Settlement-enforced or tree-defining)
`MaxDataLength` 16 KiB · `MaxOnChainCommitmentSize` 15 KiB · `MaxBatchInputs` 64 (per protocol, not per domain) · `MaxAssetsPerBatch` 16 · `MaxMerkleProofDepth` 22 · `MaxChunkSweepPerStart` 2 · `MaxChunkData` 15 KiB · `ChunkedInputExpiryWindow` 2 880 · `MaxOutboxPayloadSize` 8 KiB · `MaxStateKeySize` 32 · `FeeBurnShare` 30 · `MaxVerifyingKeySize` 32 bytes (a registry entry holds a program key hash; a verifier embeds anything larger, §5.5) · `MaxProofSize` 1 KiB (Part D §D.4) · `MaxDAChunkSize` 16 KiB · `FeeEpochMomentums` one epoch (the fee epoch of §6.2 and §16.4) · `MinSoftDelay` one epoch, `MinAdministratorDelay` two (§17) · `MinRuntimeUpgradeDelay` two epochs (§6) · `ChallengeValidityWindow` one epoch (§17) · `MaxPauseDuration` seven epochs, `PauseCooldown` one (§17) · `WithdrawalWindow` one epoch (§21.9) · `MaxRuntimeValueCeiling` (bounds the three byte-size `runtimeConfig` fields; pre-mainnet). An epoch here is `MomentumsPerEpoch` momentum heights.

### 19.2 `runtimeConfig` defaults for the WASM domain
`max_call_payload` 8 KiB · `max_input_gas` **2 × 10⁶** (under the proving-weighted table of §C.4 one input is ≈ 12 M sp1_gas ≈ 9.5 min of core proving on `R2`; it bounds the work an honest executor can be compelled to prove in one batch, since batch boundaries are the executor's choice — §16.5; an `ATTESTATION` test domain under `metering_version = 1` uses 10⁸, the value its table was sized for) · `max_return_data` 4 KiB · `max_execution_result` 32 KiB · `max_state_value_size` 16 KiB · `max_events_per_execution` 64 · `max_event_data_size` 1 KiB · `max_topics_per_event` 4 · `max_outbox_per_execution` 32 · `max_chunked_payload` 256 KiB · `storageFees` `SETTLEMENT_QUOTA`.

### 19.3 Pre-mainnet parameters

`[CHANGED phase-1 §25.2 · S1, IMP-04, R2, R4; security review]`

Not final in this specification; each **MUST** be set before mainnet, bounded by Core hard bounds (§17) where noted. The bound holders and their predicates live in `vm/constants/settlement.go`: the floors and the existence and enforcement of the bounds are normative, while the concrete ceilings carried there today are placeholders.

| Parameter | Notes |
|---|---|
| `znnPerByteOfPayload`, `znnPerByteOfState` | Layer-one fee prices in ZNN (§9.3), Periphery values within Core floors and ceilings; both floors non-zero |
| `MaxBatchWithdrawal`, `MaxWindowWithdrawal` | Per (domain, embedded-owned asset), within Core floor and ceiling, `MaxWindowWithdrawal ≥ MaxBatchWithdrawal` (§12.3, §21.9) |
| `WithdrawalWindow` | The window `MaxWindowWithdrawal` applies to; proposed one epoch: long enough for the administrator to see a defect and pause |
| `MaxBatchMint` (reserved; `MINTED` only, §12.3) | Per-batch mint cap per (domain, asset), Core floor and ceiling, symmetric to `MaxBatchWithdrawal`; unused until the bridge framework activates |
| Runtime-upgrade delay | Per domain, at or above `MinRuntimeUpgradeDelay` (§6) and at or below a Core ceiling beside that floor, `WithdrawalDelayMax` (14 epochs) today, which keeps a challenge's due height from wrapping; the users' exit window, for as much embedded-owned custody as the window cap releases inside it (§6, §21.9) |
| `max_input_gas` | Per domain in `runtimeConfig` (§19.2). It bounds the per-input execution trace a validity proof must cover; changing it is a runtime upgrade |
| `T`, `T₂` (§6.2) | Per protocol, in momentum heights; Core bounds `60 ≤ T ≤ MomentumsPerEpoch / 4` and `2T ≤ T₂ ≤ MomentumsPerEpoch`, so no administrator value can keep a fallback from opening within a fee epoch, the epoch over which the rotation and a fallback's tenure run (§17); the two ceilings are placeholders like the others. `180` / `540`, from R2 on tier `R2`: `T` covers proving one `max_input_gas` input plus the Groth16 wrap with margin; `T₂ − T` covers a fallback member re-running and proving the batch. The worst case is one input, not `MaxBatchInputs` of them, because the executor closes a batch when its proving budget is reached (§16.5) |
| `DomainActivationGrace` | Momentums after a domain's activation during which a member not yet serving it is not marked timed-out (§16.2) |
| `VerifierPlasma` | The fixed plasma a `SubmitBatch` pays for verification, from ≈ 1.3 ms of single-threaded `groth16.Verify` against go-zenon's time-per-plasma calibration (Part D §D.4) |
| `MaxPauseDuration`, `PauseCooldown`, `ChallengeValidityWindow`, `MinRuntimeUpgradeDelay` | Proposed values in §19.1; fixed with the audit (§17, §6) |
| `MaxRuntimeValueCeiling` | Core ceiling, 1 MiB today, on four `runtimeConfig` fields: `max_execution_result`, `max_state_value_size`, `max_event_data_size` and `max_chunked_payload`. The last bounds the chunk records one Finalize or expiry sweep reads and deletes to 70 (§8.2) |
| `MaxOutboxPerExecutionCeiling` | Core ceiling, 255, on `runtimeConfig.max_outbox_per_execution`; a higher value is rejected at send validation. A batch then holds at most `MaxBatchInputs × 256` = 16 384 outbox messages, which bounds what an executor holds for relay |
| Network administrator address | The single global `types.NetworkAdmin` symbol — the address Settlement gates its admin-only methods on, and the address every other administrator-gated contract is intended to consolidate onto once the network-admin design lands there; that consolidation has not shipped, and bridge, liquidity and the spork contract still gate on their own separate addresses (§17). Settlement stores no administrator of its own. It is a build-time value, so the address carried in the released binary **MUST** be confirmed before mainnet activation |

---

### 19.4 WASM-internal caps

Part C §C.7.

## 20. Security properties

`[CHANGED phase-1 §26 · DT-5, S1, S4]`

> *Carried from phase-1 §26, reconciled.*

**Normative:**

- **Sequencing integrity.** The executor **MUST NOT** reorder, skip, or privately insert inputs; canonical order is fixed by L1 (§4.4); omission yields a non-contiguous batch rejected on-chain (§4.6); a `CallL2` in a confirmed momentum is force-included (§4.2). The input hash chain binds the proof to exactly those inputs (§4.8).
- **MEV.** Executor-level sandwiching/reordering is structurally prevented (no ordering discretion; non-canonical batches rejected). *Informative:* L1 inclusion-timing, application-level, oracle-timing, and cross-domain arbitrage MEV are out of scope (L1- or application-layer concerns).
- **Replay.** L1-originated inputs are non-replayable (tied to a unique confirmed account-block, and for the WASM runtime to `chain_id`, §21.5, §C.3); outbox messages are non-replayable via unique `outboxId` + `processedOutbox` (§11.4).
- **Determinism.** Execution **MUST** be deterministic per the runtime's rules (§C.1 for WASM) and §10; any implementation producing a different `postStateRoot` for the same input and witnessed pre-state is non-conformant, and cannot produce a proof.
- **Correctness.** Every accepted batch of a `ZK_VALIDITY` domain is proven: per-contract and per-account correctness rest on the proof system, the guest and the custody ledger (§1, §12.1a). Aggregate over-withdrawal is prevented on-chain independently of them (§12.3), and the withdrawal caps bound what a defect in them can take (§21.9).
- **DA and trust limits.** DA is commitment-only (§14): an unavailable bundle cannot make an accepted batch wrong, but it forces a successor to replay the domain from L1. The trusted parts are the proof system and its setup (Part D §D.1), the guest program each domain's key pins, and the administrator within the bounds of §17. These limits **MUST** be disclosed and **MUST NOT** be overstated.

---

## 21. Wire formats


### 21.0 Common primitives

> *Carried from phase-1 §27.0, reconciled.*

`u8`/`u16`/`u32`/`u64`/`u256`: fixed-width big-endian unsigned, of exactly 1/2/4/8/32 bytes respectively. A `u256` is always exactly 32 bytes; it is **not** range-checked at the codec layer (a value larger than, e.g., total supply is a well-formed `u256` — domain range checks such as conservation are the responsibility of §12.3, not the decoder, which **MUST NOT** add codec-level range rejections beyond fixed width). `bytes32`/`Hash`/`ContractID`/`AssetID`/`CodeHash`: fixed 32-byte. `Address`: fixed 20-byte (only in `caller` preimages, `ContractID` preimages (§C.8's `deployer_address`), withdrawal recipients, `executorId`, `l1_sender` (§4.8), `submitter` (Part D §D.3), the new owner of a `TRANSFER_OWNERSHIP` op (§C.8) and the `owner` field of §C.9; never substituted for a 32-byte field). `Bytes`: `u32` length `L` + `L` raw bytes. `List<T>`: `u32` count `N` + `N` encodings, no separators. Every structure has exactly one valid encoding; a decoder **MUST** reject trailing bytes, inconsistent length/count prefixes, or out-of-order fields.

### 21.1 Entry-point ABI and ContractEffects

WASM-specific; Part C §C.9.

### 21.2 StateDiff and the EMPTY deletion sentinel

> *Carried verbatim from phase-1 §27.2.*

**Normative (key encoding differs between the two blobs):**

- In a **`ContractEffects`** blob, each `StateDiff` key is a length-prefixed `local_key` (`u32 L ≤ MaxStateKeySize` + `L` bytes); entries need not be sorted (canonical order is over derived keys). The runtime derives `SHA3-256(contract_id || local_key)` and **MUST** reject a blob that, after derivation, has duplicate derived keys.
- In the canonical **`ExecutionResult`**, each `StateDiff` entry is:

  ```
  StateDiffEntry := key : bytes32 (derived SMT key) ; new_value : Bytes
  ```

  Entries **MUST** be sorted ascending by derived key with no duplicates; a decoder **MUST** reject duplicates or non-ascending order.
- **Deletion sentinel:** deletion is `new_value` with length prefix `L = 0xFFFFFFFF` followed by zero bytes (`EMPTY`); it removes `key` (a subsequent non-inclusion proof). A present empty value is `L = 0x00000000` (inclusion of the empty value). A present value **MUST NOT** have length `0xFFFFFFFF`; lengths in `[MaxStateValueSize+1, 0xFFFFFFFE]` **MUST** be rejected. Deleting a non-existent key is a well-formed no-op leaving the root unchanged.

### 21.3 Event encoding and Merkle construction

> *Carried verbatim from phase-1 §27.3.*

```
Event := contract_id : bytes32 ; input_index : u64 ; event_index : u32 ;
         topics : List<bytes32> (≤ MaxTopicsPerEvent) ; data : Bytes (≤ MaxEventDataSize)
```

Within an input, events appear in ascending `event_index` from 0 with no gaps, ≤ `MaxEventsPerExecution`. **Merkle construction (all roots in §21):** leaf hash `SHA3-256(0x00 || encoded_element)`, node hash `SHA3-256(0x01 || left || right)`; for an odd node count at a level, the last node is promoted unchanged (no duplication); the empty set has root `bytes32(0)`. (Distinct from the SMT, §10.)

**Inclusion proof (all roots in §21):**

```
MerkleProof := step_count : u32 ; steps : (side : u8 ; sibling : bytes32) × step_count
```

Steps run from the leaf level up. `side = 0` means the sibling is the left node, so the next node is `SHA3-256(0x01 || sibling || node)`; `side = 1` means it is the right node, so the next node is `SHA3-256(0x01 || node || sibling)`. Any other `side` **MUST** be rejected. A level at which the node is the promoted last node contributes no step. A verifier **MUST** reject `step_count > MaxMerkleProofDepth` (§19.1) before reading any step, and **MUST** reject trailing bytes. It **MUST** compute the leaf hash from the element it is given, `SHA3-256(0x00 || encoded_element)`, and **MUST NOT** accept a leaf hash from the caller. The proof verifies when the final node equals the committed root. The empty-set root admits no proof.

### 21.4 OutboxMessage encoding

`[CHANGED phase-1 §27.4 · IMP-07]`

> *Carried from phase-1 §27.4, reconciled: `L1_BURN` added.*

```
OutboxMessage := source_contract : bytes32 ; input_index : u64 ; outbox_index : u32 ;
    kind : u8 (0=L2_DELIVERY, 1=L1_WITHDRAWAL, 2=L1_BURN) ;
    // kind==0: target_contract : bytes32
    // kind==1: recipient_l1 : Address(20) ; asset_id : AssetID ; amount : u256
    // kind==2: asset_id : AssetID ; amount : u256
    payload : Bytes (≤ MaxOutboxPayloadSize)
```

`kind` **MUST** be 0, 1 or 2 (else `RUNTIME_FAULT`). A decoder selects the branch from `kind` alone: bytes that do not continue as that branch and the fields after it fail the decode under §C.9's length and count rules. For `kind == 1` (L1 withdrawal) and `kind == 2` (L1 burn), `payload` **MUST** be the zero-length `Bytes` encoding; a non-empty payload on either **MUST** cause `RUNTIME_FAULT` (the message's effect is fully determined by its kind-specific fields, and `outboxId` does not commit to `payload`, so a non-empty payload there is unverifiable surface). A contract-emitted `kind == 1` or `kind == 2` message **MUST** be relayable: its `amount` **MUST** be non-zero, and a `kind == 1` message's `recipient_l1` **MUST NOT** be an embedded-contract address (`types.IsEmbeddedAddress`, a test on the address bytes alone); otherwise the input **MUST** yield `RUNTIME_FAULT`. A contract therefore cannot debit its custody balance (§12.1a) for a message Settlement would refuse (§11.4). Within an input, ascending `outbox_index` from 0, no gaps. `MaxOutboxPerExecution` bounds the messages a **contract** emits, and so bounds the `OutboxMessage` list of a returned `ContractEffects` blob. The runtime-emitted deposit refund (§12.2) is appended after that count and is **not** subject to it, exactly as §21.9 exempts it from the `MaxBatchWithdrawal` aggregate: a contract emitting `MaxOutboxPerExecution` messages alongside an unclaimed deposit remainder keeps both its messages and the depositor's refund. The `OutboxMessage` list of an `ExecutionResult` is therefore bounded at `MaxOutboxPerExecution + 1`, and a decoder **MUST** accept that count for an `ExecutionResult` and reject it for a `ContractEffects`. `outboxId = SHA3-256(domainId(u32) || batchId(u64) || input_index(u64) || outbox_index(u32))`; `domainId` and `batchId` are bound at batch construction by the runtime. Roots use the §21.3 construction, batch root ordered by `(input_index, outbox_index)`.

> **Foreign-recipient variant (reserved, gated).** The `kind==1` branch above encodes `recipient_l1 : Address(20)` — a Zenon-native withdrawal. A `BRIDGE` peg-out (§6.6) targets a foreign-chain address of chain-specific width; its encoding is a reserved, version-gated `kind==1` sub-variant (a `recipient : Bytes` form selected by the domain's `chainBinding`) accompanied by a `protocol_version`/`outbox_version` bump. It **MUST NOT** be emitted until the bridge framework activates; until then `kind==1` messages are Zenon-native `Address(20)` withdrawals only.

A **runtime-emitted deposit refund** (§12.2) is an `L1_WITHDRAWAL` message with `source_contract = bytes32(0)` (no contract source; the runtime is the emitter) and an empty `payload`. Its `outbox_index` **MUST** equal the number of retained contract outbox messages for the input — which is `0` on any non-`SUCCESS` (where contract messages are discarded), and equal to the count of contract-emitted messages on `SUCCESS`. It occupies the next `outbox_index` after any contract-emitted messages on success, or `outbox_index = 0` on a failed input. It is otherwise an ordinary outbox message for `outboxRoot`, relay, and replay purposes.

### 21.5 Canonical input encodings

`[CHANGED phase-1 §27.5 · IMP-04]`

> *Carried from phase-1 §27.5, reconciled: kinds `2`–`6` are retired and never reused; kind `8` is the chunked input.*

```
CallL2Args  := target_contract : bytes32 ; plasma_limit : u64 ; payload : Bytes (≤ max_call_payload)
DepositArgs := target_contract : bytes32 ; plasma_limit : u64    // no application payload
```

(The `domainId` envelope is carried by the Settlement method call, §4.1.) Neither input carries an application-level nonce; replay protection is L1 account-block uniqueness, which `source_account_block_hash` binds. The runtime routes execution to `target_contract`; `plasma_limit` is consumed by L2 gas accounting and is **NOT** placed in the contract-visible frame. For `CallL2` the frame `payload` is `CallL2Args.payload`; for `Deposit` the frame `payload` is empty. Any attached ZTS value on the account-block is a deposit delivered to `target_contract` (§12.2): the runtime sets the frame `deposit_asset`/`deposit_amount` from the on-chain send (`zero32`/`0` when none); the `Args` carry no value field. Identities are derived by the runtime from `l1_sender` (§7; §C.3 for WASM). A chunked input's arguments are those of §8.2. `inputHash` (receipt) **MUST** be `SHA3-256(input_kind:u8 || source_account_block_hash:bytes32 || …kind-specific…)`, binding the receipt to the exact L1 account-block; the kind-specific tail is `target_contract:bytes32 || plasma_limit:u64 || deposit_asset:AssetID || deposit_amount:u256 || payload:Bytes` for `CallL2`, and `target_contract:bytes32 || plasma_limit:u64 || deposit_asset:AssetID || deposit_amount:u256` for `Deposit`.

**Canonical input encoding (normative).** An input's **canonical input encoding** is `input_kind:u8 || source_account_block_hash:bytes32 || <kind-specific tail>`, byte-identical to the `inputHash` preimage above, defined for every input kind and, as a fallback, for any other `input_kind` (final bullet):

- `CallL2` (`input_kind = 0`): tail `target_contract:bytes32 || plasma_limit:u64 || deposit_asset:AssetID || deposit_amount:u256 || payload:Bytes`.
- `Deposit` (`input_kind = 1`): tail `target_contract:bytes32 || plasma_limit:u64 || deposit_asset:AssetID || deposit_amount:u256`.
- `input_kind = 2` to `6` are retired. They named the Phase 1 deploy, upgrade and ownership-transfer inputs and **MUST NOT** be reused; Settlement admits none, and the final bullet covers one that appears regardless.
- `BuyStorage` (`input_kind = 7`): tail `contract_id:bytes32 || bytes:u64` (§9.3, §C.6).
- `ChunkedInputFinalize` (`input_kind = 8`): tail `target_contract:bytes32 || plasma_limit:u64 || payload_hash:bytes32 || total_size:u64 || chunks_hash:bytes32`, the first four copied by Settlement from the record and the last computed from its chunk hashes (§8.2). The payload bytes are committed by `chunks_hash` and checked against `payload_hash`, not inlined. No fee appears in any input encoding: Settlement fixes every fee at its receive and binds it through the `InputRecord` (§4.8); fees do not affect execution.
- Any other `input_kind`: the canonical input encoding is the `input_kind:u8 || source_account_block_hash:bytes32` prefix alone, with no tail, since no tail is defined for the kind. This is the `inputHash` preimage for such an input; its receipt is `UNSUPPORTED_OPERATION` (§11.2). `source_account_block_hash` alone binds the receipt to the exact L1 account-block that commits the undecodable bytes.

The `input_kind` ordinals are fixed and **MUST NOT** be reused. The same encoding is what the `InputRecord` folds into the input hash chain (§4.8), what `inputHash` in the receipt hashes (§21.7), and the `inputData` field of the DA bundle record (§14).

### 21.6 AssetFlowSummary encoding

> *Carried verbatim from phase-1 §27.6.*

```
AssetFlowSummary := List<AssetFlowEntry> (≤ MaxAssetsPerBatch)
AssetFlowEntry := asset_id : AssetID ; deposit_credit : u256 ; withdrawal_debit : u256
```

Sorted by `asset_id` ascending, no duplicates; **MUST** include every asset with a non-zero deposit or withdrawal amount and **MUST NOT** include an asset with both fields zero. Exceeding `MaxAssetsPerBatch` means the executor **MUST** split activity across batches.

### 21.6a MintFlowSummary encoding (reserved)

> *Carried verbatim from phase-1 §27.6a.*

```
MintFlowSummary := List<MintFlowEntry> (≤ MaxAssetsPerBatch)
MintFlowEntry := asset_id : AssetID ; mint_credit : u256 ; burn_debit : u256
```

The same ordering and exclusion rules as §21.6, over `MINTED` assets with a non-zero foreign leg.

### 21.7 Receipt encoding

> *Carried verbatim from phase-1 §27.7.*

```
Receipt := receipt_version : u16 ; input_index : u64 ; input_hash : bytes32 ; batch_id : u64 ;
    contract_id : bytes32 (or 0) ; code_hash : bytes32 (or 0) ; status : u8 ; gas_used : u64 ;
    abort_code : i32 ; state_diff_hash : bytes32 (or 0) ; return_hash : bytes32 (or 0) ;
    event_root : bytes32 (or 0) ; event_count : u32 ; outbox_root : bytes32 (or 0) ; outbox_count : u32
```

`abort_code` is a fixed-width big-endian **signed** 32-bit integer, the one signed primitive in this specification; every other integer is unsigned (§21.0). Status ordinals fixed (§11.2); the batch `receiptRoot` uses the §21.3 construction over receipts ordered by `input_index`. `abort_code`, `state_diff_hash` and `return_hash` are fixed by §11.2.

### 21.8 storage_len

WASM host ABI; Part C §C.9.

### 21.9 Withdrawal caps and the withdrawal window

`[CHANGED phase-1 §27.9 · S1, R9, IMP-01; security review ZR-SET-H02]`

> *Carried from phase-1 §27.9, reconciled: relay is release, the batch cap is checked once against the proof-bound summary, and a window cap is added.*

**Normative:** `RelayMessage` processes exactly one message per call and, for a withdrawal or a burn, makes exactly one descendant send (§11.4, §12.2); that bounds descendant-block fan-out per L1 action. Two caps bound value at risk for an embedded-owned asset. A user-issued asset has both at `MaxU256` (§12.1), so neither binds it.

**Batch cap.** A batch **MUST NOT** carry contract-emitted withdrawals and burns whose aggregate per (domain, asset) exceeds `MaxBatchWithdrawal`. At `SubmitBatch` Core **MUST** reject a batch whose `assetFlowSummary` has, for any asset, `withdrawalDebit > MaxBatchWithdrawal + depositCredit`, using the cap in force at the receive height. The summary is proof-bound (§12.4), and the proof establishes that every refund returns part of a deposit made by the same input, so the refunds in `withdrawalDebit` never exceed `depositCredit` and the test bounds the contract-emitted part. Settlement keeps no running total per batch.

**Per-input bound.** So that every input fits in a batch alone, the runtime **MUST** apply the batch bounds to each input in isolation, at §C.4 step 5a, after the custody-ledger check (§12.1a): an input whose contract-emitted withdrawals and burns exceed `MaxBatchWithdrawal` for any asset, or whose withdrawal assets together with its deposit asset number more than `MaxAssetsPerBatch`, **MUST** yield `RUNTIME_FAULT` with full rollback and a full deposit refund. Without it, a contract could emit one withdrawal above the cap, or withdrawals across more than `MaxAssetsPerBatch` assets, and §21.6's requirement to split activity across batches would have no satisfying assignment, stalling the domain. The deposit amount does not count toward the per-asset total, for the reason the refund is exempt below, so step 5a never limits a deposit's size. The deposit's asset does count toward the `MaxAssetsPerBatch` footprint, because every deposit contributes a `depositCredit` to the batch's `AssetFlowSummary` (§12.4, §21.6).

**Where step 5a reads the cap.** Step 5a **MUST** read the `AssetConfig` of the input's domain for each asset from Settlement state at the momentum the input's record names (§4.8), the one that confirmed its source account-block, so every node derives it from L1 state alone and the guest verifies the read against that momentum's state root, which `momentum_hash` commits (Part D §D.2). An asset with no `AssetConfig` there has a cap of `0`: step 5a **MUST** fault any contract withdrawal of it rather than let it strand. A zero amount never reaches step 5a, since §21.4 faults it. A user-issued asset's `AssetConfig` is written by the receive of its first deposit (§12.1), which lands after the momentum that input's record names. The input that first deposits a user-issued asset into a domain therefore cannot also withdraw it: if its contract tries, the input faults and the deposit is refunded. The record exists from then on, so a repeat of the same call succeeds. This is accepted; developer documentation **MUST** state it.

**The batch cap never falls.** Core **MUST** reject any `SetAssetConfig` that lowers a (domain, asset)'s `MaxBatchWithdrawal` for as long as the domain is registered, whatever its `status` (§17). The value in force at `SubmitBatch` is therefore never below the value any of the batch's inputs was bounded against, and a batch builder that bounds a batch's per-asset aggregate by the highest value step 5a used among its inputs never exceeds it: every input that passed step 5a stays batchable. `MaxWindowWithdrawal` **MAY** be lowered, down to `MaxBatchWithdrawal`: a lower window only makes releases wait. Pause (§17, §21.10) is the emergency lever for reducing at-risk value.

**Runtime-emitted deposit refunds (§12.2) are outside the batch cap.** The cap exists to bound loss from contract-emitted withdrawals; a deposit refund returns value that entered custody in the same batch and therefore cannot increase at-risk value. Conservation (§12.3) still bounds all refund withdrawals. Without this exemption, an attacker could spray cheap failing deposits to push a domain's per-batch total over the cap and stall batch production — blocking return of already-custodied funds. A defective batch can still send up to its own `depositCredit` to recipients of its choosing, so its loss bound is `MaxBatchWithdrawal + depositCredit` per asset (§12.3).

**Withdrawal window.** `[NEW · security review ZR-SET-H02]` Under S1 nothing delays a release, so the batch cap alone would let a run of defective batches drain custody as fast as they are accepted. For each (domain, asset) Settlement **MUST** keep a window record `{ windowStart, releasedInWindow, depositedInWindow }` and apply it at every receive that deposits or releases the asset, at receive height `h`:

1. if `h ≥ windowStart + WithdrawalWindow`, reset the record to `{ h, 0, 0 }`;
2. a deposit adds its amount to `depositedInWindow`;
3. a release of `amount` — a withdrawal payment or a burn — **MUST** be rejected when `releasedInWindow + amount > MaxWindowWithdrawal + depositedInWindow`; otherwise it adds `amount` to `releasedInWindow`.

The cap is therefore on **net outflow per window**: value that entered custody in the window may leave in it, so deposit-and-refund traffic cannot use up other users' allowance, while value held from before the window leaves at no more than `MaxWindowWithdrawal` per window. A rejected relay records nothing and can be sent again in a later window (§11.4). Each input's contract withdrawals are at most `MaxBatchWithdrawal ≤ MaxWindowWithdrawal`, so every withdrawal is releasable in some window. Windows do not overlap, so up to twice the cap can leave across one boundary; the bound that matters is the drain per `WithdrawalWindow` while the administrator reacts with `PAUSE_RELAY`.

### 21.10 RelayMessage under pause

> *Carried from phase-1 §27.10, reconciled.*

**Normative:** `PAUSE_SUBMIT` halts `SubmitBatch` and input admission; `PAUSE_RELAY` halts `RelayMessage` and, while in force globally, fee settlement by `Update` and `CollectReward` (§16.4, §17). Each `SetPause` call names exactly one scope, and `PAUSE_RELAY` is never implied by `PAUSE_SUBMIT`. `RelayMessage` for messages of accepted batches, and fee settlement and collection, **MUST** remain processable while only `PAUSE_SUBMIT` is in force — halting submission **MUST NOT** freeze exits whose batches are already accepted. `PAUSE_RELAY` **MUST** be a separately authorized escalation for an active asset-safety defect, recorded as its own durable, publicly readable pause-state field, independent of `PAUSE_SUBMIT`. Neither scope **MUST** ever rewrite history or alter roots, receipts, balances, conservation counters or canonical order. When a `PAUSE_RELAY` ends — lifted or lapsed (§17) — every unprocessed message is relayable again: pause writes only pause state, so nothing about a message changes while it waits.

### 21.11 Enumerated field encodings

`[CHANGED phase-1 §27.11 · IMP-02, IMP-05, IMP-07, S1]`

> *Carried from phase-1 §27.11, reconciled.*

**Normative:** every enumerated field is a `u8` with the encoding below. Values not
listed **MUST** be rejected.

| Field | Encoding |
|---|---|
| `domainClass` (§6) | `EXECUTION = 0`, `BRIDGE = 1`, `MESSAGING = 2` |
| `runtimeKind` (§6) | `WASM = 0`, `EVM = 1` |
| `inputSource` (§6.1) | `L1_NATIVE = 0`, `L1_RELAYED = 1`; `2` is retired and **MUST NOT** be reassigned |
| `execProfile` (§6.3) | `ATTESTATION = 0`, `OPTIMISTIC = 1` (reserved ordinal), `ZK_VALIDITY = 2` |
| `foreignProfile` (§6.4) | `NONE = 0`, `COMMITTEE = 1`, `LIGHT_CLIENT = 2`, `ZK_CONSENSUS = 3` |
| `proposerPolicy` (§6.2) | `SINGLE = 0`; `1` and `2` unassigned; `ROUND_ROBIN = 3` |
| `finalityModel` (§6.3) | `DELAY = 0` (the encoded value of an `ATTESTATION` domain; no delay is applied, §6.3), `CHALLENGE_WINDOW = 1` (reserved ordinal), `PROOF_VERIFIED = 2` |
| domain `status` (§6) | `ACTIVE = 0`, `PAUSED = 1` |
| executor `status` (§16) | `ACTIVE = 0`; `1` and `2` unassigned |
| pause `scope` (§17) | `PAUSE_SUBMIT = 0`, `PAUSE_RELAY = 1` |
| `verifierKind` (§5.5) | `FRAUD_REFEREE = 0` (reserved ordinal), `VALIDITY = 1`, `FOREIGN_CONSENSUS = 2`, `FOREIGN_COMMITTEE = 3` (`2` and `3` have no activated verifier) |
| `storageFees` (§9.3, §21.13) | `SETTLEMENT_QUOTA = 0`, `RUNTIME = 1` |
| outbox `kind` (§21.4) | `L2_DELIVERY = 0`, `L1_WITHDRAWAL = 1`, `L1_BURN = 2` |
| contract `upgrade_policy` (§C.8, §C.9) | `IMMUTABLE = 0`, `OWNER_UPGRADEABLE = 1` |
| `DAMode` (§14) | `0` = best-effort off-chain publication (§14); the only value |

Each ladder is numbered in the order its section presents it, so a higher value is
never a weaker rung.

A value marked *reserved ordinal* names nothing that any profile, model, status or kind uses: Core **MUST** reject it as it rejects an unlisted value, and it **MUST NOT** be reassigned.

### 21.12 Contract metadata encoding

WASM-specific; Part C §C.9.

### 21.13 `RuntimeConfig`

`[NEW · IMP-03, IMP-07]`

```
RuntimeConfig := runtime_config_version : u16 (= 1)
              ;  max_call_payload : u32 ; max_input_gas : u64 ; max_return_data : u32
              ;  max_execution_result : u32 ; max_state_value_size : u32
              ;  max_events_per_execution : u16 ; max_event_data_size : u32 ; max_topics_per_event : u8
              ;  max_outbox_per_execution : u16 ; max_chunked_payload : u32 ; storage_fees : u8
```

Fixed layout, big-endian, exactly one valid encoding, no trailing bytes; a later version appends and keeps the prefix.

### 21.14 Public outputs

Part D §D.3. `public_outputs_version` is `1`.

### 21.15 `InputRecord`

§4.8.

---

# Part B — Runtime interface

`[NEW]` What every runtime provides, so that Settlement, the executor shell, the codec, the gateway and the guest treat all runtimes alike.

**Normative:** a runtime is a Rust crate implementing the `Runtime` trait of `zeno-stf/core` (and, until the worker replaces the Go STF, a Go plugin of the same shape in the executor):

| Item | Requirement |
|---|---|
| `genesis()` | The genesis `StateInit`; its root **MUST** equal the domain's `genesisStateRoot` |
| `decode_input(ctx, payload)` | A pure, total function from the protocol context (§7) and payload bytes to a typed input or a deterministic rejection |
| `apply(state, ctx, input)` | Deterministic; writes only through the state trait; returns `ExecutionResult` within `runtimeConfig` |
| Identities | §7: its own `caller`, contract identity, `target_contract` mapping, optional `chain_id` and native forms, each with a stated collision bound |
| Fees | Layer two per §9.3, if it charges any |
| Custody ledger | §12.1a: per-`(contract, asset)` balance credited by deposits, debited by emitted withdrawals and burns; an over-debit faults the input |
| Block model | §7: closes on `momentum_height` change only |
| Conformance | An execution vector suite in the shape of `wasm-vm/execution-conformance-v1.json` with a `runtimeConfig` header; the SMT vectors; its own specification document stating every rule this document delegates |
| Bounds it defines itself | Its internal caps (module shape, memory, stack, blob sizes), pinned by `stfSpecHash` |

A runtime **MUST NOT** require a Settlement method, a Settlement branch on `runtimeKind`, or an L1 verifier of its own.

---

# Part C — WASM runtime

The WASM runtime's rules: those of Phase 1, unchanged in substance except deployment (§C.8), the gas table (§C.4) and the custody ledger (§12.1a). `../wasm-vm/README.md` is the developer-facing copy. Part B's interface governs how these rules meet the protocol.

## C.1 Runtime profile

> *Carried from phase-1 §7, reconciled.*

#### WebAssembly Core 1.0 only

**Normative:**

- The runtime **MUST** implement WebAssembly Core Specification 1.0 (the MVP feature set) and no more, interpreter profile.
- It **MUST NOT** enable any post-MVP proposal unless a future version of this spec enumerates it.
- The deployment validation pipeline (§C.8) **MUST** reject any module using out-of-set features.

#### Prohibited capabilities

**Normative:** the runtime **MUST NOT** expose, and validation **MUST** reject modules using:

- **WASI:** any import from `wasi_snapshot_preview1` or any WASI namespace.
- **Floating point:** any `f32.*`/`f64.*` instruction or float type, including in imported signatures.
- **Threads / atomics:** the threads proposal, shared memory, any atomic instruction.
- **SIMD:** any `v128` instruction.
- **Nondeterminism sources:** system clocks, OS randomness, uninitialized-memory-dependent behavior, growth-dependent layout exposure.
- **Post-MVP integer ops:** the sign-extension operators (`i32.extend8_s`, `i32.extend16_s`, `i64.extend8_s`, `i64.extend16_s`, `i64.extend32_s`) and saturating conversions (`*.trunc_sat_*`), which are outside strict Core 1.0 MVP. They are never metered (`wasm-gas-table-v1`) and **MUST** be rejected at validation.

> Floating point is prohibited because NaN canonicalization is platform-dependent. Determinism is the precondition for the validity proofs mainnet requires (`ZK_VALIDITY`).

#### Deterministic context

**Normative:**

- Linear memory **MUST** be deterministically initialized before contract entry: zero everywhere except the regions written by the module's own active data segments (Core 1.0, §C.1) and the input frame (§C.9). Table entries **MUST** be deterministically initialized.
- The only host imports are the three in §C.2. No other host function exists.
- Given the same execution context (§7), the same witnessed pre-state, and the same input data, every compliant runtime **MUST** produce a byte-identical `ExecutionResult` (§11.1).

#### Resource limits

**Normative:**

- Linear memory **MUST NOT** exceed the module's memory limit: the smaller of its declared maximum and `MaxMemory` (§19), or `MaxMemory` when it declares no maximum. A `memory.grow` that would exceed the limit **MUST** return `-1`, **MUST NOT** grow, and is charged only the `memory.grow` base cost (§C.4). Deployment validation **MUST** reject a module whose declared initial memory exceeds `MaxMemory` (§C.8).
- Call-stack depth **MUST NOT** exceed `MaxStackDepth` (§19), enforced as a fixed constant identical across implementations.
- These limits **MUST** be enforced by deterministic instrumentation injected at deployment (§C.8). The Rust instrumentation in `zeno-stf` **MUST** produce the same instrumented bytes as the Go implementation the conformance vectors were cut from (§23).

#### Traps and aborts

**Normative:**

- All WASM traps (unreachable, integer division by zero, trapping-op overflow, OOB memory/table, indirect-call type mismatch, uninitialized table element, stack exhaustion) **MUST** canonicalize to receipt status `RUNTIME_FAULT` (§11.2) with full rollback for the affected input.
- A contract `abort` (§C.2) **MUST** halt immediately, record `REVERT`, and roll back the affected input. The receipt commits the abort code as `abortCode` and the revert data through `returnHash` (§11.2, §21.7). For `abort(code, data_ptr, data_len)` the code is `code` and the revert data is the `data_len` bytes at `data_ptr` (§C.2). For a `run` returning `r < 0` the code is `(-r)` truncated to `i32`, so `r = -2^63` yields `0`, and the revert data is empty. Every receipt whose status is not `REVERT` **MUST** carry `abortCode = 0`.
- Trap/abort handling **MUST** be deterministic.

---

## C.2 Minimal host ABI

> *Carried from phase-1 §8, reconciled.*

#### Allowed imports

**Normative:** the host ABI **MUST** expose exactly three imports; validation **MUST** reject any module importing any other symbol.

A WASM import is a `(module, name)` pair. The module string for all three **MUST** be `"env"`. Validation **MUST** reject a module importing any of the three symbols under any other module string, importing the same `(module, name)` pair twice, or declaring a fourth import. Each of the three **MUST** be imported as a function with exactly the signature below (`abort`'s `-> !` is a function type with no result). Validation **MUST** reject an import of any of the three names as a table, memory or global, or with any other signature.

```
// Byte length of the value at key as a non-negative i64 when present; -1 when absent.
// Present-empty (0) and absent (-1) are DISTINCT (§10.3, §C.9).
storage_len(key_ptr: i32, key_len: i32) -> i64

// Reads value into out buffer. Returns bytes written; -1 if absent; -2 if buffer too small.
// Every observed key (including absent observations) is witnessed (§14).
storage_read(key_ptr: i32, key_len: i32, out_ptr: i32, out_len: i32) -> i64

// Intentional contract-level failure: halts immediately, full rollback; the abort code and
// revert data are committed (§C.1, §11.2). Distinct from a WASM trap.
abort(code: i32, data_ptr: i32, data_len: i32) -> !   // no return
```

`storage_len` and `storage_read` **MUST** trap when `key_len` exceeds `MaxStateKeySize` or `[key_ptr, key_ptr + key_len)` lies outside linear memory. `storage_read` then resolves in this order, where `L` is the value's byte length:

1. Absent key: return `-1`.
2. `out_len < L`: return `-2`. The runtime does not check `[out_ptr, out_ptr + out_len)` against linear memory.
3. `[out_ptr, out_ptr + out_len)` outside linear memory: trap, even when `L` bytes at `out_ptr` would fit.
4. Otherwise write the `L` bytes at `out_ptr` and return `L`.

`abort` reads `data_ptr` and `data_len` as unsigned 32-bit values and, after its host charge (§C.4), resolves in this order:

1. `data_len > MaxReturnData`: halt with `RESULT_TOO_LARGE` and full rollback. Linear memory is not read.
2. `[data_ptr, data_ptr + data_len)` outside linear memory: trap.
3. Otherwise halt with `REVERT`, `code` as the abort code and the `data_len` bytes at `data_ptr` as the revert data. `data_len = 0` is an abort with empty revert data, whatever `data_ptr` holds.

A trap in a host call is a trap during `run` (§C.1, §C.9).

#### All other effects are returned, not called

**Normative:**

- All effects other than reads **MUST** be returned through the canonical result blob (§11.1): `StateDiff`, `Events`, `OutboxMessages`, `ReturnData`.
- The entry point **MUST** return a single packed `(pointer, length)` identifying the serialized `ContractEffects` in linear memory (exact ABI in §C.9). The runtime reads it, validates it, charges post-execution effect gas (§9), computes `preStateRoot`/`postStateRoot`, and applies it only on success.
- The following host functions **MUST NOT** exist: `state_write`, `transfer`, `withdraw`, `emit_event`, `send_message`, `set_return_data`, `sha3_256`.

> The declarative returned-blob model separates computation from state application (execution is a pure function from witnessed reads + input to an effects blob), removes write-ordering ambiguity (the contract declares the final value per key; the host applies in canonical key order), and minimizes what a validity proof must cover (prove "module + inputs ⇒ blob"; SMT application is a separate, simpler stage). This is the single most important ABI decision for keeping validity proofs tractable.

---

## C.3 Identities

`chain_id = SHA3-256("ZENON_WASM_L2:" || network_name)`; L1 `caller = SHA3-256("L1_CALLER:" || l1_sender)`; contract-originated `caller = ContractID`; no native form (§7).

> *Carried verbatim from phase-1 §9.1.*

**Normative:** `chain_id` **MUST** be `SHA3-256("ZENON_WASM_L2:" || network_name)` (`network_name` ∈ `"mainnet"`, `"testnet"`, named devnet), a fixed 32-byte constant derived once from the configured network name, never changing for the life of the network. It **MUST** be incorporated into `ContractID` derivation (§C.8) and replay protection (§20). The guest holds `chain_id` as a constant of its build: nothing supplied with a batch can change it, and a network has its own guest program and program key (Part D §D.2).

> *Carried verbatim from phase-1 §9.2. §7 states the native-form rule for every runtime.*

**Normative:**

- For L1-originated inputs, `caller` **MUST** be `SHA3-256("L1_CALLER:" || raw_l1_address)`.
- For contract-originated executions (an outbox message delivered to a contract, §11.4), `caller` **MUST** be the source contract's `ContractID`, with no additional hashing.
- The two caller domains **MUST** be structurally distinguishable; the domain separator guarantees an L1 caller can never collide with a `ContractID`.
- **Native forms.** `caller` and `ContractID` (§C.8) are the canonical 32-byte identities, and every field this specification defines carries the canonical form. A runtime **MAY** expose a shorter native form of either to its contracts, for a contract model that expects one. A native form **MUST** be a deterministic function of the canonical identity alone, **MUST NOT** replace a canonical identity in any field this specification defines, and the runtime's specification **MUST** state its collision bound. The WASM runtime exposes no native form.

---

## C.4 Gas: opcode table, host-function gas, effect charge, out-of-gas, ordered post-execution validation

`[CHANGED phase-1 §10.1a–§10.6 · R2, §12.1a, IMP-04]` The metering rules are those of Phase 1 SPEC v1.18.0 §10.1a–§10.6, carried below, with one gas table per profile. `metering_version = 1` (`wasm-gas-table-v1.json`, sized on execution time by E2-29: per-input charges, witness-key charge, `call` 78, `call_indirect` 79, `gas_per_local` 2) applies to an `ATTESTATION` test domain. For `ZK_VALIDITY` domains the table is **`metering_version = 2`**, derived from proving cost (R2). The sizing rule and the starting values below are fixed; E03-06 re-measures with the real guest and sets the final values under the same rule:

- **Sizing rule.** The unit is SP1's `sp1_gas` (its proving-cost estimate, which predicts both proving time and memory — R2 §3). Every price is set so that the measured `sp1_gas` per gas of its least-gas shape is at or under **6**, the figure straight-line code and the conformance median already sit at. A price never falls below its `metering_version = 1` value, so wall-clock safety (the 2× rule of Phase 1 §30) is kept as a floor.
- **Starting values** (R2 measurements against `metering_version = 1`; `×` is the change):

| Term | v1 | measured sp1_gas / gas | v2 | × |
|---|---|---|---|---|
| straight-line opcodes | table | 4–8 | unchanged | 1 |
| `call` / `call_indirect` / `return` | 78 / 79 / 2 | 10.8 / 12.5 / 10.7 | 140 / 165 / 4 | ≈ 1.8–2.1 |
| `storage_len` base | 100 | 23.8 (loop) | 400 | 4 |
| `storage_read` base / per 32 B | 200 / 10 | 20.2 (loop) | 650 / 40 | ≈ 3.3–4 |
| `memory.grow` per page, and initial memory per page | 1 000 | 106 per engine gas (`CV-GROW-3`) | 18 000 | 18 |
| `CodeGas` per 32 B of instrumented module | 150 | 45 (cycles) | 300, with compile amortised per batch in the proving budget (§16.5) | 2 |
| `MinCallGas` | 5 200 | ≈ 90 k cycles fixed per input (instantiate + I/O) | 15 000 | ≈ 3 |
| `DeployGas` per 32 B of `bytecode` (§C.8) | none (`0`) | not measured; the harness's eager compile is 212 cycles per instrumented byte | 900, the most the 64 KiB target allows (≈ 1.84 M for 64 KiB); E03-06 measures the pipeline | new |
| `WitnessKeyGas`, `WitnessLevelGas` | 16 000 per key | 1 792 sp1_gas per SHA3 call, 2 855 with the measuring loop (R3); a walk is one call per level, 17 at 10⁵ leaves (R12) | 2 000 per witnessed key and 500 per level of its walk; 500 per level again for a written key (witness charge, below) | by depth |
| `InstantiateGas`, `ResultBlobGas`, effect charges, `abort`, events, outbox | v1 | not isolated | unchanged pending E03-06 | 1 |

- **Witness charge.** Under `metering_version = 2` the charge for a witnessed key follows the length of its proof (R12). Wherever the rules below charge `WitnessKeyGas` for a key, the runtime **MUST** charge `WitnessKeyGas + WitnessLevelGas × levels`, where `levels` is the number of nodes on the key's walk (§10.3) in the input's pre-state. For each `StateDiff` entry it **MUST** also charge, with the effect charge, `WitnessLevelGas × levels`, where `levels` is the larger of the number of nodes on the key's walk before the entry is applied and after it, entries applied in `StateDiff` order. `levels` is a function of the input and the pre-state alone. The two keys the runtime proves on every call and the quota key are charged the same way, so the per-input charge depends on the tree as well as on the module. A flat charge cannot be both cheap and safe here: a contract can grind keys whose walks are several times longer than a typical one. Another contract's ground keys can also lengthen a key's walk, by one node each, which is a bounded cost a caller's `plasma_limit` must leave room for. A leaf hash covers its value's length and hash, so the guest hashes a value's bytes only when a `WitnessEntry` carries them, which is when `storage_read` paid for them or the runtime read a fixed-size leaf itself (§14). `[OPEN · E03-06]` The per-32-byte price of `storage_read` covers hashing the value as well as copying it.
- **Consequences.** Growing memory to `MaxMemory` costs ≈ 1.15 M gas, inside `max_input_gas = 2 × 10⁶`. Code is charged on every call: a module at the 64 KiB target costs ≈ 0.6–0.8 M `CodeGas` per call depending on how much instrumentation adds, and one of 128 KiB about twice that, so module size is the main cost of a proven domain and lazy compilation its main lever (§C.8). `plasma_limit` stays one-for-one with gas (§9.1). The `metering_version` is part of the guest, so the table changes only with a program key rotation (D.5).
- **What E03-06 does.** Re-measure every row with the `zeno-stf` guest (not the wasmi harness), isolate the terms marked "not isolated", fix the values, regenerate `wasm-gas-table-v2.json` and the execution vectors for `ZK_VALIDITY`, and record the sp1_gas-per-gas of every row ≤ 6.

> *Carried from phase-1 §10.1a–§10.6 (v1.18.0), reconciled. Every number in this block is its `metering_version = 1` value; for a `ZK_VALIDITY` domain the `metering_version = 2` value above replaces it and the rule is otherwise the same, except for the witness charge above. `MaxExecutionResult`, `MaxReturnData`, `MaxEventsPerExecution`, `MaxEventDataSize` and `MaxStateValueSize` are the domain's `runtimeConfig` values (§19.2).*

#### Per-input charges

**Normative:** before instantiation and before any opcode executes, every `CallL2`, `Deposit` and `ChunkedInputFinalize` input whose target is a deployed contract **MUST** be charged, together with the initial-memory charge of §C.4, the amounts defined in `wasm-gas-table-v1.json` (`per_input_charges`): `MinCallGas`, a fixed floor; `CodeGas`, proportional to the target module's post-instrumentation size (§C.8); `InstantiateGas`, a weighted sum of the module's declared structural counts (globals, locally defined functions, data segments, element entries, table minimum); and `WitnessKeyGas` for the two state keys the runtime itself proves on every call (the target's code-hash and pre-code-hash keys, `runtime_witness_keys = 2`). If the budget cannot cover them the input fails `OUT_OF_GAS` with `gas_used` the whole budget (§C.4) and the contract does not run. Each charge is a function of the deployed module alone; the runtime **MUST** record a module's instrumented size and structural counts at a `DEPLOY` and an `UPGRADE` (§C.8) and read them at every call, so the charge never depends on node-local cache state. The six input kinds §9.1 exempts from L2 accounting pay none of them.

> *Informative.* These charges price the work the opcode table cannot see — loading and compiling the module on a cache miss, and instantiating it — which SPEC §22 listed as `OD-5`(a), (b) and (d). `CodeGas` assumes a miss on every call because the compiled cache is node-local and gas must be identical on every node; an executor that skips the reload on a hit gains throughput, not gas.

#### Opcode gas table

**Normative:**

- L2 gas **MUST** be metered by a static table mapping each permitted Core 1.0 opcode to a fixed non-negative integer cost, fixed for a given `metering_version` (§18) and unchangeable without an increment (because a validity proof proves execution under this exact table).
- Memory growth **MUST** be charged per page on `memory.grow` in addition to the base instruction cost. Declared **initial** linear memory **MUST** be charged at the same per-page rate before execution begins; if the L2 budget cannot cover it, the input fails `OUT_OF_GAS` before the contract runs. (The per-page rate and `memory.grow` base are in `wasm-gas-table-v1.json`.)
- The concrete tables are `metering_version = 1`, defined in `wasm-gas-table-v1.json` / `.md`, and `metering_version = 2`, to be defined in `wasm-gas-table-v2.json` / `.md` (E03-06). Implementations **MUST** reproduce those costs exactly, using the basic-block metering model defined there with the `br_table` and `memory.grow` surcharges.
- **Function-entry locals charge.** A locally defined function's entry segment runs from the first instruction of its body through the first `unreachable`, `loop`, `if`, `else`, `end`, `br`, `br_if`, `br_table` or `return`, inclusive. It costs its instructions' table costs plus `gas_per_local × L`. `L` is the function's declared locals: the sum of the counts in its code entry's locals vector. Parameters are not counted. `gas_per_local` is `function_entry.gas_per_local` in `wasm-gas-table-v1.json` (`2`), so a function that declares no locals pays nothing extra. The charge is part of the entry segment's single decrement, so it is paid once per invocation, before the function's first instruction runs, whether the function is entered by `call`, by `call_indirect` or as `run`. No branch re-enters an entry segment: a branch lands after an `end` or at a loop header, an `if` whose condition is false lands after its `else`, and a `loop` that is a body's first instruction ends the entry segment, so its back-edges land in the next segment. The §C.1 stack-depth check for the new frame precedes the charge. Host imports have no body and pay no entry charge. If the remaining budget cannot cover the entry segment, the input fails `OUT_OF_GAS` (§C.4).

#### Host-function gas

**Normative:** charged at invocation, before the host runs; if insufficient L2 gas remains, execution **MUST** halt with `OUT_OF_GAS` before the host executes. The one exception is the value-proportional part of `storage_read`: the runtime charges it after reading the key and before the buffer checks of §C.2, so when it is unaffordable, execution halts with `OUT_OF_GAS` and the key stays observed (§14). Values (`metering_version = 1`, reproduce exactly): `storage_len = 100`; `storage_read = 200 + 10 * ceil(value_bytes / 32)` (absent key charges base only); `abort = 1 + 10 * ceil(data_len / 32)`, with `data_len` read as unsigned and charged before §C.2's size check.
- **Witness-key charge.** The first `storage_len` or `storage_read` of a state key within an input **MUST** also charge `WitnessKeyGas` (`wasm-gas-table-v1.json`, `witness_key`), once per distinct key per input, whatever the key's presence. It prices the state proof the executor produces for every witnessed key (EXECUTOR, batch witness). The amount is flat under `metering_version = 1` and follows the proof's length under `metering_version = 2` (witness charge, above).

#### Post-execution effect charge

**Normative:** after the contract returns its blob and before `StateDiff` is applied, the runtime **MUST** charge gas for declared effects from serialized sizes (`metering_version = 1`, reproduce exactly): `StateDiff` entry `500 + 20 * ceil(value_bytes / 32)` (deletion charges base only); event `100 + 10 * ceil(data_bytes / 32)`; outbox message `200 + 5 * ceil(payload_bytes / 32)`; `ReturnData` `10 + 2 * ceil(return_bytes / 32)`. If remaining gas is insufficient, the input **MUST** fail `OUT_OF_GAS` with full rollback; no partial effects.
- Each `StateDiff` key the input did not already witness through a host read **MUST** also charge `WitnessKeyGas` with the effect charge, and the storage-quota step (§C.4 step 6a) **MUST** charge one `WitnessKeyGas` when the `StateDiff`'s net state growth is non-zero, before it reads the contract's quota leaf; if unaffordable the input fails `OUT_OF_GAS` with the whole budget and the leaf is not read. On every status other than `OUT_OF_GAS`, an input's charged key set equals its witness set exactly, apart from the custody-balance leaves of step 4a, which under `metering_version = 1` are witnessed and not charged: the two runtime keys (§C.4), every key the contract read, every `StateDiff` key the contract wrote, and the quota key when read; on `OUT_OF_GAS` the charged set is a subset of the proven set, since the runtime's two keys are proven before a budget below the pre-load charge is known to fail. The runtime's own reads never count as contract accesses; a contract that reads a reserved key pays for it as for any other.

#### Out-of-gas rollback

**Normative:** on `OUT_OF_GAS`, all state changes from the affected input **MUST** be discarded; gas accounting **MUST** be deterministic across implementations.

#### Ordered post-execution validation and `gas_used` per status

`gasUsed` is committed in every receipt (§11.2, §21.7), so it is defined for every status and not only for `OUT_OF_GAS`. Two implementations differing on any row below commit a different `receiptRoot` for an identical batch.

**Normative — ordering.** After `run` returns, the runtime **MUST** perform these steps in this order, and **MUST** stop at the first that fails:

0. **Blob length.** `len(ResultBlob) > MaxResultBlob` ⇒ `RESULT_TOO_LARGE` (§11.1). This precedes the decode, so no length-proportional work runs on an over-long blob.
0a. **Blob charge.** `ResultBlobGas = 370 × ceil(len(ResultBlob) / 32)` (`wasm-gas-table-v1.json`, `result_blob`) is charged; if unaffordable ⇒ `OUT_OF_GAS` with the whole budget. The decode and the derived-key computation that follow are therefore paid before they run (§22, `OD-4`).
1. **Decode** the returned blob.
2. **Input-index claim**, then effect attribution: every `Event.contract_id` and `OutboxMessage.source_contract` equals the executing `contract_id` (§C.9); then outbox validity: every message's `kind`, payload and relayability (§21.4).
3. **Reserved-key and duplicate-derived-key scan**, in blob order.
4. **Claim bounds** on `claimed_deposit` (§12.2).
4a. **Custody balance** (§12.1a): the contract-emitted `L1_WITHDRAWAL` and `L1_BURN` amounts, summed per asset, **MUST NOT** exceed the contract's custody balance of that asset after `claimed_deposit` is credited. The step reads the balance leaf of every asset the withdrawals and burns name, and of the deposit asset when `claimed_deposit` is non-zero, before it checks any asset, so a fault witnesses them all. A balance that the step leaves unchanged gets no `StateDiff` entry. Under `metering_version = 1` the balance leaves carry no `WitnessKeyGas` charge, and their `StateDiff` entries carry no effect charge. A present balance leaf that is not 32 bytes wide, or a credit that takes a balance past 2^256 − 1, is not an outcome of the input: no state this STF produces holds one, and the implementation halts. `[OPEN · E03-06]` `metering_version = 2` **MUST** price each distinct balance leaf like the quota leaf of step 6a, one witness charge before the read, so that under it the charged key set equals the witness set.
5. **Outbox capacity** for the deposit refund (§21.4).
5a. **Per-input withdrawal bound** (§21.9): the contract-emitted `L1_WITHDRAWAL` and `L1_BURN` amounts, summed per asset, **MUST NOT** exceed `MaxBatchWithdrawal` for any asset (an asset with no `AssetConfig` for the domain has a cap of `0`, so any non-zero total in it fails, §21.9), and the distinct assets those withdrawals name, together with `deposit_asset` when `deposit_amount > 0`, **MUST NOT** number more than `MaxAssetsPerBatch`.
6. **The §C.4 effect charge.**
6a. **Storage quota** (§C.6): when the `StateDiff`'s net state-byte growth is non-zero, `WitnessKeyGas` for the quota leaf is charged first (unaffordable ⇒ `OUT_OF_GAS`, the leaf unread); the growth **MUST** then fit the contract's remaining quota.
7. **`ReturnData` size** against `MaxReturnData`.
8. **`ExecutionResult` size** against `MaxExecutionResult`.

The effect charge is step 6, so it precedes both size checks and follows every content check. The quota check is step 6a, after the effect charge, so an input that exceeds its quota has paid for the effects it declared. "Metered" below means the pre-execution initial-memory charge plus every injected and host charge actually incurred before the condition was detected.

**Normative — `gas_used` per status:**

| Condition | Status | `gas_used` |
|---|---|---|
| normal return, every step passes | `SUCCESS` | metered + effect charge |
| `abort` within §C.2's bounds, or `run` returns `r < 0` | `REVERT` | metered (including `abort`'s own charge); no effect charge |
| `abort` with `data_len > MaxReturnData` | `RESULT_TOO_LARGE` | metered (including `abort`'s own charge); no effect charge |
| an injected, host, initial-memory or effect charge is unaffordable | `OUT_OF_GAS` | the whole budget |
| any trap during `run` | `RUNTIME_FAULT` | metered to the trap |
| step 0 rejects an over-long blob | `RESULT_TOO_LARGE` | metered; **no** effect charge, since step 6 has not run |
| any failure in steps 1–5a, the custody balance of step 4a included | `RUNTIME_FAULT` | metered through `run` |
| a `StateDiff` entry writes a reserved `local_key` (step 3) | `UNAUTHORIZED` | metered through `run` |
| step 6a: net state growth exceeds the contract's remaining quota | `STORAGE_QUOTA_EXCEEDED` | metered + effect charge + the quota witness charge |
| step 7 or step 8 rejects on size | `RESULT_TOO_LARGE` | metered + effect charge + the quota witness charge when step 6a read the leaf |
| kinds 0, 1, 8: `target_contract` is neither a deployed contract nor `WASM_DEPLOYER` | `VALIDATION_FAILED` | `0` — nothing executed, no module, no initial-memory charge |
| kind 8: the assembled payload's hash or length differs from the record's (§8.2) | `VALIDATION_FAILED` | `0` |
| `WASM_DEPLOYER`: an unknown `op`, a malformed payload, or a `DEPLOY` or `UPGRADE` that did not arrive as a chunked input (§C.8) | `VALIDATION_FAILED` | `0` |
| `WASM_DEPLOYER` `DEPLOY` or `UPGRADE`: `DeployGas` unaffordable (§C.8) | `OUT_OF_GAS` | the whole budget |
| `WASM_DEPLOYER`: any deploy-pipeline failure (§C.8) | `VALIDATION_FAILED` | `DeployGas` (`0` under `metering_version = 1`) |
| `WASM_DEPLOYER` `UPGRADE` or `TRANSFER_OWNERSHIP`, or kind 7: `contract_id` names no deployed contract | `VALIDATION_FAILED` | `0` |
| kind 7: `purchased + bytes` exceeds `2^64 − 1` | `VALIDATION_FAILED` | `0` |
| `WASM_DEPLOYER` `UPGRADE` or `TRANSFER_OWNERSHIP`: the contract is `IMMUTABLE`, or the caller is not its owner | `UNAUTHORIZED` | `0` |
| a `WASM_DEPLOYER` `DEPLOY` or `UPGRADE`: success | `SUCCESS` | `DeployGas` (`0` under `metering_version = 1`) |
| `TRANSFER_OWNERSHIP` or kind 7: success | `SUCCESS` | `0` |
| `input_kind` outside those of §21.5 | `UNSUPPORTED_OPERATION` | `0` |

Every non-`SUCCESS` status discards `StateDiff`, `Events`, `ReturnData` and every contract-emitted outbox message, keeping only the runtime-emitted deposit refund (§11.1). A `REVERT`'s `ReturnData` is its revert data, which no returned blob supplies.

## C.5 State-key derivation

> *Carried from phase-1 §13.3, reconciled: the custody-balance leaves of §12.1a are added.*

**Normative:**

- State keys **MUST** be derived as `SHA3-256(contract_id || local_key)`, where `local_key` is contract-defined, at most `MaxStateKeySize` bytes (§19).
- The **runtime**, not the contract, **MUST** perform this derivation, always using the executing contract's `contract_id`. A contract therefore cannot address another contract's state. The keys a contract passes to `storage_len`/`storage_read` and emits in its `StateDiff` are `local_key`s; the runtime derives the SMT key before touching the tree.
- The derived 32-byte key is used directly as the SMT path (§10.1, caveat 2). Canonical `StateDiff` ordering (§21.2) is over derived keys.
- Protocol-reserved per-contract values — the executable `CodeHash` (§C.8), the pre-instrumentation `code_hash` that locates the contract's module, the upgrade policy, and the owner (§C.8) — **MUST** be stored under reserved `local_key` values contracts **MUST NOT** write. A `local_key` is reserved by **exact match** against that set and never by prefix, so a contract keying its own state by a fixed-width integer is not locked out of part of its own key space. A `StateDiff` entry writing a reserved `local_key` **MUST** yield `UNAUTHORIZED`. The concrete byte values are fixed per runtime. For the WASM runtime the reserved set is exactly the five two-byte keys `0x0001` (executable `CodeHash`), `0x0002` (pre-instrumentation `code_hash`), `0x0003` (upgrade policy), `0x0004` (owner) and `0x0005` (storage quota, §C.6). Once the activation spork has fixed this set, a further reserved key **MUST NOT** be added without a `statediff_version` increment, since it removes a key a contract was free to write.
- **Custody-balance leaves.** `[NEW · §12.1a]` A contract's custody balance of an asset is stored at `SHA3-256(contract_id || 0x0006 || asset_id)`: a 34-byte `local_key`, which no contract can name because contract keys are at most `MaxStateKeySize` (32) bytes, so the family needs no reservation rule and takes nothing from a contract's key space. The value is the balance as a `u256` (32 bytes, big-endian); a zero balance **MUST** be stored as an absent leaf. Only the runtime writes these leaves (§C.4 step 4a, §12.2), and it writes no entry for a balance an input leaves unchanged; they appear in the input's `StateDiff` and witness set like any other key, and they do not count against the contract's storage quota (§C.6).

## C.6 Storage quota

Applies on `storageFees = SETTLEMENT_QUOTA` domains (§9.3).

> *Carried from phase-1 §13.8, reconciled.*

A contract may hold only as much state as has been bought for it with `BuyStorage` (§9.3). The quota is L2 state, kept by the runtime, so it is covered by the state root and reproducible from L1-anchored data like any other leaf.

**Normative:**

- **Quota leaf.** The runtime **MUST** keep each contract's quota under the reserved `local_key` `0x0005` (§C.5) as exactly 16 bytes, `purchased:u64 || used:u64`, big-endian. An absent leaf means `purchased = used = 0`. A newly deployed contract has no quota leaf.
- **Counted bytes.** A contract's `used` value is the sum, over its present leaves whose `local_key` is not reserved, of `StateLeafOverhead + len(value)` (§C.7). A present-empty leaf counts `StateLeafOverhead`. Reserved leaves and the custody-balance leaves (§C.5) are not counted, so deploy, upgrade, ownership transfer, custody movements and the quota leaf itself need no quota.
- **Charging a write.** For a `CallL2`, `Deposit` or `ChunkedInputFinalize` to a contract that reaches §C.4 step 6a, the runtime **MUST** compute `delta` as the sum, over the contract's `StateDiff` entries, of `size(new value) − size(pre-state value)`, where `size` of an absent or deleted key is `0` and `size` of a present value is `StateLeafOverhead + len(value)`. Every pre-state value it reads is already an observed key of the input (§14). If `used + delta > purchased`, the input **MUST** fail `STORAGE_QUOTA_EXCEEDED` with full rollback and a full deposit refund (§12.2).
- **Reading the quota leaf.** The runtime **MUST** read the quota leaf at step 6a when, and only when, `delta ≠ 0`. When `delta = 0` the check cannot fail and nothing is recorded, so the quota leaf is not an observed key of the input (§14) and does not enter its witness set.
- **Recording a write.** When the check passes and `delta ≠ 0`, the runtime **MUST** add to the input's committed `StateDiff`, at its canonical position (§21.2), an entry setting the quota leaf to `purchased || used + delta`. `delta` may be negative: deleting or shrinking state frees quota for reuse. No ZNN is ever refunded.
- **`BuyStorage` (`input_kind = 7`).** The runtime **MUST** read the contract's `CodeHash` leaf and then its quota leaf, unconditionally and in that order, so the witness set does not depend on the outcome (§14). It **MUST** yield `VALIDATION_FAILED` when `contract_id` names no deployed contract, or when `purchased + bytes` exceeds `2^64 − 1`. Otherwise it **MUST** yield `SUCCESS` with a `StateDiff` setting the quota leaf to `purchased + bytes || used`. It emits no event and no outbox message, and carries `gasUsed = 0` (§9.1). The fee is kept on every outcome (§9.3).

> *Informative.* Quota is a stock of bytes, not a running charge: once bought it stays with the contract, and freed bytes can be reused. That keeps the rule deterministic and cheap to evaluate — one subtraction per `StateDiff` entry — and it never needs a token balance inside L2.

---

## C.7 WASM-internal caps

Pinned by the WASM domain's `stfSpecHash`; not in `runtimeConfig`. `[NEW · security review H2 / ZR-SPEC-H31]` `MaxOperandStackValues`: the bound on the sum, over live frames, of each frame's parameters, locals and maximum operand height. A frame's maximum operand height is the height of the operand stack of Core 1.0's appendix validation algorithm over the function's body before instrumentation, unreachable code included, and its frame size is that height plus its parameters plus its declared locals. The instrumentation adds a function's frame size at entry and subtracts it at exit, beside `MaxStackDepth`; exceeding the bound is `RUNTIME_FAULT`, checked before the entry charge. The bound is `2^20` slots, an 8 MiB value stack at 8 bytes per slot; `CV-STACK-1` reaches it exactly and `CV-STACK-2` passes it by one slot.

The injected limiters decide every outcome and an engine's own limits decide none. `MaxTypeParams`, `MaxFrameSlots` and `MaxExportNameLength` keep every admitted module inside the implementation limits of the engines that run it. `[OPEN · E02-04]` Two limits of wasmi are not covered yet: the targets of one `br_table`, and the exports of functions with many parameters (`../research/proving/R14-wasmi-runtime-configuration.md` §2). The current leaning is a cap on each. An implementation **MUST** set its engine's call-depth limit above `MaxStackDepth` and its value-stack limit above `MaxOperandStackValues`.

| Constant | Value |
|---|---|
| `MaxResultBlob` (returned `ContractEffects` blob, checked before decode — §11.1) | 64 KiB |
| `MaxContractMetadataSize` (the `metadata` of a `DEPLOY` op, §C.8, §C.9) | 256 bytes |
| `MaxMemory` | 4 MiB (64 WASM pages) |
| `MaxStackDepth` | 512 frames |
| `MaxLocalsPerFunction` (params + declared locals, per function; declared locals are also charged at function entry, §10.2) | 8,192 |
| `MaxTypeParams` (the parameter count of each declared function type, whether or not a function uses it) | 1,000 |
| `MaxFrameSlots` (one function's frame size: its parameters, locals and maximum operand height) | 32,768 |
| `MaxOperandStackValues` (the frame sizes of every live frame, summed) | 1,048,576 (`2^20`) |
| `MaxExportNameLength` (bytes of one export name) | 256 |
| `MaxTotalLocals` (params + declared locals summed across every function body) | 1,048,576 (`2^20`) |
| `MaxTotalParams` (parameters summed across the type section) | 65,536 (`2^16`) |
| `MaxTypeCount` (declared function types) | 1,024 |
| `MaxFunctions` (locally defined functions) | 8,192 |
| `MaxGlobals` (declared globals) | 1,024 |
| `MaxDataSegments` (data-section segment count) | 1,024 |
| `MaxTableEntries` (declared table minimum) | 10,000 |
| `MaxTotalElementEntries` (element-segment entries summed across the element section) | 16,384 |
| `MaxInstrumentedCodeSize` (post-instrumentation size ceiling) | 1 MiB |
| `StateLeafOverhead` (bytes counted per present state leaf, on top of its value length — §C.6) | 64 |

## C.8 Deployment and upgrade

`[CHANGED phase-1 §11.3, §11.4, §12 · IMP-04]`

> *Carried from phase-1 §11.3, §11.4 and §12, reconciled: deploy, upgrade and ownership transfer are operations of the reserved target `WASM_DEPLOYER`. Settlement stages bytes only (§8.2), and the runtime keeps no pending record.*

**The reserved target (normative).**

- `WASM_DEPLOYER = SHA3-256("ZENON_WASM_L2:deployer")` names no contract. A call to it carries one operation as its payload:

  ```
  DeployerCall := op : u8 ; contract_id : bytes32 ; metadata : Bytes ; bytecode : Bytes
  ```

  | `op` | Operation | `contract_id` | `metadata` | `bytecode` |
  |---|---|---|---|---|
  | `0` | `DEPLOY` | zero | `ContractMetadata` (§C.9) | the module |
  | `1` | `UPGRADE` | the contract | empty | the replacement module |
  | `2` | `TRANSFER_OWNERSHIP` | the contract | the new owner, `Address(20)` | empty |

  An unknown `op`, trailing bytes, or a field that breaks its row — a non-zero `contract_id` on `DEPLOY`, non-empty `metadata` on `UPGRADE`, a malformed `TRANSFER_OWNERSHIP` field — **MUST** yield `VALIDATION_FAILED` with no state change and no state read.
- `DEPLOY` and `UPGRADE` **MUST** arrive as a `ChunkedInputFinalize` (§8.2); in a plain `CallL2` they **MUST** yield `VALIDATION_FAILED` before any state read. Every deployment has therefore paid the layer-one per-byte fee, and Settlement has hash-checked its bytes chunk by chunk. `TRANSFER_OWNERSHIP` arrives as a plain `CallL2` and is also accepted from a `ChunkedInputFinalize`.
- Value attached to a call to `WASM_DEPLOYER` is never claimed and is refunded in full (§12.2). A `Deposit` to it has an empty payload and is therefore `VALIDATION_FAILED`, with the same refund.
- **Receipt fields** (§11.2). `DEPLOY`: on `SUCCESS`, `contractId` and `codeHash` **MUST** be the newly derived `ContractID` and `CodeHash`; on `VALIDATION_FAILED` both **MUST** be zero, since no contract is created. `UPGRADE`: `contractId` **MUST** be the op's `contract_id` on every outcome; `codeHash` **MUST** be the new `CodeHash` on `SUCCESS`, the contract's unchanged current `CodeHash` on `UNAUTHORIZED` or on a pipeline `VALIDATION_FAILED` against a deployed contract, and zero when `contract_id` names no deployed contract. `TRANSFER_OWNERSHIP`: `contractId` **MUST** be the op's `contract_id` on every outcome; `codeHash` **MUST** be the contract's current `CodeHash`, or zero when it names no deployed contract. A payload that does not decode as a `DeployerCall` carries zero in both, as does a kind-8 payload that fails its `payload_hash` or `total_size` check (§8.2). A `DEPLOY` in a plain `CallL2` carries zero in both; an `UPGRADE` in a plain `CallL2` carries the op's `contract_id` and a zero `codeHash`, since the unchanged-`CodeHash` clause above covers pipeline failures only and this rejection reads no state.
- **Gas.** Under `metering_version = 2` a `DEPLOY` or `UPGRADE` is metered from its input's `plasma_limit` like any call: `DeployGas = deploy.per_32_bytes × ceil(len(bytecode) / 32)` is charged after the op is decoded and, for an `UPGRADE`, authorized, and before the pipeline runs. If the budget cannot cover it the input fails `OUT_OF_GAS` with `gas_used` the whole budget and nothing is deployed. The charge pays for validation, instrumentation and hashing, so the cost of proving a deployment is bounded by `max_input_gas` as every other input's is, and `T` holds for a batch that carries one (§6.2). `TRANSFER_OWNERSHIP` charges nothing. Under `metering_version = 1` every op carries `gasUsed = 0`.
- **Module size target.** A module whose `bytecode` is **64 KiB** **MUST** be deployable, and callable, within the default `max_input_gas` (§19.2). E03-06 **MUST** fix `DeployGas` and `CodeGas` from measurements of the real pipeline so that both hold, and E02-04 **MUST** measure compiling only the functions a call reaches (lazy compilation, safe because the module was validated at deployment), which is what keeps a larger module affordable to call. The target rises to 128 KiB if the next reference-machine measurements allow it (`../research/proving/R2-wasm-proving-cost.md`). If the target cannot be met at the default limits, `max_input_gas` and `T` are raised; the target is not lowered. `max_chunked_payload` (256 KiB) and `MaxInstrumentedCodeSize` (1 MiB) stay the hard ceilings.
- The Phase 1 deploy, upgrade and ownership-transfer inputs and the runtime's pending deploy record do not exist.

**The pipeline (normative).** For `DEPLOY` and `UPGRADE`, with `bytecode` the op's field — the whole payload has already been checked against the record's `payload_hash` and `total_size` (§8.2):

- `code_hash` **MUST** be `SHA3-256(bytecode)`.
- Validation **MUST** then run on `bytecode`: Core 1.0 structural validation, with every LEB128 integer in its shortest encoding; rejection of WASI/floats/threads/atomics/SIMD and post-MVP integer ops (sign-extension, `trunc_sat`) per §C.1; host-import restriction to exactly `storage_len`/`storage_read`/`abort` under the `"env"` module string (§C.2); size checks; required exports (§C.9).
- Validation **MUST** reject a module with a start section, since a start function runs at instantiation, outside `run` (§C.9). It **MUST** also reject a module that exports a mutable global, an export named `_start`, or an export whose name begins with `__zenon_`.
- Validation **MUST** reject any custom section, including the name section, at the point the module is split into sections and before any section is parsed. `CodeHash` is therefore a function of the module's semantics alone, and no decoder reads a section whose contents validation does not constrain.
- Validation **MUST** reject a module exceeding any structural cap of §C.7. These bound counts that are LEB128-encoded and so bounded by nothing else, and each drives allocation or table writes at every instantiation — that is, on every call to the contract, for the life of the contract.
- Validation **MUST** reject a load or store whose alignment exceeds the width of its access: with alignment exponent `a` and an access of `w` bytes, `2^a` **MUST NOT** exceed `w`. This is Core 1.0's rule; the pipeline checks it itself and does not leave it to an engine.
- Validation **MUST** check, at deploy, that every active data segment's `offset + length` fits the module's declared initial memory, and that every active element segment's `offset + length` fits the declared table minimum. Core 1.0 defers both checks to instantiation; deferring them here would make a module deployable that fails on its first call, so a module violating either **MUST** yield `VALIDATION_FAILED` at deploy. Every module that receives a `CodeHash` is therefore instantiable, which is what makes an instantiation failure at call time a node-local fault rather than a receipt status.
- For `DEPLOY` the runtime **MUST** validate the op's `metadata` against §C.9. An `UPGRADE` carries none and keeps the contract's existing policy and owner. A metadata failure is a pipeline failure: `VALIDATION_FAILED`, no contract created.
- Instrumentation **MUST** then run deterministically: gas-metering injection, stack-depth limiter, operand-stack limiter (§C.7), and a memory-growth limiter that caps memory at `min(declared maximum, MaxMemory)`, or at `MaxMemory` when the module declares no maximum (§C.1). The instrumented size **MUST NOT** exceed the post-instrumentation ceiling (§19).
- Any failure at any stage of this pipeline — validation, instrumentation, or a failure to prepare the instrumented module for execution — **MUST** yield a `VALIDATION_FAILED` receipt with no contract created and no code changed; the pipeline is a pure deterministic function of the payload bytes, so every conformant node reaches the same outcome and a failure **MUST NOT** be treated as a node-local fault.
- The executable `CodeHash` **MUST** be `SHA3-256(instrumented_bytecode)`, derived by the runtime. `ContractID` **MUST** be derived as below from the deployer address, this input's `globalInputIndex`, and `chain_id`. The `DEPLOY` `ExecutionResult` **MUST** include both `code_hash` and `CodeHash`, carried in `ReturnData` (§C.9) as `code_hash(32B) || CodeHash(32B)`, since §C.9's grammar has no dedicated field for them.

> *Informative.* The split follows from what each side can verify: Settlement holds chunk bytes only transiently, one receive at a time, and commits only their hashes, so the whole-payload check and the pipeline run in the runtime — where they are deterministic, reproducible by anyone from L1-anchored data, and proven. A payload that does not match its record consumes the record on-chain but deterministically creates no contract; the deployer restarts with a fresh record.

**`code_hash` and `CodeHash` (normative).** `code_hash` = `SHA3-256(pre-instrumentation)` is the developer-visible identity; `CodeHash` = `SHA3-256(post-instrumentation)` is the executable identity stored in state, provided as context and used by the STF. They **MUST NOT** be conflated; because instrumentation is deterministic, any verifier can reproduce `CodeHash` from the pre-instrumentation bytecode.

**Identity, policy, upgrade and ownership (normative).**

- `ContractID` **MUST** be `SHA3-256(deployer_address(20B) || deployment_global_input_index(8B BE) || chain_id)`, where `deployer_address` is the `l1_sender` of the chunked input that carried the `DEPLOY` (§7, §21.0) — unique (by `globalInputIndex` monotonicity) and stable across upgrades.
- `CodeHash` is the post-instrumentation hash (above), stored in state and provided as context; on upgrade it changes, `ContractID` does not.
- A runtime's native form of `ContractID`, if it has one, follows §C.3.
- Every contract **MUST** declare one upgrade policy at deployment, in the `metadata` of its `DEPLOY` op (§C.9): `IMMUTABLE` (an `UPGRADE` **MUST** yield `UNAUTHORIZED`); `OWNER_UPGRADEABLE` (code **MAY** be replaced by the designated owner). On a successful `DEPLOY` the runtime **MUST** write the policy under the reserved upgrade-policy key as exactly one byte (§21.11), and, for `OWNER_UPGRADEABLE` only, the owner under the reserved owner key as the §C.3 caller form of the metadata's `owner` address, `SHA3-256("L1_CALLER:" || owner)` (§C.5). An `IMMUTABLE` contract has no owner leaf. Reserved future policies **MUST NOT** be activated.
- `OWNER_UPGRADEABLE` contracts **MUST** specify an owner; an `UPGRADE` **MUST** be authorized by the owner (verified via `caller`, §C.3) and **MUST** produce a new `CodeHash`. An `UPGRADE` whose `contract_id` names no deployed contract **MUST** yield `VALIDATION_FAILED`, matching §12.2's undeployed-target rule. An upgrade replaces code only: the policy and owner leaves are unchanged.
- **Upgrade decision order.** The runtime **MUST** read the contract's `CodeHash`, pre-instrumentation `code_hash`, upgrade-policy and owner leaves unconditionally and in that order, so the witness set does not depend on the outcome (§14). It then decides in this order: no deployed contract ⇒ `VALIDATION_FAILED`; not authorized (an `IMMUTABLE` policy, or an owner leaf that does not equal `caller`) ⇒ `UNAUTHORIZED`, without running the pipeline; a pipeline failure ⇒ `VALIDATION_FAILED`. A replacement whose `CodeHash` equals the contract's current `CodeHash` does not produce a new `CodeHash`, so it is a pipeline failure: `VALIDATION_FAILED`, with no code change. The comparison is on the post-instrumentation `CodeHash`, because distinct source modules can instrument to the same one.
- **Ownership transfer.** A `TRANSFER_OWNERSHIP` op is the only way to change an owner, and **MUST** be authorized by the current owner; `new_owner` is the 20-byte address in its `metadata` field, and a `metadata` of any other length is a malformed payload. Settlement performs no check: ownership lives in L2 state. The runtime **MUST** read the contract's `CodeHash`, upgrade-policy and owner leaves unconditionally and in that order, so the witness set does not depend on the outcome (§14). It **MUST** yield `VALIDATION_FAILED` when `contract_id` names no deployed contract, and `UNAUTHORIZED` when the policy is not `OWNER_UPGRADEABLE` or the owner leaf does not equal `caller`. Otherwise it **MUST** yield `SUCCESS` with a `StateDiff` that, for a non-zero `new_owner`, sets the owner leaf to `SHA3-256("L1_CALLER:" || new_owner)`; and, for `new_owner` equal to the zero address, sets the policy leaf to `IMMUTABLE` and deletes the owner leaf, renouncing ownership permanently. It emits no event and no outbox message, and carries `gasUsed = 0` (§9.1).
- **Upgrade.** The replacement module is the `bytecode` of an `UPGRADE` op, delivered as a chunked input like a deployment (§8.2); a single chunk covers a small module. On success the contract's code is replaced: `CodeHash` changes, `ContractID` does not. On any pipeline failure the receipt is `VALIDATION_FAILED` with no code change.
- An upgrade **MUST NOT** reset or modify existing contract state; the protocol **MUST NOT** enforce ABI/state-layout compatibility (developer's responsibility). The upgrade `ExecutionResult` **MUST** include old and new `CodeHash`, carried in `ReturnData` (§C.9) as `oldCodeHash(32B) || newCodeHash(32B)`, since §C.9's grammar has no dedicated field for them; the old `CodeHash` **MUST** stay available for at least the `EXECUTOR.md` §10 bundle-retention window: execution state (§10.1) retains only current leaves, so the upgrade input's bundle record is the copy that survives.

---

## C.9 Entry-point ABI, ContractEffects, storage_len, contract metadata

> *Carried verbatim from phase-1 §27.1. For a chunked input whose target is a contract the frame's `payload` is the assembled payload and its deposit fields are zero (§8.2).*

**Normative:**

- A module **MUST** export linear memory as `memory` and exactly one entry `run` with signature `(i32, i32) -> i64`. `run` **MUST** name a function the module defines, not an import.
- Before invoking `run`, the runtime **MUST** instantiate the module — applying its active data and element segments per Core 1.0 — then write a contiguous **input frame** at offset 0 and call `run(0, frame_len)`. The frame is written **after** segment initialization, so it overwrites any active data segment content in `[0, frame_len)`. A module whose declared initial memory is smaller than `frame_len` **MUST** yield `RUNTIME_FAULT`: the frame write fails, no `run` call is made, and the receipt carries only the pre-execution initial-memory charge. The runtime **MUST NOT** grow memory to fit the frame. Memory outside `[0, frame_len)` and outside the ranges covered by active data segments is zero. The frame is the canonical encoding of:

  ```
  ExecutionInputFrame :=
      context_version : u16          // = runtime_profile_version
      chain_id        : bytes32
      caller          : bytes32
      contract_id     : bytes32
      code_hash       : bytes32      // post-instrumentation CodeHash
      momentum_height : u64
      momentum_time   : u64          // TimestampUnix
      momentum_hash   : bytes32      // hash of the momentum at momentum_height
      input_index     : u64          // globalInputIndex
      deposit_asset   : AssetID      // attached deposit asset (payable CallL2 / Deposit); zero32 when none
      deposit_amount  : u256         // attached deposit amount; 0 when none
      payload         : Bytes        // input-type-specific (§21.5)
  ```

  Every field before `payload` is fixed-width: `momentum_hash` starts at byte 146 and the `payload` length prefix at byte 250, so a frame is 254 bytes plus its payload.

- `run` **MUST** return `i64 r`: if `r ≥ 0`, `result_ptr = (r >> 32) & 0xFFFFFFFF`, `result_len = r & 0xFFFFFFFF`; the runtime reads exactly `result_len` bytes at `result_ptr` as the `ContractEffects` blob (§11.1, grammar §C.9), then assembles the `ExecutionResult`. `result_ptr + result_len` **MUST** be in-bounds, else `RUNTIME_FAULT`. If `r < 0`, treat as `abort` with code `(-r)` truncated to `i32` and empty revert data, status `REVERT`, full rollback. A trap during `run` **MUST** canonicalize to `RUNTIME_FAULT` regardless of any partial result region. The runtime **MUST NOT** call any function other than `run`; a module without `memory` and a conforming `run` **MUST** be rejected at deployment validation.

> *Carried verbatim from phase-1 §27.1a — `MaxReturnData`, `MaxExecutionResult` read as `runtimeConfig` values.*

**Normative.** The blob returned by `run` is exactly the following, in this field order, using §21.0 primitives:

```
ContractEffects :=
    executionresult_version : u16
    globalInputIndex        : u64
    StateDiff               : List<StateDiffEntry-local>   // §21.2 local-key form
    Events                  : List<Event>                  // §21.3
    OutboxMessages          : List<OutboxMessage>          // §21.4
    ReturnData              : Bytes
    claimed_deposit         : u256                         // ALWAYS present; 0 when deposit_amount == 0
```

- `claimed_deposit` is a fixed 32-byte field and **MUST** always be encoded, including the value `0`. A blob that omits it (i.e. ends after `ReturnData`) **MUST** cause `RUNTIME_FAULT`.
- Every `Event.contract_id` and every `OutboxMessage.source_contract` in the returned blob **MUST** equal the executing `contract_id` supplied in the input frame (§C.9); a blob containing any other value **MUST** cause `RUNTIME_FAULT` with full rollback. In particular a contract **MUST NOT** be able to emit a message with `source_contract = bytes32(0)`, which is reserved to mark a runtime-emitted deposit refund (§21.4, §12.2).
- Every `Event.input_index` and every `OutboxMessage.input_index` in the returned blob **MUST** equal the blob's `globalInputIndex`; a decoder **MUST** reject any other value, so the blob causes `RUNTIME_FAULT`. A foreign `input_index` would otherwise let a contract mint an `outboxId` belonging to another input (§11.4).
- The runtime **MUST** cause `RUNTIME_FAULT` if `claimed_deposit > deposit_amount`, or if `claimed_deposit > 0` when `deposit_amount == 0` (§12.2).
- The blob is decoded under this one grammar. A decoder **MUST NOT** probe it for any other structure, in particular for an `ExecutionResult` with roots after `globalInputIndex`: a blob that parses completely under this grammar is a valid `ContractEffects`, and one that does not is `RUNTIME_FAULT` (§11.1). `[CHANGED phase-1 §27.1a · security review ZR-SPEC-90]`
- Every `asset_id` of an `L1_WITHDRAWAL` message in the blob **MUST** be a canonical `AssetID` (§12.1); a decoder **MUST** reject a non-canonical one, so the blob causes `RUNTIME_FAULT`. The runtime therefore never commits a withdrawal whose `asset_id` Settlement would reject at relay; §11.4 lists the withdrawals Settlement rejects on other grounds.
- A decoder **MUST** reject trailing bytes after `claimed_deposit`, any length/count-prefix inconsistency, out-of-order fields, or a non-canonical `Events` or `OutboxMessages` list order, or, in an `ExecutionResult`, a non-canonical `StateDiff` list order.

The runtime assembles the canonical **`ExecutionResult`** from a successful `ContractEffects` blob by (a) inserting `preStateRoot`,`postStateRoot` immediately after `globalInputIndex`, and (b) re-encoding `StateDiff` from local-key form into the derived-key `StateDiffEntry` form (§21.2), sorted ascending by derived key:

```
ExecutionResult :=
    executionresult_version : u16
    globalInputIndex        : u64
    preStateRoot            : bytes32
    postStateRoot           : bytes32
    StateDiff               : List<StateDiffEntry>         // §21.2 derived-key form, sorted
    Events                  : List<Event>                  // §21.3
    OutboxMessages          : List<OutboxMessage>          // §21.4, incl. runtime-emitted refund (§12.2)
    ReturnData              : Bytes (≤ MaxReturnData)      // §11.1; also bounds revert data (§11.2)
    claimed_deposit         : u256
```

On `REVERT`, the runtime assembles the `ExecutionResult` with `postStateRoot = preStateRoot`, empty `StateDiff` and `Events`, `OutboxMessages` holding only the deposit refund when one is due (§12.2), `ReturnData` equal to the revert data (§11.2), and `claimed_deposit = 0`.

`ExecutionResult` has exactly one valid encoding; a decoder **MUST** reject trailing bytes or any deviation from this field order. A decoder **MUST** reject an `ExecutionResult` whose `ReturnData` exceeds `MaxReturnData`. It **MUST** likewise reject an `ExecutionResult` in which any `Event.input_index` or `OutboxMessage.input_index` differs from its `globalInputIndex`. The total serialized `ExecutionResult` **MUST NOT** exceed `MaxExecutionResult` (§11.1, §19). `ContractEffects.ReturnData` carries no grammar bound: an over-long value decodes, and step 7 of §C.4 turns it into `RESULT_TOO_LARGE`.

> *Carried verbatim from phase-1 §27.8.*

**Normative:** over derived SMT keys (§C.5), the runtime **MUST** expose: absent → `storage_len = -1`, `storage_read = -1` (writes nothing); present-empty → `0` / `0` (writes zero bytes); present length `L>0` → `L` / `L` if buffer ≥ L else `-2`. A key deleted via `EMPTY` is absent (`-1`). Every observed key (incl. absent) **MUST** be witnessed (§14). A `key_len` exceeding `MaxStateKeySize` (§C.5, §19) is not a defined observation: the host function **MUST** trap, which canonicalizes to `RUNTIME_FAULT` with full rollback (§C.1). It **MUST NOT** be reported through a return value, and the key **MUST NOT** be witnessed.

> *Carried from phase-1 §27.12, reconciled.*

```
ContractMetadata := metadata_version : u16 ; upgrade_policy : u8 ; owner : Address(20)
```

**Normative:** `metadata_version` **MUST** be `1`, and a version-1 encoding is exactly 23 bytes with no trailing bytes. `upgrade_policy` **MUST** be a §21.11 value. `owner` **MUST** be the zero address when `upgrade_policy = IMMUTABLE` and non-zero when it is `OWNER_UPGRADEABLE`. The runtime **MUST** check all four at a `DEPLOY` (§C.8); any failure yields `VALIDATION_FAILED` with no contract created. The metadata travels inside the `DeployerCall` payload and is covered by that payload's `payload_hash` (§8.2). A later version **MAY** append fields; it **MUST** fit `MaxContractMetadataSize` and **MUST** keep the version-1 prefix.

---

## C.10 Conformance

The SMT suite and the L2-specific requirements it locks are §10.3's. The execution and serialization suites are re-cut for the chunked input and `WASM_DEPLOYER` and carry a `runtimeConfig` header (§23); E03-06 cuts the `metering_version = 2` execution suite.

---

# Part D — Proof system

`[OPEN · Q-9; E03-06, E03-07]` The proof system as designed; the open items are the two tickets named and Q-9.

### D.1 zkVM

**SP1** (Succinct) is the zkVM; **RISC Zero** is the fallback, kept reachable by a zkVM adapter in `zeno-stf/guest`. The final proof is SP1's **Groth16** wrap; the **PLONK** wrap (Aztec Ignition universal setup) is the backup, kept reachable in verifier and prover. The mainnet verifying key comes from a phase-2 ceremony Zeno runs over the pinned SP1 wrapper circuit with Zenon pillars as contributors (E05-05; transcript hash recorded with the `verifierId`, §5.5); development and testnet use the key from Succinct's own 18-party ceremony. Every circuit change is a spork-gated `verifierId` and a new ceremony, so no setup is trusted without governance (R1 Amendment). S3 rests on **local CPU proving**: a worst-case batch must prove within `T₂` on the reference hardware R2 selects. `R2` = 8 vCPU / 32 GB: core proofs are memory-bounded at ≈ 15 GiB with the prover settings §16.5 names, the Groth16 wrap peaks at 27.5 GiB system-wide (fixed, input-independent), and 4 vCPU / 16 GB completes the wrap only with swap. SP1's published 16 GB Groth16 floor does not hold for this guest without swap. The PLONK backup needs ≈ 60 GB and is measured once on a 64 GB tier. Prover networks are optional for operators and never part of the protocol. Zeno pins one SP1 version and upgrades for advisories only; each upgrade is a key rotation (§5.5, D.5). Record: `../research/proving/R1-zkvm-selection.md`, Decision record.

### D.2 Guest program
**Normative (design):** the guest is `zeno-stf/guest`: it takes `(prev_root, inputChainValue_before, inputs, witness, submitter)`, recomputes the input hash chain (§4.8), requires the records' indices to rise from `firstInputSeq` to `lastInputSeq` (§4.8), checks the `runtimeConfig` supplied for each input against the record's `runtime_config_hash` (§4.8) and the bytes supplied for a kind-8 input against its `chunks_hash` (§8.2), applies the batch through the same `core` and runtime the worker ran, verifies each witnessed executor-state read against `prev_root`, verifies each witnessed L1 state read (the `AssetConfig` caps, §21.9) against the momentum state root of the momentum named in the input's record (§4.8), and commits the public outputs. It contains no I/O, randomness or time. A runtime's network constants, the WASM `chain_id` among them (§C.3), are fixed in the guest's build, so each network has its own program key.

### D.3 Public outputs
```
PublicOutputs := public_outputs_version : u16
              ;  domainId : u32 ; batchId : u64 ; firstInputSeq : u64 ; lastInputSeq : u64
              ;  preStateRoot : bytes32 ; postStateRoot : bytes32
              ;  inputChainValueAfter : bytes32 ; outboxRoot : bytes32 ; receiptRoot : bytes32
              ;  submitter : Address(20)
              ;  feeTotal : u256 ; assetFlowSummary : AssetFlowSummary (§21.6)
```
Settlement rebuilds the same bytes from the commitment (`domainId`, `batchId`, the sequence bounds, the roots, `feeTotal`, `assetFlowSummary`) and its own state (`inputChainValue_after` at `lastInputSeq`, the sender) and hashes them as the verifier's `committed_values_digest` (§D.4). `feeTotal` **MUST** equal the sum of the `fee` fields the guest folded into the chain (§4.8); `assetFlowSummary` is proof-bound in both columns, including `withdrawalDebit`. Worst case 1 782 B; nothing beyond `feeTotal` is added to the wire. `submitter` **MUST** equal the `SubmitBatch` sender (S2). Size budget: with a wrapped proof of ≤ 1 KiB the commitment stays under `MaxOnChainCommitmentSize` (R1 current state item 2).

`public_outputs_version` is `1`. A decoder **MUST** reject any other value; `CV-PUBLICOUTPUTS-1` to `-4` carry `1`, and `CV-PUBLICOUTPUTS-5` rejects version `2`.

### D.4 Verifier

The built-in `VALIDITY` verifier is gnark Groth16 over BN254 (`groth16.Verify`) against SP1's Groth16 wrapping verifying key, with upstream gnark and no fork.

- **Key placement.** The wrapping key (492 B), the recursion `vk_root` and the ceremony transcript hash belong to the built-in verifier: one `verifierId` per SP1 circuit version, embedded in `znnd`, changed by spork (§5.5). A registry entry holds only the 32-byte program `vkey_hash`.
- **`proofData`** `:= proof_nonce : bytes32 || proof : Bytes`, where `proof` is gnark's compressed Groth16 encoding (164 B). `MaxProofSize = 1 KiB` bounds `proof` for both wraps.
- **Public inputs.** Settlement rebuilds the five: the program `vkey_hash` from the registry entry; `committed_values_digest = SHA-256(PublicOutputs)` with the top three bits of byte 0 cleared; `exit_code = 0`; `vk_root` from the verifier; `proof_nonce` from `proofData`. The verifier **MUST** reject when any differs from the proof's.
- **Cost.** 1.26 ms single-threaded, measured on a real SP1 6.10.0 proof (circuit v6.1.0) under gnark v0.14.0 and v0.16.4. `VerifierPlasma` is a fixed price per `verifierId`, set from go-zenon's time-per-plasma calibration (§19.3).
- **Toolchain.** go-zenon moves to the newest Go its dependencies compile under; `gnark` and `gnark-crypto` are consensus-critical, pinned by exact version and changed only by spork-gated release.
- **Backup wrap.** The PLONK wrap is a second `verifierId`: `plonk.Verify`, a 34 KiB wrapping key embedded the same way, a 584 B proof, ≈ 2 ms measured on SP1-shaped fixtures. Switching wraps is a spork that activates that id and the repoint of §D.5. `[OPEN]` One real PLONK proof is verified when a 64 GB machine is provisioned; no date.
- **Security level.** Groth16 over BN254 gives about 100 bits of security against the best known attacks, below the 128-bit level of newer curves. Zeno accepts this level. SP1's wrap offers no other curve.

Record: `../research/proving/R4-onchain-snark-verify.md`.

### D.5 Keys and upgrades

A runtime upgrade is two administrator actions: `RegisterVerifyingKey` creates the new program key entry (write-once, `AdministratorDelay`, `verifierKind = VALIDITY`); then a `RegisterDomain` reconfiguration repoints `profileConfig.verifyingKeyId` to it under the domain's runtime-upgrade delay, the users' exit window (§6). Settlement **MUST** check at the repoint that the entry exists, that its kind matches the `ZK_VALIDITY` arm, that the challenge has run for the delay in force when it started (§6), and that the time-challenge `paramsHash` covers the new key id. The derived `stfSpecHash` changes as a consequence. Accepted batches are unaffected (S1); the next `SubmitBatch` verifies against the new key, so a stale executor's proof fails — the version fields never detected staleness. A zkVM upgrade is a new `verifierId` by spork (§D.4) and the same repoint.

### D.6 Cost model `[OPEN · Q-9; final table values, E03-06]`
Gas is a static table sized on proving cost (§C.4), and operators carry the cost of proving (§9.3). Against the Phase 1 table, proving costs ≈ 5 cycles per gas for typical code, 12–14 for control transfers, 20 for host-call loops, 45 for module compilation (`CodeGas`) and ≈ 106 sp1_gas per engine gas for `memory.grow`; a 64-input batch of typical inputs is ≈ 16 M sp1_gas of execution, plus 4–18 M of state proofs at 10⁵–10⁷ leaves depending on how many keys its inputs write (R12), and one input at Phase 1's `MaxInputGas = 10⁸` would be ≈ 2.2×10⁹ (≈ 22 h of core proving). Those figures give `max_input_gas = 2 × 10⁶` for proven domains with `T = 180` and `T₂ = 540` (§6.2, §19.2, §19.3), and `metering_version = 2` with every price at or under 6 sp1_gas per gas (§C.4). One item stays open: proof aggregation — one Groth16 wrap over a contiguous range of k batches, since the wrap is ≈ 12 min fixed per proof (E03-07). Records: `../research/proving/R2-wasm-proving-cost.md`, `../research/proving/R12-l2-smt-compaction.md`.

---

# Part E — Open items, conformance, delivery

## 22. Open items

Everything not listed here is settled in the text. Decision and revision history is in `CHANGELOG.md`; the reasoning and measurements behind the research items are in `../research/proving/`.

| Item | Closes | Owner |
|---|---|---|
| `DeployGas` and `CodeGas` values that meet the 64 KiB module target; lazy compilation in the guest; whether the target can rise to 128 KiB | §C.8, §C.4 | E02-04 (measure), E03-06 (fix), next reference-machine run |
| A cap on the targets of one `br_table` and on the exports of a module, where wasmi refuses what Go deploys | §C.7 | E02-04 (R14 § 2) |
| Custody-balance leaves are witnessed but unpriced | §C.4 step 4a | E03-06 |
| `metering_version = 2` final values | §C.4 | E03-06 |
| Proof aggregation over contiguous batch ranges | §13, D.6 | E03-07 (spike) |
| The per-32-byte price of `storage_read` covers hashing the value in the guest | §C.4 | E03-06 |
| One real PLONK proof verified for the backup wrap | D.4 | When a 64 GB machine is provisioned |
| Mainnet verifying key from the pillar ceremony; provenance of SP1's v6.1.0 key | D.1, §5.5 | E04-07, E05-05 |
| Inner encodings of the reserved `profileConfig` arms and of `chainBinding` | §6 | With the bridge framework |
| Pre-mainnet values | §19.3 | E05-01 |
| Carried from Phase 1: landing-zone balance, `MaxBatchMint`, administrator migration | §12.2, §12.3, §17 | Before mainnet (E05-02 for the administrator) |
| Client follow-up: `zeno-client-ts` `decodeReceipt` reads `receiptVersion` unchecked (R8); input and event proofs go through the receipt, since the commitment has no `inputRoot` or batch `eventRoot` (§13) | — | zeno-client-ts |
| Executor liveness model (review H1, H3): liveness on progress or heartbeat, never IPC silence; a liveness kill never resets failures | `EXECUTOR.md` §8 | E01-15; the STF worker's heartbeat in E02-06 |
| Executor improvement: skip the per-call module reload on a compiled-cache hit. `loadInstrumented` reads and re-hashes the instrumented module on every call (`plugins/wasm/call.go:102`), ≈ 7 ms for 1 MiB on `R1`, while on a cache hit `Engine.compiledModule` (`internal/engine/engine.go:289`) never reads those bytes. Drafted as IMP-08. Executor-only; no SPEC, wire or gas change, since `CodeGas` assumes a miss | — | zeno-executor (E2 close-out or epic 02 worker) |

## 23. Conformance vectors

`[CHANGED phase-1 §31 · IMP-03, IMP-04, IMP-06, IMP-07, R9, §12.1a]`

**Normative:** an implementation is conformant when it reproduces the suites byte-for-byte. The Phase 1 suites, inventoried below as they stand, are the baseline: the Rust crate **MUST** reproduce them before any of them is re-cut and before it replaces the Go STF (§25 stage 2). Phase 2 then re-cuts and adds:

| Suite | Phase 2 change |
|---|---|
| Execution | A `runtimeConfig` header on every suite. The deploy, upgrade and ownership cases (`EXEC-DEPLOY-*`, `EXEC-UPGRADE-*`, `EXEC-TRANSFER-*`, `CV-DEPLOY-*`, `CV-UPGRADE-*`, `CV-TRANSFER-*`, `CV-STRUCT-*` and the other deploy-validation ids) re-cut as `WASM_DEPLOYER` ops (§C.8): a deploy or an upgrade arrives as a kind-8 input, a transfer of ownership as a plain `CallL2` and as one chunked transfer (`CV-DEPLOYER-TRANSFER-CHUNKED-1`), and a `Deposit` to `WASM_DEPLOYER` is a kind-1 input whose value is refunded (`CV-DEPLOYER-REFUND-5`); `CV-DEPLOY-1` becomes chunked-input sizing (§8.2). New: custody-ledger cases: an over-debit faults, a refund debits no contract, a claim credits one (§12.1a, §C.4 step 4a); `L1_BURN` emission; a kind-8 call to a contract target; a contract-emitted withdrawal or burn of amount `0`, and a withdrawal to an embedded address, now fault (§21.4); metered deployment (§C.8). A `metering_version = 2` suite from E03-06 |
| Serialization | `CV-COMMIT-1/2`: the `protocol_version = 2` commitment — three version fields, `feeTotal`, non-empty `proofData`; `protocol_version = 1` rejected. `CV-INPUTROOT-1` becomes canonical input-encoding vectors for kinds `0`, `1`, `7`, `8` and a retired kind through the fallback, with their `inputHash`; the commitment has no `inputRoot`. `CV-BUNDLE-2`: a kind-8 record carrying `chunkData` followed by another record. Every bundle vector carries `smt-v2` proofs and the three `WitnessEntry` forms of §14, with one entry whose `storage_read` ran out of gas at its value charge. `CV-OUTBOX-1`: kind `2` added; a non-empty payload rejected for kinds `1` and `2`. New: `RuntimeConfig` and `ChunkedInputFinalize` encodings; `DeployerCall` |
| New suites | `InputRecord` and the input hash chain (§4.8); public outputs (Part D §D.3); the `smt-v2` suite, which replaces the `smt-v1` suite on both layers (§10.3) |

#### Carried text (phase-1 §31)

> *Carried verbatim from phase-1 §31: the inventory of the Phase 1 suites, which name Phase 1's input kinds and rules where a vector pins them.*

An implementation is conformant when it reproduces the companion vector suites byte-for-byte. These are normative companion artifacts (§10.3 and the Conventions intro).

Three suites live in three files, each named with a path a reader can follow:

**SMT / trie (`common/trie/testdata/smt-v2-test-vectors.json`, `smt-v2-proof-format.md`):**

The vector file carries `SMT-001`…`SMT-022`, four requirement entries, `CV-PATH-1`, `CV-PATH-2`, `CV-APPLY-1` and `CV-APPLY-2`, and `CV-STATELESS-1` to `-3`. An implementation **MUST** reproduce every root, leaf hash, node and proof byte in it and **MUST** reject every entry of `SMT-022`. Each requirement entry states a property of an API or of the applier rather than of a single leaf set, so a test discharges it against the vector file or against the shared path-native core:

- **CV-PATH-1** — `VerifyProofByPath`/`VerifyAbsenceByPath` accept a vector key supplied as a path (no key hashing); the key-hashing `VerifyProof(root, path-as-key, …)` rejects the same path.
- **CV-PATH-2** — `RootOfLeaves(paths, values)` reproduces every `expected_root` in the file.
- **CV-APPLY-1** — one `StateDiff` carrying both a present-empty write (`L = 0x00000000`) and an `EMPTY` delete (`L = 0xFFFFFFFF`) yields the root of the leaf set that diff implies, and a present-empty leaf yields a different root from an absent one (§10.3).
- **CV-APPLY-2** — applying N diffs one at a time reaches the root of a single full recompute (§10.3); `SMT-014`'s `steps` field carries the sequence.
- **CV-STATELESS-1 to -3** — an input's writes, applied from its witnesses alone, reach `expected_post_state_root`. They bind an implementation that holds no tree (`zeno-stf/core`). One that holds the tree checks the witnesses and the root of the new leaf set.

`../artifacts/smt-v2-test-vectors.json`, in the notes tree beside this document, is a byte-for-byte copy of the suite of record. The suite of record is `common/trie/testdata/smt-v2-test-vectors.json`, and that is the copy the conformance tests read. The file is generated by the reference model in `zeno-proving-bench/smt-model/` and re-derived from the JSON alone by `verify_vectors.py` there.

**Execution (`../wasm-vm/execution-conformance-v1.json`, `../wasm-vm/execution-conformance-v1-README.md`).** The README is this suite's normative companion alongside the JSON, the same shape §10.3 gives `smt-v2-proof-format.md` beside the SMT suite. This suite's required coverage **is** the README's own coverage table (that file's **Coverage** section); the README's table is the complete coverage statement, and the ids this section names are required members of it. `CV-DEPLOY-1` (single-chunk deploy sizing, §8.2) lives in this suite, not the serialization suite.

Required cases the artifact carries:

- §C.4 step 5a: contract-emitted withdrawals across `MaxAssetsPerBatch + 1` distinct assets ⇒ `RUNTIME_FAULT` with metered gas and no effect charge; and a payable input whose withdrawals name `MaxAssetsPerBatch` assets and whose deposit asset is a further one ⇒ the same (`CV-ASSETS-1`, `CV-ASSETS-2`).
- Contract metadata, upgrade policy and ownership (§C.8, §C.8, §11.2, §C.9): an `OWNER_UPGRADEABLE` deploy followed by an authorized upgrade (`EXEC-DEPLOY-2`, `EXEC-UPGRADE-2`); a transfer, a renounce, and an upgrade after a renounce (`EXEC-TRANSFER-1`, `EXEC-TRANSFER-2`, `CV-UPGRADE-RENOUNCED-1`); a transfer by a non-owner (`CV-TRANSFER-UNAUTH-1`); a transfer naming no deployed contract (`CV-TRANSFER-UNDEPLOYED-1`); each malformed-metadata `VALIDATION_FAILED` case (`CV-DEPLOY-META-1`…`CV-DEPLOY-META-6`).
- A payable `CallL2` carrying a real deposit with a partial claim (`EXEC-DEP-2`, `EXEC-DEP-6`). The §12.4 batch-level `depositCredit`/`withdrawalDebit` identity for it belongs to the batch builder and is pinned there, not in this suite.
- `claimed_deposit` omitted from the blob ⇒ `RUNTIME_FAULT` (§C.9, `CV-DECODE-5`).
- Storage quota (§C.6): a `CallL2` whose net state growth exceeds the quota ⇒ `STORAGE_QUOTA_EXCEEDED` with metered-plus-effect gas and a full deposit refund; a write within quota, whose committed `StateDiff` carries the updated `0x0005` leaf; a deletion that frees quota; a call whose writes net to `delta = 0`, whose witness set omits the `0x0005` leaf; a contract writing `0x0005` itself ⇒ `UNAUTHORIZED`; a write by a contract with no quota leaf; and `BuyStorage` success, undeployed target, and `purchased + bytes` overflow (`CV-QUOTA-1`…`CV-QUOTA-9`). Every vector whose contract writes state carries a quota leaf in its pre-state.
- Function-entry locals charge (§C.4): a function declaring `MaxLocalsPerFunction` locals pays its entry charge once (`CV-LOCALS-1`), and a budget one gas short of that entry segment ⇒ `OUT_OF_GAS` (`CV-LOCALS-2`).
- Memory limit (§C.1, §C.8): a module declaring a maximum of 1 page cannot grow; a module declaring no maximum, or one above `MaxMemory`, grows to exactly `MaxMemory`; a module declaring a maximum below `MaxMemory` grows to that maximum (`CV-GROW-2`…`CV-GROW-5`); and a module declaring more than `MaxMemory` initial pages is `VALIDATION_FAILED` at deploy (`CV-MEM-MIN-1`).
- Deploy validation (§C.2, §C.8, §19.1, §C.9): each structural cap one above its limit, and eight caps and both segment-fit bounds at their limit (`CV-STRUCT-*`); a data and an element segment past their bound (`CV-FIT-DATA-1`, `CV-FIT-ELEM-1`); the import rules, including an import's kind and signature (`CV-IMPORT-*`); a start section and custom sections (`CV-SECTION-*`); the export rules, including a `run` export naming an import (`CV-EXPORT-*`); a module under `MaxCodeSize` that instruments past `MaxInstrumentedCodeSize` (`CV-INSTR-SIZE-1`); and a module whose only defect is a LEB128 integer longer than its shortest encoding (`CV-LEB-PADDED-1`).
- Undeployed target (§C.4, §11.2, §12.2, §14): a `Deposit` and a payable `CallL2` naming a `target_contract` with no code-hash leaf ⇒ `VALIDATION_FAILED` at `gasUsed` 0 with a zero receipt `codeHash`, the full deposit refunded with `outboxCount = 1`, and a witness set of exactly the target's two absent code-hash leaves (`CV-DEPOSIT-UNDEPLOYED-1`, `CV-CALL-UNDEPLOYED-1`).

**Serialization / commitment / bundle (`../artifacts/serialization-conformance-v1.json`).** This suite is authored in zeno-executor's `internal/codec/testdata/serialization-conformance-v1.json`; the copy beside this document is a byte-identical snapshot of it, and no automated check enforces the equality. It holds exactly `CV-COMMIT-1/2`, `CV-INPUTROOT-1`, `CV-ASSET-1/2`, `CV-OUTBOX-1`, `CV-RESULT-1/2`, `CV-RESULT-OUTBOX-1/2`, `CV-MERKLE-1`, `CV-BUNDLE-1/2`, `CV-META-1/2`:

- **CV-BUNDLE-1**: a three-input bundle covering the three `WitnessEntry` forms of §14: an absent read, a write-only key, and a record shaped like a `storage_read` that ran out of gas at its value charge (a form 2 entry for the read key, no state change); fixed `DAHash` (§14).
- **CV-BUNDLE-2**: a kind-8 record carrying `chunkData` followed by a kind-7 record; fixes the §14 framing byte for byte.
- **CV-ASSET-1/2** — ZTS↔`AssetID` round-trip; reject a non-zero high byte / non-canonical alignment (§12.1).
- **CV-COMMIT-1/2** — batch commitment round-trip with empty `proofData`; reject non-empty `proofData` (§13).
- **CV-INPUTROOT-1** — mixed-kind batch (`CallL2` + `Deposit` + `Deploy*` + `Upgrade` + `TransferContractOwnership` + `BuyStorage`) `inputRoot` (§21.5); the `BuyStorage` leaf is a required addition. Its `proofs_hex` and `prefix_proofs_hex` pin the §21.3 `MerkleProof` of every leaf; `prefix_root` is a five-leaf tree whose last leaf is promoted at two levels, so its proof has one step.
- **CV-META-1/2** — accept a well-formed version-1 `ContractMetadata`; reject each malformed shape: unknown version, truncated, trailing bytes, an unlisted `upgrade_policy`, and each direction of the owner rule (§C.9).
- **CV-MERKLE-1** — reject a `MerkleProof` with a `side` of 2 at a right-sibling step and at a left-sibling step, one of `MaxMerkleProofDepth + 1` well-formed steps that folds to its root, one with a trailing byte, a leaf hash given in place of the element, and a proof against the empty-set root (§21.3).
- **CV-OUTBOX-1** — an `L1_WITHDRAWAL` message with a non-empty payload is rejected on decode (`non_empty_withdrawal_payload`, §21.4).
- **CV-RESULT-1/2** — accept a canonical `ExecutionResult`; reject it with a trailing byte, with its roots after `claimed_deposit` instead of after `globalInputIndex`, with its `StateDiff` in descending or duplicated derived-key order, and with an event's or outbox message's `input_index` other than its `globalInputIndex` (§21.0, §C.9, §21.2). A swap of two equal-width fields re-parses as a different valid value, so no vector can pin it.
- **CV-RESULT-OUTBOX-1/2** — an `ExecutionResult` with `MaxOutboxPerExecution + 1` outbox messages, the last the deposit refund, is accepted; one with `MaxOutboxPerExecution + 2` is rejected (§21.4).

`CV-OUTBOX-1` is not unique across suites: it also exists in the execution suite, as the runtime-layer rejection of the same payload-bearing-withdrawal shape this suite rejects at the codec layer. Vector ids are unique within a suite, not across suites.

---

## 24. Fallback: prove on challenge
`[CARRIED OUTLINE §7]` R2 and R5 have reported: prove every batch stands; this path is kept as the documented fallback only. Reuses the crate, the zkVM and the verifier; changes only finality and adds a lightweight challenge path.

## 25. Sequencing
1. Groundwork: IMP-01–07 as Settlement and executor changes against the Phase 1 executor, so a second runtime can build in parallel. 2. `zeno-stf` core and `runtime-wasm`, gated on the Phase 1 vectors. 3. Guest and prover on the R1 zkVM; R2, R3 measured. 4. Settlement verification (R4), S1–S3. 5. Mainnet parameters (§19.3), audit, activation spork.

## 26. Implementation and deployment tasks
Tickets: `tickets/README.md`, one epic per stage of §25. The groundwork tickets (epic 01) follow from IMP-01–07, R8 and R9 directly.

## 27. Codebase foundations

> *Carried from phase-1 §28, reconciled: the merkle-state-root and Settlement code the Phase 2 build starts from.*

Settlement reuses shipped, consensus-tested go-zenon patterns. Symbols (not line numbers) are cited so the references survive refactors.

- **Embedded-contract extension by spork layering** — `getOrigin()` + `applyXDiffs` gated by `context.IsXSporkEnforced()` in `vm/embedded/embedded.go` (`GetEmbeddedMethod`); the `Method` interface `GetPlasma`/`ValidateSendBlock`/`ReceiveBlock`. Precedent: `applyHtlcDiffs` / `IsHtlcSporkEnforced`.
- **Spork release flow** — placeholder hash → `CreateSpork` → real id → `ActivateSpork` → enforcement, with test/devnet override of `ImplementedSporksMap` (`common/types/spork.go`; precedents `HtlcSpork`, `DynamicPlasmaSpork`, `StateRootSpork`). `types.OffchainExecutionSpork` is added here as a contract-activation spork (no momentum-version bump).
- **Embedded addresses** — a new `z1qxemdeddedx…` value via `parseEmbedded`, listed in `EmbeddedContracts` (`common/types/address.go`).
- **Automatic anchoring** — embedded state writes fold into `ChangesHash` (`block.ChangesHash = db.PatchHash(changes)`, `vm/supervisor.go`) → momentum hash (`chain/nom/momentum.go`) → pillar signature → re-verified by every node, no format change.
- **Deterministic input ordering, auto-receive, descendant sends, unlimited embedded plasma** — `vm/vm.go`, `chain/momentum/ledger_store.go`, `pillar/worker_contract_generator.go`.
- **Canonical ordering source** — `AccountHeader.Bytes() = Address ‖ Height ‖ Hash` (`common/types/account_header.go`); `MomentumContent` sorts by `bytes.Compare(a.Bytes(), b.Bytes())` (`chain/nom/momentum_content.go`).
- **Pillar-bound executors + time-windows** — the pillar registry read through `context.MomentumStore().GetActivePillars()` (precedent `vm/embedded/implementation/accelerator.go`) for executor identity, `RewardWithdrawAddress` and activity (§16.1); `TimeChallenge` (`vm/embedded/implementation/common.go`) as the template for time-locking administrator changes.
- **Epoch reward settlement** — `Update` (§16.4) follows `UpdateEmbeddedPillarMethod` / `checkAndPerformUpdateEpoch`, and Settlement is listed in `types.EmbeddedWUpdate` so `pillar/worker_updater.go` cranks it automatically. Rewards reuse the `RewardDeposit` bookkeeping of `vm/embedded/implementation/common.go`, but `CollectReward` pays from Settlement's balance instead of minting through the token contract.
- **Descendant sends from a permissionless method** — `RelayMessage` pays a withdrawal with one descendant send from its own receive (§12.2), the pattern the embedded contracts use for payouts (`vm/vm.go`, `vm/embedded/implementation/common.go`).
- **Shared SMT core (consensus-frozen hashing/routing/proof bytes)** — `common/trie/hash.go` (`LeafHash`, the node hash, MSB-first `pathBit`), `compute.go` (root computation), and `proof.go` (the proof codec and verification). Go code that touches executor state uses the path-native API — `RootOfLeaves`, `ProveByPath`, `VerifyProofByPath`, `VerifyAbsenceByPath` (§10.1) — for all root computation, proof generation, and verification; the Rust crate implements the same operations (§10.1). The key-hashing verifiers `VerifyProof(root, key, …)`/`VerifyAbsence(root, key, …)` and the maintenance adapter `nodestore.go` (`NodeTree.Update`/`Commit`/`Prove`) are **L1-only** and **MUST NOT** be reused by L2 (§10.1). Conformance-gated by `conformance_test.go` against `smt-v2-test-vectors.json`.
- **Constants** — `vm/constants/plasma.go` (`MaxDataLength`), `vm/constants/embedded.go` (`MomentumsPerEpoch`, `MinSoftDelay`, `MinAdministratorDelay`, emission split). Settlement constants and hard-bound predicates live in `vm/constants/settlement.go`.

---
