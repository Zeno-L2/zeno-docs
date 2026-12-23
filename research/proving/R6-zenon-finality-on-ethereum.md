# R6 — How does Ethereum learn Zenon finality?

**Status:** Not started
**Spec:** `../../phase-2/SPEC.md` §5 R6 (question, method, data to collect)
**Answers:** the ETH bridge only; not on the Zeno mainnet path
**Inputs:** E01-16a built the first half: the version-3 momentum header commits the next tick's producer schedule, and `LightClient` (znn-typescript-sdk) applies the finality rule `q = ⌊2d/3⌋ + 1` per tick. Its stated limits are where this item starts: fork choice does not enforce the rule, and signing two momenta at one height costs a pillar nothing. External review: tminusz's research paper "How Ethereum Can Learn Zenon Finality" (version 0.3, 2026-11-29), written against the spike's earlier 21-producer draft. Its first gate stands: an argument that two accepted checkpoints cannot conflict, before any proof is built. Its coverage question is cheap to answer first: the share of mainnet ticks in which at least q distinct producers signed.

## Findings

Not started. Findings go here: current state, constraints, options, unknowns, and the mapping back to the spec's open items.
