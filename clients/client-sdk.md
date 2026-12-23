# The client SDK

**Repository:** `Zeno-L2/zeno-client-ts`. **Package:** `zeno-client`, ESM for Node and browsers, installed from GitHub, with `znn-typescript-sdk` as a peer dependency.

The client SDK is the TypeScript client for everything Zeno defines on top of Settlement: the L2 wire formats, the identifiers a runtime derives, the gateway's `zeno_*` API and contract interfaces. It reads, decodes and verifies. It holds no keys and sends nothing.

**Normative source:** [SPEC](../phase-2/SPEC.md) for the wire formats, [EXECUTOR](../phase-1/EXECUTOR.md) for the gateway, whose released API is in zeno-executor's [`docs/gateway-api.md`](https://github.com/Zeno-L2/zeno-executor/blob/main/docs/gateway-api.md).

## Why it exists

Settlement stores roots, not structures. The receipt, the execution result, the state diff, the event, the outbox message and the canonical input are defined by the executor and the runtime, and go-zenon never decodes them. The same holds for `chain_id`, `caller` and `ContractID`, and for the gateway that serves L2 state. A client needs one library that knows these formats and checks every gateway answer against the roots Settlement accepted.

A helper lives here when only the executor, the gateway or a runtime defines it. A helper that go-zenon implements or enforces lives in [the Settlement SDK](settlement-sdk.md), which this package imports rather than wraps.

## What it does

| Module | Exports |
|---|---|
| `codec.ts` | `ZenoReader`, `ZenoWriter`, `ZenoCodecError`: the canonical codec. The reader rejects trailing bytes, as the Go decoder does |
| `derive.ts` | `chainId`, `l1Caller`, `contractId`, `smtKey`, `encodeMetadata`, `decodeMetadata`. All hashing is SHA3-256, not Keccak-256 |
| `decode.ts` | `decodeReceipt`, `decodeExecutionResult`, `decodeOutboxMessage` (all three kinds), `decodeBundle`, the deploy and upgrade `ReturnData` decoders, `decodeRevertData` |
| `input.ts` | `encodeInput`, `inputHash`, `merkleRoot` |
| `constants.ts` | `InputKind`, `ReceiptStatus` and the codec bounds |
| `gateway/` | `GatewayClient`, its HTTP and WebSocket transports, typed errors, `verifyProofs` and the `contracts/1` profile helpers |
| `interface/` | The interface file types, `parseInterface`, the `zeno-selector-v1` encoder, `prepareDeploy` and `prepareCall` |
| `runtime/` | `registerInterfaceEncoder`, `registerPathDerivation`, the WASM path derivation, and `WASM_DEPLOYER` with the encoders of its deploy, upgrade and ownership-transfer calls |

**The gateway client.** `GatewayClient.connect(url)` opens an HTTP client for an `http(s)://` URL and a WebSocket, which also carries subscriptions, for a `ws(s)://` URL. One client serves every domain. Its methods wrap the `zeno_*` API one to one: `chainInfo`, `getHead`, `getBatch`, `getReceipt`, `getReceiptProof`, `getStateAt`, `getProof`, `getInputs`, `getEvents`, `getOutbox`, `getOutboxProof`, `getBundle`, `getReceiptSidecar`, `read`, `simulate` and `subscribe`. Every state or batch read takes a tag: `pending` (built by the executor, not yet on L1), `latest` (accepted by Settlement), `finalized` or a `batchId`. What the client checked is under `check`; a `verified` flag is only the gateway's word.

**Profiles.** `read()` is the only domain-specific call. `contracts(domainId)` returns a `ContractsProfile` for a domain that implements `contracts/1`, with its feature flags and typed `contract`, `storage`, `contractsByDeployer` and `module` views. Code written against a profile works for every runtime that implements it.

**Verification.** The client checks each proof against the root the response names, then checks that root against the Settlement batch entry read through the Settlement SDK. For a state-backed view it re-derives each path with the runtime's path derivation and rebuilds the result from the proven values. For a module it checks `SHA3-256(bytes) = sourceCodeHash`, the hash of the module as deployed. A failed check throws `GatewayVerificationError`, naming the method and the check. The client never upgrades `verified`.

**Trust in the node.** A proven value is as good as the momentum header the Settlement read used. `nodeSettlementSource(ledger)` and `nodeSendSource(ledger)` build the `settlement` and `sends` options, and their header source defaults to the node's header: each momentum the node names, its hash recomputed, with no finality. A source built with the Settlement SDK's `LightClient` gives finality from the caller's checkpoint. The finality rule and its five limits are in [the Settlement SDK](settlement-sdk.md#how-it-trusts-a-momentum-header).

**Unverified values.** A method that returns `Unverified<T>` puts the gateway's answer under `unverified`: the client decoded each u64 into a `bigint` and checked nothing else, and a value under `unverified` is wholly unverified, whatever the keys beside it say. `chainInfo`, `getHead`, `getReceipt`, `getReceiptProof`, `getStateAt`, `getInputs`, `getEvents`, `getOutbox`, `getReceiptSidecar` and every subscription result return one. The methods that return proven values are `getBatch`, `getProof`, `read` and the `contracts/1` views, `getOutboxProof`, `getBundle` (its SHA3-256 checked against the `daHash` asked for), `verifyReceipt` and `verifyReceiptProof`. `getBatch`, `getProof`, `read` and `getOutboxProof` return the answer under `unverified`, with `check.rootChecked` false, when no Settlement source is configured or Settlement holds no entry for the batch.

**Simulation.** `simulate` is never `verified`. When the gateway answers that it is restarting its simulator under the domain's new `runtimeConfig`, the client sends the request once more, and a second failure is thrown.

**Integers.** Every u64 the gateway sends, in a result or a subscription notification, is a decimal string with no sign, no leading zero and no exponent, and every u64 request parameter is one too. The client decodes each into a `bigint` and refuses a JSON number, a non-canonical string and a value above 2^64 − 1 with `GatewayVerificationError`. It sends a u64 parameter as a decimal string, from a `bigint` or a safe integer. A `u32` stays a number, and so do `limit` and `inputKind`.

**Runtime modules.** Four pieces stay runtime-specific: the interface encoder, keyed by the interface file's `encoding`; the path derivation, keyed by `runtimeKind`; the deploy, upgrade and ownership calls, which for WASM go to `WASM_DEPLOYER`; and the identity and metadata derivations of `derive.ts`. A new runtime adds its own of each.

## What it does not do

- It holds no keys and sends nothing. `prepareDeploy` and `prepareCall` return bytes for the Settlement SDK's `planChunkedInput` and `callL2`.
- It never re-exports `znn-typescript-sdk`. Settlement builders, the read RPC, the chunked-input planner, the state verifier and `SettlementStorage` are imported from that package directly.
- It does not implement `SubmitBatch`, the executor or the WASM runtime.
- It contains no wallet or UI code. [The console](console.md) consumes it.

## Where to read more

In the `zeno-client-ts` repository: `README.md` for install and commands, and `AGENTS.md` for the layout, the boundary rule and the fixture workflow.

In zeno-executor: [`docs/gateway-api.md`](https://github.com/Zeno-L2/zeno-executor/blob/main/docs/gateway-api.md) for the gateway API the client wraps. In these docs: [EXECUTOR](../phase-1/EXECUTOR.md) for the gateway's design, and [the contract SDK](contract-sdk.md) for the interface file the encoder reads.
