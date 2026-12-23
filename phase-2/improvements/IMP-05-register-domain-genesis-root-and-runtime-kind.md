# Ticket IMP-05 — `genesisStateRoot` and a second `runtimeKind` at `RegisterDomain`

**Status:** Draft · **Repos:** zeno (SPEC, EXECUTOR), go-zenon (Settlement), zeno-executor
**Absorbed into:** `../SPEC.md` v2.0.0 §6, §21.11, which governs wherever this draft differs. Tickets: E01-01, E01-10 (`../tickets/epic-01-groundwork/`).
**Related:** `../../phase-1/SPEC.md` §6, §19, §27.11; `../SPEC.md` §1, §6, §25 step 1; IMP-03

## Problem
Two rules in Settlement are written for one runtime.

1. **The first batch's `preStateRoot` is derived from `runtimeKind`.** §19 fixes the
   WASM genesis root as the zero hash because the WASM state has no leaves. A second
   runtime's genesis has leaves: an EVM chain starts with predeploys and an allocation,
   so its root is non-zero and differs per chain. A rule per `runtimeKind` in
   `SubmitBatch` is the branch §4.1 forbids.
2. **`RegisterDomain` accepts only `runtimeKind = WASM`.** §27.11 lists one value and
   the Phase 1 clamp (§6) rejects any other. A second runtime cannot be registered on
   a devnet, so nothing can be built against the executor until the clamp moves.

## Proposal

### 1. `genesisStateRoot` on the domain record
`DomainRecord` gains `genesisStateRoot : bytes32`, supplied at `RegisterDomain` and
fixed at registration. `SubmitBatch` compares the first batch's `preStateRoot` against
it. The `runtimeKind = WASM → zero hash` sentence leaves §19.

Settlement does not check the value. It cannot: deriving a genesis root means running
the runtime (DT-5). The root is a registration parameter like `stfSpecHash`, and it is
folded into `stfSpecHash` (§24) since a different genesis is a different state
lineage.

The executor checks it. At worker start the plugin computes its genesis root from its
own genesis definition (`Domain.Genesis()`) and compares it with the registered value.
A mismatch is a configuration fault: the worker refuses to serve the domain and logs
both roots. This is the same shape as the `runtimeConfig` read of IMP-03 §6.

A WASM domain registers the zero hash. The executor's `openGenesis` and the empty
`StateInit` are unchanged.

### 2. `runtimeKind = EVM`
§27.11 gains `EVM = 1`. Settlement needs no code for it beyond accepting the ordinal:
every input it admits for an EVM domain is one of the shared kinds (§4.1), the genesis
root comes from §1 above, and the execution bounds from `runtimeConfig`.

### 3. The clamp drops `runtimeKind`
The Phase 1 clamp (§6) keeps `execProfile = ATTESTATION`, `foreignProfile = NONE`,
`chainBinding = null`, `proposerPolicy = SINGLE`, `finalityModel = DELAY` and
`domainClass = EXECUTION`. It no longer pins `runtimeKind`: `RegisterDomain` accepts
any §27.11 value.

Adopting a runtime stays a network decision. In Phase 1 the gate is `RegisterDomain`
itself, which is admin-only; on a devnet the operator registers what the devnet runs.
Every executor runs every domain's plugin from the activation height after the
grace period (§6), so an executor release that lacks the plugin cannot serve the domain,
and the registration is what tells operators to upgrade. Mainnet activation is a
spork-gated release under Phase 2's rules and is not changed here.

§6's sentence "a new runtime is a new domain handler shipped into `znnd`" is replaced:
a new runtime is a new executor plugin and a `RegisterDomain`. `znnd` carries no
runtime handler.

### 4. Executor dispatch
The supervisor starts the worker binary registered for the domain's `runtimeKind`;
unknown kinds are a start failure with the kind in the message. The gateway's reader
map (`cmd/gateway/main.go`) is keyed by `runtimeKind` already; a kind with no reader
answers runtime-specific reads with "unsupported" and serves the runtime-neutral ones
(batches, receipts, inputs).

### Unchanged
- `stfSpecHash` as the pin on the runtime implementation and its version.
- The reconfiguration rules of §6: `genesisStateRoot` and `runtimeKind` are fixed at
  registration; a change is a new domain.
- The Phase 1 profile for everything but `runtimeKind`.

## Trade-offs
- A wrong `genesisStateRoot` at registration is caught only by executors, at start, not
  by Settlement. The domain's first batch can then never be accepted and the domain is
  re-registered under a new id. Registration is admin-only; this is acceptable.
- Lifting `runtimeKind` from the clamp means a testnet administrator can register a
  domain no executor serves. The domain idles below `minExecutors`; it harms nothing.

## Resolved (2026-11-06)
- Settlement does not special-case `genesisStateRoot` for WASM; the executor's check covers it.
- A runtime's genesis definition lives in the plugin binary, pinned by the program key (Part B: `genesis()` is part of the STF). An operator-supplied file is not permitted.

## SPEC edits
- `../../phase-1/SPEC.md` §6 (`DomainRecord` gains `genesisStateRoot`; the clamp list;
  the "domain handler" sentence), §13.2 and §13.4 (genesis root is per domain), §19
  (`SubmitBatch` first-batch rule), §6 (plugin adoption wording), §24 (fold), §27.11
  (`EVM = 1`), §30.
- `../../phase-1/EXECUTOR.md`: worker start (genesis check), supervisor dispatch by
  `runtimeKind`, gateway reader map.
- `../SPEC.md` §25 step 1.

## Code touch points
- **go-zenon** `vm/embedded/definition/settlement.go`: `DomainRecord.GenesisStateRoot`,
  the `RegisterDomain` ABI, `RuntimeKindEVM`. `vm/embedded/implementation/settlement.go`:
  the clamp in `RegisterDomain` validation, the `stfSpecHash` fold, the first-batch
  `preStateRoot` comparison in `SettlementSubmitBatchMethod`.
- **zeno-executor** `internal/recovery/boot.go` (`openGenesis`: compare the plugin's
  root with the record), `internal/supervisor` (dispatch by kind), `cmd/gateway/main.go`
  and `internal/gateway/views.go` (reader lookup with an "unsupported" fallback),
  `internal/settlement` (decode the new record field).
