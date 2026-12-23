# Ticket IMP-03 — Per-domain execution limits in `runtimeConfig`

**Status:** Draft · **Repos:** zeno (SPEC, EXECUTOR), go-zenon (Settlement), zeno-executor
**Absorbed into:** `../SPEC.md` v2.0.0 §6, §9.2, §19, §21.13, which governs wherever this draft differs. Tickets: E01-01, E01-08 (`../tickets/epic-01-groundwork/`).
**Related:** `../../phase-1/SPEC.md` §6, §24, §25.1, §27.5; `../SPEC.md` §25 step 1

## Problem
SPEC §25.1 fixes every execution bound as one protocol constant, sized for one
WASM call: `MaxCallPayload` 8 KiB, `MaxEventsPerExecution` 64, `MaxEventDataSize`
1 KiB, `MaxExecutionResult` 32 KiB, `MaxStateValueSize` 16 KiB, `MaxReturnData`
4 KiB, `MaxOutboxPerExecution` 32, and `MaxInputGas` as the gas ceiling. Changing
any of them is a protocol version increment for every domain.

A second contract runtime has a different input shape. An EVM input is a batch
of signed transactions with their logs: tens of KiB on the wire, hundreds of
events, 24 KiB of contract code per deployment. It cannot run under the WASM
values, and raising the global values widens the WASM domain's attack surface
for no benefit.

Two of these bounds are checked by Settlement, not the runtime: `MaxCallPayload`
and `MaxInputGas` reject a `CallL2` or `Deposit` at send validation (§27.5,
§10.1). Settlement already reads the domain record at that point to check the
domain exists and is `ACTIVE`, so a per-domain value costs no new read.

## Proposal

### 1. A `runtimeConfig` field on the domain record
`DomainRecord` gains `runtimeConfig`, a byte string beside `profileConfig`.
`profileConfig` keeps its meaning: the parameters of the execution and
foreign-fact profiles (§6.3, §6.4). `runtimeConfig` carries the bounds of the
runtime's input and output envelope. The two stay apart because a verifier
change and a limits change are different events with different reviewers.

`runtimeConfig` is folded into `stfSpecHash` (§24). A limits change is a change
to the state transition, so it runs under `MinRuntimeUpgradeDelay` like any
other `stfSpecHash` bump.

### 2. Which bounds move
A bound moves into `runtimeConfig` when it is runtime-neutral and sized by the
runtime's workload. A bound stays a protocol constant when Settlement enforces it
against L1 itself, or when it is part of one runtime's own definition.

| Moves into `runtimeConfig` | Read by |
|---|---|
| `MaxCallPayload` | Settlement at send validation; the runtime's decoder |
| `MaxInputGas` | Settlement at send validation; the runtime's gas budget |
| `MaxReturnData` | The runtime; receipts; the gateway |
| `MaxExecutionResult` | The runtime; the codec |
| `MaxStateValueSize` | The runtime; the codec |
| `MaxEventsPerExecution`, `MaxEventDataSize`, `MaxTopicsPerEvent` | The runtime; the codec |
| `MaxOutboxPerExecution` | The runtime; the codec |

| Stays a protocol constant | Why |
|---|---|
| `MaxDataLength`, `MaxOnChainCommitmentSize`, `MaxBatchInputs`, `MaxAssetsPerBatch`, `MaxWithdrawalsPerUpdate`, `ReleaseIntervalMomentums`, `MaxMerkleProofDepth`, the sweep caps, `FeeBurnShare`, `MaxVerifyingKeySize`, `MinRuntimeUpgradeDelay` | Settlement enforces them against L1 account-blocks and its own storage |
| `MaxOutboxPayloadSize` | An outbox message crosses to L1 through `RelayMessage`; its size is an L1 fact |
| `MaxStateKeySize` | The SMT key width; a property of the tree, not of a runtime |
| The deploy bounds: `MaxDeployChunkData`, `MaxChunkCount`, `MaxCodeSize`, `DeploymentExpiryWindow`, `MaxContractMetadataSize` | Settlement's chunking state machine; IMP-04 owns them |
| `MaxResultBlob`, `MaxMemory`, `MaxStackDepth`, `MaxInstrumentedCodeSize`, the module-shape caps (`MaxLocalsPerFunction` … `MaxTypeCount`), `StateLeafOverhead` | WASM-internal. They define the WASM runtime and are pinned by its `stfSpecHash`; a second runtime has its own equivalents in its own specification |

### 3. Encoding
```
RuntimeConfig := runtime_config_version : u16 (= 1)
              ;  max_call_payload        : u32
              ;  max_input_gas           : u64
              ;  max_return_data         : u32
              ;  max_execution_result    : u32
              ;  max_state_value_size    : u32
              ;  max_events_per_execution: u16
              ;  max_event_data_size     : u32
              ;  max_topics_per_event    : u8
              ;  max_outbox_per_execution: u16
```
Fixed layout, big-endian, no trailing bytes, exactly one valid encoding. A later
version may append fields and keeps the version-1 prefix. The encoding is
runtime-neutral: every contract runtime reads the same fields.

### 4. Core validation at `RegisterDomain`
Core decodes `runtimeConfig` and rejects a domain whose values fall outside the
Core hard bounds (§23):

- `max_call_payload ≤ MaxOnChainCommitmentSize`, so the payload plus its ABI
  envelope fits one account-block.
- `max_input_gas < 2^63 − 1` (§10.1).
- `max_return_data ≤ max_execution_result`.
- `max_event_data_size`, `max_state_value_size`, `max_execution_result` within a
  Core ceiling (`MaxRuntimeValueCeiling`, pre-mainnet §25.2), which bounds the
  per-input witness and the proof trace a validity proof must cover.
- Every field non-zero.

Core checks nothing else. The runtime, not Settlement, decides what it can
execute within the registered bounds.

### 5. Settlement reads
`CallL2` and `Deposit` send validation compares `payload` and `plasma_limit`
against the domain's `max_call_payload` and `max_input_gas`. The rejection codes
are unchanged.

### 6. Executor reads
The supervisor passes the decoded `RuntimeConfig` to the domain worker at start,
from the domain record proven at the worker's sync height. The worker holds it
for the domain's lifetime: `runtimeConfig` is fixed under `stfSpecHash`, so a
change arrives as a runtime upgrade and a worker restart, never as a mid-batch
read. The WASM plugin, the codec and the gateway take the bounds from that
struct instead of package constants.

### 7. The Phase 1 WASM domain
The Phase 1 domain registers with `runtimeConfig` equal to today's §25.1 values.
Its `stfSpecHash` changes because the fold now includes the field. The execution
and serialization conformance vectors are valid under those values; each vector
file gains a `runtimeConfig` header stating the bounds it assumes, so a vector
for a second runtime can state different ones.

### Unchanged
- §10.6's post-execution steps and their gas rules. Step 8 compares against the
  domain's `max_execution_result` instead of the constant.
- `MaxInputGas`'s pre-mainnet sizing rule (§25.2). It applies per domain: the
  worst-case batch is `MaxBatchInputs × max_input_gas` for that domain.
- The deploy path and its bounds, until IMP-04.

## Trade-offs
- Every executor plugin and the codec take a parameter where they read a
  constant. The change is mechanical but wide: `internal/codec`, `plugins/wasm`,
  `internal/gateway`, `internal/simipc`.
- A limits change is a runtime upgrade with a user exit window, even when it only
  raises a bound. That is the correct cost: a raised `max_input_gas` changes the
  proof trace a validity proof covers.
- The domain record grows by about 40 bytes. `RegisterDomain` is admin-only and
  rare.
- The Phase 1 `stfSpecHash` value changes. Phase 1 is testnet-only; the testnet
  domain re-registers.

## Resolved (2026-11-06)
- `MaxBatchInputs` stays a protocol constant; revisit when R2 gives proving time per input.
- A `runtimeConfig` change goes through the §6 reconfiguration path: `stfSpecHash` is derived over the record (R8), so the change is a runtime-semantics change under `MinRuntimeUpgradeDelay` by construction. No new-domain requirement.
- One shared `MaxRuntimeValueCeiling` for the three byte-size fields; it is a proving bound.

## SPEC edits
- `../../phase-1/SPEC.md` §6 (`DomainRecord` gains `runtimeConfig`; the Phase 1
  rule "`profileConfig` MUST be empty" gains "`runtimeConfig` MUST decode and equal
  the §25.1 values"), §10.1 and §27.5 (`plasma_limit` and `payload` bounds read
  from the domain), §10.6 step 8, §14, §16, §17.1 (per-domain bounds), §24 (fold
  `runtimeConfig` into `stfSpecHash`), §25.1 (split the table into protocol
  constants and `runtimeConfig` defaults), §25.2 (`MaxRuntimeValueCeiling`), §27
  (`RuntimeConfig` wire format), §30 (`runtimeConfig` inner encoding is fixed, not
  open).
- `../../phase-1/EXECUTOR.md` §1 (domain interface carries `RuntimeConfig`), the
  supervisor and worker-start sections.
- `../SPEC.md` §25 step 1 (groundwork list names this ticket).

## Code touch points
- **go-zenon** `vm/embedded/definition/settlement.go`: `DomainRecord` and the
  `RegisterDomain` ABI gain `runtimeConfig`; `RuntimeConfig` decode.
  `vm/embedded/implementation/settlement.go`: `RegisterDomain` validation (§4
  above), the `stfSpecHash` fold, and the `CallL2`/`Deposit` send-validation path
  reading the domain's bounds. `vm/constants/settlement.go`: `MaxRuntimeValueCeiling`
  and its predicate; `MaxCallPayload` and `MaxInputGas` become the Phase 1
  defaults, not enforced constants.
- **zeno-executor** `domain/domain.go`: a `RuntimeConfig` struct on the domain
  interface. `internal/codec/constants.go`: the moved constants become fields of
  that struct; `internal/codec/{input,effects,event,outbox}.go` take it as a
  parameter. `plugins/wasm/limits.go`: the moved bounds leave; the WASM-internal
  caps stay. `plugins/wasm/{call,effects}.go`, `plugins/wasm/internal/engine/{host,outcome}.go`:
  read the struct. `internal/simipc/messages.go`: the worker-start message
  carries it. `internal/gateway/{config,chain,simapi,subscribe}.go`: per-domain
  bounds for responses.
- **zeno-docs** `wasm-vm/execution-conformance-v1.json`,
  `artifacts/serialization-conformance-v1.json`: the `runtimeConfig` header.
