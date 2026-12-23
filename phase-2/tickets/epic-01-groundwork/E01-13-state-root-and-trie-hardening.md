# Ticket E01-13 — State root: the `smt-v2` tree, and trie hardening

**Status:** Draft · **Repos:** go-zenon
**Branch:** `feature/merkle-state-root`, not `feature/settlement`. When this ticket is merged, `feature/settlement` is rebased onto `feature/merkle-state-root` before E01-14 starts.
**Size:** XL · **Run shape:** split: 3 runs (tree core / node store and L1 adapter / chain coupling and the remaining rows)
**Depends on:** —
**Spec:** `../../SPEC.md` §10.1–§10.3; `../../../artifacts/smt-v2-proof-format.md`, `../../../artifacts/smt-v2-implementation-checklist.md`, `../../../artifacts/smt-v2-test-vectors.json`; `../../../research/proving/R12-l2-smt-compaction.md`; `../../../phase-1/security-reivew/` (the review record; kept out of the repository history)

Moves `common/trie` to the `smt-v2` tree and closes the security review's findings on the L1 state root and `common/trie`. `smt-v2` is one format for the L1 momentum state root and the L2 executor tree: only branch nodes exist, a node hash binds the bit it splits on, and a leaf hashes its path, its value's length and its value's hash.

The tree change comes first. Every fix after it is made on the new code.

## Rules for all three runs
- Nothing keeps `smt-v1`: no second format, no migration, no flag. The state root has not been activated anywhere.
- The exported names and signatures stay, so zeno-executor compiles unchanged: `RootOfLeaves`, `ProveByPath`, `VerifyProofByPath`, `VerifyAbsenceByPath`, `NewCompactTree` and `CompactTree`'s `Insert`, `Delete`, `Root`, `ProveByPath`; on L1, `VerifyProof`, `VerifyAbsence` and `NodeTree`'s methods.
- `smt-v2-test-vectors.json` is copied from `zeno-docs/artifacts/` byte for byte into `common/trie/testdata/` and is never edited here. If the Go code and a vector disagree, the run stops and reports the vector id; the disagreement goes to the spec owner.
- The L1 adapter's rules do not change: a db key is hashed to its path, and an empty value is folded to a delete.

## Scope

### Run 1 — tree core
1. **Hashes** (`hash.go`). `LeafHash(path, value) = SHA3-256(0x00 ‖ path ‖ len(value):u32 ‖ SHA3-256(value))`. The node hash takes the level: `SHA3-256(0x01 ‖ level:u8 ‖ left ‖ right)`. The both-empty short-circuit and the fixed depth go. Closes ZR-SR-H07.
2. **Root** (`compute.go`). The recursive definition of `smt-v2-proof-format.md` §3.
3. **Proofs** (`proof.go`). The encoding, the decoding rules and the verification procedure of `smt-v2-proof-format.md` §5 and §6. The `smt-v1` codec is removed. Closes ZR-GZ-23 and ZR-SPEC-80.
4. **`CompactTree`** (`compact.go`). A node's hash is computed from its level and its two child hashes. `padSubtree` and every other fold to depth 256 go. `Insert` copies the caller's value (ZR-GZ-27).
5. **Conformance** (`conformance_test.go`). Every vector runs: roots, `root_before`, leaf hashes, `expected_nodes`, every `serialized` proof reproduced and verified, every `SMT-022` entry rejected at its stage, `CV-PATH-1`, `CV-PATH-2`, `CV-APPLY-1`, `CV-APPLY-2`. For `CV-STATELESS-*` the run checks the witnesses against the pre-state root and the post-state root against the new leaf set; Go holds no applier that works from proofs.
6. **Differential test.** The incremental tree against the recursive definition over at least 10 000 leaf sets, random and with long shared prefixes, inserts and deletes mixed.
7. `smt-v1-test-vectors.json` and the tests that pin depth-256 behaviour are removed.

### Run 2 — node store and L1 adapter
8. **Records** (`nodestore.go`). An internal record holds its level and its two child hashes; a child's hash is its record id, so the separate child-hash and child-id fields merge. A leaf record holds the path and the raw value. The format-version byte moves to a new value, and `NewNodeTree` refuses any other.
9. **Commit, root, proof, truncate, prune.** All work on the new records with no padding: `padSubtreeIdOnDisk`, `padDiskLeaf` and the representative-path loads made for hashing go. An insert writes one internal record wherever it lands (ZR-GZ-25). A commit hashes only the nodes on the changed paths (ZR-GZ-21).
10. **Records are not trusted** (ZR-AUD-GZ-07, ZR-GZ-22). A record whose level is above 255 or not greater than its parent's, whose child is the zero hash, or whose child id is itself or an ancestor is an error. A referenced record missing from the database is an error, never an empty subtree. `RootOfLeaves` and `ProveByPath` return an error for slices of different lengths. None of these panics or loops.
11. **Callers.** `rpc/api/ledger.go` (`getProof`, `getStateRoot`) and `cmd/prove-balance` serve and check `smt-v2` proofs.
12. The run reports hashes per changed leaf on commit before and after the change.

### Run 3 — chain coupling and the remaining rows
13. **Cache and tree stay in step** (ZR-GZ-26, ZR-SR-H03). When the state tree rejects a momentum after the chain cache has taken it, the cache is rolled back to the previous momentum, or the tree is updated first. A stale own-momentum candidate is checked against its parent before it reaches the cache. A failed prune after a fold does not leave the tree one height ahead.
14. **Fresh sync** (ZR-GZ-20). A node syncing from genesis builds the tree in bulk until it reaches the frontier and only then folds per momentum.
15. The remaining rows below.

## Findings (12)
Each row is checked against the code as it stands after the run named. A finding that still holds is fixed, with a test that fails without the fix. A finding that no longer holds, or is accepted, is closed with its reason. Either way the run writes the row's final status to the review's disposition register. Full entries and reproductions are in the review record, by ID.

| ID | Severity | Finding | Where |
|---|---|---|---|
| ZR-GZ-21 | Low | Unchanged siblings are re-hashed through a spine walk although the parent stores the child hash. | run 2, item 9 |
| ZR-GZ-22 | Low | A referenced node missing from leveldb is treated as an empty subtree in commit, root and proof paths. | run 2, item 10 |
| ZR-GZ-23 | Low | `decodeProof` accepts a set bitmap bit with an explicit zero sibling, a non-canonical encoding the format forbids. | run 1, item 3 |
| ZR-GZ-24 | Low | Versions are addressed by height only; the catch-up rollback branch relabels the tree frontier without a hash check; RPC proof and root are two non-atomic reads. | run 3 |
| ZR-GZ-25 | Low | A chain-divergence insert rebuilds the whole existing subtree instead of adding one branch node. | run 2, item 9 |
| ZR-GZ-27 | Low | `CompactTree.Insert` aliases the caller's value slice; the L1 adapter copies. | run 1, item 4 |
| ZR-SPEC-80 | Low | §3 says one encoding exists and a bitmap bit is set iff the sibling is non-zero; §4's reject list omits a stored zero sibling, and both reference decoders accept it. Malleability only. | run 1, item 3 |
| ZR-AUD-GZ-07 | Info | The persisted tree trusts its own records: an internal-node record with a level ≥ 256 makes `Root` and `Prove` panic, a record whose child id points to itself makes `Root` loop forever, and `RootOfLeaves`/`ProveByPath` panic on slices of different lengths. | run 2, item 10 |
| ZR-GZ-28 | Info | Trie and state-root test-coverage gaps (decoder negatives, corrupt DB, `ComputeStateRoot` below the frontier after rollback). | runs 1 to 3 |
| ZR-SR-H05 | Info | For v1 momenta `NextFusionPrice`/`NextWorkPrice`, and for v1/v2 momenta `StateRoot`, are RLP-`optional` wire fields outside the hash and the signature, so a relaying peer can add them and make branch nodes reject an otherwise valid momentum. | run 3 |
| ZR-SR-H07 | Info | The hash has no domain separation between leaves and internal nodes (with a 32-byte value both are SHA3 of 64 bytes), and the node store keys both kinds by that hash. | run 1, item 1 |
| ZR-SR-H08 | Info | Listed in the review record under this ID. | run 3 |

## Acceptance
- Run 1: `conformance_test.go` passes on the vector file, whose SHA3-256 equals the copy in `zeno-docs/artifacts/`. The differential test passes. No code path folds a hash to depth 256.
- Run 2: over a test chain, the stored tree's root at every height equals `RootOfLeaves` over that height's leaf set, and every served proof verifies. A database carrying the old format byte is refused. An insert writes one internal record. Each malformed record of item 10 returns an error.
- Run 3: each of items 13 and 14 has a test that fails without the fix; item 13's tests inject the tree failure and assert the cache height afterwards.
- A sync from genesis on the devnet reaches the frontier with the bulk build, and the resulting root equals the folded one at the same height.
- Every row of the table has a final status in the disposition register.
