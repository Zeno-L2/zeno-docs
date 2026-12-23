# Ticket E04-08 — Withdrawal window

**Status:** Draft · **Repos:** go-zenon
**Size:** M · **Run shape:** one run
**Depends on:** E04-03 run 1, E01-14
**Spec:** `../../SPEC.md` §11.4, §12.3, §17, §19.3, §21.9

The administration rules of the security review are E01-14. The window lands here, with acceptance-is-finality: until then the withdrawal delay is the containment (security review ZR-SET-H02).

## Scope
1. `AssetConfig` gains `MaxWindowWithdrawal`, within a Core floor and ceiling and with `MaxWindowWithdrawal ≥ MaxBatchWithdrawal`. It may be lowered, down to `MaxBatchWithdrawal`; `MaxBatchWithdrawal` may never be lowered while the domain is registered. A user-issued asset has both caps at `MaxU256`.
2. Per (domain, asset) a window record `{ windowStart, releasedInWindow, depositedInWindow }`, applied at every receive that deposits or releases the asset, at height `h`: reset to `{ h, 0, 0 }` when `h ≥ windowStart + WithdrawalWindow`; a deposit adds to `depositedInWindow`; a release is rejected when `releasedInWindow + amount > MaxWindowWithdrawal + depositedInWindow`, and otherwise adds to `releasedInWindow`. `WithdrawalWindow = MomentumsPerEpoch`.
3. A relay the window rejects records nothing, so the same message is relayable in a later window (§11.4). Burns count as releases.
4. No administrator method writes a window record (§17).

## Acceptance
- Value deposited in a window can leave in it; value held from before leaves at no more than `MaxWindowWithdrawal` per window; a rejected relay succeeds after the window rolls; deposit-and-refund traffic inside a window does not reduce what value held from before may release. The bound predicates reject `MaxWindowWithdrawal < MaxBatchWithdrawal` and a lowered `MaxBatchWithdrawal`.
- Existing conservation, fee-guard and pause tests pass.
