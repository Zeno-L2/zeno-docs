# R3 — Keep SHA3-256 for the SMT?

**Status** Host benchmark and paired SP1 membership check complete. Commitment and activation decision open.

**Spec** [Phase 2 §4.8 and §5](../../phase-2/SPEC.md#48-state-commitment)

## Findings

Keep FIPS 202 SHA3-256 in the comparison. The current Go tree compacts singleton storage but hashes a leaf at depth 256. `padLeaf`, `padSubtree` and `padDiskLeaf` fold its zero-sibling tail into the root. V1 proofs already compress zero siblings on the wire. The candidate compresses the commitment as well. At a prefix with one leaf, the primary proposal uses `H(0x00 || path || H(0x02 || value))` with the full 32-byte path. The historical raw comparator uses `H(0x00 || path || value)`. At a prefix with multiple leaves, use `H(0x01 || left || right)`. The empty subtree is zero32. Shared multi-leaf prefixes still hash one node per branch level. [FIPS 202](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.202.pdf)

## Historical raw-value host results

Matched Go 1.25.14 and TypeScript on Node 26.5.0 agreed on four fixture roots and all counted work. The Go full-depth model reproduced the pinned Go reference and incremental roots. The pinned TypeScript verifier accepted 17 valid V1 proofs. Both runs used the same synthetic paths and 32-byte leaf values. Timing used five samples on macOS arm64.

| Operation | Full-depth permutations | Compressed permutations | Go median | TypeScript median |
| --- | ---: | ---: | --- | --- |
| Build 1,024 leaves | 253,043 | 2,522 | 70.770 → 0.781 ms | 823.530 → 8.689 ms |
| Build 4,096 leaves | 1,003,822 | 10,106 | 276.419 → 3.180 ms | 3,266.804 → 34.933 ms |
| Replay 930 member paths in 4,096 leaves | 239,010 | 13,317 | 66.499 → 3.695 ms | 779.481 → 45.740 ms |

Source pins are go-zenon `1111520d228e52037949438e9e11efd99da44530` and znn-typescript-sdk `8b5a8d1da1a4db90c5516f6ae23384037afa9f05`. Workloads are in-memory builds and folds over known siblings. Persistent-store I/O, full proof parsing and guest execution require separate measurements.

The three-profile run measured 239,010, 13,317 and 14,247 verification permutations for 930 membership paths in the same 4,096-leaf fixture. Go and TypeScript agreed on every root and permutation count. [Paired results](https://github.com/edgepillar/zeno-phase2-experiments/blob/52f5e1567ea790f1ac83ebb9f2f338976ee9c987/research/proving/r3-smt-bench/tree-profile-results.json)

A short value costs `257` permutations per V1 replay, `1 + d` for raw compression and `2 + d` for pre-hashed compression, where `d` is its first unique prefix depth. The uniform-path model at 1,048,576 leaves gives mean depth 21.33 and about 235 fewer padding hashes per replay. That projects 239,010 → 20,769 permutations for 930 paths, or 11.51×. For 369,024 modeled replays at 2,097,152 leaves it gives 94,839,168 → 8,610,344. Depth 256 remains possible, so the modeled ratios give workload estimates. Large values can span multiple SHA3 blocks.

The TypeScript benchmark serialized and verified 930 neighbor
openings per compressed profile. The fixture selected 116 neighboring
values at 16 KiB. Raw-leaf neighbor openings used 2,333,913 bytes and
27,237 permutations. Value-hashed neighbor openings used 435,221 bytes
and 13,317 permutations. Go and TypeScript produced identical
ordered compressed proof streams. Go checked each pre-hashed
neighbor batch in a median 4.54 ms over five samples. [Go results](https://github.com/edgepillar/zeno-phase2-experiments/blob/52f5e1567ea790f1ac83ebb9f2f338976ee9c987/research/proving/r3-smt-bench/go-wire-and-regression-results.json) · [Host verification timings](https://github.com/edgepillar/zeno-phase2-experiments/blob/52f5e1567ea790f1ac83ebb9f2f338976ee9c987/research/proving/r3-smt-bench/mixed-wire-verification-timings.json) · [Serialized openings](https://github.com/edgepillar/zeno-phase2-experiments/blob/52f5e1567ea790f1ac83ebb9f2f338976ee9c987/research/proving/r3-smt-bench/mixed-serialized-openings-results.json)
[Mixed fixture results](https://github.com/edgepillar/zeno-phase2-experiments/blob/52f5e1567ea790f1ac83ebb9f2f338976ee9c987/research/proving/r3-smt-bench/mixed-opening-results.json)

The in-memory rehearsal checked ten states over a 4,096-entry
snapshot, including a full-depth split, singleton collapse and exact
checkpoint restoration. Both runtimes matched each state with a bulk
rebuild of its current projection. [Replay checkpoints](https://github.com/edgepillar/zeno-phase2-experiments/blob/52f5e1567ea790f1ac83ebb9f2f338976ee9c987/research/proving/r3-smt-bench/checkpoint-replay-results.json)

Seven fresh Go processes reopened and checked the synthetic LevelDB
checkpoint store. The controls covered unpublished rows, replacement
at the same height, historical reads and restoration to the original
root. [Restart rehearsal](https://github.com/edgepillar/zeno-phase2-experiments/blob/52f5e1567ea790f1ac83ebb9f2f338976ee9c987/research/proving/r3-smt-bench/checkpoint-reopen-results.json)

The pre-hashed profile rebuilt 128 rows from the synthetic node audit.
The independent Go and TypeScript roots agreed after both runtimes
reproduced the audited V1 and raw compressed roots.
[Projection results](https://github.com/edgepillar/zeno-phase2-experiments/blob/52f5e1567ea790f1ac83ebb9f2f338976ee9c987/research/proving/r3-smt-bench/node-projection-results.json)

## Paired Linux wire verification

Go and TypeScript matched ordered proof-stream digests for both compressed
profiles and V1. Each timing reflects the median of five batches of 930
proofs on one Linux amd64 CPU, including decoding and root verification.
The proposed profile took 8.811 ms for membership and
4.325 ms for neighbor absence in Go. The corresponding
Node medians were 172.452 ms and 88.461
ms. The timing covers host verification of the experimental encoding.
[Batch timings and proof-stream digests](https://github.com/edgepillar/zeno-phase2-experiments/blob/625d16df97fc936cde18a9d6358f40707f50c9df/research/proving/r3-smt-bench/paired-linux-amd64-wire-results.json) · [Paired run](https://github.com/edgepillar/zeno-phase2-experiments/actions/runs/47241518625)

## Paired SP1 guest execution

SP1 v6.10.0 verified the same 930 synthetic members for all three
profiles and committed the expected reference digest in each case.
The full-depth, raw compressed and pre-hashed profiles used
1,640,748,659, 40,701,178 and 47,022,420 guest clock units respectively.
The measurements cover membership multiproof verification in the
benchmark guest. Complete STF cost and proof generation remain open.
[Execution record](https://github.com/edgepillar/zeno-phase2-experiments/blob/10456d2df145f887b2036c228a666037f87bb852/research/proving/r3-smt-bench/paired-sp1-execution-results.json) · [Hosted run](https://github.com/edgepillar/zeno-phase2-experiments/actions/runs/47348415606)

## Activation and proof compatibility

- Qualify the compressed profile before the first authenticated StateRoot. Verify the spork identity and enforcement status against the authenticated parent on the selected chain. Verify producer store readiness at the activation boundary. [Parent-state boundary](R3-smt-compression-rfc.md#parent-state-boundary)
- Assign a distinct consensus root version and proof profile. Rebuild the two whitelisted L1 keyspaces from a canonical snapshot or replay into a new store format. Compare independent builds at the same height and hash. Keep historical roots, proof codecs and snapshots usable under their original profiles. [L1 StateRoot coverage](../state-root.md)
- Verify a bounded terminal depth and sibling bitmap against the authenticated root. Absence may end at an empty subtree or a different leaf under the same prefix. The primary profile reveals the neighbor path and value digest. Qualify the disclosure properties and wire profile for RPC and DA before activation.
- Keep a separate deployment decision for L2. Bind the chosen SMT and proof formats to the STF identity, migrate any live domain explicitly and test reorgs, cold rebuilds, pruning and cross-language absence. Phase 1 retains its recorded root profile.

R2 should measure guest permutations, cycles and the SMT share of complete proving time before setting a proving limit. The hash choice does not by itself set a guest speedup or choose the zkVM.

PR #5 introduces the [pre-StateRootSpork RFC](R3-smt-compression-rfc.md), which specifies the pre-hashed commitment, neighbor opening and migration gates.
