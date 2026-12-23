# smt-v2 implementation conformance checklist

An `smt-v2` implementation is conformant iff every item below holds and every vector in `smt-v2-test-vectors.json` reproduces byte for byte. Targets: Go (`common/trie`), Rust (`zeno-stf/core`), TypeScript (`znn-typescript-sdk` `state`). The format is `smt-v2-proof-format.md`.

## Hashing
- [ ] SHA3-256 (FIPS-202), confirmed by `SHA3-256("") = a7ffc6f8…8434a`. Not Keccak-256.
- [ ] Leaf hash is `SHA3-256(0x00 ‖ path ‖ value_len:u32 ‖ SHA3-256(value))`.
- [ ] Node hash is `SHA3-256(0x01 ‖ level:u8 ‖ left ‖ right)`.
- [ ] The empty tree's root is 32 zero bytes. No node is hashed with an empty child.

## Tree
- [ ] Bit `i` of a path is `(path[i/8] >> (7 - i%8)) & 1`; bit `0` routes left.
- [ ] A node exists exactly where two non-empty subtrees split, and its level is the first bit on which the paths below it differ.
- [ ] The root equals the recursive definition (`smt-v2-proof-format.md` §3) for every leaf set, whatever the order of writes.
- [ ] A one-leaf tree's root is the leaf hash.
- [ ] Stored or in-memory node records hold the level and the two child hashes; nothing is padded to a fixed depth.

## Keys and values
- [ ] Paths are exactly 32 bytes; anything else is rejected before a tree operation.
- [ ] A zero-length value is a present leaf with `value_len = 0`; its root differs from the root without the key (`SMT-010`).
- [ ] The L2 path API never hashes a path. Only the L1 adapter and the L1 verifiers hash a key (`CV-PATH-1`).

## Writes
- [ ] Updating to the identical value leaves the root unchanged; updating to a new value changes it.
- [ ] Deleting a present key gives the root of the tree without it: the sibling takes the node's place unchanged, leaf or subtree (`SMT-007`, `SMT-015`, `SMT-016`).
- [ ] Deleting an absent key is a no-op.
- [ ] An insert adds exactly one node, wherever it lands: beside a leaf, above a node, between two nodes (`SMT-004`, `SMT-018`, `SMT-019`).
- [ ] A `StateDiff` is applied in ascending key order; incremental application equals full recomputation at every step (`SMT-013`, `SMT-014`, `CV-APPLY-1`, `CV-APPLY-2`).

## Proofs
- [ ] Encoding is `kind ‖ levels ‖ siblings (deepest first)`, plus the other leaf for kind 2, exactly as `smt-v2-proof-format.md` §5.
- [ ] The decoder rejects: a short proof, `kind > 2`, a wrong length, a zero sibling, kind 0 with a level set.
- [ ] Verification follows §6, including the comparison of the key and the other leaf at every set level.
- [ ] A presence proof is rejected for an absence claim and the reverse.
- [ ] Every entry of `SMT-022` is rejected at the stage it names.
- [ ] A path of 256 nodes proves and verifies (`SMT-021`).

## Application from proofs (implementations that hold no tree)
- [ ] A single write from a verified proof gives the stored tree's root (`smt-v2-proof-format.md` §8).
- [ ] A whole input applied from its witnesses gives `expected_post_state_root` (`CV-STATELESS-1` to `-3`).
- [ ] No step needs a sibling's kind, and no step reads a subtree that no witness opened.

## Vector conformance
- [ ] Every `expected_root`, `root_before`, `expected_leaf_hashes` entry and `expected_nodes` entry matches.
- [ ] Every `serialized` proof is reproduced byte for byte and verifies against its vector's root.
- [ ] `verify_vectors.py` (in `zeno-proving-bench/smt-model/`) passes on the published file.
