# Ticket E04-03 — `SubmitBatch`: acceptance is finality, relay is release, proof verification

**Status:** Draft · **Repos:** go-zenon
**Size:** L · **Run shape:** split: 2 runs (finality and relay-is-release / verification)
**Depends on:** E01-04, E01-05, E01-07; run 2 also E04-01, E04-02
**Spec:** `../../SPEC.md` §5.3, §5.4, §11.4, §12.2, §12.3, §13, §15, §16.4, §21.9, §21.10, Part D §D.3

Run 1 has no proof dependency: it applies to `ATTESTATION` on a test network as it does to `ZK_VALIDITY` (§6.3), so it can land before the verifier.

## Scope

### Run 1 — acceptance is finality; relay is release
1. An accepted batch is final. The stored batch entry has no state field and no finalization height; it carries `submittedAtHeight`, the receive height. The wire value is `0` and any other is rejected.
2. Removed: the withdrawal delay, the submitted/finalized split, `ReleaseWithdrawals`, the release queue, `pendingWithdrawalReserve`, and per-batch withdrawal totals kept at relay. Their storage prefixes, ABI entries and constants go with them.
3. `RelayMessage` pays. For an `L1_WITHDRAWAL` of an accepted batch, in one receive: verify inclusion under the batch's `outboxRoot` and the `(domainId, batchId)` match; raise `totalReleased`; check conservation; send the asset to the recipient with one descendant send; record the `outboxId`. An `L1_BURN` does the same with a `Burn` send to the token contract.
4. A relay that `PAUSE_RELAY` rejects fails without recording the `outboxId`. A `kind = 0` message, a zero amount and an embedded-address recipient are rejected and recorded nowhere.
5. The batch cap is checked once, at `SubmitBatch`, against the commitment's `assetFlowSummary`: reject when any asset has `withdrawalDebit > MaxBatchWithdrawal + depositCredit`, with the cap in force at the receive height (§21.9).
6. `SubmitBatch` verifies in the order of §13, steps 1 to 7, and on acceptance performs the five writes §13 lists in the same receive.
7. Fee settlement: an epoch is settleable once it has ended; nothing waits on finalization (§16.4).

### Run 2 — verification
8. Step 8 of §13 under `ZK_VALIDITY`: rebuild `PublicOutputs` (§D.3) from the commitment and Settlement's own state — `inputChainValueAfter` from the record at `lastInputSeq`, the caller as `submitter` — and require `Verify` to accept for the domain's registry entry.
9. `proofData` is non-empty and at most the verifier's maximum under `ZK_VALIDITY`, and exactly the zero-length encoding under `ATTESTATION`.
10. `SubmitBatch` charges `VerifierPlasma` for the domain's verifier on top of its data plasma.
11. The stored entry omits `proofData`.

## Out of scope
The withdrawal window (E04-08). The permissionless fallback (E04-04). The executor's side of both runs (E04-05). Client changes for withdrawal status follow the SPEC §22 client row.

## Carried from epic 01
Run 1 applies to `ATTESTATION` too, where no proof binds the outbox to `assetFlowSummary`. Item 5 then checks the cap against a summary the relayed messages need not match. Run 1 states which holds for an `ATTESTATION` domain: Settlement keeps a per-batch total and refuses a contract-emitted relay that takes it above the batch's committed `withdrawalDebit`, or the gap is accepted on test networks and recorded. From external pull request 4 on `digitalSloth/go-zenon` (edgepillar), which bounded the relay total by `withdrawalDebit`.

## Acceptance
- Run 1: a withdrawal is paid by the relay that follows its batch's acceptance, with no wait; a second relay of the same message is rejected; a paused relay can be repeated after the pause. No removed method, storage prefix or constant remains reachable. Each of steps 1 to 7 has a rejection test that shows the earlier steps passed. Conservation and fee-guard tests pass unchanged.
- Run 2: `SubmitBatch` unit tests run against a verifier injected through a test-only hook that is not compiled into release builds; they cover accept, reject, and each `PublicOutputs` field differing from the proof's. A commitment whose `executorId` is not the caller is rejected before verification.
- The `PublicOutputs` bytes Settlement rebuilds match the E01-21 vectors and the bytes `zeno-stf/core` produces (E02-03).
- Run 2: a commitment at the largest size is accepted: 16 asset entries with the largest integers (`PublicOutputs` 1 782 B) and a proof of `MaxProofSize` fit `MaxOnChainCommitmentSize` and the account-block data limit.
- Run 2: a proof bound to one context is rejected in another: a `preStateRoot` that is no longer the domain's head, another `domainId`, a sender other than the bound `submitter`, and a program key the domain no longer names. The rebuilt `PublicOutputs` reject each.
- End to end with a real proof is E04-06.
