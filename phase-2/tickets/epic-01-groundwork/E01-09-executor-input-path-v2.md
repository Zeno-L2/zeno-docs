# Ticket E01-09 — Executor: chunked input, context additions, input chain, commitment v2

**Status:** Draft · **Repos:** zeno-executor
**Size:** XL · **Run shape:** split: 12 runs — (a1) carried fixes, (a2) input context and chain, (a3) kind-8 formats, (a4) chunk gathering in the worker, (a4b) chunk gathering in the supervisor; (b1) deployer target, (b2) deployer reads, (b3a) re-cut the execution vectors as deployer calls, (b3b) retire kinds 2–6; (c1) commitment v2, (c2) input and event proofs through the receipt
**Depends on:** E01-03, E01-04, E01-05, E01-08
**Spec:** `../../SPEC.md` §4.8, §7, §8.2, §13, Part C §C.8; IMP-04, IMP-06; R9

## Split
- **(a) Input path.** `InputContext` gains `InputKind`, `MomentumInputOrdinal`, `UsedPlasma` (and `L1Sender` exists); kind 8 decode; the shell gathers the record's chunk account-blocks for a finalize and hands the assembled bytes as the payload; kinds 2–6 decode to the retired fallback; `InputRecord` and the chain computed per input and checked against the on-chain `inputChainValue_after` at each batch cut; the DA bundle record of a kind-8 input carries the assembled payload as `chunkData` in place of Phase 1's `deployChunkData` (SPEC §14).
- **(b) WASM deployer.** `WASM_DEPLOYER` target with ops `DEPLOY`, `UPGRADE`, `TRANSFER_OWNERSHIP`; the pipeline of SPEC §C.8 runs on the payload's `bytecode`; `DEPLOY`/`UPGRADE` rejected from a plain `CallL2`; receipt `contractId` and `codeHash` per op as §C.8 states; `gasUsed = 0` for every op (`metering_version = 1`); the pending deploy-record store (E2-15) deleted; receipts for the retired kinds gone.
- **(c) Commitment v2.** `BatchCommitment` encodes three version fields and `feeTotal` (sum of the chain's `fee` fields) and no longer carries `inputRoot` or the batch `eventRoot`; submission, recovery and gateway decode it; the gateway serves input and event proofs through the receipt (SPEC §11.3, §13); `DAHash` path unchanged (S4).

## Carried into run (a)
- **Withdrawal-debit bound for uncapped assets.** A user-issued asset's cap is `MaxU256` (E01-02), so one contract `L1Withdrawal` of `2^256 − 1` plus the partial-claim refund overflows `withdrawalDebit` in `internal/batch/builder.go:76-78`, and `admitCandidate` returns `ErrUnbatchable` for the batch's first input: a permissionless executor halt. Step 5a (`plugins/wasm/effects.go:147-184`) faults an input whose per-asset withdrawals plus refund exceed `2^256 − 1`, and the invariant comment at `internal/batch/driver.go:69-74` states the bound that holds. Must land before the testnet takes the go-zenon stack. Test: the recipe (user token, contract claiming part of a 2-unit deposit and withdrawing `2^256 − 1`) yields a faulted input and the batch builds.
- **Settled-batch walk without `recordsSweptThrough`.** Settlement no longer keeps the sweep cursor (E01-04), so `internal/settlement/anchor.go` `settled()` needs a new lower bound for its walk to the last finalized batch, one that does not grow with `nextBatchId`; `reader_test.go`, `anchor_test.go` and the golden fixture move to the new `SettlementInputCursor` and per-input record (`globalInputIndex ‖ source_account_block_hash ‖ inputChainValue_after`).
- **Same-momentum admit and consume.** A `SubmitBatch` confirmed in the same momentum as the send of an input it consumes creates and deletes that input's record within one momentum; a reader at that momentum finds the ordinal absent below the count (`internal/settlement/assignment.go:65-67`) and must not halt: it treats the input as consumed and reads it from the accepted batch.

## Acceptance
- Deploy and upgrade vectors re-cut as `WASM_DEPLOYER` calls pass; the input-chain vector suite (E01-21) passes; a devnet deploy through the new flow (E01-22) succeeds end to end.
