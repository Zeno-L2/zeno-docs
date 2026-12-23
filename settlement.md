# Settlement

**Status:** Overview — informative.
**Normative source:** [phase-1/SPEC.md](phase-1/SPEC.md) for Phase 1; [phase-2/SPEC.md](phase-2/SPEC.md) for the validity-proof design. [phase-2/STATUS.md](phase-2/STATUS.md) lists what release 0.1.1 implements of that design.

Settlement is the embedded contract in go-zenon that anchors Zeno to Zenon L1. It accepts every input, holds every deposit, verifies one validity proof per batch and releases withdrawals; it never runs contract code. This page describes the Phase 2 contract and says where Phase 1 differs today.

## 1. Role

Consensus orders. Executors compute. Settlement anchors. Settlement holds custody, keeps the domain registry and records batch commitments. No WASM, EVM or other VM runs on L1. Its only correctness check is one proof per batch, so a new runtime is a Rust STF crate, a zkVM guest and a verifying-key registration, with no Settlement code change.

Settlement lives in `znnd` as a spork-gated embedded contract (`OffchainExecutionSpork`). Every value it writes folds into `ChangesHash` and then into the momentum hash, so anchoring a commitment is a state write with no momentum-format change. Inputs are ordinary account-blocks; pillars auto-receive them and send the no-argument `Update` crank automatically.

Core is node-binary logic — input acceptance, the input hash chain, proof verification, custody, the outbox, fees and pause — and changes only by a node release behind a spork. Periphery is a few numeric values the network administrator tunes within Core's hard bounds. See [architecture](architecture.md) for the component map.

## 2. Domains and execution profiles

A domain is one runtime plus its STF, input stream and state-root lineage, registered with `RegisterDomain` under a `domainId`. All custody, commitment and conservation state is keyed by domain, so one domain can never reach another's funds.

Each domain carries an execution profile. Under `ZK_VALIDITY` Settlement verifies a validity proof at `SubmitBatch` against the domain's verifying key; under `ATTESTATION` it records the executor's roots without checking them. Keys live in the verifier registry: Core carries a fixed table of built-in verifiers, and `RegisterVerifyingKey` adds a write-once entry under the administrator delay. Rotating a key means registering a new entry and repointing the domain under the runtime-upgrade delay. In Phase 1 the registry is reserved and exactly one WASM `EXECUTION` domain runs under `ATTESTATION`; Phase 2 activates `ZK_VALIDITY` with one key per domain. `stfSpecHash` stays beside the key: Settlement derives it from the domain's semantics-defining fields, the key's registry id among them (R8).

## 3. Inputs: `CallL2`, deposits, deployment

Every input is an account-block sent to Settlement with a `{domainId, payload}` envelope. L1 fixes the order — momentum height, then the committed `MomentumContent` order — so the executor has no sequencing authority and force inclusion is native: a batch starts at the domain's oldest unbatched input and skips none, or Settlement rejects it.

Settlement assigns each accepted input its index at the receive and folds its canonical encoding, with the momentum height, time and hash, into the domain's input hash chain. A send that fails its method's checks is not an input: it takes no index, and the rollback refunds any attached value. The input vocabulary is shared by every contract runtime; Settlement never branches on the runtime kind.

| Method | Purpose |
|---|---|
| `CallL2` | A call into the domain; payable, so attached ZTS value reaches the target contract as a deposit |
| `Deposit` | Attached value delivered to a contract with no application payload |
| `ChunkedInputStart`, `ChunkedInputChunk`, `ChunkedInputFinalize` | A payload too large for one account-block, such as a contract's code: a hash-committed record, chunks verified by hash at receive, and a finalize that pays the payload fee. Only the finalize is an input |
| `BuyStorage` | Prepaid state quota for a contract, paid in ZNN |

Deploying a contract, replacing its code and changing its owner are not Settlement methods. In the WASM domain they are calls to a reserved target, `WASM_DEPLOYER` ([wasm-vm/README.md](wasm-vm/README.md)); a deploy or an upgrade arrives as a chunked input.

Settlement also stores one record per accepted input, with its index, its source account-block and the chain value after it, which the executor reads with a state proof. `SubmitBatch` deletes the records of the inputs it consumes (R9).

## 4. `SubmitBatch` and proof verification

An executor submits a batch commitment with `SubmitBatch`: the domain, the batch id, the input range, `preStateRoot` and `postStateRoot`, the receipt and outbox roots, the asset-flow summary, the fee total, the submitter and the proof. It carries no input root and no event root: an input or an event is proven through its receipt.

Settlement verifies the proof against the domain's verifying key, over public outputs it rebuilds itself: the domain, the batch id, the input range, `preStateRoot`, `postStateRoot`, the input-chain value, the outbox and receipt roots, the submitter's executor address, the fee total and the asset-flow summary. It also checks that the submitter is entitled, that `preStateRoot` chains from the last accepted `postStateRoot`, that the input range follows the domain's cursor with no gap, and that the asset-flow summary credits no more than was deposited and stays within the batch cap. A batch whose proof verifies is final on acceptance; any other is rejected. In Phase 1 the proof field is empty and Settlement checks only entitlement, contiguity, root chaining and that the asset-flow summary credits no more than was deposited, so finality is the withdrawal delay. `DAHash` and `DAMode` stay in the commitment, outside the proof (S4). `DAHash` names the data bundle the gateway serves, and `DAMode` says how it is published. Inputs from L1 do not depend on them, since L1 already gives those order and availability; they are kept for inputs that do not come from L1.

## 5. Assets, custody and conservation

Settlement holds one custody pot per (domain, asset). A `Deposit` or payable `CallL2` raises `totalDeposited` at the receive, unconditionally, because the L1 transfer has already settled. Settlement keeps no per-account ledger: contracts record who owns what in their own state.

Conservation holds per (domain, asset):

```
totalReleased <= totalDeposited
```

In Phase 1 the left side also counts `pendingWithdrawalReserve`, the withdrawals relayed but not yet paid. Core re-checks the bound after every mutating operation and reverts any that would break it. The check does not depend on the executor or the proof system, and it stays in Phase 2 as bug containment. Two caps bound what may leave of ZNN, QSR and any other token an embedded contract owns: `MaxBatchWithdrawal` per batch and `MaxWindowWithdrawal` per withdrawal window. User-issued tokens are uncapped, bounded by conservation and by the custody balance the runtime keeps for each contract. Developer fees sit outside these counters, so fee ZNN never backs a withdrawal and custody never pays a fee. Setting the caps with `SetAssetConfig` is what makes a capped token depositable for the domain; a user-issued token needs no setup. Release 0.1.1 has the per-batch cap only.

## 6. Outbox, `RelayMessage` and withdrawals

A contract withdraws by emitting an outbox message that names an L1 recipient, asset and amount. The executor commits a batch's messages under `outboxRoot`, a binary Merkle root, so Settlement needs no verifier for executor state. The unclaimed remainder of any deposit becomes a runtime-emitted refund message, so a contract cannot strand what it does not claim.

Each message has a unique `outboxId`, and Settlement's processed set makes delivery at-most-once. In Phase 2 acceptance is finality: `RelayMessage` proves a withdrawal against its batch's `outboxRoot` and pays it in the same call, under conservation, the withdrawal window and `PAUSE_RELAY` (S1). In Phase 1 `RelayMessage` registers the proven message from a `FINALIZED` batch into the domain's release queue, and the permissionless, rate-limited `ReleaseWithdrawals` crank pays out up to `MaxWithdrawalsPerUpdate` entries per momentum.

## 7. Executor registration and fees

Executors are pillars. Settlement holds one executor set, shared by every domain: each member is a pillar name plus the executor address that pillar chose to sign `SubmitBatch`. Members post no bond, and Core re-checks pillar activity at every submission. A pillar registers its own executor address with `RegisterExecutor` from its block-producing address. Proposers rotate round-robin per epoch and domain, with an open fallback for members after `T` momentums and a permissionless fallback after `T₂` (S2, S3). Release 0.1.1 has the rotation and the member fallback; with no proof to verify, it accepts a batch from an active member only.

Calls cost users L1 plasma and nothing else. Developers pay in ZNN for the two things that cost executors lasting work: `ChunkedInputFinalize` carries `total_size × znnPerByteOfPayload`, and `BuyStorage` carries `bytes × znnPerByteOfState` for prepaid storage quota. Fees are collected at the receive, held outside custody and never refunded. The `Update` crank settles one epoch per call: 30% is burned and 70% is credited to the submitting pillar's reward address, paid out by `CollectReward`. A fee conservation guard keeps payouts at or below collections. In Phase 1 an epoch settles only once its batches are final; Phase 2 has no finality wait. Proving has no fee of its own: operators pay for it out of pillar rewards and their share of these fees (R5).

## 8. The L1 state root

Version-3 momentums carry a header state root, activated by `StateRootSpork`, over every account's token balances and every embedded contract's storage, Settlement's included. The tree is `smt-v2`, the `common/trie` sparse Merkle core the executor also uses for L2 state, with one conformance vector set governing both; its proof format is [artifacts/smt-v2-proof-format.md](artifacts/smt-v2-proof-format.md). A client can therefore verify any Settlement value, such as a batch entry, a domain record or a custody counter, with a proof against a momentum header instead of trusting a node for the value. Each version-3 header also commits to the next election tick's producer schedule, so a light client that trusts one momentum hash proves later headers final under the finality rule ([clients/settlement-sdk.md](clients/settlement-sdk.md#how-it-trusts-a-momentum-header)); a header taken from a node with only its hash recomputed leaves that node trusted for which chain is canonical. The executor reads its input assignment the same way, so `OffchainExecutionSpork` activates only after `StateRootSpork`. The tree keeps SHA3-256 ([phase-2/SPEC.md](phase-2/SPEC.md) §10.2).

## 9. Administration

One global network-administrator address, `types.NetworkAdmin`, carried in the node binary, gates every admin method. Settlement stores no administrator of its own and exposes no method that changes it; moving the authority to a multisig or governance contract repoints the address outside Settlement.

The administrator controls Periphery only. The fee prices and the fallback delays (`SetPeripheryConfig`), a longer per-domain delay (`SetDomainConfig`) and an asset's caps (`SetAssetConfig`) take effect after a fixed `SoftDelay`. Shortening a per-domain delay waits out the delay it replaces. Registering a verifying key waits for the longer `AdministratorDelay`, and so does raising `MaxBatchWithdrawal` in release 0.1.1; that cap can never be lowered. Core rejects any value outside its hard bounds rather than clamping it. A runtime upgrade or key rotation runs under the runtime-upgrade delay, at least two epochs and in Phase 1 at least the withdrawal delay, as the users' exit window.

Emergency controls take effect immediately. `SetPause` (`Pause` in release 0.1.1) sets `PAUSE_SUBMIT` or `PAUSE_RELAY`, globally or per domain; a global `PAUSE_RELAY` also halts fee settlement. A pause lapses by itself after seven epochs, and for one epoch after it ends it cannot be set again. A domain's `PAUSED` status closes it to new value: only a `CallL2` with nothing attached still enters, so withdrawals stay open. The administrator can never alter a finalized root, reorder inputs, bypass a delay, or move custody or fees outside these rules. There is no escape hatch: the fallbacks advance a domain whose executors stall (S3). `SetApprovedDAModes` stays with the DA commitment (S4).
