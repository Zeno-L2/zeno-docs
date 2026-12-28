# R2 — What does proving WASM cost?

**Status:** Measured 2026-11-08 (zeno-proving-bench, SP1 6.10.0, wasmi 2.0.0, DigitalOcean 8 vCPU / 32 GB and 4 vCPU / 16 GB). Working model accepted  2026-11-08: a few tx/s per domain with a proof every ~25 minutes on one 8 vCPU prover. Design pass decided 2026-11-11: reference tier `R2` = 8 vCPU / 32 GB; `max_input_gas = 2 × 10⁶` for proven domains; `T = 180`, `T₂ = 540` momentums; executor batch budget; `metering_version = 2` sized at ≤ 6 sp1_gas per gas (SPEC §6.2, §16.5, §19, §C.4). Aggregation stays open as a spike; the state tree is decided in R12.
**Spec:** `../../phase-2/SPEC.md` §5 R2, Part D §D.1, §D.6, §9.2, §16.5, §22
**Answers:** the gas table (Q-11, partly); Q-4 (prove every batch stays); Q-10 (`T`, `T₂`, once the tier is fixed); inputs to Q-2 and R5
**Data:** `zeno-proving-bench/FINDINGS.md` and `results/` (primary bundles `20261108T121401Z`, `20261108T131628Z`, `20261108T144123Z`, `20261108T161625Z`, `20261108T175621Z`); vectors `wasm-vm/execution-conformance-v1.json` sha256 `81d73132…0d860`

## Findings

### 1. Correctness of the guest
A wasmi 2.0.0 guest (Core 1.0 integer config, eager compilation, `portable-dispatch`, `indirect-dispatch`) running the instrumented module reproduces wazero's engine outcome for 169 of 169 runs: 155 conformance `call` vectors and 14 synthetic E2-29 modules, compared on outcome kind, engine gas, return, abort code, revert data, result blob and witnessed keys. The 71 other vectors run no module. The guest does not yet run post-execution settlement or SMT witness verification; those are the `zeno-stf` crate's job and are estimated below from R3.

### 2. Cycles per Phase 1 gas
Cycles do not depend on hardware. `sp1_gas` is SP1's proving-cost estimate; for this guest it is 0.9–1.2× cycles except for memory growth (3.8×).

| Work | cycles / gas | sp1_gas / gas |
|---|---|---|
| Conformance vectors, median (p10–p90) | 5.39 (3.85–5.91) | ≈ 5 |
| Straight-line calibration bodies | 4.0–8.2 | — |
| `call`, `return`, `call_indirect` loops | 12.0–14.1 | 10.7–12.5 |
| `storage_read` / `storage_len` loops, same key | 19.6–20.7 | 20.2–23.8 |
| Module compilation (`CodeGas` 150 per 32 B) | 45.2 | — |
| `memory.grow` to the 4 MiB cap (`CV-GROW-3`) | 28 | 106 per engine gas |

Fixed per-input cost: compile 212 cycles per instrumented byte; instantiate median 45 k cycles; harness I/O 46 k (6.1 M for a 64 KiB blob). The Phase 1 table, sized on wazero wall-clock, prices compilation about 2× too cheap and `memory.grow` about 20× too cheap relative to execution when the cost is proving.

### 3. Proving memory — bounded by settings, not by the machine
At SP1 defaults, core-proof RSS grows ≈ 2.3 GiB per M sp1_gas (12.9 GiB intercept) and every input ≥ 5.95 M sp1_gas is OOM-killed on 32 GB. The heap profile shows the cause: each shard's events and traces, times the shards in flight. With `ELEMENT_THRESHOLD = 2²⁶` and every `SP1_WORKER_*` pool at 1, peak RSS is flat at 14.2–15.4 GiB up to 11.1 M sp1_gas (the largest input tried) at ≈ 1.4× the default time per sp1_gas; at `2²⁵` it is 11.6–13.1 GiB at ≈ 2.3×. The plateau is the same on a 16 GB machine as on 32 GB. These two settings are the executor's prover defaults from here on.

### 4. Proving time (bounded settings)
- Core: ≈ 140 s + 35.5 s per M sp1_gas on 8 vCPU (R² 0.98); 4 vCPU is 1.78× slower.
- Groth16 wrap (fixed circuits, independent of input): wrap recursion 610 s at 17.75 GiB, gnark prove 89 s at 27.5 GiB system-wide, on 8 vCPU / 32 GB. On 4 vCPU / 16 GB with a 24 GB swapfile: 1 222 s and 208 s, 12.78 GiB of swap at peak, and the proof verifies — swap costs little because the pages swapped out during the wrap are idle.
- End to end, smallest input: ≈ 19 min on 8 vCPU / 32 GB; ≈ 37 min on 4 vCPU / 16 GB + swap.

### 5. Hardware tiers
| Tier | Core proofs | Groth16 wrap | Verdict |
|---|---|---|---|
| 4 vCPU / 16 GB, no swap | yes, to 11.1 M sp1_gas at `2²⁵` (peak 13.1 GiB) | OOM | core only |
| 4 vCPU / 16 GB + 16–24 GB swap | yes | yes, ≈ 2.3× the 8 vCPU time | minimum viable |
| 8 vCPU / 32 GB | yes | yes, no swap | **reference tier `R2` (decided 2026-11-11)** — one machine per operator, shared by all its domains; one proof at a time |
| 16 vCPU / 64 GB | not measured (expected ≈ 2× faster than `R2`) | yes; also the PLONK backup | comfortable |

### 6. Working model — one prover, typical inputs
Typical input = conformance median, 42.5 k gas ≈ 0.25 M sp1_gas. A 64-input batch is ≈ 16 M sp1_gas of execution, which is what the table below covers. State proofs come on top (R12 §3, `smt-v2` tree, 10⁵–10⁷ leaves): 4–6 M for inputs that only read their two runtime keys, 13–18 M for inputs that also read and write two keys.

| | 8 vCPU / 32 GB (`R2`) | 16 vCPU / 64 GB (est.) |
|---|---|---|
| Core proof | ≈ 12 min | ≈ 6 min |
| Groth16 wrap | ≈ 12 min | ≈ 7 min |
| Batch latency | ≈ 24 min | ≈ 13 min |
| Throughput, one prover | ≈ 0.045 tx/s ≈ 3 800 tx/day | ≈ 7 000 tx/day |

One prover machine serves every domain the executor runs; proofs are sequential on it (core ≈ 15 GiB, wrap ≈ 27 GiB), so domains queue: ≈ 60 batch-proofs per day of capacity on `R2`, ≈ 40 on 16 GB + swap. Consecutive batches can be proved on separate machines in parallel (batch n+1's `prev_root` is known once batch n has *run*); only submission is ordered. Throughput scales with machine count; latency does not. Cost: ≈ $250–300 per month per machine, ≈ $0.14 of machine time per full batch.

### 7. Budget per batch at a 30-minute `T` on `R2`
30 min − 12 (wrap) − 2.3 (fixed) ≈ 15 min core ≈ 25 M sp1_gas per batch: ≈ 5 M Phase 1 gas of typical code, or ≈ 1.2 M gas of adversarial host-call loops. `MaxInputGas = 10⁸` (Phase 1, sized on 0.7 s of wazero) is ≈ 22 h of core proving for one input; it cannot stand for a proven domain.

## Design items (SPEC §22)
1. **Decided 2026-11-11: `max_input_gas = 2 × 10⁶` for `ZK_VALIDITY` domains**, per domain in `runtimeConfig`; `T = 180` and `T₂ = 540` momentums (Core bounds `T ≥ 60`, `T₂ ≥ 2T`), sized on one `max_input_gas` input plus the wrap on `R2`; batch boundaries are executor policy (`maxBatchGas = 2 × max_input_gas`, `maxBatchModules = 8`), not a Settlement rule. Q-10 closed.
2. **Decided 2026-11-11: `metering_version = 2`, the proving-weighted table.** Sizing rule: every price ≤ 6 sp1_gas per gas on its least-gas shape, never below its v1 value. Starting values in SPEC §C.4 (`call` 140, `call_indirect` 165, `return` 4, `storage_len` 400, `storage_read` 650 + 40 per 32 B, memory 18 000 per page, `CodeGas` 300 per 32 B with per-batch compile amortisation, `MinCallGas` 15 000, `WitnessKeyGas` 2 000 per witnessed key and `WitnessLevelGas` 500 per proof level, R12). E03-06 re-measures with the `zeno-stf` guest and fixes the final values under the same rule.
3. **Proof aggregation across contiguous batches**: SP1 aggregates compressed proofs, so one Groth16 wrap (≈ 12 min fixed) can cover k batches; steady-state cost per batch falls toward core time. Settlement accepts one proof for a contiguous batch range (§13). Spike before epic 03.
4. **Decided 2026-11-17: the state tree is `smt-v2` on both layers** (R12). A witnessed read is 12–26 SHA3 calls, 7 k–15 k cycles, against 148 k at depth 256; witness gas is charged per proof level.

## Next measurement run

One bundled run on the next reference machine, with the same harness and scripts (`zeno-proving-bench/scripts`). Items 1–3 need the `zeno-stf` guest (E03-01); 4–6 do not.

1. The real `zeno-stf` guest over the conformance vectors, including settlement and SMT witness verification, to replace the wasmi proxy figures of §2 and §4 (E03-04 follow-up, E03-06).
2. The deploy pipeline per byte of bytecode — validation, instrumentation, hashing — and compiling only the functions a call reaches (lazy compilation), eager against lazy on modules of 16, 64, 128 and 256 KiB (E02-04). On wasmi 2.0.6, with §2's compile figure measured again: crates.io lists 2.0.0 to 2.0.2 as yanked (`R14-wasmi-runtime-configuration.md` §1).
3. The module size target: 64 KiB deployable and callable at the default `max_input_gas` is decided (SPEC §C.8, 2026-11-12); whether it can rise to 128 KiB.
4. A batch above 11.1 M sp1_gas with the bounded prover settings, up to the 25 M batch budget, on 8 vCPU / 32 GB.
5. The PLONK backup wrap and one real PLONK proof verified in Go, on a 64 GB machine (R4).
6. Per-contribution cost of the Groth16 phase-2 ceremony (E04-07) and aggregation of k compressed proofs into one wrap (E03-07), if their spikes are ready.

## Not measured
GPU proving; the Succinct prover network; the PLONK backup wrap (needs the 64 GB tier); a batch above 11.1 M sp1_gas with the bounded settings; the executor's own guest (`zeno-stf`) once it exists — this harness is wasmi-in-SP1 over the vectors only.
