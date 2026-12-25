# Phase 2: implementation status

Which parts of [SPEC.md](SPEC.md) the released code implements, and what the code does today where the specification is ahead of it. `SPEC.md` states the Phase 2 design. This page is the one place that says how much of it is built.

**Release:** 0.1.1, a development release for devnets and test networks.

| Repository | Branch | Commit |
|---|---|---|
| go-zenon | `feature/settlement` | `1622f433` |
| znn-typescript-sdk | `feature/settlement` | `36b1681` |
| zeno-executor | `main`, tag `zeno-exec-v0.1.1` | `f229340` |
| zeno-client-ts | `main` | `7221729` |
| zeno-contract-sdk-rs | `main` | `af3ca6a` |
| zeno-console | `main` | `6c60b6f` |
| zeno-devnet | `main` | `ffe87b4` |

## What 0.1.1 is

Stage 1 of `SPEC.md` §25, the groundwork. It is the Phase 2 protocol surface built against the Go executor, with every batch still attested. No validity proof is produced or verified, and Settlement trusts the submitting executor for the result of a batch, within the conservation rules of `SPEC.md` §12.3.

A change proposed against this code follows the right-hand column of "Specified, not built" below, since that is what the code does. The rule in `SPEC.md` is the target those rows move to.

## Built

| Area | `SPEC.md` |
|---|---|
| Domain record, asset classes and user-issued tokens | §6, §12.1 |
| Chunked inputs and the `WASM_DEPLOYER` target for deploy, upgrade and ownership transfer | §8.2, §21.5, §C.8 |
| The input hash chain and one `InputRecord` per input | §4.8, §21.15 |
| The version 2 commitment: three version fields, `feeTotal`, no input root | §13 |
| The data bundle: three witness forms and the assembled payload of a chunked input | §14 |
| Round-robin proposer over the pillar executor set, and the member fallback after `T` | §6.2, §16 |
| `L1_BURN`, and the per-contract custody ledger that bounds withdrawals and burns | §11.4, §12.1a |
| `runtimeConfig` per domain, applied per input | §9.2, §21.13 |
| The `smt-v2` state tree on both layers, the momentum state root, and the next tick's producer schedule in the momentum header | §10 |
| Administration: scoped time challenges with a validity window, pauses that expire and cool down, no escape hatch | §17 |
| Layer-one fees and their settlement as §16.4 states for `ATTESTATION` | §9.3, §16.4 |
| WASM runtime bounds: the relayability fault, the operand-stack bound, the four deploy rules | §21.4, §C.7, §C.8 |
| The `PublicOutputs` encoding and its vectors, in the codec only | Part D §D.3 |

The executor, gateway and client behaviour that goes with these is in [../phase-1/EXECUTOR.md](../phase-1/EXECUTOR.md), [../executor.md](../executor.md) and [../clients/](../clients/README.md).

## Specified, not built

| Rule in `SPEC.md` | Where | Built by | What 0.1.1 does |
|---|---|---|---|
| `ZK_VALIDITY`: `SubmitBatch` verifies a validity proof | §6.3, §13, Part D §D.4 | E04-01, E04-03 | `RegisterDomain` accepts the `ATTESTATION` profile only. `proofData` is empty and nothing is verified |
| The verifier registry: `RegisterVerifyingKey` and the repoint | §5.5, Part D §D.5 | E04-02 | The method does not exist. The registry's storage layout is reserved and unread |
| Acceptance is finality, and a relay pays | §11.4, §13, §15 | E04-03 | A batch becomes final `withdrawalDelay` momentums after it is accepted. `RelayMessage` registers a withdrawal of a final batch, and `ReleaseWithdrawals` pays it from a release queue |
| The batch cap is checked once, against `assetFlowSummary` | §21.9 | E04-03 | Settlement keeps a running total per batch and asset as messages are relayed, and checks it against `MaxBatchWithdrawal` |
| The permissionless fallback after `T₂` | §6.2 | E04-04 | Only an ACTIVE member of the executor set may submit, at every height |
| The withdrawal window and `MaxWindowWithdrawal` | §21.9 | E04-08 | There is no window. The per-batch cap and the withdrawal delay bound what leaves |
| `feeTotal` bound by the proof | §16.4, Part D §D.3 | E04-03 | Accrual is capped at the fees collected and not yet accrued, as §16.4 states for `ATTESTATION` |
| The Rust STF `zeno-stf` and the STF worker | Part B, `EXECUTOR.md` §2, §3 | Epic 02 | A Go domain worker runs the WASM runtime on wazero |
| The guest, the prover and the prove-then-submit pipeline | Part D, `EXECUTOR.md` §5 to §7 | Epic 03, E04-05 | No prover. The executor submits a batch once it is cut, and relays and releases its withdrawals |
| `metering_version = 2` | §C.4 | E03-06 | `metering_version = 1` |
| The pause method is named `SetPause` | §5.3, §17 | no ticket | The method is `Pause(domainId, isGlobal, scope, active)` |
| An executor set that is provable as complete | `tickets/README.md`, E04-09 | E04-09 | An executor proves only the members it already knows |
| Pre-mainnet parameters, the administrator's migration, the setup ceremony and mainnet activation | §19.3, §17, Part D §D.1 | Epic 05 | Devnet values, one network administrator address, and no mainnet spork |

The tickets are in [tickets/README.md](tickets/README.md).
