# R5 — Who pays for proving?

**Status** Draft cost and incentive model with host measurements for one synthetic checkpoint.

**Spec** [Phase 2 §5 and §6](../../phase-2/SPEC.md#5-research-items)

## Findings

Phase 1 funds the settled reward from deployment and storage fees, with 30% burned and 70% credited. An ordinary call has an authorized L2 gas budget and pays its L1 account-block plasma. These are separate ledgers. A prover who serves a busy call-only domain needs a revenue source that scales with the work. [Phase 1 fee settlement](../../phase-1/SPEC.md#224-fee-settlement)

## Batch cost and payment

Measure native execution and witness preparation, proof generation and wrapping, DA delivery, L1 submission, retry work, and capacity reserved for fallback. Use one accounting currency at a dated exchange rate for comparisons. Record fused QSR as resource collateral with an opportunity cost. Separately measure the cost and latency of any PoW contribution. Report median and tail cost per accepted batch and per input under light and saturated load, including wasted work when different provers attempt the same cursor.

For a batch with total cost `C`, other operator revenue `R` and `G > 0` metered service units, compute the uncovered cost `U = max(0, C - R)`. Express `U` and every fee amount in ZNN base units under the selected cost assumptions. The continuous approximation `U / (0.70 × G)` applies when the new fees follow the active Phase 1 Pillar rule.

For an exact whole-unit quote under that rule, let `B` be the gross pending fee already in the same Pillar and epoch bucket. The credited amount of a settled eligible bucket is `credit(x) = x - floor(30 × x / 100)`. Choose the smallest nonnegative rate `q` such that `credit(B + q × G) - credit(B) >= U`, subject to the pending amount limit. This uses marginal credit within the bucket. An ineligible Pillar receives zero credit at settlement. The proposed S3 beneficiary policy needs its own quote once its rules are selected.

Include fixed work for deployment and the cost of admitted inputs that fail execution. A fee based on successful contracts alone would skip work performed on failures. The reference compares the integer quote against direct enumeration over 3,000 synthetic cases. The cases cover every bucket rounding residue, multiple uncovered costs and service-unit counts. Separate tests check eligibility and the pending amount limit. [Fee reference and resource checks](https://github.com/edgepillar/zeno-phase2-experiments/blob/16d6428051e095230161c66bf58cb562e834239d/research/proving/proving-fees.test.mts)

| Option | Conditions to test |
| --- | --- |
| Service charge on calls | Bind collection and refunds to authenticated inputs. Check low-value calls and failures against measured proving costs. |
| Surcharge on deployment and storage | Test recurring call-heavy domains whose developers rarely deploy or buy storage. |
| Domain subsidy or prover marketplace | Price capacity and availability during bursts. Specify who can fund fallback and who receives the batch reward. |

### Host measurements for the pinned checkpoint

Batch 1 covers one synthetic input in `[3, 4)`. Both hosted Linux jobs ran
one initial process and 20 repeated processes per stage. The draft replay
used the published seeds and reproduced the pinned 3,780-byte stream. SP1
v6.10.0 executed the same bound witness and checked the 636-byte claim
byte-for-byte. Every execution reported 10,020,683 guest clock units.

| Runner | Stage | Median wall (ms) | Observed p95 wall (ms) | Maximum process RSS (MiB) |
| --- | --- | ---: | ---: | ---: |
| Linux amd64 | Draft witness replay | 250 | 260 | 96.7 |
| Linux amd64 | SP1 guest execution | 120 | 130 | 107.2 |
| Linux arm64 | Draft witness replay | 310 | 310 | 94.2 |
| Linux arm64 | SP1 guest execution | 255 | 260 | 86.5 |

The table summarizes the repeated samples from one runner allocation per
architecture. Wall time includes process startup and input reads. The
witness measurement starts from retained seeds. The execution measurement
starts from the verified ELF and bound inputs. Dependency installation,
compilation and fixture staging were completed before sampling. Proving,
wrapping, DA delivery, L1 inclusion and a service price remain open.
[Sample records and input pins](https://github.com/edgepillar/zeno-phase2-experiments/blob/3322bbe188136a9adf07f1b8fe267505844d2ce4/research/proving/sp1-plonk/checkpoint-host-cost-results.json)

The [expanded R2 matrix](R2-wasm-proving-cost.md#checkpoint-execution-measurements)
adds the two- and three-input head ranges on the same guest. Every witness
replay validates the full four-input seed before slicing the requested
range. The matrix repeated the one-input execution at 200 ms on amd64 and
220 ms on arm64. These figures came from different runner allocations than
the earlier one-input table. Use the reported per-range elapsed time and RSS as workload
observations.
[All repeated host samples](https://github.com/edgepillar/zeno-phase2-experiments/blob/6721f442cf8361639a073c893b21915edd47fbb2/research/proving/sp1-plonk/checkpoint-matrix-results.json)

### Aggregate execution work across deployment partitions

The 17-input lifecycle used 2.629 billion guest clock units as one
batch and about 4.112 billion across three compiler-limited batches.
Adding a 50,000-byte witness cap changed where the first call was
included and reduced the largest batch workload to 1.565 billion.
Include aggregate execution work and the largest batch in the cost
model. These fixture measurements cover guest execution. Proof and
wrap latency, runner cost, and fee pricing remain open.
[Partition results](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/deployment-partition-results.json)

## Permissionless fallback

The following estimates use zero existing fusion and the legacy conversion of 2,100 plasma per fused QSR. The mixed case assumes the full legacy PoW allowance of 94,500 plasma. Each row excludes a verifier surcharge and assumes the resulting plasma is available for the send.

| Envelope | ABI data | Plasma before proof verification | Full fusion | Full PoW allowance plus fusion |
| --- | ---: | ---: | ---: | ---: |
| R1 trial, 16 assets, estimated 868-byte proof | 2,948 B | 221,464 | 106 QSR | 61 QSR |
| R1 trial, 16 assets, measured 964-byte proof size | 3,044 B | 227,992 | 109 QSR | 64 QSR |
| Candidate `SubmitValidityBatch(bytes,bytes)`, 0 assets, 964-byte proof | 1,668 B | 134,424 | 65 QSR | 20 QSR |
| Candidate `SubmitValidityBatch(bytes,bytes)`, 16 assets, 964-byte proof | 3,204 B | 238,872 | 114 QSR | 69 QSR |

The candidate sizes use the reference claim layout and the wrapped size of the released SP1 v6.1.0 fixture. To qualify S3 submission, measure the complete Zeno proof envelope, the verifier surcharge and effective account capacity under the target chain's resource policy. Fused QSR is collateral. Record the holding period and opportunity cost separately from the measured cost of PoW and submission. [R1 submission sizing](R1-zkvm-selection.md#submission-sizing) · [Candidate ABI sizing](https://github.com/edgepillar/zeno-phase2-experiments/blob/16d6428051e095230161c66bf58cb562e834239d/research/proving/submission-resources.mts)

Bind the eligible submitter and reward destination to the verified claim. The Phase 1 fee path credits an executor pillar. S3 needs an explicit policy for a valid non-pillar submission, including reward attribution and conservation when a third party funds inclusion. The fee model should cover enough independently usable prover and submission capacity to keep S3 practical.

R2 guest and wrap results plus real admission cost determine the per-batch decision. Phase 3 in-memory SMT timings inform the work mix. Run the same batch distribution through the local and marketplace lanes before setting a token price or funding model.
