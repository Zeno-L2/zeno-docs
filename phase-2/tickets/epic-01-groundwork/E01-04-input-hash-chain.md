# Ticket E01-04 — Input hash chain and the per-input record

**Status:** Draft · **Repos:** go-zenon
**Size:** L · **Run shape:** one run (spike done 2026-11-06, below)
**Depends on:** E01-01, E01-03
**Spec:** `../../SPEC.md` §4.8, §5.4, §7, §13; IMP-06; R9

## Spike result (2026-11-06)

**Everything needed is already in the receive context; no new lookup is required.**

1. An embedded receive does not execute against the live frontier. Its momentum store is pinned at `receiveBlock.MomentumAcknowledged` (`vm/supervisor.go:72-95`), and for a contract receive consensus fixes that to the momentum that confirmed the send: the producer sets it from `GetBlockConfirmationHeight(FromBlockHash)` (`supervisor.go:393-406`) and every verifier rejects anything else (`verifier/account_block.go:314-328`). So `context.GetFrontierMomentum()` inside `ReceiveBlock` **is** the send's confirming momentum — `Height`, `Hash`, `TimestampUnix`.
2. `sendBlock` is the full stored block (`vm/vm.go:186-206`, loaded by `GetAccountBlockByHash`): `Address` is the sender, `Hash` the source hash, and `TotalPlasma` (JSON `usedPlasma`, `chain/nom/account_block.go:113`) the plasma figure. `TotalPlasma` is not in the block hash but is recomputed by every node at apply (`vm/vm.go:75-83`) and the serialized block feeds the momentum `ChangesHash` (`common/db/versioned_db.go:159-175`, `verifier/momentum.go:454`), so it is consensus-committed.
3. Cost: embedded reads cost no plasma; the method's fixed `GetPlasma` is the only charge (`CallL2` = 52 500). One optional `GetBlockConfirmationHeight(sendBlock.Hash)` as a belt-and-braces assertion is a single LevelDB point read.
4. Executor parity: the executor resolves the same momentum over RPC (`internal/settlement/assignment.go:94-129`, `internal/znnd/client.go:202-223`) and builds `InputContext{MomentumHeight, MomentumTime, MomentumHash, L1Sender}` from it (`internal/ledger/decode.go:191-201`); `UsedPlasma` is additive.

**Implementation sketch** (in every method that calls `admitInput`):
```go
m, err := context.GetFrontierMomentum()            // the send's confirming momentum
rec := InputRecord{canonicalEncoding, m.Height, m.TimestampUnix, m.Hash,
                   sendBlock.Address, sendBlock.TotalPlasma, fee}
inputChainHead = SHA3-256(inputChainHead ‖ rec)
```

**Spec erratum found.** Phase 1 SPEC §4.6 defines the receive height as the receive block's `MomentumAcknowledged` and adds that it is "nor of the momentum containing the send". By the verifier rule above those are the same momentum. The Phase 1 sentence should drop that clause; v2.0.0 §4.6 (carried) inherits it and is corrected in the editorial pass. Consequence for §4.8: `momentum_*` in `InputRecord` and Settlement's receive height are one value, which is what makes the chain buildable at the receive.

## Scope
1. At every input admission Settlement builds `InputRecord = canonical_input_encoding ‖ momentum_height ‖ momentum_time ‖ momentum_hash ‖ l1_sender ‖ used_plasma ‖ fee` and folds it: `inputChainHead ← SHA3-256(inputChainHead ‖ InputRecord)`.
2. Per-input storage becomes one record `(domainId, ordinal) → globalInputIndex ‖ source_account_block_hash ‖ inputChainValue_after`; `AssignedIndexRecord` (deposit and fee columns) is removed; `CumulativeDepositTotal` unchanged.
3. `SubmitBatch` reads the consumed ordinals for the bounds check, reads `inputChainValue_after` at `lastInputSeq`, and deletes the consumed records on acceptance; the deferred sweep, `recordsSweptThrough`, `sweptInputCount` and `MaxRecordSweepBatchesPerSubmit` are removed.
4. `verifyAssetFlowDeposits` is removed; `assetFlowSummary` keeps its structural checks only (correspondence becomes proof-bound in epic 04 — on the Phase 1 attested testnet this is a known trust-widening, acceptable because Phase 1 is testnet-only).
5. Fee accrual reads `feeTotal` from the commitment (E01-05).
6. RPC exposes `inputChainHead` per domain.

## Acceptance
- A fixture of N admitted inputs yields the chain value the E01-21 vector suite fixes; the executor (E01-09) computes the same value from L1.
- Storage per input is one key; a `SubmitBatch` leaves no record of a consumed input.
