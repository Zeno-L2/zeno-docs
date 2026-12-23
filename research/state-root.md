# Momentum state root

**Status:** Research and design notes — informative. Implemented in go-zenon behind `StateRootSpork`.

**Normative source:** [phase-2/SPEC.md](../phase-2/SPEC.md) §10 and [smt-v2-proof-format.md](../artifacts/smt-v2-proof-format.md) (the `smt-v2` tree and its proof); [phase-1/SPEC.md](../phase-1/SPEC.md) §4.6 (the executor's L1 read path); the go-zenon code in `common/trie`, `chain/state_tree.go`, `verifier/momentum.go` and `light/`.

The momentum state root is a 32-byte hash of every account's token balances and every embedded contract's storage, written into every version-3 momentum header and signed by the producing pillar. It lets anyone prove that a balance or storage key holds a value, or holds nothing, at a given height, with no trust in the node that answers once the client trusts the header (§7). The executor and every Zeno client read Settlement storage through it.

## 1. What it is and the problem it solves

Ask a node for an address balance or a Settlement batch record, and it returns a value. Without a state root you cannot check that value except by replaying the whole chain. The header commits to each momentum's write-set through `ChangesHash`, but a diff cannot prove one current fact.

The state root fixes this. Every node keeps those balances and that storage in one hash tree, and the hash at the top is a fingerprint of all of it: change any value and the root changes. From momentum version 3 the producing pillar writes that root into the header it signs. Two parties who agree on a root agree on every value in the tree, and a node can hand out a small proof for any such key that verifies against the header alone. A key outside those two categories is never in the tree, so its absence proof says nothing about it.

The root is history-independent: replay from genesis and a build from a synced database give the same root.

## 2. What a proof proves and how a client checks one

A proof says "key `K` has value `V` at height `H`", or "key `K` is absent at height `H`". It carries one sibling hash for each node on `K`'s walk from the root, a 33-byte header and, for an absence proof that ends at another key's leaf, that leaf's 68 bytes: about `33 + 32 × log₂ n` bytes in a tree of `n` leaves, under 1 KB at a million leaves, so it fits inside an account-block.

A client checks a proof in three steps.

1. Fetch the root with `ledger.getStateRoot(height)` and the proof with `ledger.getProof(height, key)`, which returns `{value, proof, root}`.
2. Compare `root` with the `StateRoot` field of a momentum header at that height that the client trusts (§7).
3. Hash `value` into a leaf, fold it up through the siblings at the levels the proof names, each placed by the key's path bit at its level, and confirm the result equals that root. `trie.VerifyProof` and `trie.VerifyAbsence` do this with no database and no node trust.

An absence proof ends at the empty tree, or at another key's leaf whose path agrees with `K`'s at every level of the walk. `cmd/prove-balance` shows the flow; the wire layout is fixed in [smt-v2-proof-format.md](../artifacts/smt-v2-proof-format.md).

## 3. How it is built and wired into consensus

**The tree.** `common/trie` is `smt-v2`, a binary sparse Merkle tree over 32-byte paths with SHA3-256 throughout and only branch nodes: a node splits on the lowest bit at which two of its leaves' paths differ, so a walk passes about `log₂ n` nodes, not 256. A leaf sits at `path = sha3(dbkey)` and hashes as `sha3(0x00 ‖ path ‖ value_len ‖ sha3(value))`; a node hashes as `sha3(0x01 ‖ level ‖ left ‖ right)`, `level` the bit it splits on; the empty tree's root is 32 zero bytes, and no node has an empty child. `trie.NodeTree` stores nodes content-addressed and shared across versions, with a root per height, so a reorg can undo a version and historical heights stay readable.

**What it commits to.** The tree folds two categories of the write-set that `ChangesHash` commits to and nothing else: the token balances of every account and the storage of the embedded contracts. `foldKeep` in `common/trie/momentum_fold.go` fixes that rule for every build path.

**The header field.** `StateRoot` is a 32-byte momentum field in `chain/nom/momentum.go`, folded into `Momentum.ComputeHash()` from momentum version 3 (`StateRootMomentumVersion`). It follows the version-2 bytes, so version-2 momentums hash and serialize unchanged.

**Producer and verifier.** The producer in `pillar/worker_momentum.go` stamps version 3 and sets `StateRoot`. The verifier in `verifier/momentum.go` requires a zero root before activation; after it, it recomputes the root with `ComputeStateRoot(previous, changes)` and rejects a mismatch with `ErrMStateRootInvalid`.

**Node integration.** In `chain/state_tree.go`, `Init` catches the tree up to the chain frontier, `UpdateStateTree` folds one momentum per insert, and `TruncateStateTreeTo` undoes versions on a reorg. A default node prunes versions older than the rollback window plus about two days; `StateTreeArchive: true` keeps every version. Pruning never changes a root.

**The spork.** `StateRootSpork` gates the feature through the standard create, activate and enforce flow. Every node maintains the tree from genesis; the root enters headers, and the verifier enforces it, only once the spork is active. `OffchainExecutionSpork` must not activate first, because the executor reads Settlement storage only from version-3 momenta.

## 4. The shared core with Zeno's executor

One SMT algorithm serves both layers. The frozen core in `common/trie` is `LeafHash`, `InternalHash`, `RootOfLeaves`, `ProveByPath`, `VerifyProofByPath` and `VerifyAbsenceByPath`; the incremental `CompactTree` matches `RootOfLeaves` and `ProveByPath` byte for byte. Two adapters sit on top. The L1 adapter (`NodeTree`) hashes database keys into paths and folds an empty value to a deletion. The L2 executor adapter uses `sha3(cid ‖ local_key)` as the path, deletes only on the explicit `EMPTY` sentinel, and keeps a zero-length value as a present-empty leaf distinct from absence.

The executor must not reuse the L1 adapter. `NodeTree` pre-hashes its key, so an L2 path would be hashed twice, and its empty-to-delete fold would erase the present-empty leaves L2 requires. The executor therefore calls only the path-native API, never `NodeTree` or `VerifyProof`. One vector suite, `smt-v2-test-vectors.json`, governs both; the [artifacts registry](../artifacts/README.md) records its source of record, its copies and the implementation checklist.

## 5. Why Zeno needs it

Settlement keeps its batches, domains and custody counters in go-zenon storage. With the state root, a client proves any of those entries against a momentum header. Against a header it has proven final from a trusted checkpoint (§7) it trusts neither the gateway nor the node; against a header its node serves, with only the header's hash recomputed, it trusts that node for which chain is canonical. The gateway's own checks read `postStateRoot`, `receiptRoot` and `DAHash` this way.

The executor's L1 read path depends on it. For each confirmed momentum it reads each domain's received-input count and `(domainId, ordinal)` entries through `ledger.getProof`, verifies them with `VerifyProofByPath` against the header's `StateRoot`, and treats a mismatch as a consistency fault. Its recovery anchor, the last finalized batch's `postStateRoot`, comes the same way. See [EXECUTOR.md](../phase-1/EXECUTOR.md).

## 6. Build at activation

A node's first start on a binary that carries the state tree builds the tree to the chain frontier inside `chain.Init`, synchronously, and is offline meanwhile. It is the chosen design because it has no concurrency: `Init` runs before any insert or reorg driver, so nothing can race it. Rolling pillar upgrades keep the network producing while individual nodes rebuild.

Build time on a mainnet copy is the release-gating measurement. If it shows unacceptable downtime, two alternatives are ready. An offline pre-build command builds the tree against a database snapshot while the old binary keeps running, so the upgraded node catches up only a small delta; this is the preferred pivot. A concurrent background build keeps the node responsive, but must hold the chain-wide insert lock around every batch it folds, or it folds a half-rolled-back momentum.

The SMT keeps SHA3-256 on both layers ([phase-2/SPEC.md](../phase-2/SPEC.md) §10.2), as Phase 2 research item R3 decided ([R3-smt-hash.md](proving/R3-smt-hash.md)). The hash sits behind one interface, so a migration would touch one component.

## 7. How a client trusts a momentum header

A header's hash covers its `StateRoot`, so a proof is as good as the header it is checked against. A node can serve a self-consistent invented header, and recomputing the header's hash does not catch it.

From version 3 a momentum header also carries `NextScheduleHash`, the hash of the next election tick's producer schedule: SHA3-256 of the tick as a big-endian `u64` and the producing addresses in slot order, with no weights. A client that trusts one checkpoint momentum hash trusts the next tick's schedule. It checks each header of that tick against the schedule (hash, producer signature, and the producer the schedule names for the header's slot), counts signatures under the rule below, and moves forward one tick at a time. go-zenon's `light` package and the TypeScript SDK's `LightClient` implement it.

**The finality rule.** For each election tick `T`, `d` is the number of distinct addresses in `T`'s committed schedule and `q = ⌊2d/3⌋ + 1`. A momentum `N` of tick `T` is directly final when `N` and its descendants within tick `T` carry signatures from at least `q` distinct producers of that schedule; `N`'s own producer counts. `N` is final when it, or any descendant, is directly final. Signatures from a later tick never count toward an earlier tick's quorum.

**Limits.** The rule's safety rests on the producers:

1. **The in-tick safety bound.** Two conflicting momenta of one tick can both be directly final only if at least `2q − d` producers signed both branches within that tick: 12 at `d = 30`.
2. **The cross-tick bound.** Across a tick boundary the bound is `2q − |S_T ∪ S_{T+1}|`, over the producer sets of ticks `T` and `T + 1`. It falls as the union grows past `d` and reaches 0 when the union holds `2q` or more distinct producers, 42 at `d = 30`. From that point, a partition across a tick boundary can make two conflicting momenta of one tick final with no double-signer.
3. **Fork choice does not enforce the rule.**
4. **Double-signing is free.** Signing two momenta costs a producer nothing.
5. **Producers count equally.** The quorum counts distinct addresses, with no weight.
