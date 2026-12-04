# R4 — Can an embedded contract verify the SNARK?

**Status** Both Go profiles verified the published v6.0.0 and v6.1.0 fixtures with initialized pairing data. The checkpoint guest execution and Go 1.24.1 overlay are qualified within the recorded fixtures. Full statement binding and native Settlement remain open.

**Spec** [Phase 2 §4.4 and §5](../../phase-2/SPEC.md#44-cross-language-boundaries)

## Findings

The pinned node module declares Go 1.23. SP1 v6.10.0 pins `gnark v0.14.0` through a replacement, `github.com/p4u/gnark v0.0.0-20251217225531-cd7874155e26`, with `gnark-crypto v0.19.3-0.20251115174214-022ec58e8c19`. Upstream gnark v0.14.0 declares `gnark-crypto v0.19.0`. Both gnark choices and the SP1 Go module declare Go 1.24.0. Test a toolchain upgrade separately from the verifier selection. [SP1 module](https://raw.githubusercontent.com/succinctlabs/sp1/v6.10.0/crates/recursion/gnark-ffi/go/go.mod), [upstream module](https://raw.githubusercontent.com/Consensys/gnark/v0.14.0/go.mod), [fork module](https://raw.githubusercontent.com/p4u/gnark/cd7874155e26/go.mod)

| Go configuration | Purpose | Evidence |
| --- | --- | --- |
| SP1's pinned fork and crypto dependency | Reference for SP1's native BN254 PLONK path | Verified the published v6.1.0 fixture with initialized KZG pairing data. |
| Upstream gnark v0.14.0 and upstream crypto dependency | Evaluate an upstream-only dependency | Verified the same v6.1.0 fixture and its five public field words. |
| Upstream gnark with SP1's crypto dependency | Diagnose compatibility if the other configurations diverge | Available for follow-up if a fixture exposes a discrepancy. |

SP1's Go CLI helper calls native `Proof.ReadFrom` before `plonk.Verify`. The SDK on-chain format carries a four-byte wrap-key prefix and three 32-byte words for exit code, `vk_root` and nonce, followed by the encoded proof. That envelope requires explicit translation to the pinned native codec if chosen for Settlement. The wrapper prefix aids dispatch, and the full registry key determines verification. Prefer a single format in the consensus API. [SP1 Go helper](https://raw.githubusercontent.com/succinctlabs/sp1/v6.10.0/crates/recursion/gnark-ffi/go/sp1/verify.go), [SP1 SDK PLONK verifier](https://raw.githubusercontent.com/succinctlabs/sp1/v6.10.0/crates/verifier/src/plonk/mod.rs)

The two reviewed BN254 `ReadFrom` implementations read the same proof fields in the same order. The Solidity encoding omits the linearization evaluation that the native verifier expects. The fixture adapter reconstructs it from the pinned verification key, statement and transcript, then calls the regular gnark verifier. [Upstream native codec](https://raw.githubusercontent.com/Consensys/gnark/v0.14.0/backend/plonk/bn254/marshal.go), [Solidity proof encoding](https://github.com/Consensys/gnark/blob/v0.14.0/backend/plonk/bn254/solidity.go#L1225)

The five field inputs are `stfProgramVKey`, the committed public-values digest, success exit code, registered `vk_root` and the proof nonce. Build the public values from the canonical claim and authenticated L1 state. Pin the digest rule, including any field conversion, to the selected wrap profile. Resolve the complete key and expected success code from policy and enforce exact lengths and canonical encodings. Validate shape and activation before expensive verification and update Settlement state atomically after success. Avoid bringing the CLI's filesystem, CGO entry points or panic behavior into consensus.

## Published proof measurement

SP1 SDK v6.10.0 uses the v6.1.0 wrapping circuit. The v6.1.0 test used the SASH project's published TinyLlama PLONK fixture with Succinct's 34,368-byte release verification key. The key SHA-256 `5a093a2fcb46394f5cadfe55c44d4d572fad9cec7aeb38026b0278322ef07fac` matches the wrapper's full verifier hash. The fixture carries the matching four-byte selector and `vk_root`. The test reconstructs the five field inputs using the wrapper's masked SHA-256 rule for the 32 public-value bytes and verifies the proof in both Go configurations. [TinyLlama fixture](https://github.com/AbdelStark/verifiable-inference-ethereum/blob/79e53c451c8db1acbd82dd22bab19cdd3a36a8d7/contracts/fixtures/tinyllama.plonk.json), [v6.1.0 release key](https://github.com/succinctlabs/sp1/blob/d454975ac7c1126097e36eceda9bce2cb9899da4/crates/verifier/vk-artifacts/plonk_vk.bin), [v6.1.0 wrapper](https://github.com/succinctlabs/sp1-contracts/blob/d3629729c3216eb51bd4859d027a8eb729399fa4/contracts/src/v6.1.0/SP1VerifierPlonk.sol)

Both published fixtures measured 964 wrapped bytes, an 864-byte Solidity proof body and a 584-byte compressed native proof. For each fixture, the Go configurations produced matching native SHA-256 digests and recovered the original Solidity body byte for byte. The corrected adapter verified the v6.1.0 native round trip. The v6.1.0 native proof digest is `ac9dcdbb31f49b1c25720339961ea0ff70548cd3bb9753a482f95a87e4ae0849`. The v6.0.0 native proof digest is `e3b1bef0ec6fe897df93f22a83c2a9e0e8b16723f1b4f13dab375bafb69ac916`. [Succinct's v6.0.0 fixture](https://github.com/succinctlabs/sp1-contracts/blob/d3629729c3216eb51bd4859d027a8eb729399fa4/contracts/test/SP1VerifierPlonkV6.t.sol), [v6.0.0 release key](https://github.com/succinctlabs/sp1/blob/f87f8d6ff005d542db22e241928319f5e96a4609/crates/verifier/vk-artifacts/plonk_vk.bin)

### Verification with initialized pairing data

Go derives the fixed-G2 pairing data from the authenticated release key
during initialization. The regression checks both G2 precomputations.
It failed before the change and passed afterward in both Go profiles.
The corrected adapter verified the unmodified release proof.
[SP1 release key loader](https://github.com/succinctlabs/sp1/blob/d454975ac7c1126097e36eceda9bce2cb9899da4/crates/verifier/src/plonk/converter.rs#L62-L106) ·
[gnark KZG verification](https://github.com/Consensys/gnark-crypto/blob/v0.19.0/ecc/bn254/kzg/kzg.go#L446-L458) ·
[Regression and benchmark results](https://github.com/edgepillar/zeno-phase2-experiments/blob/b9c289092fed469af637c671e77738be2c168cac/research/proving/sp1-plonk/kzg-pairing-key-results.json)

| Go configuration | Verify, median | Allocations/op |
| --- | ---: | ---: |
| Upstream gnark v0.14.0 | 1.534 ms | 913 |
| SP1 dependency profile | 1.512 ms | 913 |

Each median uses five samples on Darwin arm64 with Go 1.25.14, CGO
disabled and one Go CPU. It covers envelope preparation, public-value
hashing, decoding and verification. The benchmark initializes the key
before timing. Earlier adapter measurements belong to the predecessor
and are unsuitable for verifier pricing. The Linux comparison below also
uses the initialized key loader.

### Paired v6.0.0 and v6.1.0 verification

The Go 1.24.1 comparison used Succinct's published v6.0.0 contract fixture
and the published v6.1.0 TinyLlama proof. Both keys passed the same loader
and fixed-G2 initialization. Each fixture verified through its own
authorized statement words in both dependency profiles. The corrected
v6.0.0 control recovered the original Solidity proof body from the
584-byte native proof and verified it again. The companion's registered
entry point continues to authorize the v6.1.0 profile.

| Runner | Dependency profile | v6.0.0 median (ms) | v6.1.0 median (ms) |
| --- | --- | ---: | ---: |
| Linux amd64 | Upstream gnark | 1.178 | 1.186 |
| Linux amd64 | SP1 dependency profile | 1.243 | 1.209 |
| Linux arm64 | Upstream gnark | 2.234 | 2.249 |
| Linux arm64 | SP1 dependency profile | 2.237 | 2.235 |

Each of the four jobs passed two fixture tests and one subtest. The medians
use five samples per proof with one Go CPU and CGO disabled. The keys were
loaded before timing. These measurements cover the two published fixtures.
The current-source xgo results appear below. Native Settlement qualification remains open.
[Source pins and samples](https://github.com/edgepillar/zeno-phase2-experiments/blob/ee42d900207d3b403297c02e7b45a8bc892dabee/research/proving/sp1-plonk/release-versions-results.json)

### Cost of a registered verifier call

Each Go 1.24.1 job verified both published releases and measured the SP1
v6.1.0 wrapper with the same 964-byte proof, 32-byte public values and
34,401-byte registry entry. The cached-key run uses an initialized
verifier. The fresh-key run also decodes the release key and prepares the
pairing table. Both use in-memory inputs. The table shows medians of five
200 ms samples at one Go CPU per mode.

| Linux runner | Go profile | Wrapper only (ms) | Cached key (ms, bytes/op, allocs/op) | Fresh key (ms, bytes/op, allocs/op) |
| --- | --- | ---: | ---: | ---: |
| amd64 | `go.mod` | 1.999 | 2.008, 153,857, 909 | 2.918, 238,828, 951 |
| amd64 | `sp1.mod` | 1.522 | 1.538, 153,854, 909 | 2.236, 238,695, 947 |
| arm64 | `go.mod` | 2.001 | 2.017, 153,857, 909 | 2.769, 238,825, 951 |
| arm64 | `sp1.mod` | 2.219 | 2.236, 153,858, 909 | 3.005, 238,701, 947 |

Compare the modes within each job. These timings cover the published
fixture's Go verifier call. Settlement storage reads, Zeno claim
reconstruction, native batch acceptance and consensus plasma pricing
require separate measurement. [Source and sample fingerprints](https://github.com/edgepillar/zeno-phase2-experiments/blob/d6d91106668866035fb12ce822ab8d5bc78965df/research/proving/sp1-plonk/registered-verifier-cost-results.json)

## Verifier profile parity

The pinned Solidity wrapper, the explicit Rust SHA-256 path, TypeScript
and both Go profiles agree on the five canonical field words for the
v6.1.0 fixture. Succinct's Rust v6.10.0 verified via its wrapper and
low-level entry points with the same release key. Register the 253-bit
masked SHA-256 and success-code profile explicitly. A Blake3 lane
requires a separately authorized profile.
[Profile conformance](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/wrapper-profile-conformance.json) ·
[Official Rust verification](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/official-rust-plonk-positive-results.json) ·
[Go release input parity](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/go-release-input-words-results.json)

The fixture passed the producer's Solidity verification and settlement
receipt checks at the pinned source. Go binds the release fixture to
its full registered key and checks canonical field and point encodings.
Preparation controls cover changes to the program key, public-values
digest and recursion root. The node must still verify the complete
Zeno claim against authenticated L1 state and atomically apply the
accepted transition.
[Input qualification](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/go-input-validation-results.json)

### SP1 v6.8.1 compatibility

The embedded v6.8.1 PLONK verification key matches all 34,368 bytes of
the v6.1.0 key. The v6.8.1 Rust wrapper accepted the unmodified published
TinyLlama proof. Calling its low-level verifier with the five pinned
SHA-256 public-input words also succeeded. The unmodified v6.8.1 verifier
guest independently accepted those same proof inputs in the SP1 core
executor and returned exit zero at 5,412,286 clock units.
The guest result measures one execution of the generic inner proof
verifier. A source-bound Zeno proof and an outer recursive proof remain
open. [Key, guest and statement digests](https://github.com/edgepillar/zeno-phase2-experiments/blob/5a34c22525a109319ef94b8f2ebec5978bf9d4f3/research/proving/sp1-plonk/v681-wrapper-replay/results.json)


## Node release compatibility

The pinned node uses Go 1.23. Both gnark profiles require Go 1.24 or
later. The xgo v0.36.0 and Go 1.24.1 overlay built all ten release
targets across Darwin, Linux and Windows. Five native jobs loaded the
paired libznn artifact, checked three existing C symbols and verified
the published v6.1.0 fixture through the registered verifier. Pin the
launcher checksum, image digest and effective Go version when
qualifying the node release workflow.
[Build and native load receipts](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/current-xgo-results.json)

Six Linux amd64 jobs exercised the ordinary and pre-release Go test
commands. Ordinary jobs also completed the node build. The candidate
used the adapter and dependent files from the xgo overlay.

| Module | Toolchain | Ordinary test events | Pre-release test events |
| --- | --- | --- | --- |
| Pinned node | go1.23.12 | 2,807 passed, 4 skipped | 2,807 passed, 4 skipped |
| Pinned node | go1.24.1 | 2,807 passed, 4 skipped | 2,807 passed, 4 skipped |
| Upstream gnark overlay | go1.24.1 | 2,807 passed, 4 skipped | 2,807 passed, 4 skipped |

[Node prerequisite receipts](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/current-node-prerequisites-results.json)

Qualify the actual node toolchain and full statement with consensus
decoding limits before integration. Both the 15 KiB commitment cap
and the 16 KiB ABI cap apply. Measure accepted proof size and verifier
cost separately for L1 plasma pricing.
[R1 submission sizing](R1-zkvm-selection.md#submission-sizing) ·
[R8 key selection](R8-verifying-key-versioning.md)

## Zeno checkpoint guest

The public handoff pins 29 guest source files, the Cargo lock, build
driver and witness generator. Two independent Linux arm64 builds
reproduced the released 8,517,544-byte ELF byte for byte. The pinned
node, client and SDK replayed the three synthetic seeds. Both Linux
hosts derived the same program key and bound the regenerated
3,144-byte witness and 636-byte public claim for input range [3, 4).
The witness, claim and masked digest matched the release archive.
[Public source handoff](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/checkpoint-tail-public-source-handoff.json) ·
[Witness binding results](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/checkpoint-tail-fresh-binding-results.json)

Linux amd64 and arm64 executed the released guest at 10,020,683
clock units and matched all committed claim bytes. The arm64
qualification also reproduced that result with a source-built ELF
and freshly bound inputs in the same job. The table records one
execution of the release guest per host.

| Linux runner | Guest execution elapsed time | Peak resident memory |
| --- | ---: | ---: |
| amd64 | 0.171 s | 109,636 KiB |
| arm64 | 0.293 s | 88,348 KiB |

[Release guest execution](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/checkpoint-tail-fresh-guest-execution-results.json) ·
[Source-built guest execution](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/checkpoint-tail-source-built-guest-execution-results.json)

The older archived 8,516,112-byte ELF also committed the expected
claim with its own archived program key and masked digest. Its
byte-identical rebuild remains open. Keep its setup, source and
execution evidence tied to its separate digest.
[Archived guest execution](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/archived-checkpoint-tail-execution-results.json)

## Proving and release gates

The split producer builds as a Linux arm64 native-gnark example and
passed a read-only input check. Core/Compress produces a candidate
handoff. The wrap host must verify its digest, proof, program key and
public inputs before Shrink/Wrap and PLONK. Budget at least 16 GB RAM
for the separate compression stage and 16 effective CPU cores for
local proving. The PLONK stage requires at least 64 GiB RAM. Plan
96–128 GiB for the wrap host. Apply the lowest effective physical,
cgroup or process memory limit. These are admission requirements.
[Producer input qualification](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/managed-hosted-prover-results.json) ·
[Runner memory bounds](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/darwin-runner-memory-results.json)

Native Zeno Core/Compress, PLONK wrapping, complete Settlement
statement binding, native acceptance and outer recursion remain open.
Retain separate proof and library compatibility receipts for the
selected node release. Use the canonical claim and authenticated
registry policy to price and accept a production proof.
