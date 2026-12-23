# R3 — Keep SHA3-256 for the SMT?

**Status:** Decided 2026-11-08 — **SHA3-256 stays** for the L1 state root and for every single-item hash (input chain, receipts, outbox, key derivation, code hashes). The L2 executor SMT keeps SHA3-256 for now; its tree shape is opened as a design item (compaction), and the hash of the L2 tree alone may be revisited with it (R2 design item 4).
**Spec:** `../../phase-2/SPEC.md` §10.2 (Q-3), §10.1, Part D §D.6
**Data:** `zeno-proving-bench/FINDINGS.md` §R3, bundle `20261108T121401Z` (SP1 6.10.0, patched `sha3` 0.10.8 / `tiny-keccak` 2.0.2 / `sha2` 0.10.9, `blake3` 1.8.7)

## Findings

Cycles per hash call in the SP1 guest, baseline subtracted, R² = 1.000 over N = 16–1024:

| Hash | node (64 B) cycles | node sp1_gas | depth-256 proof cycles | precompile |
|---|---|---|---|---|
| SHA3-256, SP1 patch (RustCrypto `sha3`) | 575 | 1 792 | 147 812 | 1 `keccak_permute` |
| SHA3-256, software | 6 795 | 6 576 | 1 746 352 | — |
| SHA3-256 via `tiny-keccak::Sha3`, SP1 patch | 844 | 2 018 | 216 945 | 1 `keccak_permute` |
| Keccak-256, SP1 patch | 845 | 2 019 | 217 202 | 1 `keccak_permute` |
| SHA-256, SP1 patch | 1 359 | 2 192 | 349 300 | 4 syscalls |
| Blake3, portable | 1 767 | 1 718 | 454 156 | — |
| Poseidon2 byte hash (KoalaBear) | 394 | 406 | 101 295 | 4 `poseidon2` |
| Poseidon2 2-to-1 compression (KoalaBear) | 205 | 236 | 52 911 | 1 `poseidon2` |

- SP1's patches accelerate SHA3-256 (FIPS-202) as well as Keccak-256: one permutation syscall per hash. The RustCrypto `sha3` path is the cheapest SHA3 (575 cycles).
- The three SHA3-256 implementations agree on every digest, so the Go SMT vectors are reproduced.
- Poseidon2 compression is 2.8× cheaper in cycles and 7.6× in sp1_gas than patched SHA3-256, but only over SP1's KoalaBear field: it ties the commitment to one zkVM's field (the RISC Zero fallback uses BabyBear), and has no Go or TypeScript library in the codebase. Poseidon2 over BN254 would be portable but has no SP1 precompile. Blake3 is slower than patched SHA3.

## Decision and reasons
1. **L1 state root (go-zenon `common/trie`) stays SHA3-256.** The guest reads a handful of L1 leaves per batch (§12.1); a consensus-wide hash change buys nothing there.
2. **Single-item hashes stay SHA3-256.** One hash per item; the guest cost is negligible and go-zenon, the executor and the SDKs keep one hash.
3. **L2 executor SMT: SHA3-256 for now.** Per witnessed key the guest does one proof walk and, for a written key, one root recomputation: ≈ 300 k cycles at depth 256, ≈ 7 k gas-equivalent against `WitnessKeyGas = 16 000`, so the Phase 1 price already covers it. A 1 000-key batch is 0.3 G cycles against ≈ 16 M sp1_gas for a typical 64-input batch (R2) — material but not the wall.
4. **The lever is depth, not hash.** A compacted SMT proves a key in ≈ log₂ n + a few hashes (25–40 for realistic domains), a 6–10× cut for any hash; Poseidon2 alone is 2.8×. The L2 tree is Zeno's own and nothing is activated, so compaction is cheap now and is opened as R2 design item 4. If compaction is adopted and the proving budget still needs it, Poseidon2-KoalaBear for the L2 tree only is the follow-up, accepting the zkVM coupling.

## Consequences
- Q-3 closes; SPEC §10.2 records the decision.
- `smt-v1-test-vectors.json` and the checklist stand until the compaction decision; if the tree shape changes, every SMT implementation (Go, Rust, TypeScript) and the state roots inside the execution vectors regenerate once, before `zeno-stf/core` (E02-02).
- E03-05 (hash share per batch) is closed by this measurement.
- R12 (2026-11-17) decides the shape: `smt-v2` on both layers. Its §3 replaces the cost figures of decisions 3 and 4 above, and the L1 tree changes shape with the L2 tree; the hash decisions stand.
