# Ticket IMP-04 — Runtime-neutral chunked input

**Status:** Draft · **Repos:** zeno (SPEC, EXECUTOR, wasm-vm), go-zenon (Settlement), zeno-executor, zeno-client-ts, zeno-console
**Absorbed into:** `../SPEC.md` v2.0.0 §8.2, §5.3, §9.3, §14, §21.5, Part C §C.8, which governs wherever this draft differs. Tickets: E01-03, E01-09 (`../tickets/epic-01-groundwork/`).
**Related:** `../../phase-1/SPEC.md` §10.7, §11, §12, §27.5; `../SPEC.md` §25 step 1, §22 (deploy-time pricing); IMP-03

## Problem
Chunking exists only for WASM deployment. `DeployContractStart`, `DeployContractChunk`
and `DeployContractFinalize` (§11) assemble bytecode, and `UpgradeContract` (§12) is a
second finalizer of the same record. The chunked bytes can only ever become a WASM
module: the finalize is the runtime's deploy pipeline, the record carries contract
`metadata`, and the fee is named for bytecode.

Any input larger than one account-block needs the same mechanism. A second contract
runtime deploys code as an ordinary call (an EVM `CREATE` is a transaction), and its
largest inputs are not deployments: a relayed batch of signed transactions assembles
to hundreds of KiB. Neither fits a deploy record.

The deploy methods are also the only Settlement inputs whose meaning is one runtime's.
§4.1 says contract inputs are shared by every runtime; these four are shared in name
only.

## Proposal

### 1. One chunked input, delivered as a call
Three Settlement methods replace the deploy triple and `UpgradeContract`'s finalizer
role:

```
ChunkedInputStart(domainId, target_contract, plasma_limit, payload_hash, total_size, chunk_count)
ChunkedInputChunk(domainId, payload_hash, chunk_index, chunk_hash, chunk_data)
ChunkedInputFinalize(domainId, payload_hash)
```

`ChunkedInputFinalize` is admitted as an input. Its meaning is a `CallL2` to
`target_contract` with `plasma_limit` and the assembled bytes as `payload`. The runtime
sees one call frame; nothing in the frame says the payload arrived in chunks. The
`CallL2` rules of §27.5 apply to it: `target_contract`, `plasma_limit ≤ max_input_gas`
(IMP-03), execution against the registered bounds.

Settlement keeps the half it has today: the record, per-chunk hash checks, expiry, the
sweep, consumption at finalize and the fee. It never assembles.

### 2. Start and chunks are not inputs
`ChunkedInputStart` and `ChunkedInputChunk` change Settlement storage and consume no
input index. They are administrative sends like `BuyStorage`'s neighbours in §5, not
domain inputs. Only the finalize reaches the runtime.

The runtime therefore keeps no pending record. Everything it needs is in the finalize's
canonical encoding and the assembled bytes:

```
ChunkedInputFinalize (input_kind = 8):
  tail = target_contract:bytes32 || plasma_limit:u64 || payload_hash:bytes32 || total_size:u64
```

Settlement copies `target_contract` and `plasma_limit` from the record into the
encoding, as it copies the deposit fields into a `CallL2` today. The guest re-derives
the assembled bytes from the chunk account-blocks, checks `SHA3-256(assembled) ==
payload_hash` and `len == total_size`, and executes. A mismatch is a
`VALIDATION_FAILED` receipt, as §11.3 has it.

### 3. Record and chunk rules
Unchanged from §11, renamed:

- Record key `(domainId, caller, payload_hash)`; header carries `target_contract`,
  `plasma_limit`, `total_size`, `chunk_count`, start height, received count.
- `chunk_count = ceil(total_size / MaxChunkData)`; every chunk but the last exactly
  `MaxChunkData`; `chunk_hash = SHA3-256(chunk_data)` checked at the receive.
- Only the starter can chunk or finalize: a call from another address finds no record.
- Expiry at `ChunkedInputExpiryWindow` heights; the start-queue sweep as §11.5.

Bounds: `MaxChunkData` (15 KiB) and `ChunkedInputExpiryWindow` stay protocol
constants, since they bound account-blocks and Settlement storage. `MaxCodeSize`
becomes `max_chunked_payload` in `runtimeConfig` (IMP-03): a WASM domain registers
256 KiB, an EVM domain what its batches need. `MaxChunkCount` is derived from the two
and leaves §25.1.

### 4. The fee
`ChunkedInputFinalize` **MUST** carry `total_size × znnPerByteOfPayload` as attached
ZNN, the renamed `znnPerByteOfBytecode`. Settlement checks it at the receive, keeps it
whatever the receipt, and accounts for it as §10.7 does: `totalFeesCollected`,
`FeeBurnShare` burned, the rest to the pillar whose batch carries the input.

The fee is on the input, not on what the runtime makes of it. A WASM deploy, a WASM
upgrade, an EVM deploy and an EVM relayed batch all pay the same per-byte price for
the same lasting work: every executor stores and re-reads the bytes for the life of
the domain. Developer fees keep their two purposes (burn, operator revenue) on every
runtime, with no fee policy field.

Because the attachment is the fee, a chunked input carries no deposit:
`deposit_asset = zero32`, `deposit_amount = 0` in its frame.

### 5. WASM deployment inside the STF
Deployment becomes a call to a reserved system target, defined by the WASM runtime
specification, not by Settlement:

```
WASM_DEPLOYER = SHA3-256("ZENON_WASM_L2:deployer")

payload := op:u8 (DEPLOY = 0 | UPGRADE = 1 | TRANSFER_OWNERSHIP = 2)
        || contract_id:bytes32    // zero for DEPLOY; the contract for UPGRADE and TRANSFER_OWNERSHIP
        || metadata:Bytes         // §27.12 for DEPLOY; the new owner Address(20) for TRANSFER_OWNERSHIP; empty for UPGRADE
        || bytecode:Bytes         // empty for TRANSFER_OWNERSHIP
```

The runtime **MUST** accept `DEPLOY` and `UPGRADE` only from a `ChunkedInputFinalize`
input; a plain `CallL2` carrying them yields `VALIDATION_FAILED`. This is how the runtime
guarantees every deployment paid the fee. `TRANSFER_OWNERSHIP` is accepted from a plain
`CallL2` and runs §12's owner authorization against the caller. `InputContext` gains `InputKind` so the
runtime can tell.

The pipeline of §11.3 then runs unchanged on `bytecode`: `code_hash = SHA3-256(bytecode)`,
validation, instrumentation, `CodeHash`, `ContractID` from the deployer, this input's
`globalInputIndex` and `chain_id`. `UPGRADE` runs §12's authorization against the
caller and replaces code only. Receipts and `ReturnData` (`code_hash || CodeHash`) are
as today.

### 6. Input kinds
`input_kind` 2, 3, 4, 5 and 6 are retired and never reused (§27.5). `ChunkedInputFinalize`
takes 8. `BuyStorage` (7) is unchanged. Ownership transfer is `WASM_DEPLOYER` `op = 2`
(§5), a plain `CallL2`. The runtime's receipt for a retired kind is
`UNSUPPORTED_OPERATION` by the §27.5 fallback.

### Unchanged
- §11.3's validation and instrumentation pipeline, §11.4's two hashes, §12's policy
  and owner leaves and `ContractID` derivation.
- `BuyStorage` and the storage quota (§13.8).
- The fee split and epoch settlement (§22.4).
- Deposits and `AssetFlowSummary`: a chunked input never carries value.

## Trade-offs
- A relayed batch pays a ZNN fee that a single-block `CallL2` does not. The relayer pays
  it, not the user, and a relayer already collects L2 fees for the plasma it fronts.
  Users' own calls stay free. A domain that wants fee-free large inputs has no lever;
  see open question 1.
- Starts and chunks have no receipt. A client confirms them by the L1 account-block, as
  it confirms a `SetAssetConfig`. A deploy that fails assembly is reported once, on the
  finalize, which is also where it is reported today.
- `UpgradeContract` leaves the Settlement vocabulary. An upgrade is a WASM runtime
  operation; the authorization is unchanged but the client builds a different input.
- A chunked input cannot carry a deposit. No current flow needs one.
- Deployment gains a `plasma_limit`. The pipeline is still priced by the byte fee only
  (`../SPEC.md` §22, deploy-time pricing), but the input now has a gas budget to meter
  against when that item is resolved.
- Breaking for `zeno-client-ts`, `zeno-console`, the Settlement TS SDK, the execution
  conformance vectors and `zeno-devnet`'s flows. Phase 1 is testnet-only.

## Resolved (2026-11-06)
- No fee switch. Every `ChunkedInputFinalize` pays the per-byte fee on every runtime; revisit only if R5 shows relayers cannot bear it.
- `TransferContractOwnership` folds into `WASM_DEPLOYER` as `op = 2`, sent as a plain `CallL2` (no chunking, no fee). Input kind 6 retires. Settlement's contract-input vocabulary is `CallL2`, `Deposit`, `ChunkedInputFinalize`, `BuyStorage`.
- `BuyStorage` applies only to `storageFees = SETTLEMENT_QUOTA` domains (IMP-07).
- No client depends on Start or Chunk receipts: `zeno-console`'s deploy service polls the Settlement deploy record's received count (`src/core/deploy-service.ts:304-311`), and `zeno-client-ts` only labels those kinds when listing inputs. Receipts for them can go.

## SPEC edits
- `../../phase-1/SPEC.md` §4.1 and §5 (method table: three methods replace four), §10.1
  (chunked finalize carries `plasma_limit`), §10.7 (`znnPerByteOfPayload`; the fee on
  `ChunkedInputFinalize`), §11 (rewritten as the chunked-input mechanism, runtime-neutral;
  the WASM pipeline moves to the WASM section or `wasm-vm/`), §12 (upgrade as a
  `WASM_DEPLOYER` op), §13.3 (reserved target), §15 (receipt kinds), §25.1
  (`MaxChunkData`, `ChunkedInputExpiryWindow`; `MaxCodeSize`, `MaxChunkCount`,
  `MaxContractMetadataSize` leave), §25.2 (`znnPerByteOfPayload`), §27.5 (kind 8; 2–5
  retired), §27.12 (metadata inside the deploy payload), §30, §32.
- `../../phase-1/EXECUTOR.md`: input path (chunk bytes gathered for the finalize),
  `InputContext.InputKind`, the bundle's `chunkData`.
- `../SPEC.md` §25 step 1; §22 deploy-time pricing row (the input now has a gas budget).
- `wasm-vm/README.md`: the `WASM_DEPLOYER` target and payload.

## Code touch points
- **go-zenon** `vm/embedded/definition/settlement.go`: the three method ABIs and the
  record struct; `implementation/settlement.go`: record creation and chunk checks
  (rename of the §11 code), finalize admission building the kind-8 encoding from the
  record, fee check against `znnPerByteOfPayload`; `UpgradeContract` and the deploy
  methods removed. `vm/constants/settlement.go`: `MaxChunkData`,
  `ChunkedInputExpiryWindow`, the renamed fee bound.
- **zeno-executor** `internal/codec/input.go`: kind 8 encoding, kinds 2–5 retired.
  `domain/domain.go`: `InputContext.InputKind`; `SourceData` carries the assembled
  payload. `internal/input` (E2-17 path): gather chunk account-blocks for a finalize.
  `plugins/wasm/call.go`: route `WASM_DEPLOYER`; the deploy and upgrade code paths move
  behind it; the pending-record store (E2-15) is deleted. `internal/batch`: bundle
  `chunkData`. `internal/gateway`: receipts for the new kind.
- **zeno-client-ts**, **zeno-console**, **znn-typescript-sdk** (`feature/settlement`):
  the chunked-input flow replaces the deploy flow; upgrade builds the `UPGRADE` payload.
- **zeno-docs** `wasm-vm/execution-conformance-v1.json`: deploy and upgrade vectors
  re-cut as `WASM_DEPLOYER` calls.
