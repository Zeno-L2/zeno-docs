# R9 — Can the input hash chain replace per-input assignment records?

**Status:** Findings collected 2026-11-05; decided 2026-11-06 as proposed, with F-A for fees
**Spec:** `../../phase-2/SPEC.md` §4.8 (input hash chain), §13 (`SubmitBatch`), Part D §D.3 (public outputs), §5.4 (storage)
**Answers:** Settlement's per-input storage; what the public outputs must carry; the size budget beside the proof
**Depends on:** R4 (proof ≈ 620 B; ≈ 13.5 KiB free in the commitment)

## Problem restatement

Settlement writes a record per admitted input and reads it at `SubmitBatch` to check `assetFlowSummary` deposit correspondence and to accrue the batch's fees; a bounded sweep deletes the records of finalized batches. Phase 2 folds every input into a per-domain hash chain at the receive. If the guest commits the batch's fee total and per-asset deposit credits in the public outputs, Settlement may keep only the chain value per input — provided the guest can know those totals, which for fees (collected at the receive, invisible to the runtime) is not obvious.

## Method

1. Enumerate per-input storage today: fields, keys, writers, readers, deletion.
2. For each reader: can the fact come from the public outputs, from the chain value, or is the check redundant under a verified proof? Treat the fee total separately.
3. Size the public outputs worst case against the budget R4 fixed.
4. Storage saved and sweep logic removed; what the executor reads per input from L1.
5. Receive-height dependencies that outlive the record.

## Findings

Survey date 2026-11-05 against go-zenon `feature/settlement` @ 938fca3 and zeno-executor `main`. Tags: verified (file:line), computed, inferred.

### 1. Settlement stores two records per input today
- `AssignedIndexRecord` (prefix `0x05`, key `domainId‖globalInputIndex`, value `{assetId, amount, fee}`): 96 B value, 109 B with key (`definition/settlement.go:165-169, 841-875`).
- `DomainInputOrdinal` (prefix `0x20`, key `domainId‖ordinal`, value `{globalInputIndex, sourceAccountBlockHash}`): 64 B value, 77 B with key (`:156-159, 769-803`).
- Total **186 B and two keys per input**, written in `admitInput` (`implementation/settlement.go:1140-1188`) (verified, computed). Neither record stores a height.

### 2. Readers
- `collectBatchInputs` (`:1456-1486`): walks ordinals from the cursor, reads `globalInputIndex` to check `firstInputSeq`/`lastInputSeq`.
- `verifyAssetFlowDeposits` (`:1255-1288`): per-asset Σ `amount` must equal each `depositCredit`; `withdrawalDebit` is not checked (`:1254`).
- `accrueBatchFees` (`:753-782`): Σ `fee` to the submitting pillar's epoch.
- The executor reads only the ordinal record, for `globalInputIndex` and `sourceAccountBlockHash` (`zeno-executor/internal/settlement/assignment.go:52-85`); it never reads the fee/deposit record. RPC reads neither. The refund path reads the stored batch entry's `AssetFlowSummary` (`:1835-1841`), not per-input data (verified).

### 3. Deposit correspondence becomes redundant under the chain and the proof
The canonical input encoding carries `deposit_asset‖deposit_amount` (SPEC-phase1 §27.5); Settlement folds it into `InputRecord` from the same send it takes into custody; the guest recomputes the chain and commits `depositCredits`; Settlement rebuilds the public outputs from the commitment's `assetFlowSummary`. A verified proof therefore already enforces `depositCredits == assetFlowSummary.depositCredit`. `verifyAssetFlowDeposits` and the `(assetId, amount)` columns go (inferred). Precondition: Settlement must be able to build `InputRecord` at the receive (IMP-06's `used_plasma` and the send's momentum fields); today it does not resolve the send's confirming momentum.

### 4. The guest cannot know fees
No fee appears in any input encoding (SPEC-phase1 §27.5 "no fee appears in any input encoding"), nor in `InputRecord` as drafted, nor in the bundle. A fee is a Settlement-side fact: attached ZNN equal to the Periphery price at the receive height times a size. Recomputing it in the guest would need the witnessed `PeripheryConfig` at each receive height. So `feeTotal` in Part D §D.3 is unverifiable as written (verified sources; inferred conclusion). Options:
- **F-A** — append `fee : u256` to `InputRecord`. The executor knows it (the send's attached amount, the only value `collectFee` accepts); the guest commits `feeTotal`; the commitment carries `feeTotal` (+32 B) so Settlement can rebuild the public inputs. Zero per-input fee state.
- **F-B** — store `cumulativeFeeAfter : u256` per input; `fee(batch) = cum[last] − cum[first−1]`. `feeTotal` leaves the public outputs. +32 B per input.
- **F-C** — a sparse `(domainId, ordinal) → fee` record for fee-paying inputs only.

### 5. Minimum per-input record
`(domainId, ordinal) → globalInputIndex ‖ sourceAccountBlockHash ‖ inputChainValue_after`: **109 B, one key, −41 % versus today** (computed). `globalInputIndex` cannot go: the executor needs it before proving and domain ordinals do not determine it (the global counter interleaves domains). `sourceAccountBlockHash` could be re-derived by trial-folding receives from momentum content, but that re-derives acceptance, which §4.6 deliberately avoids — keep it. `inputChainValue_after` is needed per ordinal because `lastInputSeq` can be any admitted ordinal. One per-domain 32 B `inputChainHead` is needed once consumed records are deleted (inferred).

### 6. Sizing
`PublicOutputs` as drafted: 210 B. With `feeTotal`: 242 B. With the full `AssetFlowSummary` (4 + 16 × 96): **1 782 B** worst case (computed; `AssetID` is the 32-byte canonical ZTS encoding). None of it travels on the wire beyond what the commitment already carries: every field but `feeTotal` is rebuilt from the commitment and Settlement state, and the verifier consumes `SHA-256(PublicOutputs)` (R4), so raw size costs Settlement one hash. Budget: 15 360 − 1 839 (Phase 1 worst commitment) − 620 (proof) = **12 901 B** headroom; F-A spends 32 B of it (computed).

### 7. The deferred sweep has no reason to exist under S1
The Phase 1 sweep defers deletion until a batch is `FINALIZED`. With acceptance as finality, consumed records are read only inside the accepting `SubmitBatch`, so it deletes the ≤ 64 records it consumed: worst-case deletes fall from 256 to 64, and `recordsSweptThrough`, `sweptInputCount` and `MaxRecordSweepBatchesPerSubmit` become dead — independently of R9. The executor's absent-record check (`assignment.go:21-24`) still holds; its comment needs rewording (inferred).

### 8. Receive-height dependencies
No per-input record stores a height. Deploy expiry, fee price, `submittedAtHeight`, refund timing and bound, `MaxBatchWithdrawal`, fee epochs and `backlogSinceHeight` each keep their own per-domain or per-batch state. `InputRecord`'s momentum fields are the send's confirming momentum, bound by the chain and not stored. Dropping the deposit and fee columns breaks nothing (verified sources; inferred).

## Mapping to the spec's open items

**Resolution (decided 2026-11-06, F-A for fees):**

1. **§4.8 stored per-input state** = `(domainId, ordinal) → globalInputIndex ‖ sourceAccountBlockHash ‖ inputChainValue_after`, plus a per-domain `inputChainHead`. The `AssignedIndexRecord` and its deposit and fee columns go; `verifyAssetFlowDeposits` goes.
2. **Fees: F-A** (recommended). `InputRecord` gains `fee : u256` as its last field; the guest commits `feeTotal`; the commitment carries `feeTotal : u256`. This keeps every Settlement-side fact about an input bound by one chain and leaves Settlement with no per-input fee state. F-B is the fallback if the 32 B wire cost is unwelcome.
3. **D.3** keeps `feeTotal` and carries the full `AssetFlowSummary` as `depositCredits` (which also proof-binds `withdrawalDebit`, unchecked today); no digest variant is needed since Settlement hashes the rebuilt bytes.
4. **§13** acceptance steps: the ordinal walk for bounds, chain value read at `lastInputSeq`, public outputs rebuilt, `Verify`, fee accrual from `feeTotal`, delete the consumed records. The sweep, the two cursor fields and `MaxRecordSweepBatchesPerSubmit` leave §19.1.
5. **Precondition on IMP-06:** Settlement builds `InputRecord` at the receive, which needs the send's confirming momentum height, time and hash — resolvable at the receive from the send block's confirmation — and `used_plasma` from the send block.
