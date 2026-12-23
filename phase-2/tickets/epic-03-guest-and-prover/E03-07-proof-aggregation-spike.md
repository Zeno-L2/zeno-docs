# Ticket E03-07 — Proof aggregation over contiguous batches (spike)

**Status:** Draft · **Repos:** zeno-proving-bench, zeno-docs
**Size:** M · **Run shape:** spike first — a `/research` run; it ends in a decision to adopt, defer or drop
**Depends on:** E03-01 (the guest); can start on the bench harness guest
**Spec:** `../../SPEC.md` §13, §6.2, §16.3, §16.5, Part D §D.3, §D.4, §D.6, §22; `../../../research/proving/R2-wasm-proving-cost.md` design item 3; `../../EXECUTOR.md` §6

## Goal
Decide whether one Groth16 proof may cover a contiguous range of k batches, and if so what Settlement, the guest and the executor change.

## Why
The wrap is ≈ 12 minutes per proof whatever the batch holds, about half the time of a typical batch on `R2`. SP1 can verify compressed proofs inside a guest, so k batches can share one wrap and the fixed cost per batch falls toward 12 / k minutes.

## Known before measurement
From R2's figures (≈ 15 min of core proving for a full batch budget, ≈ 12 min per wrap, SPEC §16.5) and `T` = 180 momenta ≈ 30 min:
- On one `R2` machine a range of k batches takes k × 15 + 12 min plus the aggregation guest: 42 min at k = 2. One machine cannot aggregate inside `T`.
- With one machine per child a range takes 15 + 12 min plus the aggregation guest, so the aggregation guest has about 3 min. The saving is machine time, k − 1 wraps, not latency.
- Inputs that fit one batch gain nothing: one batch already pays one wrap. Aggregation pays only while the backlog holds more than one batch budget.

## Questions the spike answers
1. **Mechanism.** An aggregation guest that verifies k compressed batch proofs and commits one digest: its program key, how it pins the batch guest's program key, and what the registry entry of a domain then names (SPEC §5.5).
2. **Cost.** Core-proof cycles and memory of the aggregation guest per verified proof, for k = 2, 4, 8, on `R2` with the bounded prover settings; total time per batch against the unaggregated path. Time is recorded per stage (child execution and witness, child core proof and compression, aggregation guest, wrap), so no stage is counted twice. Both paths prove the same inputs: k children against the unaggregated batches that carry them. A child's witness needs its predecessor's post-state, so child execution is serial even when proving is parallel.
3. **Settlement.** How k commitments and one proof are submitted: a range form of `SubmitBatch`, the size of k commitments against `MaxOnChainCommitmentSize` and the account-block data limit, and the public input Settlement rebuilds for a range. Acceptance stays finality (S1): no form that stores an unproven batch is acceptable. The size is checked at `MaxProofSize`, not only at the 164 B Groth16 proof, and a range's receive work (inputs, asset entries, record writes) has its own bound, not k times a batch's.
4. **Latency and `T`.** The first batch of a range waits for the rest. State the latency at each k, the rule by which an executor closes a range early, and whether `T` and `T₂` still hold for a range. `backlogSinceHeight` resets at each acceptance (§6.2), so a range must be accepted within `T` of the acceptance before it.
5. **Entitlement and attribution.** A range that crosses an epoch boundary, a fallback submitter taking over part of a range, and `feeTotal` and the batch cap per batch inside a range. The form to evaluate first: Settlement applies the children as k acceptances in order at one height, re-checks the submitter's entitlement, the marks and the caps after each, and accepts all or none. A range never crosses a registry repoint.
6. **Verdict.** Throughput gained per prover at the k that keeps latency inside `T`, against the added protocol surface. Cost is per settled input and includes the proofs thrown away when a range is rejected; k = 1 is a valid answer.

## Scope (after the spike)
1. A decision record: `research/proving/R11-proof-aggregation.md`, linked from the proving README.
2. If adopted: the SPEC change list (§13, §D.3, §D.4, §16.5) and tickets for Settlement, the aggregation guest and the executor's range policy.
3. If deferred or dropped: SPEC §22 and `EXECUTOR.md` §6 updated, and the open marker removed.

## Acceptance
- The six questions have written answers; questions 2 and 4 have measurements.
- No SPEC, Settlement or executor change in this ticket.
