# smt-v2-proof-format.md — the `smt-v2` tree and its proof format

**Companion to:** `smt-v2-test-vectors.json`, `smt-v2-implementation-checklist.md`, `../phase-2/SPEC.md` §10
**Hash:** SHA3-256 (FIPS-202). Confirm: `SHA3-256("") = a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a`. This is **not** Keccak-256.
**Used by:** the L1 momentum state root and the L2 executor state tree. Both layers hash, route and prove identically; they differ only in how a path is derived (§7).

This document fixes the tree and the proof bytes so that independent implementations (Go, Rust, TypeScript) produce **byte-identical** roots and proofs.

---

## 1. Paths and bits

- A path is exactly 32 bytes.
- Bit `i` of a path, `0 ≤ i ≤ 255`, is `(path[i / 8] >> (7 - (i mod 8))) & 1`. Bit 0 is the most significant bit of `path[0]`.
- Bit `0` routes left, bit `1` routes right.

## 2. Hashes

```
value_hash               = SHA3-256(value)
leaf(path, value)        = SHA3-256(0x00 ‖ path(32) ‖ value_len(u32, big-endian) ‖ value_hash(32))      // 69 bytes hashed
node(level, left, right) = SHA3-256(0x01 ‖ level(u8) ‖ left(32) ‖ right(32))                            // 66 bytes hashed
empty                    = 32 zero bytes
```

- A value of length zero is a present leaf: `value_len = 0`, `value_hash = SHA3-256("")`.
- `level` is the bit a node splits on, `0..255`.
- No hash in the tree is `empty`. A node always has two non-empty children.

## 3. Root

For a set `S` of `(path, value)` leaves with distinct paths:

```
root(S):
    |S| = 0  →  empty
    |S| = 1  →  leaf(path, value)
    else     →  node(D, root(S₀), root(S₁))
               D  = the lowest bit index on which two paths in S differ
               S₀ = the leaves of S whose bit D is 0, S₁ = those whose bit D is 1
```

The root depends on the leaf set alone, never on the order of writes. A leaf that is deleted leaves the tree it would have had if it had never been written.

Within a subtree every path agrees on all bits below the subtree's `level`, so levels strictly increase from the root towards the leaves.

## 4. The walk

The walk for a key starts at the root. At a node of level `L` it takes the left child when the key's bit `L` is 0 and the right child otherwise. It ends at a leaf, or at once when the tree is empty.

- If the walk ends at the key's own leaf, the key is **present**.
- If it ends at another key's leaf, or the tree is empty, the key is **absent**.

The **levels** of a walk are the levels of the nodes it passes, and its **siblings** are the children it did not take, one per level.

## 5. Proof encoding

All integers are big-endian. Fields are concatenated with no padding. A proof does not carry the key or the value; both are inputs to verification.

```
Proof :=
    kind      : u8          // 0 = absent, empty tree
                            // 1 = present
                            // 2 = absent, the walk ends at another key's leaf
    levels    : 32 bytes    // bitmap: bit i (same bit order as a path, §1) is set iff i is a level of the walk
    siblings  : 32 bytes × popcount(levels)
                            // deepest first: the sibling of the highest set level comes first
    // kind 2 only:
    other_path       : 32 bytes   // the path of the leaf the walk ends at
    other_value_len  : u32
    other_value_hash : 32 bytes
```

Length: `33 + 32 × popcount(levels)`, plus 68 for kind 2. The longest kind 1 proof has 256 levels, 8 225 bytes. A kind 2 walk through all 256 levels would end at a leaf whose path equals the key, which §6 step 4 rejects, so the longest valid proof is kind 2 with 255 levels, 8 261 bytes. `SPEC.md` §14 bounds a proof at 8 293 bytes, the length of a kind 2 encoding with 256 levels, which stays a safe bound.

**Decoding rules (normative).** A decoder **MUST** reject a proof when any of these holds:

1. It is shorter than 33 bytes, or `kind` is not 0, 1 or 2.
2. Its length is not exactly `33 + 32 × popcount(levels)` (+ 68 for kind 2). This covers a missing sibling and a trailing byte.
3. Any sibling is 32 zero bytes.
4. `kind = 0` and any bit of `levels` is set.

For a given tree and key exactly one byte string is a valid proof.

## 6. Verification

Input: a 32-byte `root`, a 32-byte `key`, a claim — **present with** `value`, or **absent** — and the proof bytes. Output: accept or reject.

```
1.  Decode per §5. Reject on any violation.
2.  kind 0:  accept iff the claim is absent and root = empty.
3.  kind 1:  reject unless the claim is present.
             cur := leaf(key, value)
4.  kind 2:  reject unless the claim is absent.
             reject if other_path = key.
             reject if bit(other_path, i) ≠ bit(key, i) for any set level i.
             cur := SHA3-256(0x00 ‖ other_path ‖ other_value_len ‖ other_value_hash)
5.  For each set level i, from the highest to the lowest, with s the next sibling:
             if bit(key, i) = 0:  cur := node(i, cur, s)
             else:                cur := node(i, s, cur)
6.  Accept iff cur = root.
```

- Step 4's bit comparison is what makes an absence proof sound. Without it, the proof of a present key's neighbour would pass as an absence proof for the key (`SMT-022`).
- The level inside `node` binds each sibling to its position. The same hashes under another `levels` bitmap do not reproduce the root.
- For any root, a key has one walk, so a presence proof and an absence proof cannot both verify for one key.

## 7. Paths on each layer

- **L1 momentum state root.** The path is `SHA3-256(db key)`. An empty value is folded to a delete before it reaches the tree, so L1 holds no zero-length leaf. Only the L1 adapter and the L1 verifiers hash a key.
- **L2 executor state.** The path is the derived state key of `../phase-2/SPEC.md` §C.5, used directly and never hashed again. A zero-length value is a present leaf, distinct from an absent key; a delete is the `EMPTY` sentinel of §21.2.

## 8. Writes computed from a proof

A verifier that holds a verified proof for `key` computes the root after one write without the tree:

- **Update of a present key:** recompute step 5 from `leaf(key, new_value)`.
- **Insert, tree empty:** the new root is `leaf(key, new_value)`.
- **Insert, kind 2:** let `D` be the lowest bit on which `key` and `other_path` differ. Hash the other leaf up through every set level greater than `D`, with their siblings, giving `sub`. Form `node(D, leaf(key, new_value), sub)`, ordered by the key's bit `D`. Continue step 5 through the set levels less than `D`.
- **Delete of a present key:** start from the first sibling (the one of the highest set level) in place of the node it belonged to, and continue step 5 through the remaining levels. With no level, the new root is `empty`.
- **Delete of an absent key:** the root is unchanged.

Applying several writes of one input from their proofs needs a partial tree built from all of them; `CV-STATELESS-1` to `-3` pin the result. No write needs to know whether a sibling is a leaf or a node.

## 9. Vectors

Every proof in `smt-v2-test-vectors.json` carries its `serialized` bytes and its vector's `expected_root`. `SMT-022` lists byte strings that **MUST** be rejected, each with the stage at which it fails. The JSON is the byte-level oracle and this document the procedure that produces it.
