# Ticket IMP-06 — Runtime-scoped identities and `InputContext` additions

**Status:** Draft · **Repos:** zeno (SPEC, EXECUTOR, wasm-vm), go-zenon (Settlement), zeno-executor
**Absorbed into:** `../SPEC.md` v2.0.0 §7, §4.8, which governs wherever this draft differs. Tickets: E01-04, E01-09 (`../tickets/epic-01-groundwork/`).
**Related:** `../../phase-1/SPEC.md` §9, §12, §27.5; `../SPEC.md` §4.8, §7, §25 step 1

## Problem
Two parts of the execution context are WASM rules written as protocol rules.

1. **Identities (§9).** `chain_id = SHA3-256("ZENON_WASM_L2:" || network_name)` and
   `caller = SHA3-256("L1_CALLER:" || raw_l1_address)` are stated for every runtime,
   and §9.2's native-form rule requires a runtime's native address to be a function of
   the hashed identity. An EVM runtime needs the raw 20-byte L1 address as `msg.sender`;
   a hash cannot give it back. The rule as written forbids the only mapping that keeps
   an EVM application working.
2. **Momentum position.** `InputContext` carries height, time and hash, but not where
   the input sits inside its momentum, nor how much plasma its account-block used. A
   runtime with a block model closes a block per momentum, and a runtime that prices
   gas from plasma needs the plasma figure. Both are L1 facts the executor already has.

## Proposal

### 1. The canonical L1 identity is the raw address
§9.2 is rewritten so that the protocol defines one thing: the L1 sender of an input is
its raw 20-byte address, carried as `InputContext.L1Sender` and, where an identity
field is 32 bytes wide, as the address left-padded with zeros. Everything derived from
it belongs to the runtime:

- The runtime defines its `caller` form for L1 senders and for contract-originated
  executions, and states that the two cannot collide.
- The runtime defines its contract identity and how a 32-byte `target_contract` maps
  to it. `CallL2.target_contract` stays `bytes32` in Settlement; the runtime reads it.
- The runtime defines its `chain_id`, if it has one, and its derivation.
- A runtime **MAY** use the raw address directly as a native identity. The collision
  bound it must state is then the address space itself.

The WASM runtime keeps every rule it has today, moved to its own section: hashed
`caller`, hashed `chain_id`, `ContractID` from deployer, index and `chain_id` (§12),
no native form. Nothing changes for a WASM contract.

### 2. What stays protocol-wide
- `L1Sender` is the raw address of the input's source account-block. Settlement proves
  it by admitting the input; the runtime never derives it.
- Outbox `L1_WITHDRAWAL` destinations are raw L1 addresses (§17); `TransferContractOwnership.new_owner`
  is a raw address (§27.5). Both already are.
- `contract_id` in `BuyStorage` and `TransferContractOwnership` is `bytes32`; its
  meaning is the runtime's.

### 3. `InputContext` additions
```
InputContext gains:
  MomentumInputOrdinal : u32   // 0 for the first input of the domain in this momentum, then +1
  UsedPlasma           : u64   // the source account-block's UsedPlasma
  InputKind            : u8    // from IMP-04
```

`MomentumInputOrdinal` is derived: it is `0` when `MomentumHeight` differs from the
previous input's, else the previous ordinal plus one. The executor computes it from the
input stream, and the Phase 2 guest recomputes it from the same stream. It needs no
Settlement change and no new record.

`UsedPlasma` and `L1Sender` are read from the account-block. For the guest to trust them, Settlement
must bind them: the input hash chain (`../SPEC.md` §4.8) folds
`UsedPlasma` beside momentum height, time and hash. Settlement holds the account-block
at the receive, so the value costs one `u64` in the record. In Phase 1 the executor
reads it from L1 directly, as it reads the momentum hash.

### 4. `MomentumInputCount` is not added
The assessment proposed a count of the domain's inputs in the momentum, so a runtime
could settle a block at its true end. Settlement cannot record it per input: it folds
each input at its receive, before it knows how many follow in the same momentum. The
guest cannot derive it either when a batch ends inside a momentum, which
`MaxBatchInputs` makes unavoidable.

The runtime therefore closes a block on the first input whose `MomentumHeight` is
higher than the open block's, and treats a batch end as nothing. Block-end work (fee
settlement, header fields) runs at the start of the next block over the previous
block's totals. A runtime that needs a block to close without a following input can
expose the close as a read-side view; the committed state closes it on the next input.

### Unchanged
- `MomentumHeight`, `MomentumTime`, `MomentumHash`, `GlobalInputIndex` and their rules.
- §27.5's canonical input encodings. The ordinal is derived and `UsedPlasma` enters the
  Q-1 record, not the input encoding.
- Every WASM identity value and every existing conformance vector.

## Trade-offs
- The WASM runtime's identity section grows and §9 shrinks. The SPEC gains a "per
  runtime" seam that every later runtime fills in; `wasm-vm/README.md` is the first.
- `UsedPlasma` adds one field to the Q-1 record, which Phase 2 has not fixed yet. This
  ticket adds a requirement to §4.8 rather than deciding it.
- A block model runs one input behind at its end. For a chain that derives one block per
  momentum, an empty momentum stream delays the close until the next input arrives.
  The assessment accepted this as the fallback; it is now the rule.

## Resolved (2026-11-06)
- The `target_contract` mapping is the runtime's and must be total (`../SPEC.md` §7); the SPEC says no more.
- `l1_sender` is folded into `InputRecord` explicitly (`../SPEC.md` §4.8), so the guest needs no account-block witness to learn the sender.

## SPEC edits
- `../../phase-1/SPEC.md` §9 (rewritten: protocol-wide context values and the per-runtime
  seam; `momentum_input_ordinal` and `used_plasma` added), §9.1 and §9.2 (moved to the
  WASM runtime section), §12 (`ContractID` derivation marked WASM), §13.3 (key derivation
  marked WASM), §17 (destination addresses unchanged, stated), §26 (replay protection
  wording no longer names `chain_id` for every runtime).
- `../../phase-1/EXECUTOR.md` §1 (`InputContext` struct), the input path (ordinal
  computation, `UsedPlasma` read).
- `../SPEC.md` §4.8 (`UsedPlasma` in the input record), §7, §25 step 1.
- `wasm-vm/README.md`: the WASM identity rules.

## Code touch points
- **zeno-executor** `domain/domain.go`: three fields on `InputContext`.
  `internal/input` (E2-17 path): compute the ordinal, read `UsedPlasma` from the
  account-block. `internal/simipc/messages.go`: carry them to the worker.
  `plugins/wasm`: no behaviour change; the hashed `caller` and `chain_id` stay where
  they are.
- **go-zenon**: no Phase 1 change. The Q-1 input record gains `UsedPlasma` when Phase 2
  introduces it.
