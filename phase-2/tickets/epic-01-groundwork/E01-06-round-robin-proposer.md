# Ticket E01-06 — Round-robin proposer with open fallback; Phase-2 `RegisterExecutor`

**Status:** Draft · **Repos:** go-zenon
**Size:** M · **Run shape:** one run
**Depends on:** —
**Spec:** `../../SPEC.md` §6.2, §16.2, §21.11; IMP-02

## Scope
1. `proposerPolicy = ROUND_ROBIN = 3`; `primary(d, E) = eligible[(E + d) mod len(eligible)]` over ACTIVE members not marked timed-out, ordered by storage key; all ACTIVE members when every one is marked; no primary when there is no ACTIVE member; `E` from the current height.
2. `DomainRecord.backlogSinceHeight`: set on admission to an empty backlog, reset by `SubmitBatch` when inputs remain, cleared when none remain. Fallback opens at `height ≥ backlogSinceHeight + T`; accepting a fallback batch marks the entitled primary timed-out and stores the epoch `M` of that height in its member record; the member is marked while `E ≤ M + 1`, with no write at the lapse; any batch by that member clears the mark earlier.
3. `RegisterExecutor(executorAddress)` from the pillar's `BlockProducingAddress`, no administrator; `DomainActivationGrace` after a domain's activation height during which a member not yet serving it is not marked timed-out.
4. `T` is a Periphery value within Core bounds: `T = 180` momentums on mainnet, floor `T ≥ 60` (SPEC §6.2, §19.3). The devnet needs a small value, so the floor is a build-time constant the devnet build overrides, as it overrides spork heights. `SINGLE` stays valid for a size-1 set.
5. The permissionless fallback (S3) and `T₂` are epic 04: they need proofs. Stopping the fallback clocks under `PAUSE_SUBMIT` (SPEC §6.2) is E04-08.

## Acceptance
- Tests: primary rotation across epochs and domains; fallback opens exactly at `T`; timed-out marking and clearing by a batch; the mark lapsing at the first height of epoch `M + 2` and not one momentum before; every ACTIVE member marked gives a rotation over all of them; no ACTIVE member gives no primary and no panic; set change mid-epoch changes the primary deterministically; producer-address registration.
