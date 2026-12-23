# R5 — Who pays for proving?

**Status:** Decided 2026-11-08 — **executor operators carry the proving cost.** No new fee is introduced. The operator is paid by what already exists: pillar rewards and the operator share (70 %) of the Settlement layer-one fees (§9.3). **Backup, not built now:** a per-domain proving budget funded by the domain owner (option C below), to be specified if operator revenue does not cover proving once mainnet volume is known. Calls stay free to users (DT-8); no withdrawal fee.
**Spec:** `../../phase-2/SPEC.md` §9.3 (Q-2), §16.5, Part D §D.6
**Answers:** Q-2 closed; Q-4 stands (prove every batch)
**Inputs:** R2 measured cost (`R2-wasm-proving-cost.md` §4–§7)

## Cost to an operator (from R2)

- One prover machine on the proposed tier `R2` (DigitalOcean 8 vCPU / 32 GB, ≈ $0.35 per hour) serves every domain the executor runs; a 16 GB machine with swap also works at ≈ 1.5–2× the time.
- Fixed: ≈ $250–300 per month per prover machine, whether or not batches are full. The executor node itself is one process on the same or another machine.
- Marginal: ≈ 24 minutes of machine time per full 64-input batch ≈ $0.14 per batch ≈ $0.002 per input. Capacity ≈ 60 batch-proofs per day per machine, shared across the operator's domains; a second machine doubles it.
- No layer-one data fee exists: the `SubmitBatch` send is plasma (fused QSR), not a token spend. Proving is the only token-denominated operating cost, where for Ethereum rollups it is the smallest one (Polygon zkEVM: ≈ $0.003 per transaction, under 2 % of batch cost, data availability 90 %+ — [Chaliasos et al., IACR 2024/889](https://eprint.iacr.org/2024/889.pdf)).

## How other systems pay for it

| Model | Who | Examples | Notes |
|---|---|---|---|
| Per-transaction gas price that includes proving plus a share of fixed batch overhead | users | zkSync Era, Scroll, Polygon zkEVM, Starknet | zkSync: `FAIR_L2_GAS_PRICE` covers "proving and executing one unit of gas" and batch sealing, amortised over batch capacity ([zkSync fee model](https://docs.zksync.io/zksync-protocol/rollup/fee-model/how-l2-gas-price-works)). Proofs aggregated (Polygon: median 20 batches per L1 proof) |
| Operator carries it, recovered from application revenue | operator / app | StarkEx apps (dYdX v3, Immutable), Loopring | Loopring charged a withdrawal fee in early versions to cover exit proofs; later moved the cost elsewhere |
| Prover market, proposer buys the proof | block proposer | Taiko, Boundless | Needs liquid demand to price |

## Options considered

| | Who pays | Verdict |
|---|---|---|
| A. ZNN gas price on `CallL2` | users | Rejected: breaks DT-8 and the feeless UX; needs a price oracle |
| B. Proving surcharge in the layer-one fees | developers | Already the DT-8 shape, but deploy and storage fees are one-off while proving is a steady cost; covers it only at high deploy volume. Kept as what it is: the operator's 70 % share |
| C. Per-domain proving budget: `provingFeePerBatch` (Periphery, Core-bounded) paid from a domain `provingBalance` to the submitting executor at `SubmitBatch`; anyone may fund it; intake pauses when empty, exits unaffected | domain owner | **Backup.** Matches the cost shape and keeps calls free; not specified now |
| D. Protocol emission to executor pillars | network | Outside Zeno's remit; subsidises idle domains. Not pursued; existing pillar rewards are the relevant revenue |
| E. Withdrawal fee | users on exit | Rejected: taxes the path that must always stay open (S2) and scales with exits, not execution |
| **Operators carry it (decided)** | executor operators | Executors are pillars with reward income and the 70 % fee share; a prover box is a bounded, known operating cost like the node itself; revenue scales with usage. Reviewed when mainnet volume is known; C is the fallback |

## Consequences
- §9.3 Q-2 closes: no token fee on `CallL2` or `Deposit`; no proving fee field in the domain record.
- Executor hardware requirement (§16.5, D.1) states the prover box and its monthly cost alongside the node.
- Trigger for the backup: if, after mainnet activation, the fee share plus rewards do not cover an operator's prover cost at the observed batch rate, option C is specified as an IMP and lands as a Periphery change (no Core change needed beyond the `SubmitBatch` payout).

## Limits of the decision
- Fee revenue follows fee-bearing inputs only: chunked inputs and storage purchases (§9.3). A `CallL2` or a `Deposit` pays no fee, so a domain's proving load can grow while operator revenue does not. Pillar rewards do not vary with Zeno usage.
- A short `CallL2` costs its sender the method's flat plasma (52 500, inside the proof-of-work ceiling) whatever its `plasma_limit` (§9.1), and one input at `max_input_gas` is ≈ 9.5 min of core proving. Admission is priced for layer-one traffic, not for proving work. Open as a decision.
- The `T₂` submitter is paid nothing: its batch's fees are burned (§6.2). The permissionless fallback is served by a party with its own reason to advance the domain, such as a user exiting.
- A withdrawal is an input and needs a proof like any other. An empty option C budget stops payment, not the need for a prover, so "exits unaffected" holds only while someone proves them.
- Option C, if specified, pays per input or per bounded unit of work, never a flat amount per batch: a flat amount pays 64 times for 64 one-input batches where one batch would do. Its design also states what a sender and a submitter gain together from an input sent only to be paid for.

The last three points are from tminusz's external research paper "Sustainable Proving Economics Without User Fees" (version 0.3, 2026-11-29).
