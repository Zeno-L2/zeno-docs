# SP1 v6.1.0 PLONK verifier experiment

This Go package verifies the 964-byte SP1 v6.1.0 BN254 PLONK wrapper used by SDK v6.10.0. It checks the pinned verification key and wrapper fields, reconstructs the linearization evaluation for gnark's native proof codec, and calls gnark's verifier. The caller supplies the authorized program key and the masked SHA-256 digest of independently reconstructed public values. [SP1 wrapper](https://github.com/succinctlabs/sp1-contracts/blob/d3629729c3216eb51bd4859d027a8eb729399fa4/contracts/src/v6.1.0/SP1VerifierPlonk.sol), [gnark verifier](https://github.com/Consensys/gnark/blob/v0.14.0/backend/plonk/bn254/verify.go)

The recorded tests cover a published TinyLlama proof and its release key. A Zeno Settlement integration requires its own statement, authorization and resource qualification. [R4 research question](../R4-onchain-snark-verify.md), [Phase 2 proving draft](https://github.com/Zeno-L2/zeno-docs/pull/1)

## Run the fixture

The test checks the complete fixture and key digests before verification.

| Input | Bytes | SHA-256 | Source |
| --- | ---: | --- | --- |
| TinyLlama fixture JSON | 2,128 | `e27f39ff21309ab408ab7a094c40d0ec0d286baa60c279d16302d1c9e1cb3d16` | [Published fixture](https://github.com/AbdelStark/verifiable-inference-ethereum/blob/79e53c451c8db1acbd82dd22bab19cdd3a36a8d7/contracts/fixtures/tinyllama.plonk.json) |
| PLONK verification key | 34,368 | `5a093a2fcb46394f5cadfe55c44d4d572fad9cec7aeb38026b0278322ef07fac` | [SP1 release key](https://github.com/succinctlabs/sp1/blob/d454975ac7c1126097e36eceda9bce2cb9899da4/crates/verifier/vk-artifacts/plonk_vk.bin) |

Set `FIXTURE_JSON` and `VERIFYING_KEY` to the original files. Run these commands from this module. The matrix used Go 1.25.14.

```sh
export SP1_PLONK_FIXTURE="$FIXTURE_JSON"
export SP1_PLONK_KEY="$VERIFYING_KEY"
CGO_ENABLED=0 GOWORK=off go test -mod=readonly -count=1 -v .
CGO_ENABLED=0 GOWORK=off go test -mod=readonly -modfile=sp1.mod -count=1 -v .
```

The default build uses gnark v0.14.0 and gnark-crypto v0.19.0. The `sp1.mod` build uses SP1's pinned gnark fork and crypto versions. Both verify the wrapped proof and its native encoding. The 584-byte compressed native proof has SHA-256 `ac9dcdbb31f49b1c25720339961ea0ff70548cd3bb9753a482f95a87e4ae0849`. [SP1 dependency pins](https://github.com/succinctlabs/sp1/blob/d83ed91f96701209613720708f36ffce0e98ed33/crates/recursion/gnark-ffi/go/go.mod)

## Recorded results

| Target | Both Go configurations |
| --- | --- |
| Darwin arm64 | Verification passed on the host |
| Darwin amd64 | Verification passed with Apple x86-64 translation |
| Linux arm64 | Verification passed in an ARM64 container |
| Linux amd64 | Verification passed in QEMU 7.2.18 user mode |
| Windows amd64 | Build passed. Runtime pending. |

The Darwin arm64 benchmark measures public-value hashing, envelope checks, proof-body conversion and verification with a preloaded key. Each configuration ran five samples on one Go CPU with a 200 ms target. [Samples, source pins and enclosing run outcomes](results.json)

| Configuration | Median ns/op | Median B/op | Allocations/op |
| --- | ---: | ---: | ---: |
| Upstream gnark | 1,147,853 | 153,974 | 911 |
| SP1-pinned fork | 1,147,413 | 153,973 | 911 |

```sh
CGO_ENABLED=0 GOWORK=off go test -mod=readonly -run='^$' \
  -bench='^BenchmarkVerifyWrappedProof$' -benchmem -benchtime=200ms -count=5 -cpu=1 .
CGO_ENABLED=0 GOWORK=off go test -mod=readonly -modfile=sp1.mod -run='^$' \
  -bench='^BenchmarkVerifyWrappedProof$' -benchmem -benchtime=200ms -count=5 -cpu=1 .
```
