# Ticket IMP-07 — Two fee layers: Settlement fees per input, runtime fees as custody movements

**Status:** Draft · **Repos:** zeno (SPEC), go-zenon (Settlement), zeno-executor
**Absorbed into:** `../SPEC.md` v2.0.0 §9.3, §11.4, §12.3, §21.4, §21.13, which governs wherever this draft differs. Tickets: E01-01, E01-07 (`../tickets/epic-01-groundwork/`).
**Related:** `../../phase-1/SPEC.md` §10.7, §13.8, §18.3, §22.4; `../SPEC.md` §9.3, Part D §D.6; IMP-03, IMP-04

## Problem
DT-8 fixes one developer-fee model: deploy and storage fees in ZNN at the L1 receive,
30% burned, 70% to the operator, calls free to users. The storage half is a prepaid
quota per `contract_id` (`BuyStorage`, §13.8), which exists because WASM contracts hold
no protocol balance.

A runtime with its own fee market does not fit the storage half. An EVM prices storage
and execution in gas paid from L2 balances; it has no quota, and its contracts are not
Zeno `ContractID`s. Forcing `BuyStorage` onto it means a second accounting of the same
resource. Dropping Settlement fees for it means its operators earn nothing from the
split and nothing is burned.

The question is how a runtime's own fees and Zeno's fee purposes (burn, operator
revenue) coexist without a fee rule per runtime in Settlement.

## Proposal

### 1. Layer one: Settlement fees are per input, for every runtime
Settlement charges fees on inputs, never on what a runtime does with them:

- `ChunkedInputFinalize`: `total_size × znnPerByteOfPayload` (IMP-04).
- `BuyStorage`: `bytes × znnPerByteOfState`, on domains whose storage is quota-priced.

Both go through §10.7 and §22.4 unchanged: `totalFeesCollected`, `FeeBurnShare`
burned, the rest to the pillar whose batch carries the input. This layer is identical
for every runtime and is where DT-8's burn and operator revenue are guaranteed.

### 2. One `runtimeConfig` field: `storageFees`
```
storageFees : u8   SETTLEMENT_QUOTA = 0   // BuyStorage buys quota; §13.8 applies
                   RUNTIME          = 1   // the runtime prices storage itself
```
Added to the `RuntimeConfig` encoding of IMP-03. Settlement rejects a `BuyStorage` at
its receive for a domain with `storageFees = RUNTIME`, the same read it makes for
`max_call_payload`. The WASM domain registers `SETTLEMENT_QUOTA`; an EVM domain
registers `RUNTIME`.

### 3. Layer two: runtime fees are custody movements
A runtime that charges fees in L2 balances charges them in custodied assets, so every
fee is a balance move inside the `(domain, asset)` conservation of §18.3. The SPEC
states three rules and nothing else:

1. **Operator revenue is paid to the batch submitter.** Fees the runtime collects for
   operators accrue in runtime state and are credited, at the end of each batch, to the
   L2 identity of the executor that submits that batch. `apply_batch` receives the
   submitter's executor address as an argument (`../SPEC.md` §3); under
   `ZK_VALIDITY` the proof's public outputs already carry it (S2, IMP-02 §4). The
   operator withdraws through the ordinary outbox.
2. **A runtime burn is an L1 burn.** Fees the runtime burns leave custody through an
   `L1_BURN` outbox message (kind 2), emitted as a system message at the runtime's
   block or batch end; on relay Settlement sends `Burn` to the token contract. Burned
   L2 balance never stays locked in Settlement custody, so `totalDeposited` keeps
   meaning deposits.
3. **The runtime's fee rule is part of its STF.** Rates, who pays, and when, are
   pinned by `stfSpecHash` like every other rule of the runtime. Settlement does not
   read them.

For the EVM: base fee burned under rule 2, priority fee to a fee-vault contract and
credited under rule 1. A native-lane call that pays plasma only prices its gas from
`UsedPlasma` (IMP-06) and stays free in ZNN.

### 4. The `apply_batch` signature
`apply_batch(prev_root, inputs, submitter)` replaces `apply_batch(prev_root, inputs)` in
`../SPEC.md` §3. The WASM runtime ignores the argument today. In Phase 1 the executor
passes its own executor address.

### Unchanged
- `FeeBurnShare` and the epoch settlement of §22.4 for layer one.
- Calls free to users in ZNN (DT-8). Layer two charges in L2 balances a user chose to
  deposit or earn; the native lane stays free.
- §13.8 for `SETTLEMENT_QUOTA` domains.

## Trade-offs
- Operator revenue differs per domain: 70% of input fees on a WASM domain, the
  runtime's priority fees plus 70% of input fees on an EVM domain. Executors serve every
  domain, so revenue aggregates per pillar; parity per domain is not a goal.
- Rule 1 pays the submitter, not the executor that executed the block, because only the
  submitter is an L1 fact. Under round-robin (IMP-02) they are the same pillar most of
  the time; under the fallback the fallback submitter earns the batch.
- A system `L1_WITHDRAWAL` per block for the burn is one outbox message per block,
  bounded by `MaxOutboxPerExecution` through the same path as any other message.
- Q-2 (what pays for proving) stays open. Layer two gives an EVM domain a revenue lever
  that a WASM domain lacks; R5 decides whether a WASM call price is needed.

## Resolved (2026-11-06)
- Runtime burns use a new outbox kind `L1_BURN` (kind 2): on relay, Settlement sends `Burn` to the token contract, exactly as it burns its own fee share (`vm/embedded/implementation/settlement.go:80-90`). Supply falls; nothing is parked at an unspendable address.
- The operator share is credited to the submitter's L2 identity; the operator withdraws through the ordinary outbox.
- No `inputFees` switch; the per-byte fee is uniform (IMP-04).

## SPEC edits
- `../../phase-1/SPEC.md` §10.7 (two layers; `BuyStorage` scope by `storageFees`), §13.8
  (applies to `SETTLEMENT_QUOTA` domains), §17 (system outbox messages for burns), §18.3
  (fee movements are balance moves inside conservation), §22.4 (layer one only),
  §27 (`RuntimeConfig.storageFees`).
- `../SPEC.md` §9.3 (the two layers), §3 (`apply_batch` gains `submitter`), Part D §D.3
  (submitter in public outputs serves rule 1), Part D §D.6 (Q-2).

## Code touch points
- **go-zenon** `vm/embedded/implementation/settlement.go`: `BuyStorage` admission reads
  `storageFees` from the domain record. `definition/settlement.go`: the enum.
- **zeno-executor** `domain/domain.go`: `storageFees` on `RuntimeConfig`; the batch
  driver passes the executor address into the apply call. `plugins/wasm`: accepts and
  ignores it.
