# Ticket IMP-03 — Round-robin proposer with an open fallback

**Status:** Draft · **Repos:** zeno-docs (SPEC), go-zenon (Settlement), zeno-executor
**Related:** `../SPEC.md` §4.5 S2, Q-10; `../../phase-1/SPEC.md` §6.2, §19, §22

## Problem
Phase 1 runs one executor under `proposerPolicy = SINGLE` (SPEC §6.2). Ordinals `1`
and `2` are unassigned, and the multi-member proposer rule is left to Phase 2. Phase 2
needs a rule that:

- gives each batch slot one entitled proposer, so executors do not race to prove
  the same batch;
- keeps a domain live when the entitled proposer is offline;
- needs no missed-turn records, lapse or activation grace.

## Proposal

### 1. Primary proposer
`proposerPolicy = ROUND_ROBIN`. For domain `d` at height epoch
`E = height / MomentumsPerEpoch`:

```
active = ACTIVE members
eligible = unmarked members of active, ordered by storage key ascending
if eligible is empty:
    primary(d, E) = None
else:
    primary(d, E) = eligible[(E + d) mod len(eligible)]
```

- The storage key is `hash(pillarName)` (`executorSetMemberPrefix`), so the order is
  fixed by L1 state and needs no extra record.
- The `+ d` offset rotates the selection by domain ID modulo the eligible set
  size. Domains with the same remainder share a primary in the same epoch.
- Settlement calculates `E` at the authenticated pre-acceptance height using the
  ordered set at that checkpoint. The cursor, admission tip and eligibility
  lookup must describe the same view. Use modular arithmetic that preserves
  the mathematical sum when the epoch and domain offset exceed a 64-bit word.

### 2. Open fallback
The epoch length and S2 timeout `T` **MUST** be positive unsigned
64-bit numbers of momentums. Check the epoch length and both
configured fallback timeouts before reading the pending input.

When there is a backlog, any ACTIVE member may submit through the fallback once the
oldest unconsumed input has waited `T` momentums. The fallback opens immediately if
every ACTIVE member is timed out. An empty ACTIVE set grants no submission entitlement
under this policy. The first valid batch at the cursor position wins (§19).

- Read the canonical confirmation height of each successful receive by
  `(domainId, ordinal)`. The backlog is nonempty when `ConsumedInputCount <
  DomainInputCounter.Count`. Its head is the input at ordinal `ConsumedInputCount`.
  The receive's acknowledged momentum supplies the execution context in R9.
- `backlogSinceHeight` is the receive height of the current head. Set it when an
  input first makes the backlog nonempty. Later arrivals leave it alone. After an
  accepted batch advances the cursor, set it to the new head's recorded receive
  height or clear it if the backlog is empty. Rejected batches leave it alone.
- With a primary, fallback opens when `height >= backlogSinceHeight` and
  `height - backlogSinceHeight >= T`. Settlement evaluates the cursor, head
  height and membership before accepting the batch. The regular batch validation
  rules still apply.
- With retained history, resolve the ordinal's source send through
  `GetBlockWhichReceives` and look up the returned receive's hash in
  `GetBlockConfirmationHeight`. A missing receive, zero height or height beyond
  the selected view leaves the backlog age unqualified. If retention removes any
  of these records for outstanding ordinals, keep a canonical height index
  populated from committed receives. Initialize outstanding ordinals on activation
  or start the policy with an empty backlog.

### 3. Timed-out primaries are skipped
When Settlement accepts a fallback batch from another ACTIVE member, it marks a
primary timed out only if the primary had the full `T` momentums in which to serve
the current head. Settlement measures this interval from the latest of the head's
receive height, the current epoch's start and the last change to the ordered
`eligible` set. This attribution check is separate from whether the fallback is open.
If the epoch lasts at most `T` momentums, an epoch cannot provide a
full attribution window. The head can still reach age `T` across
epochs and open the member fallback.

- A marked member is left out of `eligible`, so it no longer costs every domain `T`
  momentums of latency on each of its turns.
- An accepted submission clears the submitter's mark. If there was no primary,
  acceptance clears the submitter's mark without marking a member.
- Marks apply to the network executor set. Record the height whenever membership,
  ACTIVE status or timeout changes alter the ordered `eligible` set.

### 4. Proofs bind to the submitter
The proof's public outputs carry the submitter's executor address (`../SPEC.md` §4.4
item 2). `SubmitBatch` checks it equals the sender.

Without this, an observer can copy a proof from an unconfirmed account-block, submit
it from its own address and take the batch's fees.

### Unchanged
- Fee attribution to the submitting pillar (§22.3, §22.4).
- One accepted batch per cursor position; state lineage stays linear (§6.2, §19).
- `SINGLE` stays for a size-1 set.

## Trade-offs
- `T` must account for worst-case proving time (Q-10). A member that loses to a
  fallback submission after a full proving window can be marked timed out.
- A fallback race can duplicate proving work. It can begin when the current head
  reaches age `T` or when the eligible set is empty and ACTIVE members remain.
- A set change mid-epoch changes `len(eligible)`, and with it the primary. This is
  deterministic, but a member can lose a turn it was already proving.

## Acceptance cases

| State | Expected result |
| --- | --- |
| S2 timeout is one and the current head has just confirmed | The primary may submit. Member fallback opens after one momentum. |
| No ACTIVE members | No primary and no member can submit under this policy. |
| ACTIVE members are all timed out and the backlog is nonempty | Fallback is open. Accepting the first valid batch clears its submitter's mark. |
| Later input arrives behind the current head | The head's receive height and fallback deadline stay the same. |
| Accepted prefix leaves a head aged `T` or more | Fallback stays open at the advanced cursor. |
| Accepted prefix leaves a head younger than `T` and a primary exists | The fallback deadline follows the new head's receive height. |
| Accepted prefix consumes the last input | Clear the backlog age. The next admission starts a new interval. |
| A mature head crosses an epoch boundary or rotation change | Fallback is open. The new primary is marked only after a full `T` momentums of entitlement. |
| The receive confirmation lookup returns zero or a height beyond the pinned view | Reject the inconsistent backlog view before evaluating entitlement. |

The [reference](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/phase-2/improvements/round-robin-proposer.mts) exercises these rules with a synthetic
executor roster and the five confirmed receive heights from the R9 node recording.
The tests cover later arrivals, partial consumption, a stale cursor, epoch and
membership changes, and invalid confirmation heights. Use Node.js 26.5.0 from the
experiments checkout to run the [conformance tests](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/phase-2/improvements/round-robin-proposer.test.mts).

```sh
node --test phase-2/improvements/round-robin-proposer.test.mts
```

At the minimum configured thresholds, the reference opens S2 one
momentum after the receive and S3 two momentums after it. An S2 member
fallback may mark the timed-out primary. Acceptance through S3 advances
the same cursor and preserves the rotation marks.
[Timeout results](https://github.com/edgepillar/zeno-phase2-experiments/blob/855ebc903c4a5f27171e28d749f5ba499841c3b2/phase-2/improvements/round-robin-timeout-results.json)

The checkpoint planner validates the epoch length and both fallback
timeouts before opening the pending admission witness or reading
confirmation history. In the two-momentum epoch fixture, the head
crosses epochs before the member fallback opens at age three.
Permissionless fallback opens at age five. The short epochs leave
timeout marks unchanged. [Epoch timing controls](https://github.com/edgepillar/zeno-phase2-experiments/blob/855ebc903c4a5f27171e28d749f5ba499841c3b2/phase-2/improvements/proposer-epoch-boundary-results.json)

## Open questions
1. Is a mid-epoch set change acceptable, or should `eligible` be snapshotted at the
   epoch's first batch? A snapshot costs one record per domain per epoch.
2. Which ordinal does `ROUND_ROBIN` take? Ordinals `1` and `2` are unassigned. If
   they were ever assigned to an earlier policy, use `3`.
3. Does a timed-out mark expire on its own, or clear only on a submission? Clearing
   only on submission is simpler. A dead pillar then stays out until it is revoked.
4. `T` value (Q-10): set from measured proving latency (R2).

## SPEC edits
- `../../phase-1/SPEC.md` §6.2 (the policy), §4.6 (per-ordinal receive height
  and backlog age), §19 (`SubmitBatch` entitlement check), §22.1 (timed-out flag),
  §27 (`proposerPolicy` enum).
- `../SPEC.md` §4.4 item 2 (submitter address in the public outputs).
- `../../phase-1/EXECUTOR.md` §13 (proposer schedule).

## Code touch points
- **go-zenon** `vm/embedded/definition/settlement.go`: the `ProposerPolicy`
  constants, the `ExecutorSetMember` timed-out flag, the last eligibility change
  height, the domain's `backlogSinceHeight` and per-ordinal receive heights.
- **go-zenon** `vm/embedded/implementation/settlement.go`: the `RegisterDomain`
  policy check (`:192`); the entitlement check in `SettlementSubmitBatchMethod`; the
  input-admission helper and the cursor update after acceptance.
- **zeno-executor**: computing the primary and the fallback height from L1 state, and
  starting to prove only when this executor is entitled.
