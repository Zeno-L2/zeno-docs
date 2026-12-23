# Ticket E02-01a — L2 SMT compaction (spike)

**Status:** Closed 2026-11-17. Decided in `../../../research/proving/R12-l2-smt-compaction.md`: one tree, `smt-v2`, for the L2 executor tree and the L1 state root; built in E01-13, E01-15 and E01-17 · **Repos:** zeno-docs, zeno-proving-bench; then go-zenon, zeno-executor, zeno-client-ts
**Size:** M · **Run shape:** spike first — a `/research` run answers the questions below; it decides the tree E02-02 ports
**Depends on:** —
**Spec:** `../../SPEC.md` §10.1–§10.3, §14 (bundle bounds), Part C §C.4 (`WitnessKeyGas`), §22; `../../../research/proving/R3-smt-hash.md`; `../../../research/proving/R2-wasm-proving-cost.md` design item 4
**Feeds:** E02-02 (the Rust SMT), E03-06 (`WitnessKeyGas`), `../../EXECUTOR.md` §12 (gateway state)

## Goal
Decide the shape of the L2 executor's state tree before `zeno-stf/core` fixes it: stay on the full-depth `smt-v1` tree, or move the L2 tree alone to a compacted one. The hash stays SHA3-256.

## Why
A proof in the `smt-v1` tree is 256 hashes whatever the tree holds: ≈ 148 k cycles per witnessed key in the SP1 guest and up to ≈ 8.3 KiB in the bundle. A tree that stores a leaf at the shallowest node where its path is unique proves a key in about `log₂ n` hashes, a 6–10× cut at realistic domain sizes. Nothing is activated on the L2 tree, so the change costs one regeneration of vectors now and a migration later.

## Questions the spike answers
1. **Shape.** Which compacted shape: single-leaf subtrees collapsed to the leaf (leaf hash binds the full path), or extension nodes. For each: root definition, inclusion and non-inclusion proof formats, and the rule that keeps exactly one valid encoding per proof.
2. **Absent and present-empty.** How the shape keeps a present-empty leaf distinct from an absent key (§10.3), and how a non-inclusion proof shows absence when another leaf occupies the collapsed position.
3. **Cost.** Cycles per witnessed read and per written key in the SP1 guest at 10³, 10⁵ and 10⁷ leaves, against 148 k for `smt-v1`; proof bytes at the same sizes. Measured with the `zeno-proving-bench` hash harness.
4. **Adversarial depth.** Paths are SHA3-256 outputs a contract cannot choose freely. State the cost of grinding a deep collision and the worst-case proof length that `WitnessKeyGas` and the bundle bounds (§14) must still cover.
5. **What stops being shared.** L1's momentum state root stays `smt-v1` in `common/trie`. List every component that today relies on L1 and L2 being one format: the gateway's Go applier, `zeno-client-ts` proof verification, the conformance loader, and the guest's L1 reads (which stay `smt-v1`).
6. **Regeneration.** The plan for a second vector suite for the L2 tree and for the state roots inside `execution-conformance-v1.json`, and which implementation generates them first.

## Scope (after the spike)
1. A decision record: `research/proving/R12-l2-smt-compaction.md`, linked from the proving README.
2. If the shape changes: SPEC §10.1–§10.3 and `proof-format` rewritten for the L2 tree, the bundle bound of §14 recomputed, and follow-up tickets for the Go tree (gateway), the TypeScript verifier and the vector regeneration. E02-02 then ports the new shape.
3. If it does not: the `[OPEN · E02-01a]` markers in SPEC §10.2, §10.3 and `EXECUTOR.md` §12 are removed and E02-02 ports `smt-v1`.

## Acceptance
- The six questions have written answers with measurements for question 3.
- The decision names the tree E02-02 ports and the `WitnessKeyGas` starting value E03-06 re-measures.
- No vector or implementation changes in this ticket.
