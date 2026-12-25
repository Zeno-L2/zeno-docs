# The Settlement SDK

**Repository:** `digitalSloth/znn-typescript-sdk`, branch `feature/settlement`. **Package:** `znn-typescript-sdk`.

The Settlement SDK is the Settlement support in the Zenon TypeScript SDK. It gives a TypeScript client the two go-zenon features Zeno adds to L1: the Merkle state root and the Settlement embedded contract.

**Normative source:** [SPEC](../phase-2/SPEC.md), with [STATUS](../phase-2/STATUS.md) for what release 0.1.1 implements of it.

## Why it exists

Every L2 action a user takes is an L1 send to Settlement, an embedded contract in go-zenon. A client therefore needs Settlement's ABI, a builder for each method, its read RPC, and a way to check Settlement's stored records against the momentum `StateRoot` instead of trusting a node. The TypeScript SDK already wraps go-zenon's other embedded contracts, so this support follows the same split: ABI definition in `src/embedded/`, read RPC and block-template builders in `src/api/embedded/`, models in `src/model/`.

A helper lives here when go-zenon's Go code implements or enforces it. Anything only the executor, the gateway or a runtime defines lives in [the client SDK](client-sdk.md), which depends on this package and never re-exports it.

## What it does

| Part | Where | Content |
|---|---|---|
| Constants and enumerations | `src/settlement/constants.ts` | The fixed limits Settlement enforces (`MaxChunkData`, `MaxAssetsPerBatch`, `MaxMerkleProofDepth` and the rest), the WASM defaults of two limits set per domain (`MaxCallPayload`, `MaxInputGas`) and the enumerations of its fields (`ExecProfile`, `DomainStatus`, `PauseScope` and the rest). `SETTLEMENT_ADDRESS` is with the other contract addresses, in `src/model/primitives/address.ts` |
| Settlement ABI | `src/embedded/settlement.ts` | A byte-identical copy of go-zenon's `jsonSettlement` definition; a test pins its method names |
| Block-template builders | `src/api/embedded/settlement.ts` | One builder per user method (`deposit`, `callL2`, `chunkedInputStart`, `chunkedInputChunk`, `chunkedInputFinalize`, `buyStorage`), per permissionless method (`releaseWithdrawals`, `relayMessage`, `update`, `collectReward`), per administrator method (`registerDomain`, `setDomainConfig`, `pause`, `setPeripheryConfig` and the rest) and for a pillar's `registerExecutor`. A deploy, an upgrade and an ownership transfer are calls to `WASM_DEPLOYER`, and a deploy or an upgrade arrives as a chunked input. `settlementParamsHash` and `settlementChallengeKey` match a proposal to its pending time challenge |
| Read RPC | `src/api/embedded/settlement.ts` | The `embedded.settlement` namespace with typed models: domains, chunked-input records, batches, pause state, periphery config, executor set, fees, assets, release queue and pending time challenges |
| Chunked-input planner | `planChunkedInput` | Splits a payload into `ChunkedInputChunk` sends and computes the payload fee, the send count and each send's plasma |
| State root | `src/state/` | `ledger.getStateRoot`, `ledger.getProof`, the verifier of `smt-v2` proofs ([smt-v2-proof-format.md](../artifacts/smt-v2-proof-format.md)), `verifyProofByPath` and `verifyAbsenceByPath`, and `balanceKey` |
| Header sources | `src/state/` | `NodeHeaderSource`, which takes headers from the configured node, and `LightClient`, which proves a momentum final from a trusted checkpoint (below) |
| Storage reader | `SettlementStorage` | Point reads of any Settlement record through `ledger.getProof`, verified by path against the `StateRoot` of the momentum its header source binds and decoded with the ABI's variable definitions. The results of `read` and `readBatch` carry `momentumHash` and `verified` |
| Withdrawal helpers | `outboxId`, `decodeOutboxWithdrawal`, `outboxProofRoot` | The values `relayMessage` takes, and a check of an inclusion proof against a batch's `outboxRoot` before a client spends a send |
| Asset ids | `assetIdFromZts`, `ztsFromAssetId` | The 32-byte asset id of a ZTS and back |

The contract builders take a `domainId` and carry opaque bytes. Settlement's contract inputs check no `runtimeKind`, so the same builders serve any runtime's domain, and the runtime-specific payload comes from the client SDK's interface encoder. Builders validate what they can check locally, such as sizes and `chunkHash = SHA3-256(chunkData)`, and throw on failure. Fees are arguments, never fetched, so every builder is synchronous.

## How it trusts a momentum header

A proof is checked against the `StateRoot` of a momentum header, so a read is as good as that header. `SettlementStorage` takes the header from a header source, and its `verified` flag says which kind:

- `NodeHeaderSource`, the default, takes headers from the configured node and checks each against its own hash. A node that serves a self-consistent invented header passes, so `verified` is always `false`.
- `LightClient` proves a momentum final from one trusted version-3 momentum hash, asking any node for headers and schedules, and returns `verified: true`. `LightClient.forNetwork(ledger, 'mainnet', checkpointHash)` takes the network's parameters; the mainnet checkpoint is `null` until a release fills it, so the caller passes one from a node it runs.

Each momentum header from version 3 carries `NextScheduleHash`, the hash of the next election tick's producer schedule: SHA3-256 of the tick as a big-endian `u64` and the producing addresses in slot order, with no weights. The checkpoint commits to the next tick's schedule, each header of a tick is checked against that tick's schedule (hash, producer signature and the producer the schedule names for the slot), and the client moves forward one tick at a time.

**The finality rule.** For each election tick `T`, `d` is the number of distinct addresses in `T`'s committed schedule and `q = ⌊2d/3⌋ + 1`. A momentum `N` of tick `T` is directly final when `N` and its descendants within tick `T` carry signatures from at least `q` distinct producers of that schedule; `N`'s own producer counts. `N` is final when it, or any descendant, is directly final. Signatures from a later tick never count toward an earlier tick's quorum.

**Limits.** The rule's safety rests on the producers:

1. **The in-tick safety bound.** Two conflicting momenta of one tick can both be directly final only if at least `2q − d` producers signed both branches within that tick: 12 at `d = 30`.
2. **The cross-tick bound.** Across a tick boundary the bound is `2q − |S_T ∪ S_{T+1}|`, over the producer sets of ticks `T` and `T + 1`. It falls as the union grows past `d` and reaches 0 when the union holds `2q` or more distinct producers, 42 at `d = 30`. From that point, a partition across a tick boundary can make two conflicting momenta of one tick final with no double-signer.
3. **Fork choice does not enforce the rule.**
4. **Double-signing is free.** Signing two momenta costs a producer nothing.
5. **Producers count equally.** The quorum counts distinct addresses, with no weight.

## What it does not do

- It holds no keys. Every builder returns an unsigned `AccountBlockTemplate`. The caller signs with `zenon.send(block, keyPair)` in Node or `window.zenon.sendAccountBlock(block.toJson())` in a browser.
- It has no `SubmitBatch` builder. Only the executor sends it, and the executor is Go.
- It mirrors go-zenon and nothing else: no gateway client, no contract interfaces, no L2 wire formats, no receipt or event decoders. It decodes only the kind 1 withdrawal that Settlement registers.
- It does not run the WASM runtime or replay batches.
- The storage reader serves point lookups only. Listing chunked-input records or batches goes through the read RPC.
- It carries no network administrator address. That value differs per network, so callers pass it in configuration.

## Where to read more

In the `znn-typescript-sdk` repository: `docs/state-root.md` for the Merkle state root, state proofs and verification, and `docs/settlement.md` for Settlement contract reads, builders and proof-verified storage.

In these docs: [SPEC](../phase-2/SPEC.md) for Settlement's methods and storage, and [the client SDK](client-sdk.md) for everything built on top of this package.
