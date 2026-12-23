# R4 — Can an embedded contract verify the SNARK?

**Status:** Closed 2026-11-08. A real SP1 6.10.0 Groth16 proof (circuit v6.1.0, guest `CV-OOG-1`) verifies under upstream gnark v0.14.0 and v0.16.4: `groth16.Verify` 1.26 ms single-threaded median (1.21–1.89 ms), 0.78 ms at `GOMAXPROCS=8`; proof 324 B raw / 164 B compressed; verifying key 492 B compressed / 972 B raw; `NbPublicWitness = 5`; a wrong digest is rejected; the program `vkey_hash` in the proof equals the input. Fixture: `zeno-proving-bench/results/20261108T121401Z/fixture/groth16/` (proof in three encodings, public values, `groth16_vk.bin` sha256 `4388a21c…ee696` identical to SP1's shipped key, `fixture.json` with the five public inputs, `artefacts.txt` with artefact hashes). The PLONK findings below (2026-11-05) stand for the backup `verifierId`; one real PLONK proof is still to be verified on a 64 GB tier when that tier is provisioned.
**Spec:** `../../phase-2/SPEC.md` Part D §D.4 (verifier), §5.5 (registry), §13 (`SubmitBatch`), §19.3 (verifier plasma price)
**Answers:** whether `SubmitBatch` can verify an SP1 PLONK proof in `vm/embedded` deterministically and within budget; the proof-size input to R9; the Go toolchain question for go-zenon
**Depends on:** R1 (decided: SP1, PLONK wrap). Independent of R2: the PLONK wrapping circuit is the same for every SP1 guest at a given version, so a proof of a trivial guest exercises the verifier Settlement will run.

## Problem restatement

Zenon L1 runs no user-deployed code, so the verifier is Go compiled into `znnd` and invoked by `SubmitBatch` through the built-in verifier table (`SPEC.md` §5.5). It must be pure and deterministic across every node, bounded in time, priced in plasma, and its proof plus public inputs must fit beside the commitment inside one account-block (`MaxOnChainCommitmentSize` 15 KiB; about 13.5 KiB free after a worst-case commitment, R1 current-state item 2). R4 establishes whether SP1's PLONK proof meets these with gnark in Go, and at what cost.

## What Settlement fixes today (verified in R1)

1. `decodeBatchCommitment` requires `proofData` length 0 (`go-zenon/vm/embedded/implementation/settlement.go:1444-1447`); `SubmitBatch` is priced `EmbeddedSimple` = 52 500 plasma.
2. No pairing or SNARK library in `go-zenon/go.mod`; Go 1.23 (`go.mod:3`).
3. SP1 PLONK: ~868 B proof, five BN254 public inputs, Aztec Ignition setup; SP1's Go verifier lives in its `gnark-ffi/go` module and needs Go 1.24 and a forked gnark (R1, vendor-reported; to verify here).

## Method

1. **Verifier surface.** Read SP1's Go verifier: wire layout of the proof bytes, the public-input digest, the verifying key format, and which gnark it requires. Diff the gnark fork against upstream.
2. **Build.** Compile the verifier standalone with Go 1.24 and with Go 1.23; record what fails.
3. **Measure.** Time `plonk.Verify` on a real SP1 PLONK proof (fixtures from the SP1 repo or generated with the SP1 CLI) on a known core count, single-threaded and default.
4. **Fit.** Size proof + public outputs (`SPEC.md` Part D §D.3) against the 13.5 KiB budget; draft the public-input digest mapping from `PublicOutputs` to the five scalars.
5. **Price.** Convert the measured verify time to plasma at go-zenon's reference calibration; propose the `VALIDITY` verifier's fixed plasma cost and maximum proof size.
6. **Toolchain.** Decide what enters go-zenon: upstream gnark, the fork, or a vendored verifier; and whether go-zenon moves to Go 1.24.

## Pass criteria

- Verify is deterministic (no randomness, no concurrency in the result, same output on repeated runs and across machines).
- Wall time per Verify ≤ 50 ms single-threaded on a 4-core machine, or a stated reason why a higher bound is acceptable for one `SubmitBatch` per domain per batch.
- Proof + public outputs ≤ 13.5 KiB with margin for R9's additions.
- A dependency path into go-zenon that does not require a fork in the consensus path, or a documented reason to accept one.

## Findings

Study date 2026-11-05. Sources: SP1 `main` @ `749b0c63` (v6.10.0, circuit version v6.1.0); `github.com/p4u/gnark` @ `cd7874155e26`; `consensys/gnark` v0.13.0, v0.14.0, v0.16.4. Machine: 2-core Xeon 2.1 GHz, Go 1.24.7. Tags: verified (file:line), measured, vendor-reported, inferred.

### 1. The verifier is plain gnark PLONK over BN254
SP1's Go verifier (`crates/recursion/gnark-ffi/go/sp1/verify.go:15-82`) decodes the proof with `plonk.Proof.ReadFrom`, loads `plonk_vk.bin`, builds a five-element public witness and calls `plonk.Verify`. Nothing SP1-specific happens in Go beyond assembling the inputs (verified). The `sp1` package itself cannot be linked into a pure-Go binary — its `koalabear` witness hints call Rust via cgo (`koalabear.go:482,516`; `src/koalabear.rs`) — but a verifier needs none of it: calling gnark directly is sufficient (verified, inferred).

### 2. The gnark fork is irrelevant to verification
`p4u/gnark@cd7874155e26` is upstream master of 2025-12-10 plus three commits that touch only the Groth16 GPU prover (`backend/accelerated/icicle/groth16/*`). `backend/plonk/bn254/{verify,marshal,setup}.go` are byte-identical to v0.14.0 (verified by `git diff`). Unmodified upstream gnark **v0.14.0 and v0.13.0** both load SP1's shipped `plonk_vk.bin` and verify SP1-shaped proofs generated with the fork (measured). R1 "Thread left unpulled" 2 and 8 are closed: no fork is needed in go-zenon.

### 3. Public inputs: five BN254 scalars
In order (`sp1/sp1.go:28-37`, verified): `vkey_hash` (the guest program's verifying key digest, 8 KoalaBear words packed into Fr), `committed_values_digest` = `SHA-256(public_values)` with the top three bits of byte 0 cleared (`primitives/src/io.rs:86`), `exit_code` (must be 0), `vk_root` (SP1's recursion-key Merkle root, pinned per SP1 version: `0x002f850e…` for v6.1.0, `verifier/src/lib.rs:21-28`), `proof_nonce`. The shipped key confirms `NbPublicVariables = 5`, one BSB22 commitment (measured).

### 4. Two proof encodings; Settlement must use gnark's native one
- **gnark native** (`Proof.WriteTo`, compressed points): 584 B for the SP1 shape (measured on fixtures). Contains `BatchedProof.ClaimedValues[0]`, the linearised-polynomial opening that `plonk.Verify` checks (`verify.go:214`).
- **Solidity layout** (`SP1ProofWithPublicValues::bytes()`): 964 B = 4-byte VK-hash prefix ‖ `exit_code` ‖ `vk_root` ‖ `proof_nonce` ‖ `MarshalSolidity(proof)`. It **omits** `ClaimedValues[0]` because the EVM verifier recomputes it (`solidity.go:1396`). Feeding it to gnark requires re-deriving the Fiat–Shamir challenges first — duplicating the verifier (inferred).
Both encodings are fields of the SDK's proof object (`raw_proof`, `encoded_proof`), so the executor can emit the native one at no cost (verified struct).

### 5. The wrapping verifying key is 34 KiB
`crates/verifier/vk-artifacts/plonk_vk.bin` is 34 368 bytes (`Size = 2^25`, dominated by precomputed `Kzg.Lines`), the same key for every SP1 program at a circuit version (verified, measured). This exceeds `MaxVerifyingKeySize` (15 KiB) and cannot pass through `RegisterVerifyingKey` as one account-block.

### 6. Cost
`plonk.Verify` on the SP1 shape: **1.4–1.9 ms** per call on the 2-core machine, single-threaded (`GOMAXPROCS=1`) 1.45–1.86 ms; gnark's own `BenchmarkVerifier/bn254` on v0.14.0: 1.48 / 1.78 / 1.63 ms/op (measured). PLONK verification is independent of circuit size apart from the public-input and BSB22 terms (one `MultiExp`, one `kzg.BatchVerifyMultiPoints`, SHA-256 transcript), so the 2^25 SP1 circuit verifies in the same range (inferred). No vendor figure was found. A wrong public input is rejected (`algebraic relation does not hold`, measured).

### 7. Toolchain
| Module | `go` directive |
|---|---|
| SP1 `sp1-recursion-gnark`, `p4u/gnark`, `gnark-crypto v0.19.3-…` | 1.24.0 |
| upstream gnark v0.14.0 | 1.24.0 |
| upstream gnark **v0.13.0** (+ gnark-crypto v0.18.0) | **1.23.0** — the newest release that fits go-zenon's Go 1.23; verified against SP1's key and fixtures (built with the 1.24.7 toolchain, not re-run under 1.23) |
| upstream gnark v0.15.0 / v0.16.4 | 1.25.7 / 1.26.8 |

### 8. Not measured: a real SP1 proof
SP1 ships the PLONK verifying key but no PLONK proof fixture; its tests prove at test time. The fixtures used here were produced with SP1's own fixture generator (`gnark-ffi/tests/fixtures/main.go`, five public inputs, one BSB22 commitment), so they exercise the same verifier path and key shape but not the production circuit. A real proof needs `cargo prove` / `sp1_sdk … .plonk()`, which downloads the 2^25 circuit artefacts from SP1's S3 bucket and runs `ghcr.io/succinctlabs/sp1-gnark:v6.1.0` in Docker. This is the one remaining step and it runs on the R2 machine.

## Mapping to the spec's open items

- **Part D §D.4 — verifier.** A built-in `VALIDITY` verifier = gnark PLONK BN254 `Verify` over SP1's wrapping key. `proofData` = `proof_nonce : bytes32 ‖ gnark-native proof bytes` (≈ 620 B). Settlement rebuilds the five public inputs: `vkey_hash` from the registry entry, `committed_values_digest = SHA-256(PublicOutputs) & mask`, `exit_code = 0`, `vk_root` from the verifier, `proof_nonce` from `proofData`. SHA-256 only; the Blake3 variant is not accepted.
- **§5.5 — registry.** The 34 KiB wrapping key cannot be a registry entry. Proposal: the wrapping key and `vk_root` are part of the built-in verifier (one verifier id per SP1 circuit version, embedded in `znnd`, changed by spork like any verifier); a registry entry holds the **program** `vkey_hash` (32 bytes) only. `MaxVerifyingKeySize` then bounds a 32-byte value and can shrink. A zkVM upgrade is a new verifier id; a runtime upgrade is a new program key. This replaces R1 Unknown 5's "one entry per zkVM version" with a cleaner split.
- **§19.3 — price.** At ≈ 2 ms per Verify on a 2-core machine, verification is roughly 40× an `EmbeddedSimple` method's work by wall clock if that method is taken at ~50 µs; the exact plasma figure waits on go-zenon's nanoseconds-per-plasma calibration (the same one E2-29 produces). Proposal: a fixed `VerifierPlasma` constant per verifier id, set from that calibration, charged on every `SubmitBatch`. `MaxProofSize = 1 KiB` for this verifier.
- **R9 — size budget.** Proof ≈ 620 B against ≈ 13.5 KiB free: ample room for `feeTotal` and `depositCredits` in the public outputs.
- **Toolchain decision for go-zenon (decided 2026-11-05).** go-zenon moves to the newest Go the dependency set compiles under (1.26 at the time of writing) as a release of its own before the verifier lands. `gnark` and `gnark-crypto` are consensus-critical and are pinned by exact version, changed only in spork-gated releases. The gnark version is the newest one verified against SP1's key: v0.14.0 today; v0.16.4 (versioned key format with a legacy read path) is checked in the real-proof step and pinned if it passes. No fork.
- **Key placement (decided 2026-11-05).** Do not raise `MaxVerifyingKeySize`: the 16 KiB account-block makes a 34 KiB key unregistrable in one call, and the key is fixed by the SP1 circuit version, so it can only ever change together with a `znnd` release. Embed the wrapping key and `vk_root` in the built-in verifier, one `verifierId` per circuit version; the registry holds the 32-byte program `vkey_hash`; `MaxVerifyingKeySize` shrinks to bound that.

## Pass criteria — result
| Criterion | Result |
|---|---|
| Deterministic | Pass (pure field arithmetic and pairings; repeated runs identical; wrong input rejected) |
| ≤ 50 ms single-threaded on 4 cores | Pass with margin: ≈ 2 ms single-threaded on 2 cores |
| Proof + public outputs ≤ 13.5 KiB | Pass: ≈ 620 B proof |
| No fork in the consensus path | Pass: upstream gnark verifies SP1 proofs; the fork is GPU-prover only |

## Groth16 result (2026-11-08) and decisions

- **Verifier:** gnark `groth16.Verify`, upstream, pinned at the newest version verified (v0.16.4 passes; v0.14.0 passes). `proofData := proof_nonce : bytes32 ‖ proof : Bytes` with `proof` in gnark's compressed encoding (164 B); `MaxProofSize = 1 KiB` stands and covers the PLONK backup (584 B).
- **Key placement stands as decided 2026-11-05:** the 492 B wrapping key would fit a registry entry, but it changes only with the circuit version, which is already a spork-gated `verifierId`; embedding it with `vk_root` and the ceremony transcript hash (§5.5) keeps one object per circuit version. The registry keeps the 32-byte program `vkey_hash`. `MaxVerifyingKeySize` shrinks to bound that.
- **Ceremony provenance gap:** SP1's `CIRCUITS.md` names `succinctlabs/semaphore-gnark-11` @ `6d6ebc36` as the ceremony repository for the v6.0.0 circuits; the v6.1.0 artefact tarball carries no ceremony record. Which ceremony produced the shipped v6.1.0 `groth16_vk.bin` is E04-07 question 1; for mainnet the key comes from the pillar ceremony (E05-05) regardless.
- **Plasma:** `VerifierPlasma` is set from ≈ 1.3 ms single-threaded against go-zenon's nanoseconds-per-plasma calibration (§19.3), as proposed above.

Open for the backup only: verify one real PLONK proof on a 64 GB tier.
