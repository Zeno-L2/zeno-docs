# ZVM as the second Zeno domain

**Status:** Assessment — informative. Its Zeno-side items are drafted as IMP-03 to IMP-07 and absorbed into `SPEC.md` v2.0.0; where this document and `SPEC.md` differ, `SPEC.md` governs. Nothing here is normative.
**Sources:** [phase-1/SPEC.md](../phase-1/SPEC.md), [phase-1/EXECUTOR.md](../phase-1/EXECUTOR.md), [phase-2/SPEC.md](../phase-2/SPEC.md) v2.0.0; ZVM `zvm-docs` `spec/SPEC.md` v0.3, `spec/DECISIONS.md`, `planning/FUTURE.md`; `zvm-core` (`derive`, `l2`, `rollup`), `zvm-node`, `zvm-relayer`, all at their first public release (2026-10-20).

ZVM ([Zenoglyphs-VM](https://github.com/Zenoglyphs-VM)) is a based EVM rollup on the Network of Momentum: NoM orders the inputs, a derivation node turns each momentum into one EVM block, and an OP Stack execution client runs it. Its owner wants ZK validity proofs and a trustless exit, which is what Zeno's Settlement provides, and has proposed building ZVM as a Zeno domain. This document identifies what blocks that today, what Zeno changes to make it easy, and what ZVM has to change. Neither system is live and nothing is deployed outside devnets, so there is no migration.

## 1. Summary

ZVM fits the Zeno model, and fits Phase 2 better than the WASM runtime does.

- ZVM is already based: NoM orders, a pure function derives, nobody sequences. That is Zeno's canonical input stream. ZVM's derivation code (`zvm-core/derive`, about 3,500 lines) is the EVM domain's input decoding and admission logic, nearly as it stands.
- ZVM's own roadmap prefers validity proofs with an inbox accumulator bound to the batches NoM ordered (`FUTURE.md` item 15). Zeno's input hash chain (`SPEC.md` §4.8) is that accumulator, generalised to every domain.
- Proving EVM execution is the best-measured zkVM workload (revm in SP1 and RISC Zero; OP Succinct proves OP Stack blocks in production). Zeno's WASM proving cost (R2) is still unknown.
- Under Zeno, ZVM retires its whole trust surface: the FROST committee, the vault, payout markers, the burn and plasma mirrors and the withdrawal fee that funds them. Deposits become Settlement custody; withdrawals become outbox messages Settlement releases.

Three things are new work rather than re-homing: an EVM state database backed by Zeno's SMT, ZVM's block model inside Zeno's per-input STF (§4), and a read side that keeps ZVM's applications working (§6).

## 2. The two systems side by side

| ZVM today | Under Zeno | Change | Owner |
|---|---|---|---|
| Inbox `z1zvm…` (unspendable address, type byte `0x13`) | `CallL2(domainId, target, plasma_limit, payload)` to Settlement | Relayer and web client build a Settlement call instead of a raw data send | ZVM |
| Message types `0x01`–`0x04` (native call, relayed batch, chunk, assemble) | `CallL2.payload`, decoded by the plugin | None to the bytes; chunking see §3 B1 | — |
| Vault deposit under committee custody | `Deposit` or payable `CallL2`; custody in Settlement; the plugin mints `amount × 10¹⁰` natively | Plugin maps the deposit to the OP deposit transaction; `claimed_deposit` is the full amount | Both |
| `ZVMBridge.withdrawZNN/QSR` → committee payout, 25 bp fee | Plugin turns the contract's withdrawal event into an `L1_WITHDRAWAL` outbox message | `ZVMBridge` shrinks to lock-and-emit; `markPaid`, the fee and the anomaly handling go | ZVM |
| Burn-to-inbox buys native gas (D9) | No burn: ZNN sent to Settlement is custody | Gas is priced from `used_plasma` (`SPEC.md` §7), capped by the domain's `max_input_gas`; the boost lane is dropped or re-specified | ZVM |
| Relayed batch lane with EIP-1559 fees in L2 ZNN | Unchanged inside the EVM; the batch arrives as a `ChunkedInputFinalize` and pays Zeno's per-byte fee in ZNN (`SPEC.md` §9.3) | Priority fees accrue to a fee vault and are credited to the batch submitter at batch end; the base fee burns through a system `L1_WITHDRAWAL` (IMP-07) | ZVM |
| op-reth executes over the Engine API | The EVM runs inside the STF (geth `core/vm` in a Go spike; revm in `runtime-evm` for Phase 2) | op-reth becomes a read replica (§6) | ZVM |
| "The engine has the last word" (D12) | The plugin applies each transaction itself; a refused transaction is skipped deterministically | D12 goes | ZVM |
| One momentum is one block, empty momentums included | Block boundary derived from `MomentumHeight` changes between inputs | Empty momentums become virtual blocks (§4) | ZVM |
| Own NoM devnet (chain 70/71, D4), reorg handling, `finalityDepth` labels | A domain on the Zenon network that hosts Settlement; the executor consumes confirmed momentums only | Reorg handling goes; the chain restarts on the shared network | ZVM |
| `L1Block` predeploy carries height, hash, timestamp | `InputContext` carries the same three | None | — |
| 20-byte address is both the NoM and the EVM address (D6) | `l1_sender` is the protocol identity (`SPEC.md` §7); the hashed `caller` is a WASM rule (Part C §C.3) | Done: IMP-06 | Zeno |
| Chain id `7_340_400 + L1 chain id` | Runtime-defined (`SPEC.md` §7) | Done: IMP-06 | Zeno |
| `vectors/vectors.json` golden encodings | The domain's execution conformance vectors | Carry over; add SMT mapping vectors | ZVM |

## 3. Blockers

What stops ZVM from running as a Zeno domain today, in the order they decide the design. Each has one owner and one fix.

**B1 — Per-input limits are sized for one WASM call.** `MaxCallPayload` is 8 KiB, `MaxEventsPerExecution` 64, `MaxEventDataSize` 1 KiB, `MaxExecutionResult` 32 KiB and `MaxStateValueSize` 16 KiB. One ZVM input is a relayed batch of tens of signed transactions with their logs, up to 16 KiB on the wire and 512 KiB assembled from chunks; an EVM contract's code is 24 KiB (EIP-170). Chunking in Zeno exists only for WASM deployment (`DeployContractStart/Chunk/Finalize`, with `code_hash` records in Settlement). *Fix (Zeno):* per-domain limits (IMP-03, `runtimeConfig`) and a runtime-neutral chunked input (IMP-04). Drafted.

**B2 — The first batch's `preStateRoot` is fixed by `runtimeKind`.** SPEC §19 gives the WASM domain a zero genesis root. An EVM genesis has predeploys and an allocation, so its root is non-zero and per chain. *Fix (Zeno):* `genesisStateRoot` in `RegisterDomain` (IMP-05). Drafted. Settlement stores and never checks it; the executor checks it at worker start. A ZVM plugin that writes its predeploys as system writes on its first input may register the zero root instead.

**B3 — Identity derivations are WASM rules written as protocol rules.** Phase 1 SPEC §9 derives `chain_id = SHA3("ZENON_WASM_L2:"…)` and `caller = SHA3("L1_CALLER:"…)`, and the native-form rule requires a runtime's native address to derive from the hashed identity. ZVM uses the raw 20 bytes as `msg.sender`, which a hash cannot recover. *Fix (Zeno):* the canonical identity of an L1 caller is the raw address; each runtime defines its derived forms and states the collision bound (IMP-06). Drafted.

**B4 — A block model inside a per-input STF.** Zeno applies one input at a time and never tells the runtime whether an input is the last of its momentum. ZVM closes a block per momentum and settles fees at block end. *Fix (both):* the plugin derives block boundaries from `momentum_height` (§4 below); Zeno adds `momentum_input_ordinal` to the context (IMP-06). **No `MomentumInputCount`:** Settlement folds each input at its receive before it knows how many follow, and the guest cannot derive the count when a batch ends mid-momentum, so block-end work runs at the start of the next block. ZVM makes empty-block hashes independent of momentum hashes it never sees.

**B5 — One Go build, two go-ethereums.** zeno-executor pins go-zenon, whose imported packages compile against go-ethereum v1.10.22; ZVM pins op-geth v1.101702.2 (geth 1.17). Go allows one `github.com/ethereum/go-ethereum` per build. *Measured (2026-11-05):* a scratch module holding both fails at two lines, both in go-zenon's `rpc/server` (`metrics.go:38`, `handler.go:459`: `metrics.Timer` became a struct in geth 1.15), which reaches the executor-side closure only through `common/errors.go`'s import of `server.Error`. Everything else — `accounts/abi`, `common`, `hexutil`, `crypto/secp256k1`, op-geth's `core/vm` and `core/state` — compiles together. *Fix (go-zenon):* move the `Error` interface into `common`, or remove go-ethereum from go-zenon altogether (tracked outside Zeno). After either, the EVM worker is its own Go module importing go-zenon with `replace go-ethereum => op-geth`; no lean shared module is needed. Phase 2 removes the question regardless: the STF crate reimplements the SMT in Rust.

**B6 — No Ethereum JSON-RPC on the Zeno side.** `zvm-explorer`, `zvm-nft` and `zvm-glyphswap` speak `eth_*` through viem and read `zvm-node`'s API. Building `eth_call`, `eth_estimateGas` and `eth_getLogs` over the executor gateway is the largest optional cost. *Fix (ZVM):* keep `zvm-node` and op-reth as a read replica fed from Zeno (§6). Decided on the Zeno side: Zeno's read API is not extended for `eth_*`.

**B7 — Economics.** ZVM's native lane prices gas by a ZNN burn (D9) and its withdrawals pay a fee to the vault; Zeno keeps calls free to users, holds attached value in custody and charges developers for deployment and storage through `BuyStorage` per `contract_id`, a quota model the EVM has no notion of. *Fix (both):* ZVM drops the burn lane and the withdrawal fee. Zeno's answer is two fee layers (IMP-07, `SPEC.md` §9.3): Settlement charges per input (the chunked-input per-byte fee) on every runtime, and a runtime's own fees are custody movements — priority fees credited to the batch submitter, the base fee burned on L1 through a system outbox message. `runtimeConfig.storageFees = RUNTIME` exempts the EVM domain from `BuyStorage`. ZVM's finding that free native calls needed a burn to price gas is evidence for Q-2.

Not a blocker: **the hash.** The L2 SMT is SHA3-256 because it shares `common/trie` with the L1 state root. An EVM domain would naturally use keccak-256; the two differ only in padding over the same keccak-f[1600] permutation, so a zkVM's permutation precompile serves both. R3 measures SHA3-256 through that path.

## 4. What Zeno changes

Each change is runtime-generalising, not EVM-specific branching. All are drafted in [phase-2/improvements/](../phase-2/improvements/README.md) and absorbed into `SPEC.md` v2.0.0; the mapping is given per item.

1. **Per-domain execution limits** → IMP-03, `SPEC.md` §9.2, §21.13. A new `runtimeConfig` field (not `profileConfig`, which stays the verifier arm), folded into `stfSpecHash`: payload, events, event data, execution result, state value, input gas. Keep global only what Settlement enforces: `MaxDataLength`, `MaxOnChainCommitmentSize`, `MaxBatchInputs`, `MaxAssetsPerBatch`, the withdrawal cranks.
2. **Generic chunked input** → IMP-04, `SPEC.md` §8.2. `ChunkedInput{Start, Chunk, Finalize}`; only the finalize is an input, delivered as a call with the assembled bytes; the finalize carries the per-byte fee; WASM deploy and upgrade move behind a reserved `WASM_DEPLOYER` target; input kinds 2–5 are retired.
3. **`genesisStateRoot` in `RegisterDomain`** → IMP-05, `SPEC.md` §6. Settlement compares the first batch's `preStateRoot` against the registered value and never derives it; the executor checks it.
4. **Scope the identity rules to the WASM runtime** → IMP-06, `SPEC.md` §7, Part C §C.3. The canonical L1 identity is the raw address; a runtime defines its own `chain_id` and derived forms.
5. **Execution-context additions** → IMP-06, `SPEC.md` §7, §4.8. `momentum_input_ordinal` (derived) and `used_plasma` (bound by Settlement in the input record). `MomentumInputCount` is not added (B4).

6. **`runtimeKind = EVM`** → IMP-05, `SPEC.md` §21.11. `EVM = 1`; the registration clamp no longer pins `runtimeKind`, so an EVM domain registers on a devnet without a Settlement release.
7. **Fee policy** → IMP-07, `SPEC.md` §9.3. Two layers; one `storageFees` field. The EVM fee market pays the batch submitter's L2 identity and burns on L1; no new Settlement mechanism.
8. **Withdrawal caps inside a VM.** Open. User-issued tokens are uncapped (IMP-01), but ZNN and QSR keep `MaxBatchWithdrawal`. An EVM contract cannot see the cap; the plugin injects it as a system write at block start, or rejects over-cap withdrawals in the outbox step. Decide in the plugin spike.
9. **Dependency isolation per worker** (B5): one Go module per domain worker. The shared dependency is go-zenon itself once `common` stops importing `rpc/server`.

**The block model (B4), on the plugin side.** Block `n` is momentum `S + n − 1`. The plugin keeps the open block's header fields (base fee, gas used, the 256-entry `BLOCKHASH` ring) under reserved SMT paths. On the first input whose `MomentumHeight` exceeds the open block's, it closes the block and catches up over the empty momentums with the EIP-1559 closed form at `gasUsed = 0`. The `L1Block` system deposit stays the first transaction of each block, built from `InputContext`. Fee settlement runs at the start of the next block over the previous block's totals; a batch end is not a block end (`SPEC.md` §7).

## 5. What Zeno needs from ZVM

1. **Settlement as the inbox.** The relayer and the web client build `CallL2` to Settlement with the message bytes as payload; the inbox and vault addresses go. Chunked payloads use Zeno's chunked input once item 2 lands.
2. **`ZVMBridge` reduced to lock-and-emit.** The withdrawal becomes an event the plugin turns into an outbox message; `markPaid`, the withdrawal fee, `PayoutAnomaly` and the committee (`zvm-bridge`, the FROST ceremony, the payout markers) are deleted. QSR becomes a Settlement-custodied asset like ZNN.
3. **Derivation rule changes in the ZVM spec.** Empty-block hashes independent of unseen momentum hashes; fee settlement at the Zeno block end; no burn lane and no boost, or a Settlement-compatible replacement; no `finalityDepth` labels and no reorg path, since the executor reads confirmed momentums only.
4. **One chain, on the Zenon network.** ZVM leaves its own NoM devnets (D4) and restarts as a domain on the network that hosts Settlement. The derivation start height and genesis change; the chain id formula becomes a runtime choice under item 4.
5. **`zvm-node` as a read replica** fed from Zeno (§6), with the viem chain definition and the relayer endpoint as the only application-side changes.
6. **Vectors.** `vectors/vectors.json` carried over as the EVM domain's execution conformance vectors, extended with the SMT state mapping.

## 6. Keeping ZVM's applications working

The decision is to keep a ZVM node for the `eth_*` endpoints rather than extend Zeno's read API. The plugin's per-input effects carry the block's final transaction list, system transactions included, so a block can be rebuilt from Zeno's execution data alone. `zvm-node` derives blocks from that data, or from NoM with the same `derive` code checked by its existing `compare` command, and feeds op-reth over the Engine API as it does today. The EVM is deterministic, so op-reth reaches the same receipts and logs; its Merkle-Patricia `stateRoot` is irrelevant to Settlement, which commits the SMT root.

The risk is two EVM implementations having to agree: the STF's EVM and op-reth's. In Phase 2 the STF uses revm, the same EVM op-reth runs. ZVM's vectors and `compare` tooling are the gate.

## 7. Sequencing

1. **Improvement drafts first.** Done: IMP-03 to IMP-07 are drafted and absorbed into `SPEC.md` v2.0.0. Their Settlement and executor changes land against the Phase 1 executor first (`SPEC.md` §25 step 1), so ZVM can build in parallel.
2. **ZVM builds in parallel.** With those changes specified, ZVM makes the §5 changes against the Phase 1 executor: a Go EVM plugin spike (geth `core/vm`, state database on the SMT, block model) that produces the EVM domain's vectors and proves the seams. The spike is replaced in Phase 2 but its vectors are not.
3. **Phase 2 proper.** The Rust STF crate, `runtime-evm` as a revm wrapper plus the Rust port of `derive`, the zkVM guest and prover, Settlement verification. The EVM domain is the second verifying key in the registry.

Throughput is bounded by NoM in both systems, because every input is an account block. ZVM measured that dynamic plasma costs its relayed lane about five times its throughput, with `maxBasePlasmaInMomentum` as the governing number; the same bound applies to Zeno inputs and is worth measuring before Phase 2 sets `T` and `T₂` (Q-10). Relayer-posted batches are also a candidate pattern for Zeno itself, not only for the EVM domain.

## 8. Effort

Rough sizes, one experienced developer each. The EVM proving path depends on R1.

| Piece | Repository | Size | Notes |
|---|---|---|---|
| SPEC and improvement drafts, §4 items 1–7 | zeno-docs | Done | IMP-03 to IMP-07; `SPEC.md` v2.0.0 |
| Settlement changes, §4 items 1–3 and 6–7 | go-zenon | Small–medium | `runtimeConfig`, chunked input (a spork), `genesisStateRoot`, `EVM` ordinal, `storageFees` check; land first (`SPEC.md` §25 step 1) |
| Go EVM plugin spike | zeno-executor or its own module | 3–5 weeks | Port `derive` into `DecodeInput` and `Apply`; geth `core/vm` with a state database on the SMT; the block model |
| `runtime-evm` crate | `zeno-stf` | 5–8 weeks after `core/` exists | revm, the Rust port of `derive` (about 3,000 lines), the SMT `Database` |
| Relayer and web client to Settlement calls | zvm-relayer, zvm-core | 1 week | Encode `CallL2`; drop inbox and vault addresses |
| `ZVMBridge` reduction, committee removal | zvm-node contracts, zvm-bridge | 1–2 weeks | Mostly deletion |
| `zvm-node` as read replica | zvm-node | 2–3 weeks | Engine feed from Zeno-derived blocks; index and API unchanged |
| ZVM spec changes (§5 item 3) | zvm-docs | Days | ZVM owner's decisions |

Not counted: the zkVM prover integration (R1, R4), shared with the WASM domain.

## 9. Decisions

| Owner | Decision |
|---|---|
| Zeno | Done: §4 items 1–7 drafted and specified. Open: item 8 (caps inside the VM) |
| ZVM | Accept the loss of the burn lane and boost, or propose a Settlement-compatible replacement; accept virtual empty blocks; agree the read-replica architecture; retire `zvm-bridge` and move to the Zenon network |
| Joint | Decided: geth `core/vm` for the Phase 1 spike; revm in `runtime-evm` for Phase 2 |

## 10. Unverified

- ~~The op-geth and go-zenon dependency build (B5).~~ Verified 2026-11-05 on go-zenon `feature/settlement` @ 938fca3: two errors, both `rpc/server` (§3 B5).
- ZVM throughput under Zeno's `MaxBatchInputs = 64` per `SubmitBatch` and one commitment per account block.
- The size of the derivation port; `zvm-core/derive` is about 3,500 lines of Go including tests.
