# Ticket E01-16 — WASM runtime: custody ledger, operand-stack bound, effects grammar, input binding

**Status:** Draft · **Repos:** zeno-executor
**Size:** XL · **Run shape:** split: 4 runs (custody ledger / operand-stack bound / grammar and strictness / input binding)
**Depends on:** E01-09, E01-14, E01-15
**Spec:** `../../SPEC.md` §12.1a, §12.2, §21.4, §21.9, Part C §C.4 (step 2, step 4a), §C.5, §C.7, §C.9; `../../../phase-1/security-reivew/` (the review record; kept out of the repository history)

Closes the security review's findings on the WASM runtime, including its one Zeno-owned Critical. The rules are built in the Go STF first, so the execution vectors carry them and the Rust runtime (E02-04) is gated on reproducing them. `metering_version` stays `1`; `DeployGas` stays with E03-06.

## Scope

### Run 1 — per-contract custody ledger (C3: ZR-SPEC-50, ZR-SPEC-H01)
1. The STF keeps each contract's custody balance per asset at the leaf `SHA3-256(contract_id ‖ 0x0006 ‖ asset_id)`, a key no contract can name (`SPEC.md` §C.5).
2. A `claimed_deposit` credits the claiming contract's balance. Each `L1_WITHDRAWAL` and `L1_BURN` the contract emits debits it. A refund debits no contract.
3. An input whose emissions exceed the emitting contract's balance is `RUNTIME_FAULT` with full rollback, in the post-execution step before the withdrawal-cap check (`SPEC.md` §C.4 step 4a).
4. The relayability fault (`SPEC.md` §21.4, §C.4 step 2): a contract-emitted withdrawal or burn of amount `0`, or a withdrawal to an embedded address, faults the input.
5. The custody leaves are witnessed and appear in the bundle like any other state key; they carry no charge under `metering_version = 1`. The runtime reads the custody leaves itself, so their witness entries take form 1 and carry the 32-byte balance. One input reads up to `max_outbox_per_execution + 1` custody leaves (`SPEC.md` §C.4 step 4a reads them before step 5a caps distinct assets), and `max_outbox_per_execution` is a runtimeConfig field. In the same change, `codec.maxWitnessValueBytes(cfg)` (E01-15 sub-run 0c) adds `32 × (cfg.MaxOutboxPerExecution + 1)` and `codec.maxWitnessCount(cfg)` adds `cfg.MaxOutboxPerExecution + 1`, so `DecodeBundleBounded` still admits every valid record under every runtimeConfig. `codec.RuntimeReadValueBytes` stays 113, the fixed leaves only.
5a. **Contract burns through the executor.** The batch builder, the hand-off and the relay already count, prove and relay `L1_BURN` like a withdrawal (E01-15 item 18). The WASM runtime still faults a contract-emitted burn (`plugins/wasm/effects.go:103-107`); items 1 to 3 remove that refusal. With it, step 5a's per-input bound (`plugins/wasm/effects.go:144-200`) adds burns to its per-asset `totals` map under the same cap, which also brings burn assets into the `MaxAssetsPerBatch` footprint and burn amounts into the deposit asset's 2^256 overflow guard. The `ErrUnbatchable` comment's "It emits no L1Burn." sentence is rewritten with it. Until item 4 lands, the relay walk skips a zero-amount burn, as Settlement refuses it. A vector runs a WASM burn end to end through the batch and hand-off (`internal/batch/wasm_test.go`). A burn of a token whose `IsBurnable` is false is not faulted: `../../SPEC.md` §11.4 makes it a lock of the contract's own custody. Settlement records the outbox id and raises `totalReleased`, the token contract refuses the burn, and the amount stays out of every counter. The runtime reads no token state, and the token's owner can change `IsBurnable` before the relay, so no check here could hold. A test shows the relayer treats that relay as done on Settlement's record and does not send it again, and `docs/` states the lock.

### Run 2 — operand-stack bound (H2: ZR-EXEC-H02, ZR-SPEC-H31)
6. At deployment the instrumenter computes each function's frame size: parameters, locals and maximum operand height. The entry sequence adds it to a global slot count and faults above `MaxOperandStackValues`; the exit sequence subtracts it. The check comes before the entry charge, as the depth check does.
7. `MaxOperandStackValues` is set so that the worst case fits the worker memory limit with margin, starting from `2^20` slots, and is recorded in `SPEC.md` §C.7 through E01-22.
8. Instrumented bytes change, so every `CodeHash` changes and the execution vectors are re-cut once (E01-21). A stack-bomb vector must `RUNTIME_FAULT`.
8a. **Frame cap.** A module with a function whose frame size exceeds `MaxFrameSlots` (32 768, `SPEC.md` §C.7) is `VALIDATION_FAILED` at deployment. wasmi addresses a frame's slots with 16 bits and rejects such a function; wazero does not (`../../../research/proving/R14-wasmi-runtime-configuration.md` §2).

### Run 3 — grammar and strictness
9. **Effects grammar** (ZR-SPEC-90). The `ContractEffects` blob is decoded under its one grammar. The probe for an `ExecutionResult`-shaped blob is removed: it faulted honest return data, and a blob that parses under the one grammar is a valid blob.
10. **No budget clamp** (ZR-EXEC-05, ZR-EXEC-H05). A gas budget above the engine's range halts; it is never clamped.
11. **Commitment codec** (ZR-AUD-EW-02). The codec rejects a `DAMode` outside the listed values and a non-zero wire `submittedAtHeight`.
12. **Refund re-check** (ZR-AUD-EW-05). The check at the plugin seam covers the refund's amount, asset, recipient and index, not only its shape.
13. **Gas vectors** (ZR-EXEC-22, ZR-EXEC-06). The published suite gains gas vectors for loop back-edges, `br_table`, an `else` landing and `call_indirect`, checked by a meter written from the gas table and not from the engine.
14. **No reload on a cache hit** (`../../improvements/IMP-08-skip-module-reload-on-cache-hit.md`). The instrumented module is not reloaded and re-hashed when the compiled module is already cached.
15. **Deploy staging is gone** (H4: ZR-EXEC-100, ZR-SPEC-03). E01-09 deleted the pending deploy-record store; confirm that no replay, rewind or restart can carry a record from a retracted or failed attempt, and record it.
15a. **Deploy rules that keep the Go pipeline and wasmi on one module set** (`../../../research/proving/R14-wasmi-runtime-configuration.md` §2; `SPEC.md` §C.7, §C.8). The validator rejects a load or store whose alignment exceeds its access width, which it reads today without bounding; a function type with more than `MaxTypeParams` (1 000) parameters; and an export name longer than `MaxExportNameLength` (256 bytes). `MaxLocalsPerFunction` no longer bounds a type's parameters. `CV-STRUCT-TYPEPARAMS-1` moves to 1 001 parameters, and any vector that deploys a type above 1 000 parameters is re-cut. The type-parameter cap also bounds the deploy check of a module of unreachable calls to a many-parameter callee (about 6 s today, most of it wazero's validator); in the same change `frameSlots`' `pop` costs the same whatever the count it pops (no hash changes), with a `TestFrameSlots` row for that shape.
15b. **Carried from E01-15.** The withdrawal store's decode holds memory in proportion to its file, so a 32 MiB file of nested values costs about 1.5 GB (`internal/supervisor/withdrawals.go`); it decodes with a `json.Decoder` token loop under a fixed bound, and a test fails without it. A second test fails if submission-log rotation drops a record's signed data, which no test covers today.
16. The remaining rows below.

### Run 4 — input binding
17. **Chunk hashes.** The codec, the supervisor's chunk gather, the bundle record and the gateway's bundle decoder already carry `chunks_hash` (E01-15 run 0 item 0i); this item builds only the STF's `chunks_hash` check and its consistency fault. The STF splits the supplied bytes into `MaxChunkData` pieces, hashes each, and requires the hash of the list to equal `chunks_hash`. Bytes that fail are not the input: the worker reports a consistency fault. Only then does it check `payload_hash` and `total_size`, where a mismatch is the sender's and stays `VALIDATION_FAILED`.
18. **Runtime config.** E01-15 run 5 built the per-input config: the follower folds each input's record under the hash of the config the supervisor serves for its momentum and requires Settlement's input chain value, so a config that is not the input's is an assignment fault (`internal/ledger/follower.go`). This item adds what that leaves: a test at the plugin seam that an input applied under a config whose hash differs from its record's `runtime_config_hash` produces no receipt, and the register note.

## Remaining findings (8)
Each row is checked against the code as it stands on the stack. A finding that still holds is fixed, with a test that fails without the fix. A finding that no longer holds, or is accepted, is closed with its reason. Either way the run writes the row's final status to the review's disposition register. Rows marked `removed` are expected to be gone already: confirm and record. Full entries and reproductions are in the review record, by ID.

| ID | Severity | Finding |
|---|---|---|
| ZR-EXEC-03 | Medium | Pending deploy-record metadata is memoized in the node-local store with no hash binding to state or input (the code side of ZR-SPEC-03). *(removed — confirm)* |
| ZR-EXEC-04 | Low | No in-process incremental-versus-recompute root check. |
| ZR-EXEC-10 | Low | Staging of L1-expired deployment attempts is never swept. *(removed — confirm)* |
| ZR-AUD-EW-04 | Info | The gas-table artifact states three prices twice: Listed in the review record under this ID. |
| ZR-AUD-EW-06 | Info | When it reconstructs a deployment, the reader picks the newest `DeployContractStart` and the newest chunk per index from the deployer's history without checking each input's receipt status. It also scans that history with no bound until it finds the start. *(removed — confirm)* |
| ZR-AUD-EW-07 | Info | `CheckModule`, which backs `zeno-exec validate`, skips the metadata check when metadata is empty. Finalize decodes the record's empty metadata and returns VALIDATION_FAILED, so the tool says "ok" for a deploy that finalize rejects. |
| ZR-EXEC-11 | Info | Metadata semantics are validated only at finalize, after the fee is paid (Settlement checks size and hash). |
| ZR-EXEC-21 | Info | The test that contradicted ZR-EXEC-01; the contradiction is resolved in ZR-EXEC-01's favour being withdrawn, and the deploy-pipeline vector gap remains. |

## Acceptance
- Run 1: one contract cannot withdraw another contract's deposits; vectors cover a claim, a withdrawal within balance, one above it, a burn, a refund, a zero-amount emission and an embedded-address recipient. The reference vault's flows pass unchanged.
- Run 2: the reproduction for H2 faults deterministically and the worker stays inside its memory limit; the differential test against plain wazero still agrees on every returning program.
- Run 4: a kind-8 input whose supplied bytes differ from the accepted chunks cannot be applied, and no receipt exists for it; one whose accepted chunks do not hash to `payload_hash` is `VALIDATION_FAILED`.
- Run 3: an honest blob with 64 bytes of return data whose last 16 are zero succeeds; each other item has a test that fails without it.
- Runs 2 and 3, deploy rules: `i32.load` with alignment exponent 3, 63 and 64, a function type with 1 001 parameters, an export name of 257 bytes and a function of 32 769 frame slots are each `VALIDATION_FAILED`; a module at each cap deploys.
- Every run ships only when zeno-executor's live devnet suite (`./scripts/devnet-test.sh`, about 67 minutes) passes at its tip, as every E01-15 run did. Run 1 adds a phase to it: a contract emits an `L1_BURN` of a burnable token (a test-hook build if no reference contract emits one), and the burn is batched, relayed and burned on L1.
- C3, H2, H4 and every row of the table have a final status in the disposition register. `../README.md` no longer lists the custody ledger or the relayability fault as left for epic 02.
