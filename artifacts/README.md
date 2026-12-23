# Artifacts — conformance material and copy registry

This folder holds the runtime-agnostic companion documents and conformance artifacts of `../phase-1/SPEC.md`; WASM-specific ones live in `../wasm-vm/`. This README is the registry for both folders. Several files are copies: their source of record lives in a code repository, and zeno-docs carries the copy that readers and other implementations use. Each table below says where each file comes from, which repositories hold a copy, and how each copy is pinned. CI (`.github/workflows/check.yml`) parses every committed `.json` file and checks each zeno-docs copy against `artifacts/SHA256SUMS`; the cross-repository checks in steps 5 and 6 run by hand. Each entry's Source commit row names the source-of-record commit its copies were last compared with by steps 5 and 6 or, for a recorded fixture, the commit it was recorded at.

Run every command below from the folder that holds the `zeno-executor`, `zeno-client-ts`, `zeno-console`, `zeno-contract-sdk-rs` and `zeno-docs` checkouts. `go-zenon` and `znn-typescript-sdk` are in `../zenon-network/`, a sibling of that folder.

## Documents

| File | Folder | What it is | Status | Used by |
|---|---|---|---|---|
| `proof-format.md` | `artifacts/` | Canonical SMT proof format V1 (SPEC §13.4, §13.7) | Normative | Every SMT proof producer and verifier: go-zenon `common/trie`, zeno-executor, the gateway, `znn-typescript-sdk` and `zeno-client-ts` |
| `smt-implementation-checklist.md` | `artifacts/` | Checklist a new SMT implementation must meet, with `smt-v1-test-vectors.json` | Normative with the vectors | New SMT implementations in Go, Rust or TypeScript |
| `smt-v2-proof-format.md` | `artifacts/` | The `smt-v2` tree and its proof format (`../phase-2/SPEC.md` §10), for the L1 state root and the L2 executor tree | Normative for Phase 2 | Every SMT proof producer and verifier: go-zenon `common/trie`, zeno-executor, the gateway, `zeno-stf/core`, `znn-typescript-sdk` |
| `smt-v2-implementation-checklist.md` | `artifacts/` | Checklist an `smt-v2` implementation must meet, with `smt-v2-test-vectors.json` | Normative with the vectors | `smt-v2` implementations in Go, Rust or TypeScript |
| `wasm-gas-table-v1.md` | `wasm-vm/` | Prose companion of `wasm-gas-table-v1.json` | Normative | Readers of the gas table |
| `execution-conformance-v1-README.md` | `wasm-vm/` | Provenance, regeneration and coverage table of the execution suite (SPEC §31) | Normative | Copy of zeno-executor `plugins/wasm/testdata/execution-conformance-v1-README.md` |

## Conformance artifacts

### `wasm-vm/execution-conformance-v1.json`

Per-input execution vectors for the WASM domain: frame, receipt, gas, state diff, events, outbox (SPEC §31).

| | |
|---|---|
| Source of record | zeno-executor `plugins/wasm/testdata/execution-conformance-v1.json` |
| Regenerate | `go test ./plugins/wasm -run TestGenerateVectors -update`, then update `vectorFileDigest` in `plugins/wasm/vectors_test.go` with the digest `TestVectorFileDigest` reports |
| Read by | zeno-executor `plugins/wasm/vectors_test.go`, `plugins/wasm/rederive_test.go`, `plugins/wasm/determinism_test.go`, `plugins/wasm/undeployed_target_mutation_test.go`, `internal/batch/wasm_test.go`, `internal/gateway/views_test.go`, `worker/simulate_equality_test.go`. zeno-client-ts `test/conformance.spec.ts`, `test/gateway/results.spec.ts`, `test/gateway/verify.spec.ts` |
| Copies | `wasm-vm/`, with its README. zeno-client-ts `test/fixtures/`, pinned by `EXECUTION_SOURCE_SHA256` in `test/conformance.spec.ts` |
| Source commit | zeno-executor f229340. Every copy above equals it byte for byte |
| Check | zeno-executor `TestGenerateVectors` fails when a fresh generation differs from the file, and `TestVectorFileDigest` fails when its SHA-256 differs from `vectorFileDigest`. Each copy's pin above, and step 5 below |
| Changed by | Any change to execution rules, the gas table, the frame or the receipt |

### `artifacts/serialization-conformance-v1.json`

Byte-level vectors for the canonical encodings: commitments and asset flow, public outputs, inputs, input records and the input chain, Merkle proofs, assets, outbox, execution results, bundles, contract metadata, runtime configs and deployer calls (SPEC §19, §20, §24, §27).

| | |
|---|---|
| Source of record | zeno-executor `internal/codec/testdata/serialization-conformance-v1.json` |
| Regenerate | `go test ./internal/codec -run TestGenerateSerializationVectors -update` |
| Read by | zeno-executor `internal/codec/vectors_test.go`, `internal/codec/fuzz_test.go`, `internal/codec/drift_test.go`, `internal/codec/vectorsgen_test.go`, `internal/ledger/decode_test.go`. go-zenon `vm/embedded/implementation/settlement_conformance_test.go`. znn-typescript-sdk `test/settlement/serialization-conformance.spec.ts`. zeno-client-ts `test/conformance.spec.ts`, `test/decode.spec.ts`, `test/gateway/verify.spec.ts` |
| Copies | `artifacts/`. go-zenon `vm/embedded/definition/testdata/`, held equal by zeno-executor `TestArtifactDrift` in `internal/codec/drift_test.go`. znn-typescript-sdk `test/fixtures/`, pinned by `SOURCE_SHA256` in `test/settlement/serialization-conformance.spec.ts`. zeno-client-ts `test/fixtures/`, pinned by `SOURCE_SHA256` in `test/conformance.spec.ts` |
| Source commit | zeno-executor f229340. Every copy above equals it byte for byte |
| Check | zeno-executor `TestGenerateSerializationVectors` fails when its derived fields differ from the file. `TestArtifactDrift` reads go-zenon's copy from the checkout `go.mod`'s replace names, which `scripts/check-go-zenon.sh` holds at the pinned commit, so a changed suite fails zeno-executor's tests until go-zenon commits the new copy and `go.mod` pins that commit. Each copy's pin above, and step 5 below |
| Not used by | `zeno-contract` |
| Changed by | Any change to a canonical encoding |

### `artifacts/smt-v2-test-vectors.json`

The `smt-v2` suite of Phase 2: roots, nodes, presence and absence proofs, proofs that must be rejected, incremental application, and inputs applied from their witnesses alone (`../phase-2/SPEC.md` §10.3, §23).

| | |
|---|---|
| Source of record | go-zenon `common/trie/testdata/smt-v2-test-vectors.json` |
| Generated by | `zeno-proving-bench/smt-model/gen_vectors.py` from the reference model `csmt_c.py`; `verify_vectors.py` re-derives every value from the JSON alone |
| Read by | go-zenon `common/trie/conformance_test.go`; zeno-executor `internal/state/conformance_test.go`, which reads go-zenon's file from the pinned module through `go list -m` and keeps no copy; `znn-typescript-sdk` `test/state/smt.spec.ts`; `zeno-stf/core` |
| Copies | `artifacts/`. `znn-typescript-sdk` `test/fixtures/`, pinned by `SOURCE_SHA256` in `test/state/smt.spec.ts` |
| Source commit | go-zenon 1622f433. Every copy above equals it byte for byte |
| Check | `verify_vectors.py` re-derives every value from the file. Each copy's pin above, and step 5 below |
| Changed by | Any change to SMT hashing, layout or proofs |

### `artifacts/smt-v1-test-vectors.json`

The SMT suite: roots, inclusion and absence proofs, incremental application (SPEC §13.7).

| | |
|---|---|
| Source of record | None. go-zenon implements `smt-v2` only; this file is the Phase 1 record |
| Copies | `artifacts/` only |
| Changed by | Nothing; it stays as the Phase 1 record |

### `artifacts/light-client-vectors.json`

The light-client suite: parameters, producer schedules, momentum headers and cases, each with the result go-zenon's `light` package returns.

| | |
|---|---|
| Source of record | go-zenon `light/testdata/light-client-vectors.json` |
| Regenerate | In go-zenon: `LIGHT_VECTORS_OUT=$PWD/light/testdata/light-client-vectors.json go test -count=1 ./light -run TestGenerateLightClientVectors` |
| Read by | go-zenon `light/vectors_test.go`. znn-typescript-sdk `test/state/light.spec.ts` and `test/state/light-client.spec.ts` |
| Copies | `artifacts/`. znn-typescript-sdk `test/fixtures/`, pinned by `SOURCE_SHA256` in `test/state/light.spec.ts` |
| Source commit | go-zenon 1622f433. Every copy above equals it byte for byte |
| Check | go-zenon `TestLightClientVectorsMatchGenerator` fails when a fresh generation differs from the file. Each copy's pin above, and step 5 below |
| Changed by | Any change to momentum header hashing, the producer schedule, finality or the light verifier's errors |

### `wasm-vm/wasm-gas-table-v1.json`

The opcode gas table, `metering_version = 1` (SPEC §10).

| | |
|---|---|
| Source of record | zeno-executor `plugins/wasm/internal/module/wasm-gas-table-v1.json`, embedded and read by the metering code |
| Read by | zeno-executor `plugins/wasm/internal/module/gastable.go` and `gastable_test.go`, and `plugins/wasm/gasmeter_test.go`, which reads zeno-executor's testdata copy |
| Copies | zeno-executor `plugins/wasm/internal/module/testdata/wasm-gas-table-v1.json`, held equal by `TestArtifactDrift`. `wasm-vm/`, with `wasm-gas-table-v1.md` |
| Source commit | zeno-executor f229340. Every copy above equals it byte for byte |
| Check | `TestArtifactDrift` in `plugins/wasm/internal/module/gastable_test.go` holds zeno-executor's two files equal. Step 5 below compares the zeno-docs copy |
| Changed by | Any price or metering rule change. A change also regenerates `execution-conformance-v1.json` |

## Client fixtures

### `zeno-client-ts` `test/fixtures/gateway/gateway-go.json`

Real gateway responses, recorded over a fixed history, that zeno-client-ts replays to test `GatewayClient` and its verification.

| | |
|---|---|
| Source of record | zeno-executor `internal/gateway/sdk_fixture_test.go` `TestDumpGatewaySdkFixture`, which writes the file to `GATEWAY_SDK_FIXTURE_OUT` and is skipped without it. No repository holds a source copy |
| Regenerate | In zeno-executor, with its go-zenon replace resolvable (step 6): `GATEWAY_SDK_FIXTURE_OUT=<absolute path> go test ./internal/gateway -run TestDumpGatewaySdkFixture -count=1` |
| Read by | zeno-client-ts `test/gateway/replay.ts`, for `test/gateway/client.spec.ts`, `test/gateway/proof-vector.spec.ts`, `test/gateway/results.spec.ts`, `test/gateway/shape.spec.ts`, `test/gateway/u64.spec.ts` and `test/gateway/verify.spec.ts`. zeno-console `test/replay-client.ts` and `src/core/receipt.test.ts` |
| Copies | zeno-client-ts `test/fixtures/gateway/`, pinned by `GATEWAY_FIXTURE_SHA256` in `test/gateway/replay.ts`. zeno-console `test/fixtures/`, pinned by `FIXTURES` in `test/fixtures.test.ts` |
| Source commit | zeno-executor f229340, built against go-zenon 1622f433. Step 6's dump equals both copies |
| Check | No committed source: regenerate the file and compare it with each copy byte for byte (step 6 below) |
| Changed by | Any change to the gateway's responses, to the calls `TestDumpGatewaySdkFixture` records, or to the execution rules, the gas table or the receipt the recorded history runs through |

### `znn-typescript-sdk` `test/fixtures/settlement-rpc-go.json`

The JSON the Settlement RPC types marshal to, which the SDK's models decode and zeno-console's RPC stub replays.

| | |
|---|---|
| Source of record | go-zenon `rpc/api/embedded/settlement_sdk_fixture_test.go` `TestDumpSettlementSdkRpcFixture`, which writes the file to `SETTLEMENT_SDK_RPC_FIXTURE_OUT` and is skipped without it. No repository holds a source copy |
| Regenerate | In go-zenon: `SETTLEMENT_SDK_RPC_FIXTURE_OUT=<absolute path> go test ./rpc/api/embedded -run TestDumpSettlementSdkRpcFixture -count=1` |
| Read by | znn-typescript-sdk `test/api/embedded/settlementRpc.spec.ts`. zeno-console `test/rpc-fixture.ts` |
| Copies | znn-typescript-sdk `test/fixtures/`, pinned by `COPIES` in `test/settlement/fixture-copies.spec.ts`. zeno-console `test/fixtures/`, pinned by `FIXTURES` in `test/fixtures.test.ts` |
| Source commit | go-zenon 1622f433. Step 6's dump equals both copies |
| Check | No committed source: regenerate the file and compare it with each copy byte for byte (step 6 below) |
| Changed by | Any change to the JSON of the Settlement RPC types |

### `znn-typescript-sdk` `test/fixtures/settlement-{go,state-go,withdrawal-go}.json`

Settlement calldata and challenge hashes, stored variables with state proofs, and outbox withdrawal messages with proofs, each written by a go-zenon test.

| | |
|---|---|
| Source of record | go-zenon `vm/embedded/definition/settlement_sdk_fixture_test.go`: `TestDumpSettlementSdkFixture` writes `settlement-go.json` to `SETTLEMENT_SDK_FIXTURE_OUT`, and `TestDumpSettlementSdkStateFixture` writes `settlement-state-go.json` to `SETTLEMENT_SDK_STATE_FIXTURE_OUT`. go-zenon `vm/embedded/implementation/settlement_sdk_fixture_test.go`: `TestDumpSettlementSdkWithdrawalFixture` writes `settlement-withdrawal-go.json` to `SETTLEMENT_SDK_WITHDRAWAL_FIXTURE_OUT`. Each is skipped without its variable. No repository holds a source copy |
| Regenerate | In go-zenon: `SETTLEMENT_SDK_FIXTURE_OUT=<absolute path> SETTLEMENT_SDK_STATE_FIXTURE_OUT=<absolute path> go test ./vm/embedded/definition -run 'TestDumpSettlementSdk(State)?Fixture' -count=1`, and `SETTLEMENT_SDK_WITHDRAWAL_FIXTURE_OUT=<absolute path> go test ./vm/embedded/implementation -run TestDumpSettlementSdkWithdrawalFixture -count=1` |
| Read by | znn-typescript-sdk `test/api/embedded/settlement.spec.ts`, `test/settlement/chunked-input-plan.spec.ts`, `test/settlement/settlement-storage.spec.ts` and `test/settlement/withdrawal.spec.ts` |
| Copies | znn-typescript-sdk `test/fixtures/`, each pinned by `COPIES` in `test/settlement/fixture-copies.spec.ts` |
| Source commit | go-zenon 1622f433. Step 6's dumps equal the copies |
| Check | No committed source: regenerate each file and compare it with its copy byte for byte (step 6 below) |
| Changed by | Any change to the Settlement ABI, its storage layout, its state proofs or its outbox messages |

### `znn-typescript-sdk` `test/fixtures/go-account-block-rpc.json`

One account block as go-zenon's ledger RPC returns it, which the SDK's account block decoders are tested against.

| | |
|---|---|
| Source of record | None. go-zenon `vm/embedded/tests/rpc_ledger_test.go` `TestRPCLedger_PublishRawTX_internal` asserts the `GetAccountBlocksByHeight(User1, 2, 1)` reply, and the file holds that reply's block with a `source` field naming the test. No test writes the file |
| Read by | znn-typescript-sdk `test/model/hostileReplies.spec.ts` |
| Copies | znn-typescript-sdk `test/fixtures/`, pinned by `COPIES` in `test/settlement/fixture-copies.spec.ts` |
| Source commit | go-zenon 1622f433, where the block was recorded from the test's asserted reply |
| Check | The `COPIES` pin only. When that test's expected reply changes, record the block again from it and update the pin |
| Changed by | A change to the account block's RPC JSON |

### `zeno-executor` `internal/znnd/znndtest/testdata/readpath-fixture.json`

The recorded L1 history the executor's read path is tested against, served by its fake node.

| | |
|---|---|
| Source of record | go-zenon `vm/embedded/tests/executor_fixture_test.go` `TestSettlement_ExecutorReadPathFixture`, which writes the file to `EXECUTOR_FIXTURE_OUT` and is skipped without it. No repository holds a source copy |
| Regenerate | In go-zenon: `EXECUTOR_FIXTURE_OUT=<absolute path> go test ./vm/embedded/tests -run TestSettlement_ExecutorReadPathFixture -count=1` |
| Read by | zeno-executor `internal/znnd/znndtest/server.go`, which embeds it |
| Copies | zeno-executor `internal/znnd/znndtest/testdata/`, unpinned |
| Source commit | go-zenon 1622f433. Step 6's dump equals the copy |
| Check | No committed source: regenerate the file and compare it with the copy byte for byte (step 6 below) |
| Changed by | Any change to the Settlement state or RPC results the executor's read path consumes |

### `zeno-client-ts` `test/fixtures/{vault,vault-testhook,vault-shape,probe,counter,counter-v2}.interface.json`

Interface files of the reference vault, its test-hook build, the counter example and the Rust SDK's `vault-shape` and `probe` test contracts, for the client's interface parser and `zeno-selector-v1` encoder.

| | |
|---|---|
| Source of record | zeno-contract-sdk-rs `examples/vault/artifacts/vault.interface.json`, `examples/counter/artifacts/counter.interface.json`, `examples/counter/artifacts/counter-v2.interface.json`, `examples/vault/artifacts/vault-testhook.interface.json`, `tests/vault-shape/artifacts/vault-shape.interface.json` and `tests/probe/artifacts/probe.interface.json`, written by `cargo zeno build` |
| Read by | zeno-client-ts `test/interface-files.spec.ts` and `test/interface.spec.ts`. zeno-console reads its vault copy in `src/pages/Deploy.test.ts`, `src/components/DryRunPanel.test.ts`, `src/core/composables/useDryRun.test.ts`, `src/core/composables/useDeploy.test.ts` and `test/devnet/console.devnet.ts`. zeno-console `src/core/interface-resolver.ts` bundles its `src/core/known-interfaces/` copies |
| Copies | zeno-client-ts `test/fixtures/`, all six files, each pinned by its `FIXTURE_SHA256` entry in `test/interface-files.spec.ts`. zeno-console `test/fixtures/vault.interface.json`, pinned by `FIXTURES` in `test/fixtures.test.ts`. zeno-console `src/core/known-interfaces/`, all three files, shipped in the console build (`InterfaceResolver` trusts them by code hash) and pinned by `KNOWN_INTERFACES` in `test/fixtures.test.ts` |
| Source commit | zeno-contract-sdk-rs af3ca6a. zeno-client-ts's six copies and zeno-console's three `src/core/known-interfaces` copies and its `test/fixtures/vault.interface.json` copy equal it byte for byte |
| Check | zeno-contract-sdk-rs `cargo zeno build --check` fails when a committed artifact differs from a fresh build. Each copy's pin above, and step 5 below |
| Not a source | `examples/*/golden/*.interface.json` and `tests/*/golden/*.interface.json` are the SDK's own unit-test expectations of the interface text with a zero `code_hash`; nothing copies them |
| Changed by | Any change to a listed contract's methods, events, errors or storage, or to its built module (`code_hash`) |

### `zeno-console` `test/fixtures/vault.wasm`

The reference vault's built module, which zeno-console's deploy and dry-run tests load with its interface file.

| | |
|---|---|
| Source of record | zeno-contract-sdk-rs `examples/vault/artifacts/vault.wasm`, written by `cargo zeno build` |
| Read by | zeno-console `src/pages/Deploy.test.ts`, `src/components/DryRunPanel.test.ts`, `src/core/composables/useDryRun.test.ts`, `src/core/composables/useDeploy.test.ts` and `test/devnet/console.devnet.ts` |
| Copies | zeno-console `test/fixtures/`, pinned by `FIXTURES` in `test/fixtures.test.ts` |
| Source commit | zeno-contract-sdk-rs af3ca6a. The copy equals it byte for byte |
| Check | zeno-contract-sdk-rs `cargo zeno build --check` fails when a committed artifact differs from a fresh build. Each copy's pin above, and step 5 below |
| Changed by | Any change to the vault example's source, the SDK or the build toolchain. A change also changes `vault.interface.json`'s `code_hash` |

### `zeno-client-ts` `test/fixtures/codec-vectors.jsonl`

The Rust contract runtime's value-codec vectors, one JSON line per input: the interface type, the input bytes, whether the Rust decoder accepts them, and the Rust re-encoding.

| | |
|---|---|
| Source of record | zeno-contract-sdk-rs `crates/zeno-contract/tests/fixtures/codec-vectors.jsonl` |
| Regenerate | In zeno-contract-sdk-rs: `ZENO_WRITE_CODEC_VECTORS=1 cargo test --locked -p zeno-contract --test codec_vectors` |
| Read by | zeno-contract-sdk-rs `crates/zeno-contract/tests/codec_vectors.rs`. zeno-client-ts `test/codec-vectors.spec.ts` |
| Copies | zeno-client-ts `test/fixtures/`, pinned by `CODEC_VECTORS_SHA256` in `test/codec-vectors.spec.ts` |
| Source commit | zeno-contract-sdk-rs af3ca6a. The copy equals it byte for byte |
| Check | zeno-contract-sdk-rs `the_vectors_match_the_fixture` (`crates/zeno-contract/tests/codec_vectors.rs`) fails when a fresh generation differs from the file. The copy's pin above, and step 5 below |
| Changed by | Any change to the value codec's types or encodings |

### `zeno-client-ts` `test/fixtures/key-boundary.interface.json`

The storage key boundary record: an interface file with four maps whose keys are 29, 30, 31 and 32 bytes, so the 30-byte threshold between unhashed and hashed storage keys (`hashed` false at 29 and 30 bytes, true at 31 and 32) is a fixed artifact the client's interface parser is tested against.

| | |
|---|---|
| Source of record | zeno-contract-sdk-rs `crates/zeno-contract/tests/fixtures/key-boundary.interface.json`, rendered by `Interface::to_json` from the four maps in `crates/zeno-contract/tests/hashed.rs` with a zero `code_hash`. No built module and no `cargo zeno build` artifact |
| Regenerate | In zeno-contract-sdk-rs: `ZENO_WRITE_KEY_BOUNDARY=1 cargo test --locked -p zeno-contract --test hashed` |
| Read by | zeno-contract-sdk-rs `crates/zeno-contract/tests/hashed.rs`. zeno-client-ts `test/interface-files.spec.ts` |
| Copies | zeno-client-ts `test/fixtures/`, pinned by its `FIXTURE_SHA256` entry in `test/interface-files.spec.ts` |
| Source commit | zeno-contract-sdk-rs af3ca6a. The copy equals it byte for byte |
| Check | zeno-contract-sdk-rs `the_interface_matches_the_fixture` (`crates/zeno-contract/tests/hashed.rs`) fails when a fresh rendering differs from the file, and names a line-ending or final-newline difference as such. The copy's pin above, and step 5 below |
| Changed by | Any change to the 30-byte threshold, to the key width of `L1Address`, `u64`, `u16`, `u8` or `u128`, or to what `Interface::to_json` renders for the test module (its built-in errors, its selector, the text form) |

### `zeno-console` `test/fixtures/settlement-send-{applied,refused}.json`

Two Settlement send blocks as a devnet node's `ledger.getAccountBlockByHash` returned them, one applied and one refused.

| | |
|---|---|
| Source of record | None. Each was recorded once from a devnet node; `FIXTURES` in `test/fixtures.test.ts` names each request |
| Read by | zeno-console `src/core/tracker-ledger.test.ts` |
| Copies | None. Pinned by `FIXTURES` in `test/fixtures.test.ts` |
| Changed by | A change to the account block's RPC JSON, recorded again from a devnet node |

## When an artifact changes

1. Regenerate it at its source of record, never by hand.
2. Update the pin in the source repository: `vectorFileDigest`, or the `TestArtifactDrift` copy for the gas table.
3. Copy it byte for byte to every copy in its table, update each copy's pin, and set the entry's Source commit row to the source commit.
4. Copy it to its zeno-docs folder, and its README or `.md` companion with it. Then regenerate `artifacts/SHA256SUMS`:

```sh
(cd zeno-docs && shasum -a 256 \
  artifacts/light-client-vectors.json \
  artifacts/serialization-conformance-v1.json \
  artifacts/smt-v1-test-vectors.json \
  artifacts/smt-v2-test-vectors.json \
  wasm-vm/execution-conformance-v1-README.md \
  wasm-vm/execution-conformance-v1.json \
  wasm-vm/wasm-gas-table-v1.json \
  > artifacts/SHA256SUMS)
```

A new zeno-docs copy joins this list: CI checks only the files it names.
5. Check that every copy has the same SHA-256:

```sh
shasum -a 256 \
  zeno-executor/plugins/wasm/testdata/execution-conformance-v1.json \
  zeno-client-ts/test/fixtures/execution-conformance-v1.json \
  "zeno-docs/wasm-vm/execution-conformance-v1.json"
shasum -a 256 \
  zeno-executor/plugins/wasm/testdata/execution-conformance-v1-README.md \
  "zeno-docs/wasm-vm/execution-conformance-v1-README.md"
shasum -a 256 \
  zeno-executor/internal/codec/testdata/serialization-conformance-v1.json \
  zeno-client-ts/test/fixtures/serialization-conformance-v1.json \
  ../zenon-network/go-zenon/vm/embedded/definition/testdata/serialization-conformance-v1.json \
  ../zenon-network/znn-typescript-sdk/test/fixtures/serialization-conformance-v1.json \
  "zeno-docs/artifacts/serialization-conformance-v1.json"
shasum -a 256 \
  ../zenon-network/go-zenon/common/trie/testdata/smt-v2-test-vectors.json \
  ../zenon-network/znn-typescript-sdk/test/fixtures/smt-v2-test-vectors.json \
  "zeno-docs/artifacts/smt-v2-test-vectors.json"
shasum -a 256 \
  ../zenon-network/go-zenon/light/testdata/light-client-vectors.json \
  ../zenon-network/znn-typescript-sdk/test/fixtures/light-client-vectors.json \
  "zeno-docs/artifacts/light-client-vectors.json"
shasum -a 256 \
  zeno-executor/plugins/wasm/internal/module/wasm-gas-table-v1.json \
  zeno-executor/plugins/wasm/internal/module/testdata/wasm-gas-table-v1.json \
  "zeno-docs/wasm-vm/wasm-gas-table-v1.json"
shasum -a 256 \
  zeno-contract-sdk-rs/examples/vault/artifacts/vault.interface.json \
  zeno-client-ts/test/fixtures/vault.interface.json \
  zeno-console/test/fixtures/vault.interface.json \
  zeno-console/src/core/known-interfaces/vault.interface.json
shasum -a 256 \
  zeno-contract-sdk-rs/examples/counter/artifacts/counter.interface.json \
  zeno-client-ts/test/fixtures/counter.interface.json \
  zeno-console/src/core/known-interfaces/counter.interface.json
shasum -a 256 \
  zeno-contract-sdk-rs/examples/counter/artifacts/counter-v2.interface.json \
  zeno-client-ts/test/fixtures/counter-v2.interface.json \
  zeno-console/src/core/known-interfaces/counter-v2.interface.json
shasum -a 256 \
  zeno-contract-sdk-rs/examples/vault/artifacts/vault-testhook.interface.json \
  zeno-client-ts/test/fixtures/vault-testhook.interface.json
shasum -a 256 \
  zeno-contract-sdk-rs/tests/vault-shape/artifacts/vault-shape.interface.json \
  zeno-client-ts/test/fixtures/vault-shape.interface.json
shasum -a 256 \
  zeno-contract-sdk-rs/tests/probe/artifacts/probe.interface.json \
  zeno-client-ts/test/fixtures/probe.interface.json
shasum -a 256 \
  zeno-contract-sdk-rs/examples/vault/artifacts/vault.wasm \
  zeno-console/test/fixtures/vault.wasm
shasum -a 256 \
  zeno-contract-sdk-rs/crates/zeno-contract/tests/fixtures/codec-vectors.jsonl \
  zeno-client-ts/test/fixtures/codec-vectors.jsonl
shasum -a 256 \
  zeno-contract-sdk-rs/crates/zeno-contract/tests/fixtures/key-boundary.interface.json \
  zeno-client-ts/test/fixtures/key-boundary.interface.json
```

6. Check the fixtures with no committed source (the gateway fixture, the four Settlement SDK fixtures and the executor's read-path fixture) by regenerating each and comparing it with each copy. The gateway dump builds zeno-executor, whose `go.mod` replaces go-zenon with `../../zenon-network/go-zenon`: the `../zenon-network/go-zenon` checkout this README's commands use. Every dump must come from the go-zenon commit zeno-executor's `go.mod` pins, so the block stops with a non-zero exit unless `zeno-executor/scripts/check-go-zenon.sh` accepts `../zenon-network/go-zenon` (at the pinned commit, no modified tracked file, no untracked Go source outside a dot directory). The subshell keeps a `go.work`, `GOFLAGS` or `go env -w` setting from pointing the dumps at another go-zenon. Each `cmp` prints nothing when its copy is current:

```sh
(
export GOENV=off GOWORK=off
unset GOFLAGS
zeno-executor/scripts/check-go-zenon.sh ../zenon-network/go-zenon || exit 1
T="$(mktemp -d)"
(cd zeno-executor && GATEWAY_SDK_FIXTURE_OUT="$T/gateway-go.json" go test ./internal/gateway -run TestDumpGatewaySdkFixture -count=1)
cmp "$T/gateway-go.json" zeno-client-ts/test/fixtures/gateway/gateway-go.json
cmp "$T/gateway-go.json" zeno-console/test/fixtures/gateway-go.json
(cd ../zenon-network/go-zenon && SETTLEMENT_SDK_RPC_FIXTURE_OUT="$T/settlement-rpc-go.json" go test ./rpc/api/embedded -run TestDumpSettlementSdkRpcFixture -count=1)
(cd ../zenon-network/go-zenon && SETTLEMENT_SDK_FIXTURE_OUT="$T/settlement-go.json" SETTLEMENT_SDK_STATE_FIXTURE_OUT="$T/settlement-state-go.json" go test ./vm/embedded/definition -run 'TestDumpSettlementSdk(State)?Fixture' -count=1)
(cd ../zenon-network/go-zenon && SETTLEMENT_SDK_WITHDRAWAL_FIXTURE_OUT="$T/settlement-withdrawal-go.json" go test ./vm/embedded/implementation -run TestDumpSettlementSdkWithdrawalFixture -count=1)
(cd ../zenon-network/go-zenon && EXECUTOR_FIXTURE_OUT="$T/readpath-fixture.json" go test ./vm/embedded/tests -run TestSettlement_ExecutorReadPathFixture -count=1)
cmp "$T/settlement-rpc-go.json" ../zenon-network/znn-typescript-sdk/test/fixtures/settlement-rpc-go.json
cmp "$T/settlement-rpc-go.json" zeno-console/test/fixtures/settlement-rpc-go.json
cmp "$T/settlement-go.json" ../zenon-network/znn-typescript-sdk/test/fixtures/settlement-go.json
cmp "$T/settlement-state-go.json" ../zenon-network/znn-typescript-sdk/test/fixtures/settlement-state-go.json
cmp "$T/settlement-withdrawal-go.json" ../zenon-network/znn-typescript-sdk/test/fixtures/settlement-withdrawal-go.json
cmp "$T/readpath-fixture.json" zeno-executor/internal/znnd/znndtest/testdata/readpath-fixture.json
)
```
