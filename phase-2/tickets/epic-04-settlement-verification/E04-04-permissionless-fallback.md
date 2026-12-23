# Ticket E04-04 — Permissionless fallback after `T₂`

**Status:** Draft · **Repos:** go-zenon
**Size:** S · **Run shape:** one run
**Depends on:** E01-06, E04-03
**Spec:** `../../SPEC.md` §6.2, §13, §16.3, §16.4, §19.3

## Scope
1. `T₂` joins `T` in the network-wide Periphery record, within Core bounds `2T ≤ T₂ ≤ MomentumsPerEpoch`; mainnet value `540` momentums. An out-of-bounds value is rejected at send validation.
2. When `height ≥ backlogSinceHeight + T₂`, `SubmitBatch` on a `ZK_VALIDITY` domain accepts any caller. The commitment's `executorId` is still the caller, and the proof's `submitter` with it.
3. On an `ATTESTATION` domain there is no proof to verify, so a caller that is not an ACTIVE member is rejected at every height.
4. A batch accepted from a caller that is not an ACTIVE member stores an empty `executorPillar`, and its `feeTotal` is added to the epoch's burn amount instead of a pillar's pending amount (§16.4).
5. The primary entitled at that height is marked timed-out, as for the open fallback.
6. The fallback clocks stop under `PAUSE_SUBMIT` is E04-08's rule; this ticket reads `backlogSinceHeight` as it stands.

## Acceptance
- Tests: a non-member is rejected one momentum before `backlogSinceHeight + T₂` and accepted at it; an ACTIVE member after `T₂` is attributed as a member, not burned; the burn amount of the epoch rises by `feeTotal` and settles through `Update`.
- A non-member is rejected on an `ATTESTATION` domain after `T₂`.
- `T₂ < 2T` is rejected by `SetPeripheryConfig`.
