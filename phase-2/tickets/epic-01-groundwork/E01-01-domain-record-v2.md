# Ticket E01-01 — Domain record v2: `runtimeConfig`, `genesisStateRoot`, `runtimeKind = EVM`, derived `stfSpecHash`

**Status:** Draft · **Repos:** go-zenon
**Size:** L · **Run shape:** one run
**Depends on:** —
**Spec:** `../../SPEC.md` §6, §19.1–§19.2, §21.11, §21.13; IMP-03, IMP-05; R8

## Scope
1. `DomainRecord` gains `genesisStateRoot : bytes32` and `runtimeConfig : Bytes`; `stfSpecHash` leaves the `RegisterDomain` ABI and is derived by Settlement as `SHA3-256` over the canonical encoding of the Settlement-read fields (§6).
2. `RegisterDomain` decodes `RuntimeConfig` (§21.13) and rejects values outside the Core bounds: `max_call_payload ≤ MaxOnChainCommitmentSize`, `max_input_gas < 2^63 − 1`, `max_return_data ≤ max_execution_result`, the three byte-size fields `≤ MaxRuntimeValueCeiling`, every field non-zero, `storage_fees` a listed value.
3. `runtimeKind` accepts `WASM = 0` and `EVM = 1`; the registration clamp no longer pins `runtimeKind`; the rest of the Phase-1 clamp stays until `ZK_VALIDITY` activates (epic 04).
4. Reconfiguration: `genesisStateRoot` is fixed at registration and a change to it is rejected (SPEC §6). A changed `runtimeConfig` is a runtime-semantics change: it goes through the runtime-upgrade path, where the derived `stfSpecHash` change triggers `RuntimeUpgradeDelay`; `paramsHash` covers the new record. `minExecutors` stays in the record here and leaves with E04-08.
5. Admission reads: `CallL2` / `Deposit` send validation compares `payload` and `plasma_limit` against the domain's `max_call_payload` and `max_input_gas`; `BuyStorage` is rejected for `storage_fees = RUNTIME`.
6. `vm/constants/settlement.go`: `MaxRuntimeValueCeiling` and its predicate; `MaxCallPayload`, `MaxInputGas` become the WASM defaults (§19.2), not enforced constants.
7. RPC: `SettlementDomainInfo` exposes the new fields and the derived hash.

## Out of scope
Chunked input (E01-03), `max_chunked_payload` enforcement (E01-03), the input hash chain (E01-04).

## Acceptance
- Unit tests for every rejection in §2 and for the derived hash changing with each folded field.
- Registering the Phase 1 testnet domain succeeds with the §19.2 values and `max_input_gas = 10⁸`, the attested profile's value under `metering_version = 1`; the devnet (E01-22) boots on it.
- `go build ./...`, `go test ./vm/...`.
