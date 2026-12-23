# Ticket E01-02 — Asset classes: uncapped custody for user-issued tokens

**Status:** Draft · **Repos:** go-zenon
**Size:** S · **Run shape:** one run
**Depends on:** —
**Spec:** `../../SPEC.md` §12.1; IMP-01

## Scope
1. On the first accepted deposit of an asset whose ZTS owner is not an embedded contract address, Settlement writes `AssetConfig{MaxBatchWithdrawal = MaxU256}` for `(domain, asset)`.
2. `SetAssetConfig` rejects a user-issued asset; the monotonicity rule is unchanged.
3. The classification is read from the token contract's owner at the deposit's receive and taken once.

## Acceptance
- Tests: first deposit of a user token writes the record; a second deposit does not rewrite it; `SetAssetConfig` on it is rejected; ZNN, QSR and a bridge-minted (`BridgeContract`-owned) token stay administrator-capped.
- Executor cap read (`internal/settlement/caps.go`) is unchanged and still proves the record.

## Later
- E04-08 adds `MaxWindowWithdrawal` to `AssetConfig`, written as `MaxU256` for a user-issued asset the same way.
- When the guest replaces the Go STF the cap read moves to the momentum the input's record names (SPEC §21.9). The first-deposit consequence stated there does not arise with the Go executor, which reads at the receive's momentum.
