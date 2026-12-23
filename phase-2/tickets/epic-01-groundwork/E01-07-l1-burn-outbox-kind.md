# Ticket E01-07 — `L1_BURN` outbox kind

**Status:** Draft · **Repos:** go-zenon, zeno-executor
**Size:** S · **Run shape:** one run
**Depends on:** —
**Spec:** `../../SPEC.md` §9.3, §11.4, §21.4; IMP-07

## Scope
1. `OutboxMessage` kind `L1_BURN = 2`: `asset`, `amount`, no destination.
2. `RelayMessage` of an `L1_BURN`: debit custody for `(domain, asset)` and send `Burn` to the token contract, as the fee-share burn does (`settlement.go:80-90`); conservation and pause rules as for a withdrawal. A burn counts toward `MaxBatchWithdrawal` like a contract-emitted withdrawal (`SPEC.md` §12.3, §21.9): it takes value out of custody, so a defect that emits burns is contained by the same cap. It also counts toward the withdrawal window once E04-08 adds one.
3. Executor codec: encode/decode kind 2; the WASM plugin emits none; the kind is for runtimes with a fee market.

## Acceptance
- Settlement test: relay burns exactly `amount`; `totalReleased` rises by it (`SPEC.md` §12.2); a second relay is replay-rejected. Codec vector in E01-21.
