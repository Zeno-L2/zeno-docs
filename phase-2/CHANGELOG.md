# Phase 2 — Changelog

Decision and revision history for the Phase 2 document set (`SPEC.md`, the improvement drafts, the tickets). The specification is forward-reading: it states the design as it stands and carries no dates. History lives here; the reasoning and measurements behind each research item are in `../research/proving/`.

---

## SPEC v2.0.0 — working copy

Assembled from `OUTLINE.md`, the carried text of the Phase 1 SPEC and IMP-01 to IMP-07.

### 2026-12-26: E02-04 spike, question 3, and a new wasmi pin

- R14 § 1, decision 1; `EXECUTOR.md` §3; E02-04: wasmi `=2.0.6`. crates.io lists 2.0.1 as yanked since 2026-11-19, and 2.0.0 and 2.0.2 too, so a new workspace cannot resolve the first pin.
- R14 § 7: the validator and the instrumenter are ported to Rust. The port gives the `CodeHash` of every deployed module of the vectors, and the outcome of the Go pipeline on 1 520 233 generated and mutated modules.
- R14 § 2, decision 2; `EXECUTOR.md` §3; E02-04: the Rust pipeline checks that the labels of a `br_table` have one type. Core 1.0 and the Go pipeline want it, and wasmi does not check it in unreachable code.
- R14 § 2, decision 3; `SPEC.md` §C.7; E02-04: two kinds of module that Go deploys and wasmi rejects are open. A cap on the targets of one `br_table` and one on exports would close them.
- R14 § 3, § 6: `CV-STACK-1` and `CV-STACK-2` on wasmi, and whole instrumented modules on both engines. On 2026-12-28 the sets of § 6 on wasmi 2.0.6 as well, with 64 000 000 random programs, which closes question 4.

### 2026-12-23: the delay of a raised batch cap, and the name of the pause method

- `SPEC.md` §17: a `SetAssetConfig` that raises `MaxBatchWithdrawal` waits `AdministratorDelay`, as E01-14 item 6 decides and Settlement implements it. Settlement keeps its own scoped challenges and does not use the helper the bridge and liquidity contracts share.
- `STATUS.md`: release 0.1.1 names the pause method `Pause`; `SPEC.md` names it `SetPause`. The built list names the bundle layout of §14 and the input kinds of §21.5.
- `../phase-1/EXECUTOR.md` v0.12.5: the sections that still described the build before protocol version 2.

### 2026-12-23: the security level of the validity verifier

- `SPEC.md` §D.4: Groth16 over BN254 gives about 100 bits of security, and Zeno accepts that level. SP1's wrap offers no other curve. This closes the first of the four decisions open from the external research review.

### 2026-12-20: E01-22, SPEC and executor documents follow the implementation

Epic 01 is built and pushed, and the closing devnet run passed on the pushed commits.

- `STATUS.md` (new): what release 0.1.1 implements of `SPEC.md`, and for each rule not yet built, the ticket that builds it and what the code does today. The root `README.md` and this folder's `README.md` link it.
- E04-01 and E04-03 carry three checks from an external pull request against the earlier Settlement branch.
- `SPEC.md` §5.1: Settlement resolves only while `OffchainExecutionSpork`, `StateRootSpork` and `EmbeddedRefundSpork` are enforced; dynamic plasma before the state root is a governance rule.
- `SPEC.md` §6, §6.2, §16.4, §19.1, §19.3: `RegisterDomain` status is outside the challenge hash; the rotation and fee epochs are `FeeEpochMomentums`, and `T`'s ceiling is `FeeEpochMomentums / 4`; the runtime-upgrade delay's ceiling, `WithdrawalDelayMax` today, sits beside its floor; `MaxMerkleProofDepth` is 22.
- `SPEC.md` §8.2, §17: a pause or `PAUSED` status that outlasts a chunked record's window voids it; a global pause may be set during a domain's pause or cooldown, so one domain can be halted for up to `2 × MaxPauseDuration` momenta; a covering pause shifts a challenge's notice period, and a pause set deletes lapsed challenges.
- `SPEC.md` §10.1, §11.4, §14: the path-native verifiers walk by the supplied path; `RelayMessage` rejects an input index outside the batch and an outbox index above the domain's peak; the witness count and value bounds name the runtime's five keys, its 113 bytes and the custody term.
- `SPEC.md` §C.4, §C.5, §C.7, §C.8, §D.3, §21.14, §23: custody leaves are read before any check, carry no charge under `metering_version = 1` and halt when impossible; `MaxOperandStackValues` is `2^20` with the operand height defined and the limiter instrumented; `public_outputs_version` is 1; the Execution row and `CV-BUNDLE-1/2` follow the vectors.
- `../artifacts/smt-v2-proof-format.md` §5: the longest valid proof is kind 2 with 255 levels, 8 261 bytes.
- `EXECUTOR.md` §4, §5.1, §8, §9, §11, §12: what E01-15 built (following by re-cut, relay takeover, the batch builder's two bounds, the per-input liveness allowance and progress, re-pricing and the five-rejection skip, the three opt-ins, `-rollback-reorg` and the start-up chain check, the gateway's archive node, input binding and `runtimeConfig` timeline) and the deep-reorg rule; it carries `../phase-1/EXECUTOR.md` v0.12.4.
- `../wasm-vm/README.md`: the `WASM_DEPLOYER` target and its `DeployerCall` payload; a contract's burn of a token that is not burnable locks that amount in its own custody.
- `../architecture.md`, `../settlement.md`: the `smt-v2` tree and its proof; how a client trusts a momentum header after E01-16a.
- `../research/state-root.md`: rewritten for `smt-v2` (tree, proof size, absence proofs, vector suite) and a new §7 on header trust, the finality rule and its five limits.
- `../clients/settlement-sdk.md`: the header sources, the `verified` flag, the finality rule and its five limits.
- `../clients/client-sdk.md`: node trust and `LightClient`, `Unverified<T>`, the methods that return proven values, the single simulation retry, and the u64 rule.
- `../executor.md`: `allowPlaintextZnndEndpoint` with the loopback rule; the gateway's node keeps every state-tree version.
- `../phase-1/EXECUTOR.md` v0.12.4 and its `CHANGELOG.md` entry: pins `SPEC.md` v1.18.0, cites §5.4 for "nothing consumed", the deep-reorg rule, node trust, the opt-ins, the mainnet refusals and the start-up chain check.
- `README.md`: epic 01 is built and pushed.
- `tickets/README.md`: epic 01 is built and pushed, with E01-20 run 8 remaining; E02-06 takes the `zeno-exec serve` write deadline and the custody terms of zeno-executor's `docs/gateway.md` witness bounds, E02-07 the kind-8 call vector, and E04-06 zeno-devnet's README sentence on the conservation check.
- `tickets/epic-01-groundwork/README.md`: the closing counts of the Phase 1 security review.
- E01-22: the closing devnet run is on the pinned commits fetched from GitHub; item 4a's table says where each follow-up stands.
- E04-01: a "Carried from epic 01" section with go-zenon's test follow-ups.
- E05-06: item 5 gains the client's batch binding for a string tag and its README's trust text; item 9 (new) holds the SDK's carried tests, its `StakeList` bound and its `docs/state-root.md` limits; carried rows pin the SDK's `docs.yml` actions and check every zeno-exec cargo-zeno runs; ZR-DEV-14 leaves the rows it closes.

### 2026-12-02 — Public-outputs suite; E02-04 spike, question 4

- E01-21 item 2p: the executor's codec gains `PublicOutputs` and cuts the suite §23 names, so E02-03 and E04-03 have vectors to reproduce.
- R14 § 6: semantics parity of wazero and wasmi measured over 1 092 776 calls; the only difference is the engines' own recursion limits, above the injected one. R14 § 7: what fixes the instrumenter's output bytes.

### 2026-11-30 — External research reviewed

Two external research documents by tminusz were reviewed finding by finding. The edits they led to are listed below. Four decisions stay open from the review.

- `SPEC.md` §16.4, §17, §21.10: fee settlement and `CollectReward` halt under a global `PAUSE_RELAY` only, as Settlement implements it (moved forward from E01-22 item 2).
- `SPEC.md` §6, §19.3: the withdrawal window bounds what exits inside the runtime-upgrade delay; the delay, `WithdrawalWindow` and `MaxWindowWithdrawal` are set together (E05-01).
- R5: "Limits of the decision" added; the claim that rewards and fees grow with usage is removed.
- E04-07 and E05-05: phase-1 power from the circuit, contributor identity (question 5), reproducible `contribute`, a public-data verifier, one manifest recomputed by two parties, two hosting locations.
- E03-07: what R2's figures already show about `T`, and sharper questions 2 to 6.
- E04-03: largest-size and wrong-context acceptance tests. Outline rows E02-07, E04-06, E05-01, E05-02 and E05-03 extended. R6 and R7 records gain their inputs.

### 2026-11-25 — Tickets after E01-15: review of the runs' decisions

The decisions the runs made since E01-13 were reviewed. The edits that followed are listed below.

- `SPEC.md` §19.3: `MaxOutboxPerExecutionCeiling` = 255, a Core ceiling on `runtimeConfig.max_outbox_per_execution`.
- `SPEC.md` §9.2: each input runs under the `runtimeConfig` whose hash its record carries, in place of a config read once at the sync height.
- E01-16a (new): the producer schedule in the momentum header on `feature/merkle-state-root`, the rebase, and the two Settlement follow-ups. E04-09 (new, outline): the executor set provable as complete.
- The gateway's archive-node requirement stands; no Settlement change removes it.

- E01-16 item 18 is reduced to a test: E01-15 run 5 built the per-input `runtimeConfig`.
- E01-17 item 3a bounds bundle records by the widest `runtimeConfig`, not the domain's current one; item 1 states the SDK's header check as a hash recomputation with no producer check.
- E01-20, E01-21 and E01-22 take the E01-15 follow-ups that had no owner; E01-22 gains zeno-executor and go-zenon as repositories.
- E02-06 and E04-05 take the `EXECUTOR.md` §11 settings no ticket built.

### 2026-11-18 — wasmi configuration and validation, desk half (E02-04, R14)

Decided  from the record `../research/proving/R14-wasmi-runtime-configuration.md`. `SPEC.md` §C.7 and §C.8, `EXECUTOR.md` §3 and §14, E01-16 (items 8a, 15a), E01-21 (item 2j) and E02-04 carry it.

- Pin wasmi `=2.0.1`; crates.io lists 2.0.0 as yanked. The R2 harness reproduces the Go outcome on 169 of 169 runs on 2.0.1.
- Validation in Rust is a port of the Go structural validator plus wasmi's own validator for types. Over 1 511 780 mutated conformance modules the Go pipeline and wasmi accept the same set, except for memory-access alignment.
- Four deploy rules in §C.7 and §C.8: alignment at most the access width, `MaxTypeParams` 1 000, `MaxExportNameLength` 256 bytes, `MaxFrameSlots` 32 768. Each closes a module the Go pipeline deploys and wasmi rejects.
- wasmi's stack limits are set from the injected bounds: recursion depth `2 × MaxStackDepth`, value stack `2 × 8 × MaxOperandStackValues` bytes.

### 2026-11-18 — The STF worker boundary, and the index in `InputRecord` (E02-03, R13)

Decided  from the spike record `../research/proving/R13-stf-worker-boundary.md`.

- §4.8: `InputRecord` gains `global_input_index` and `momentum_input_ordinal`. The record held no index and the public outputs hold no chain value before the batch, so a proof could cover only the last inputs of a batch while Settlement consumed them all. The guest now requires the indices to rise from `firstInputSeq` to `lastInputSeq`, and Settlement keeps the last admitted input's momentum height and ordinal per domain.
- §7: `input_index` and `momentum_input_ordinal` come from the record.
- §C.3, §D.2: `chain_id` is a constant of the guest build; a network has its own program key.
- `EXECUTOR.md` §2, §3: the Go domain worker starts the Rust STF worker as its child; frames of at most 2 MiB with canonical bytes inside; `apply_batch` as a session with results per input; withdrawal caps by a verified callback, since they are known only after the contract has run; one durable anchor and pending roots; the crate layout. §8: the per-input frame is the progress signal. §10: the STF worker writes the witness. The `[OPEN · E02-03]` markers close.
- Tickets: E01-14 run 3 item 21a; E01-15 run 0 item 0i; E01-17 item 0; E01-21 item 2d; E02-03's spike half closed.

### 2026-11-17 — One state tree, `smt-v2` (E02-01a, R12)

Decided  from the spike record `../research/proving/R12-l2-smt-compaction.md`: the L1 momentum state root and the L2 executor tree both move to `smt-v2`, a tree of branch nodes only; witness gas follows the proof's length.

- §10.1–§10.3: `smt-v2` is the one tree. Leaf and node hashes, the root definition, the walk, presence and absence, and the proof are restated; the `[OPEN · E02-01a]` and `[OPEN · R2 item 4]` markers close. The `StateDiff` applier and the absent / present-empty rules are unchanged.
- §14: a proof is at most 8 293 bytes. A `WitnessEntry` has three forms: absent, the value, or the value's length and hash. It carries the value only when the runtime read the key itself or a `storage_read` paid its value charge. A record's values are therefore bounded by gas: ≈ 2.1 MiB per record with the starting values.
- §C.4: under `metering_version = 2` a witnessed key pays `WitnessKeyGas + WitnessLevelGas × levels` (2 000 and 500 to start) and a written key pays the levels again. `metering_version = 1` keeps the flat 16 000.
- Part D, §22, §23: compaction leaves the open items; `storage_read`'s per-32-byte price must cover hashing the value (E03-06); the SMT suite is `smt-v2-test-vectors.json`.
- `EXECUTOR.md` §12: the gateway uses the same tree.
- New artifacts: `../artifacts/smt-v2-proof-format.md`, `smt-v2-implementation-checklist.md`, `smt-v2-test-vectors.json`. The `smt-v1` files stay as the record of Phase 1.
- Tickets: E01-13 rewritten (three runs); E01-14 item 0; E01-15 run 0 (the tree and the witness entries); E01-17 items 0a and 3a; E01-21 items 2h and 2i; E01-22 item 2; E02-01a closed; E02-02 and E03-06 rows.
- R2 §6: the "≈ 6 %" witness share is replaced by R12's figures.

### 2026-11-17 — Corrections from E01-01 to E01-11, and the review of the runs' decisions

- §6: the byte sequence hashed into `stfSpecHash`, as go-zenon computes it (`chainBinding` whole). A reconfiguration may move any `runtimeConfig` field within the Core bounds except `max_state_value_size`, which is never lowered. A new domain's approved `DAMode` set starts as `{0}`.
- §6.2: a fallback batch marks the primary only after it has held the role for `T`, measured from the latest of the backlog start, the epoch start and `rotationChangedHeight`. Found by the E01-06 run: without it a member could capture the rotation across an epoch boundary.
- §16.2: one executor address per pillar, replaceable; an address held by another pillar's member is rejected; the grace period also follows a return from `PAUSED` to `ACTIVE`.
- §6.3, §16.4: under `ATTESTATION` every registered pillar is trusted for state and for `feeTotal`; accrual is capped at the fees collected.
- §8.1, §8.2: the domain's bounds are checked at the receive, and Finalize re-checks the record against the config at that height.
- §12.4: the cumulative `depositCredit` bound.
- §11.4: no burnability check at relay; a burn the token contract refuses stays locked in Settlement's balance. This replaces the rejection written earlier the same day.
- §14: `chunkData` is the payload assembled from the accepted chunks.
- §19.3: ceilings on `T` and `T₂`; `max_chunked_payload` under `MaxRuntimeValueCeiling`.
- §C.8: the outcomes of a malformed `DeployerCall`, of a `DEPLOY` or `UPGRADE` in a plain `CallL2`, and of a chunked `TRANSFER_OWNERSHIP`.

### 2026-11-17 — Security review closed inside the groundwork epic

- §C.9: the roots probe on `ContractEffects` is removed; the blob is decoded under its one grammar (security review ZR-SPEC-90).
- §C.7: `MaxOperandStackValues` counts each live frame's parameters, locals and maximum operand height; its value is fixed by E01-16.
- Tickets E01-13 to E01-22 drafted: the review's Settlement, state-root, executor, WASM runtime, client, console, contract-SDK, devnet and build findings, and the follow-ups of the epic's runs. The per-contract custody ledger, the relayability fault and the operand-stack bound are built in the Go runtime (E01-16) and ported by E02-04. The administration rules moved from E04-08 to E01-14; E04-08 keeps the withdrawal window.
- §4.8, §8.2, §21.5, D.2: the kind-8 encoding carries `chunks_hash`, and the STF requires the supplied bytes to match it before it checks `payload_hash`. `InputRecord` carries `runtime_config_hash`: each input runs under the `runtimeConfig` it was admitted under, and the proof commits to it. Before this, neither `PublicOutputs` nor the input chain bound a `runtimeConfig`.
- §11.4: the relay of an `L1_BURN` for a token Settlement cannot burn is rejected.
- Epic 01 after the pause passes each repository once: state root (E01-13, on `feature/merkle-state-root`, then `feature/settlement` is rebased), Settlement (E01-14), executor (E01-15, E01-16), clients and console (E01-17, E01-18), contract SDK (E01-19), build and CI (E01-20), conformance vectors (E01-21), devnet and docs (E01-22). E01-12 closes with what was built; its two unbuilt runs are in E01-17 and E01-18. The executor follows other members' batches in E01-15, not E04-05.

### 2026-11-16 — The timed-out mark

- §6.2: when every ACTIVE member is marked timed-out, `eligible` is all ACTIVE members; with no ACTIVE member there is no primary. A mark records its epoch `M` and lapses at the start of epoch `M + 2`; a batch from the member clears it earlier. The §22 open item is closed and E01-06 carries the rule.

### 2026-11-12 — EXECUTOR.md and the epic 02–04 tickets

- `EXECUTOR.md` v2.0.0 written: the Go domain worker keeps the Phase 1 pipeline and drives a Rust STF worker; batches are proven before submission; the liveness model of the security review (H1, H3). It carries `../phase-1/EXECUTOR.md` v0.12.3 for everything it does not replace.
- `SPEC.md` references to `EXECUTOR.md` point at the Phase 2 document's sections (§14, §16.5, §22, C.8); the reserved bridge seams cite the Phase 1 document. The batch budget fields are named `maxBatchGas` and `maxBatchModules`, as executor configuration.
- Tickets drafted in full: E04-01 to E04-04 and E04-08. Spike briefs drafted: E02-01a, E02-03, E02-04, E03-07.
- IMP-01 to IMP-07 each point at the SPEC sections that absorbed them.
- §6.2, §13, §16.3: the permissionless fallback applies to `ZK_VALIDITY` domains only; on an `ATTESTATION` domain a caller that is not an ACTIVE member is rejected at every height.
- §22 gains an open item: the timed-out mark (`eligible` when every ACTIVE member is marked; how a marked member returns). E01-06 waits on it.

### 2026-11-12 — Open problems from the SPEC pass settled

| Where | Decision | Answers |
|---|---|---|
| §13, §11.3, §21.5 | The commitment has no `inputRoot` and no batch `eventRoot`; inputs and events are proven through the receipt | D.3 |
| §6 | `minExecutors` leaves the domain record | S3 |
| §21.9 | The input that first deposits a user-issued asset cannot withdraw it; accepted and documented | IMP-01 |
| §21.4, §C.4 | The STF faults a contract-emitted withdrawal or burn of amount `0` and a withdrawal to an embedded address | §12.1a |
| §C.8, §C.4 | Deployment is metered: `DeployGas` per 32 bytes of bytecode from the input's `plasma_limit`. A 64 KiB module is the size target at default limits, rising to 128 KiB if the next reference-machine measurements allow | R2 |

Decision markers and their dates were removed from `SPEC.md`; §22 keeps open items only.

### 2026-11-12 — SPEC-pass decisions confirmed

Written by the SPEC pass of 2026-11-11 and confirmed the next day. Each is a choice the earlier decisions did not settle.

| Where | Decision | Answers |
|---|---|---|
| §6.3, §21.11 | `ATTESTATION` on a test network is final on acceptance like `ZK_VALIDITY`; Phase 1's delay, submitted state and `ReleaseWithdrawals` are not carried, so Settlement has one code path | S1 |
| §6.3 | The `ZK_VALIDITY` arm of `profileConfig` is `verifyingKeyId : u32` alone | R8 |
| §6 | `MinRuntimeUpgradeDelay = 2 × MomentumsPerEpoch`; an announced upgrade window never shrinks (lowering the delay takes the delay in force; no `SetDomainConfig` beside a pending upgrade) | S1, ZR-SPEC-16 |
| §4.1, §6 | A `PAUSED` domain admits value-less `CallL2` only, so `status` never closes the exit path | ZR-ADM-H04 |
| §17 | A matured time challenge can be completed for one epoch, then lapses | ZR-ADM-H01 |
| §17 | A pause lapses after `MaxPauseDuration` (seven epochs) and cannot be re-set for `PauseCooldown` (one epoch); both scopes, evaluated per domain | ZR-SPEC-06 |
| §6.2, §17 | `PAUSE_SUBMIT` rejects every input for the domain and stops the fallback clocks | ZR-SPEC-14 |
| §12.3, §21.9 | `MaxWindowWithdrawal`: net outflow per (domain, asset) per `WithdrawalWindow` (one epoch), applied at release; burns count toward both caps | ZR-SET-H02 |
| §13, §21.9 | The batch cap is checked once, at `SubmitBatch`, against the proof-bound `assetFlowSummary`; Settlement keeps no per-batch withdrawal totals | S1, R9 |
| §13 | The stored batch entry omits `proofData` | S1 |
| §C.5 | A contract's custody balance lives at `SHA3-256(contract_id ‖ 0x0006 ‖ asset_id)`, a key no contract can name | §12.1a |
| §14 | The bundle carries a kind-8 input's assembled payload as `chunkData`; bundle records have derived size bounds | IMP-04, ZR-SPEC-70 |

### 2026-11-11 — SPEC pass

- Carried Phase 1 text reconciled with the Phase 2 rules: every sentence that described the attested profile, the withdrawal delay, the submitted/finalized split or the deploy methods now states the Phase 2 rule. Carried sub-headings lost their Phase 1 numbers.
- S1 details written: relay is release; no `ReleaseWithdrawals`, withdrawal delay or finalization height (§5.3, §11.4, §12.2, §13, §15, §16.4). No escape hatch (§17).
- Security review §4.5 written into §4.1, §6, §14, §17, §21.9 (ZR-ADM-H01, ZR-ADM-H04, ZR-SET-H02, ZR-SPEC-06, ZR-SPEC-14, ZR-SPEC-16, ZR-SPEC-70); ZR-ADM-H06 is by design under S1.
- C.4 carries Phase 1 SPEC v1.18.0 §10.1a–§10.6. The §4.6 receive-height erratum is fixed here and in Phase 1.
- R2 design pass decided: reference tier `R2` = 8 vCPU / 32 GB, `max_input_gas = 2 × 10⁶`, `T = 180`, `T₂ = 540`, executor batch budget, `metering_version = 2` sizing rule (§6.2, §16.5, §19, §C.4, D.6).

### 2026-11-08 — Proving research

- R2 measured (D.1, D.6, §16.5). R3 decided: SHA3-256 stays (§10.2). R4 closed: Groth16 verifier, 1.26 ms, 164 B proof (D.4). R5 decided: operators carry proving cost; a per-domain proving budget is the backup (§9.3).

### 2026-11-07 — Groth16 and the custody ledger

- R1 amended: Groth16 wrap primary, PLONK backup; the mainnet verifying key comes from a pillar ceremony (D.1, §5.5).
- Per-contract custody ledger added from the security review's C3 (§12.1a).
- `OD-4` and `OD-5` closed by E2-29 for `metering_version = 1` (Phase 1 SPEC v1.18.0 §30).

### 2026-11-06 — R8, R9 and the improvement drafts

- R8: three version fields stay in the commitment; `stfSpecHash` is derived by Settlement (§6, §18, D.5). R9: one per-input record; the fee is bound through `InputRecord`; `feeTotal` in the commitment (§4.8, §13, D.3).
- All open questions of IMP-01 to IMP-07 resolved.

### 2026-11-05 — R1

- R1 decided: SP1, RISC Zero fallback, local CPU proving (D.1).
