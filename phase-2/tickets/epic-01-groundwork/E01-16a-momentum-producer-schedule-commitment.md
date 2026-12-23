# Ticket E01-16a — go-zenon: the producer schedule in the momentum header, then the Settlement follow-ups

**Status:** Draft · **Repos:** go-zenon (`feature/merkle-state-root`, then `feature/settlement`), zeno-executor (fixtures and one constant)
**Size:** L · **Run shape:** spike first — a `/research` run answers the five questions below; then split: 3 runs (the commitment / the client side / the rebase and the Settlement follow-ups)
**Depends on:** E01-13, E01-14. Runs beside E01-16, which is in another repository. Runs 1 and 3 land before E01-17 run 1.
**Spec:** go-zenon `chain/nom/momentum.go`, `consensus/`; `../../SPEC.md` §4.8 (`momentum_hash`), §10.3, §19.3

## Goal
A client that holds one trusted momentum hash verifies, with no trusted node: that a later momentum is canonical, that an account block is confirmed in it, and a balance or contract-storage value at it. The same go-zenon pass carries the two Settlement changes the executor's runs asked for.

## Why now
No network has enforced a version-3 momentum. A field added to the version-3 hash before `StateRootSpork` gets a real id costs no second spork and no migration; after activation it is a new momentum version. The field changes the momentum hash, so it lands before the SDK's header check (E01-17 run 1), the recorded fixtures and the vectors (E01-21) are cut.

## What a client can and cannot check today
Read at `feature/merkle-state-root` `752ce4a`.

| Proof | Status | Where |
|---|---|---|
| State: a balance or an embedded-contract storage value at a height | Works once version 3 is enforced | `StateRoot` is in the hash from version 3 (`chain/nom/momentum.go:125`); the fold commits those two key categories and nothing else (`common/trie/momentum_fold.go:35`); `ledger.getProof` |
| Inclusion: an account block is confirmed in a momentum | Works, at linear size | `Content.Hash()` is one SHA3 over every sorted 60-byte header (`chain/nom/momentum_content.go:61`); the proof is the whole header list, 6 KB at the fixed bound of 100 blocks |
| Header: a momentum is canonical | Missing | Nothing a client holds says who may sign |

The header gap:

1. A momentum is signed by one producer; `PublicKey` and `Signature` are outside the hash (`chain/nom/momentum.go:74`).
2. The producer is legitimate if it holds the momentum's slot in its tick's schedule (`consensus/consensus.go:104`, `producerAt`).
3. A tick is 30 slots of 10 seconds: 15 pillars drawn from the 30 highest-weighted and 15 drawn from all the others (`vm/constants/consensus.go`; `consensus/election_algorithm.go:62`).
4. The schedule is computed from every pillar delegation and every delegator's ZNN balance at a proof momentum two ticks back, then shuffled with Go's `math/rand` seeded by that momentum's height (`consensus/election.go:197`, `consensus/election_algorithm.go:58`).
5. The result is cached in the node-local consensus database. No header and no state key commits to it.

## The change
Each version-3 momentum carries the hash of the next tick's schedule. A client that trusts one momentum of tick T learns the schedule hash of tick T+1, fetches the 30 producing addresses from any node, checks them against the hash, and verifies tick T+1's momenta by slot and signature. The schedule of tick T+1 is fixed by the last momentum before the end of tick T−1 (`consensus/election.go:189`), so every momentum of tick T can state it.

## Questions the spike answers
1. **Where the commitment lives.** A header field in the version-3 hash, or a value written into embedded-contract storage and covered by the existing fold. Default: the header field. `applyMomentum` applies account-block patches and nothing else (`vm/vm.go:490`), so the storage route needs the first protocol-level state write in the codebase.
2. **What is hashed.** Default: the tick number and the 30 producing addresses in slot order. Decide whether weights belong in it.
3. **The finality rule a client applies.** Default to evaluate: a momentum is accepted once momenta signed by at least 21 distinct producers of its tick's schedule extend it. A schedule can repeat a producer when fewer than 30 pillars are active. State what the rule does not give: fork choice does not enforce it, and signing two momenta at one height costs a pillar nothing.
4. **How a client starts and how far it can catch up.** One hop per tick is 288 hops a day. Measure bytes per day of headers at the rule's signature count, and decide the starting point.
5. **Whether the fold widens.** Default: no. The per-account frontier is re-derivable from momentum content, and inclusion works through `Content`. Find the record of when pending sends left the fold, then decide whether a wallet needs them proven.

## Scope (after the spike)

### Run 1 — the commitment (`feature/merkle-state-root`)
1. The next tick's schedule hash is computed at momentum production and stamped (`vm/supervisor.go`, `packMomentum`; `pillar/worker_momentum.go`).
2. The field joins the version-3 hash and wire encoding. Version 1 and 2 momenta hash as they do now.
3. `verifier/momentum.go` checks it beside `verifyStateRoot`: empty before activation, equal to the recomputed hash after.
4. A reorg across a tick boundary: two forks with different proof momenta each validate under their own schedule.

### Run 2 — the client side (`feature/merkle-state-root`)
5. A pure verification package with no database, in the shape of `common/trie`'s `VerifyProof`: a schedule against its hash, a momentum against a schedule, a run of momenta against the finality rule, an account block against a `Content` list.
6. RPC: the schedule of a tick, and a momentum's headers with signatures in one call.
7. Conformance vectors as JSON, valid and invalid cases for each check, so a second implementation is gated on them.

### Run 3 — the rebase and the Settlement follow-ups (`feature/settlement`, then zeno-executor)
8. `feature/settlement` and E01-14's three branches are rebased onto `feature/merkle-state-root`, as after E01-13: a backup ref first, and the diff across the rebase equals the diff of `feature/merkle-state-root`.
9. **`max_outbox_per_execution` has a Core ceiling of 255** (`MaxOutboxPerExecutionCeiling`, `../../SPEC.md` §19.3). `RegisterDomain` carries every `runtimeConfig`, at registration and at a reconfiguration of an existing domain, and rejects a higher value at send validation with `ErrForbiddenParam` (`SetDomainConfig` carries no `runtimeConfig`); today only `0` is refused (`vm/embedded/implementation/settlement.go:183`).
9a. **A refused burn is pinned by a test.** `RelayMessage` of an `L1_BURN` for a token whose `IsBurnable` is false and whose owner is not Settlement: the outbox id is recorded, `totalReleased` rises, the token contract refuses the burn, a second relay is refused, no method releases the returned amount, and the conservation check holds (`../../SPEC.md` §11.4). The test runs with `EmbeddedRefundSpork` enforced and without it.
9b. **Settlement requires `EmbeddedRefundSpork`.** `settlementSporkBit` is set only when `EmbeddedRefundSpork` is also enforced, so no network can run Settlement while a refused burn stalls the Token contract's queue. A test shows no Settlement method resolves while the refund spork is not enforced; item 9a's subtest without the spork becomes that test. The change is one follow-up commit on `pipeline/e01-16a-3-settlement-follow-ups` and changes no spork on `dev`.
9b. **Settlement resolves only with the refund spork.** `settlementSporkBit` (`vm/embedded/embedded.go`) also requires `EmbeddedRefundSpork` enforced, beside the offchain-execution and state-root sporks. Without it a refused contract-to-contract send is not refunded, so one relayed burn of a non-burnable token stalls the Token contract's receive queue for the whole network. No spork on `dev` changes. A test shows no Settlement method resolves while the refund spork is not enforced, and item 9a's subtest without the spork becomes that test. A follow-up commit on `pipeline/e01-16a-3-settlement-follow-ups`.
10. **The devnet build's `MinRuntimeUpgradeDelay` is at most 60 momenta** (17,280 today), so a live `runtimeConfig` change fits a devnet run (E01-22 item 3b). The devnet genesis also enforces the existing `EmbeddedRefundSpork` at height 0, beside `offchain-execution`, so a refused burn's refund does not stall the Token contract's queue on the devnet; the spork itself is unchanged.
11. zeno-executor builds against the result. Recorded L1 fixtures that hold version-3 momenta are re-recorded from their generators, a test pins `ipc.MaxServedOutboxPerExecution` to Core's ceiling, and the live devnet suite passes. This lands on the E01-16 stack once E01-16's current run has shipped.

## Acceptance
- The five questions have written answers in the run's research document.
- Run 1: a producer and a syncing node compute the same hash for every momentum of a mock chain that crosses 5 ticks; a momentum with a wrong hash, or with the field set before activation, is rejected; version 1 and 2 hash vectors are unchanged.
- Run 2: a test client starts from one momentum hash and, talking only to a node that may lie, accepts the true chain and rejects a momentum signed outside the schedule, a schedule that does not match its hash, a forged `Content` list and a state proof against the wrong root.
- Run 3: go-zenon builds and its tests pass on the rebased branch; a domain with `max_outbox_per_execution` 255 registers and one with 256 is refused; the executor's suite and its live devnet suite pass.

## What later tickets take from this
- E01-17 item 1: the SDK's momentum hash includes the field. Item 1a builds the producer check from run 2's vectors, if the spike fixes a finality rule and a starting point.
- E01-21 item 2m: run 2's vectors are published with their generator and a drift check.
- E01-22: the devnet starts from a fresh genesis on the new header, and the docs that say how a client trusts a header follow this ticket.

## Out of scope
- Penalties for a pillar that signs two momenta at one height, and any change to fork choice.
- A recursive or zero-knowledge proof of the header chain.
- Producer checks in the executor and the gateway: both keep recomputing hashes only (E01-15 run 3).
- Anchoring momenta to another chain.
