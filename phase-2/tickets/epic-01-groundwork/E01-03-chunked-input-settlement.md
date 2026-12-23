# Ticket E01-03 — Chunked input in Settlement: `ChunkedInputStart/Chunk/Finalize`, kind 8, deploy methods removed

**Status:** Draft · **Repos:** go-zenon
**Size:** L · **Run shape:** one run
**Depends on:** E01-01
**Spec:** `../../SPEC.md` §5.3, §8.2, §9.3, §21.5; IMP-04

## Scope
1. Three methods replace `DeployContractStart/Chunk/Finalize` and `UpgradeContract`; `TransferContractOwnership` is removed (kinds 2–6 retired, never reused).
2. Record keyed `(domainId, caller, payload_hash)` with `target_contract`, `plasma_limit`, `total_size`, `chunk_count`, start height, received count; `total_size ≤ runtimeConfig.max_chunked_payload`; `plasma_limit ≤ max_input_gas`; chunk rules and `chunk_hash` check as §8.2; `MaxChunkData`, `ChunkedInputExpiryWindow`, `MaxChunkSweepPerStart` renamed from the deploy constants; expiry sweep carried.
3. Start and Chunk are not inputs: no index, no `InputRecord`, no receipt.
4. Finalize is admitted as `input_kind = 8` with the tail `target_contract ‖ plasma_limit ‖ payload_hash ‖ total_size` copied from the record; attached ZNN must equal `total_size × znnPerByteOfPayload` (renamed from `znnPerByteOfBytecode`); no deposit on a chunked input; record consumed on acceptance.
5. The `MaxCodeSize`, `MaxChunkCount`, `MaxContractMetadataSize` constants leave Settlement.

## Spork
Changes the method set and input kinds: activation height required; coordinate with E01-05.

## Acceptance
- Tests: full flow with 1 and 18 chunks; wrong sizes, hashes, non-starter finalize, expiry, fee mismatch, deposit on finalize all rejected at the receive; kind-8 encoding matches the vector in E01-21.
