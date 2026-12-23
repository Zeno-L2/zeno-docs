# R12 — Compact the state tree?

**Status:** Decided 2026-11-17, from spike E02-01a: one tree format, `smt-v2`, for both the L2 executor tree and the L1 momentum state root. In `smt-v2` only branch nodes exist and a node hash binds the bit it splits on. Witness gas is charged per proof level. The five decisions are in § Decisions.
**Spec:** `../../phase-2/SPEC.md` §10.1–§10.3, §14, Part C §C.4, §C.5, Part D §D.2; `../../phase-2/EXECUTOR.md` §12
**Data:** per-hash costs from `zeno-proving-bench/FINDINGS.md` §R3 (bundle `20261108T121401Z`); models in `zeno-proving-bench/smt-model/`: `csmt_c.py` (`smt-v2`: tree, proofs, stateless application, checks, counts in `measure_c.json`), `csmt.py` with `partial.py`, `check.py`, `measure.py` (the leaf-collapse shape, counts in `measure.json`), `model.py` (depths at 10³, 10⁵, 10⁷ for both shapes, `model.json`), `gen_vectors.py` and `verify_vectors.py` (the published suite)

## Summary

- A witnessed read costs 12–26 SHA3 calls in `smt-v2` against 257 in `smt-v1`: 7.1 k–14.7 k cycles against 147.8 k, a 10–21× cut between 10³ and 10⁷ leaves.
- Under `smt-v1` a 64-input batch does not fit the proving budget. State walks alone cost 59 M–177 M sp1_gas against a 25 M budget (R2 §7). Under `smt-v2` at 10⁵ leaves they cost 4 M–13 M.
- go-zenon's `NodeTree` and `CompactTree` already store branch nodes with a level and pad them to depth 256 to hash. `smt-v2` hashes what they store, so the padding code goes and L1 and L2 keep one core.
- Depth can be ground, at one stored key per extra level. A flat `WitnessKeyGas` cannot be both cheap and safe against that, so the charge follows the proof's depth.
- No SP1 run was possible where the spike ran. Cycles are SHA3 call counts from a reference model times R3's measured cost per call. The guest run joins the next measurement run.

## Findings

### 1. Shape

Three shapes were compared. Routing is unchanged in all of them: a 32-byte path, most significant bit first, bit `0` left.

| | A — `smt-v1` | B — leaf collapse | C — branch only (`smt-v2`) |
|---|---|---|---|
| Rule | every leaf at depth 256 | a subtree with one leaf is that leaf; other nodes keep their position | a node exists only where two non-empty subtrees split; its hash binds that bit |
| Hashes per walk, random keys | 256 | log₂ n + 1.3 | log₂ n + 0.3 |
| Leaf depth at 10⁵ leaves: mean / p99 | 256 | 17.9 / 24 | 16.9 / 19 |
| Two ground keys sharing `k` bits | 256 | both at depth `k + 1` | one level deeper than before |
| Delete in a stateless verifier | sibling hashes | sibling hashes and each sibling's kind | sibling hashes |
| go-zenon stores | padded to 256 | padded between branches | hashed as stored |

**C is the tree.** It needs no marker for a sibling's kind, has no single-child chains, and is the structure go-zenon's stores already hold. B is the shape of the Jellyfish Merkle Tree, Celestia's `smt` and Lisk's sparse Merkle tree, and it was the alternative. B needs a kind bit forced into every digest so that a stateless delete knows whether a sibling is a single leaf.

**Definition of `smt-v2`.**

```
value_hash = SHA3-256(value)
leaf(path, value)        = SHA3-256(0x00 ‖ path ‖ len(value):u32 ‖ value_hash)
node(level, left, right) = SHA3-256(0x01 ‖ level:u8 ‖ left ‖ right)
empty tree               = 32 zero bytes

root(S):
    |S| = 0  →  empty tree
    |S| = 1  →  leaf(path, value)
    else     →  node(D, root(S₀), root(S₁))     // D = the first bit on which the paths in S differ
```

The root is a function of the leaf set alone, so incremental application equals full recomputation. Every node has two non-empty children, so a proof holds no zero sibling.

Three choices in that definition, each with its reason:

1. **Tag bytes `0x00` / `0x01`.** A leaf no longer sits at a fixed depth, so a leaf hash must never be readable as a node hash. This is ZR-SR-H07, harmless in `smt-v1` and exploitable in any compacted tree.
2. **The level in the node hash.** Without it a prover can claim other levels for the same hashes. With two leaves that split on bit 5, a proof claiming bit 7 steers the walk for the left key to the right leaf and "shows" the left key absent.
3. **Leaf over `len` and `value_hash`.** Another key's leaf is then a fixed 68 bytes in a proof, whatever its value. `storage_len`, an overwrite, a delete and the quota step need the length and the hash, never the value.

**Proof format.** One format serves inclusion and non-inclusion. The key and the value are verifier inputs, not proof fields.

```
Proof :=
    kind      : u8                       // 0 empty tree · 1 present · 2 absent, the walk ends at another leaf
    levels    : 32 bytes                 // bitmap, MSB-first: bit i set iff the walk passes a node that splits on bit i
    siblings  : popcount(levels) × 32 B  // deepest-first
    other     : kind 2 only — path : bytes32 ; value_len : u32 ; value_hash : bytes32
```

A walk follows the key's bit at each node. Verification starts from `leaf(key, value)` for kind 1 or `leaf(other)` for kind 2 and applies `node(level, …)` at each set level, deepest first.

**One valid encoding.** The tree fixes the levels, the siblings and the terminal, and a decoder rejects everything else:

1. `kind` outside 0–2, a sibling count other than the popcount, a zero sibling, or trailing bytes.
2. Kind 0 with any level set. It verifies only against the zero root.
3. Kind 2 whose `other.path` equals the key, or differs from the key at any set level.

**Soundness.** For any root a key has one walk, fixed by its own bits and the levels bound into the hashes. The walk ends at the key's leaf or at another leaf, so an inclusion proof and a non-inclusion proof cannot both verify.

**Checked.** `csmt_c.py` ran 36 000 single operations on trees built to share long prefixes: the stored tree equals the definition, every honest proof verifies, no proof verifies for the opposite claim, and a write computed from the proof alone gives the stored tree's root. It then applied 16 000 whole inputs (49 159 writes, 12 404 deletes of present keys) from their proofs alone and reproduced every post-root. Shape B passed the same checks only with the kind bit.

### 2. Absent and present-empty

- **Present-empty** is a leaf with `value_len = 0` and `value_hash = SHA3-256("")`. Its proof is kind 1.
- **Absent** has no leaf. Its proof is kind 2: the walk along the key's bits ends at another key's leaf. In an empty tree it is kind 0.
- A key deleted with the `EMPTY` sentinel is absent. The tree then equals the tree in which it was never written.
- The three return cases of §10.3 (`-1`, `0`, `L`) keep their meaning. The L2 applier of §10.3 keeps its rules; only step 3's root function changes.
- L1's adapter keeps its own rules (key hashing, empty value folded to a delete). They sit above the tree, as today.

### 3. Cost

SHA3 calls are counted by the reference model on real trees of 10³ and 10⁵ random leaves, 32-byte values, 1 000–2 000 sampled keys per row. The 10⁷ column comes from the sorted-key simulation, which matches the real trees' depth at 10³ and 10⁵ within 0.1 level. Cycles are calls × 575 (R3: one `keccak_permute` per call; 575 cycles for a 64-byte node, 634 for a 48-byte leaf). Values are means.

| | `smt-v1` | 10³ leaves | 10⁵ leaves | 10⁷ leaves |
|---|---|---|---|---|
| Nodes on a leaf's path: mean / p99 | 256 | 10.3 / 13 | 16.9 / 19 | 23.6 / 26 |
| Read a present key: calls / cycles | 257 / 147.8 k | 12.3 / 7.1 k | 19.0 / 10.9 k | 25.6 / 14.7 k |
| Read an absent key: calls | 256 | 10.6 | 17.3 | 24.0 |
| Read and update: calls / cycles | 514 / 295.6 k | 24.6 / 14.1 k | 37.9 / 21.8 k | 51.2 / 29.4 k |
| Read absent and insert: calls | 513 | 24.3 | 37.6 | 50.9 |
| Read and delete: calls | 513 | 21.6 | 34.9 | 48.2 |
| Cut against `smt-v1` | — | 21× | 14× | 10× |
| Proof bytes, present / absent | see below | 362 / 409 | 575 / 623 | 788 / 835 |

- `smt-v1` proof bytes are 428, 641 and 854 at the three sizes, plus the value tail. Its bitmap already drops zero siblings, so bytes barely change. The win is guest cycles.
- Shape B costs one more call per walk (13.2, 20.0, 26.6 for a read) and has a longer tail: p99 depth 17, 24 and 30.
- In sp1_gas a call is 1 792 for the hash alone, and 2 855 with the loop R3's harness ran around it. A real verifier's loop is not measured.

**Effect on a batch.** R2 puts a typical input at 0.25 M sp1_gas, a 64-input batch at 16 M and the budget at 25 M per batch. The table adds one walk per observed key and one more per written key, per input, at 1 792 sp1_gas per call.

| 64 inputs, state walks only (total with execution) | `smt-v1` | 10⁵ leaves | 10⁷ leaves |
|---|---|---|---|
| Conformance-typical input: the 2 runtime keys read | 59 M (75 M) | 4.3 M (20.3 M) | 5.9 M (21.9 M) |
| Transfer-like input: 2 runtime keys read, 2 keys read and written | 177 M (193 M) | 13.0 M (29.0 M) | 17.6 M (33.6 M) |
| Inputs that fit 25 M: typical / transfer-like | 21 / 8 | 64 / 55 | 64 / 47 |

- R2 §6 adds "≈ 6 %" for witness verification. That is two depth-256 walks per batch. One conformance-typical input needs two.
- A guest that keeps one partial tree per batch verifies a repeated key once. That removes repeated reads of the same runtime keys, not the write walks.

### 4. Adversarial depth

A path is `SHA3-256(contract_id ‖ local_key)` (§C.5) and a contract chooses `local_key`. It cannot pick a path, but it can try keys until paths share prefixes.

In `smt-v2` a key's path has one node for each distinct length of prefix it shares with another key. A depth of `m` therefore needs `m` other keys in the tree, each sharing a different number of leading bits with it.

| Goal | Stored keys | Work in SHA3 calls |
|---|---|---|
| Any path of depth 48 | 48 | ≈ 2³⁸ |
| Any path of depth 64 | 64 | ≈ 2⁵³ |
| Any path of depth 80 | 80 | ≈ 2⁶⁷ |
| Another contract's key, from depth 18 to 34 | 16 | ≈ 2³⁵ |
| Another contract's key, from depth 18 to 49 | 31 | ≈ 2⁵⁰ |
| Another contract's key, from depth 18 to 64 | 46 | ≈ 2⁶⁵ |

- The first three rows are an estimate from the height of a random Patricia trie, 2^(m − √(2m)). The last three are the sum of 2^(prefix + 1) per ground key.
- At an assumed 10⁹–10¹⁰ calls per second per GPU, 2⁵⁰ is 1–13 GPU-days and 2⁶⁵ is over 100 GPU-years. Paths beyond ≈ 80 nodes are out of reach.
- No walk is ever longer than in `smt-v1`. The worst proof is 256 siblings, 8 293 bytes, the same ceiling as today's ≈ 8.3 KiB.
- Shape B is weaker here. Two ground keys sharing 96 bits sit at depth 97 for 2⁴⁸ work, with no further keys.

**Pricing.** With starting values of 2 000 gas per key and 500 gas per level:

| Charge | Read at depth 17 | Ground path of depth 64 | Result |
|---|---|---|---|
| Flat, sized for 25 levels | 14 500 | 14 500 | the prover does 2.6× the work it is paid for |
| Flat, sized for 80 levels | 42 000 | 42 000 | safe in practice; an honest read pays 4× its cost |
| Per level | 10 500 | 34 000 | price follows cost at every depth |

**The rule.** The witness charge for a key is `WitnessKeyGas + WitnessLevelGas × levels`, charged when the key is first observed in an input. A key in the `StateDiff` pays `WitnessLevelGas × levels` once more for the write walk.

- `levels` for the observation is the number of nodes on the key's walk in the input's pre-state.
- `levels` for the write is the larger of that number before the entry and after it, entries applied in `StateDiff` order.
- `WitnessLevelGas` starts at 500: 2 855 sp1_gas per level at the rule of 6 sp1_gas per gas.
- `WitnessKeyGas` starts at 2 000: the leaf and value hashes, proof decoding and placing the key in the batch's tree. That fixed work is not measured.

At 10⁵ leaves a read costs 10 500 and a read with write 19 000. `smt-v1` under the same rule costs 130 000 and 258 000.

**What the rule leaves open.** A third party can raise the charge on another contract's key: 31 ground keys and ≈ 2⁵⁰ work add 15 500 gas to each walk of it. The lever is bounded and brings no gain, and a flat charge would move the same cost to the prover. It must be disclosed, and `plasma_limit` needs a margin.

**Bundle bound (§14).** A proof stays at most ≈ 8.3 KiB. The levels an input can buy are at most `floor(max_input_gas / WitnessLevelGas)`, 4 000 at the starting value, so a record's siblings total at most 125 KiB against ≈ 1 MiB today. The key count rises from 128 to `floor(max_input_gas / WitnessKeyGas)`. A witness entry carries a value only when it was read (decision 5), so a record's values are bounded by what `storage_read` was paid: a record is at most ≈ 2.1 MiB with the starting values, against ≈ 3.3 MiB before.

### 5. One tree for both layers, or two

L1 does not need compaction for its own work. The reasons to move it are sharing, the guest's L1 reads, and that its format freezes at activation.

**What moving L1 to `smt-v2` gives.**

1. **One core.** `common/trie` stays the shared hashing, root and proof code for both layers, with one vector suite. The Rust crate holds one tree. `znn-typescript-sdk`'s `state` module stays the one TypeScript verifier.
2. **Guest L1 reads.** An `AssetConfig` read (Part D §D.2) falls from 257 calls to 22–29 at 10⁶–10⁸ L1 leaves: 0.46 M sp1_gas to ≈ 0.05 M. A batch with 16 assets (`MaxAssetsPerBatch`) falls from 7.4 M to ≈ 0.8 M of its 25 M budget.
3. **Later consumers.** Every later proof of L1 state inside a zkVM pays the same 10× less. The L1 format cannot change cheaply once it is activated.
4. **Less code in go-zenon.** `NodeTree` and `CompactTree` hold branch nodes with a level and pad them to depth 256 to hash (`padSubtree`, `padSubtreeIdOnDisk`, `padDiskLeaf`, `getRepPath`). In `smt-v2` a node's hash is a function of its stored fields. A changed leaf costs ≈ 25 hashes on commit instead of ≈ 230.

**What it costs.**

1. The consensus-visible tree changes on `feature/merkle-state-root`: `hash.go`, `compute.go`, `proof.go`, `compact.go`, the node format in `nodestore.go` (1 503 lines), `smt-v1-test-vectors.json`, `proof-format.md` and the checklist.
2. `feature/settlement` is rebased onto it, and every fixture that carries an L1 root or proof regenerates.
3. The security review read `smt-v1`. The new hashing and proof code needs its own review pass.
4. L1 keys can be ground too. The effect is one extra level per ground key on a neighbour's path, never more than today's 256, and L1 charges no gas that could be mispriced.

**If L1 stays `smt-v1`**, the two layers split:

| Component | Change |
|---|---|
| zeno-executor `internal/state`, `internal/codec/bundle.go`, gateway | a second Go tree and proof codec, outside `common/trie` |
| zeno-client-ts `gateway/verify.ts` | its own L2 verifier beside the SDK's `state` module |
| `zeno-stf/core` and the guest | the L2 tree, and an `smt-v1` verifier for L1 reads |
| Conformance | two suites; CV-PATH and CV-APPLY move to the L2 suite |
| go-zenon `common/trie` | unchanged; `CompactTree` loses its L2 caller |

zeno-console, zeno-contract-sdk-rs and zeno-devnet hold no tree code in either case.

### 6. Regeneration

1. **SMT suite.** `smt-v2-test-vectors.json`, `smt-v2-proof-format.md` and `smt-v2-implementation-checklist.md` in `artifacts/`, beside the `smt-v1` files that record Phase 1. In go-zenon the `smt-v2` suite replaces the `smt-v1` one. Added cases: a sibling replacing its parent on delete, two deletes under one node, an insert that splits above an unopened subtree, kind 2 proofs, and a ground path of 200 nodes or more.
2. **First generator.** `gen_vectors.py` generates the suite from `csmt_c.py`, and `verify_vectors.py` re-derives it from the JSON alone with no shared code. go-zenon's `common/trie` is the second implementation and must reproduce it (E01-13).
3. **Execution vectors.** `pre_state_root`, `post_state_root`, the `ExecutionResult` blob and the receipt of every vector in `execution-conformance-v1.json` change, and so do the bundle vectors' proofs and `DAHash`. The Go executor regenerates them.
4. **One regeneration.** E01-21 already regenerates the execution vectors. If the tree lands before it, the vectors are cut once with final roots and E02-02 ports against vectors that exist.
5. **L1 fixtures.** `vm/embedded/tests/state_root_test.go`, `settlement_sdk_fixture_test.go` and the SDK fixtures built from them regenerate with the rebase.

## Decisions

Decided 2026-11-17, each as recommended:

1. **One tree.** The L1 momentum state root moves to `smt-v2` together with the L2 tree. The alternative was L2 only, with the split of § 5.
2. **Shape.** `smt-v2` as defined in § 1 (branch only). The alternative was leaf collapse with a kind bit.
3. **Witness charge.** Per proof level as in § 4, under `metering_version = 2`. `metering_version = 1` keeps its flat 16 000 per key. The alternative was a flat charge sized for 80 levels, 42 000 per walk.
4. **Where it lands.** In E01-13 on `feature/merkle-state-root`, before the `feature/settlement` rebase and E01-14. The executor follows in E01-15 and the SDK verifier in E01-17, before the vectors are cut in E01-21.
5. **Witness entries.** A bundle's `WitnessEntry` carries a value only when the runtime read the key itself or a `storage_read` of it paid its value charge; otherwise it carries the value's length and hash (SPEC §14). Built in E01-15 run 0, where the bundle codec changes anyway. The alternative was a per-byte term in the witness charge, left to E03-06.

## Findings for E03-06

1. **`WitnessKeyGas` units.** SPEC §C.4 gives "50 000 if depth 256 stays", which is 300 k cycles ÷ 6. The rule's unit is sp1_gas. Two depth-256 walks are 921 k sp1_gas, ≈ 154 000 gas.
2. **Value hashing is unpriced.** A leaf hash covers the value, so a `storage_len` (400 gas plus the witness charge) of a 16 KiB value makes the guest hash 16 KiB, about 121 permutations. An overwrite and a delete do the same for the old value. This holds in `smt-v1` too.
3. **What the new leaf allows.** With the length and value hash in the leaf, a witness entry needs the value bytes only for `storage_read`, which already charges per 32 bytes, and for the fixed-size leaves the runtime reads itself. Decided (decision 5): `WitnessEntry` carries the length and hash otherwise. E03-06 sets `storage_read`'s per-32-byte price to cover the hash as well as the copy.
4. **R2 §6.** The witness share of a batch is the table of § 3, not ≈ 6 %.

## Consequences

- SPEC §10.1–§10.3 describe `smt-v2` as the one tree, §14 its proof and the record bound, §C.4 the two-term witness charge. `EXECUTOR.md` §12 names the tree.
- The format is `artifacts/smt-v2-proof-format.md`, with its checklist and the 29-vector suite.
- E01-13 builds the tree, the node store and the suite in go-zenon, in three runs. E01-15 run 0 moves the executor's store, bundle and gateway. E01-17 moves the SDK verifier. E01-21 checks the published vectors.
- E02-02 ports `smt-v2` with application from witnesses, gated on the suite. E03-06 measures the two witness terms and `storage_read`'s per-32-byte price.

## Not measured

- The `smt-v2` verifier and stateless applier in the SP1 guest: cycles and sp1_gas per level, per key and per batch. Next measurement run, item 1.
- sp1_gas of a further `keccak_permute` inside one long hash.
- The L1 tree's leaf count, and go-zenon's commit time under either tree.
- Sharing of walks across the inputs of one batch.
- Poseidon2 for the L2 tree (R3 decision 4). With walks at 19–26 calls it is a 2.8× cut on what remains, and it stays a follow-up.
