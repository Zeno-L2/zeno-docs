# wasm-gas-table-v2-draft.md — Working draft for tickets E2-11 and E2-29

**Status: measurements recorded and promoted (2026-11-07).** The §3 results and the §4 values are now normative in `wasm-gas-table-v1.md`/`.json` and `../phase-1/SPEC.md` v1.18.0; this file stays as the measurement record and the amendment template. Earlier text: **DRAFT, not normative.** This is a staging document, not a companion artifact. Nothing here binds an implementation. Ticket E2-11 designed its structure, and ticket E2-29's `-count 10` reference-hardware run fills in its `[TBD]` cells. Promote its content into `wasm-gas-table-v1.md`/`.json` (edited in place) and `../phase-1/SPEC.md` §10.2, §25 and §30 only once every `[TBD]` below holds a measured number and the acceptance criteria in `../phase-1/tickets/epic-2-executor/E2-29-reference-hardware-gas-calibration.md` are met.

**Versioning:** every price and term this draft stages lands before the activation spork. SPEC §24 says a format change made before activation updates the format in place and bumps no version. Each one therefore edits `metering_version = 1` and `wasm-gas-table-v1.json` in place. The file keeps its `v2-draft` name because tickets E2-11 and E2-29 cite it by that name.

**Upstream:** `wasm-gas-table-v1.md`/`.json` (`metering_version = 1`), and `../phase-1/SPEC.md` §30, where E2-29 closes `OD-4` and `OD-5`. The resolution rule is the 2× rule as E2-29 applies it: an operation that costs more than twice the time its least gas buys gets a new or higher price in `metering_version = 1`. An operation at or under 2× is recorded as an accepted bounded cost with its ratio.

---

## 1. The four open questions ticket E2-11 left, resolved

Each decision below was made without the real hardware numbers, because each is a methodology
question ("what do we measure, and how do we read a zero"), not a numeric one. Revisit only if a
real number contradicts the reasoning, not merely because a number is now available.

### OQ1 — Zero-gas trigger rows

`BenchmarkCompileMissAtBound`, six of seven `BenchmarkInstantiateAtCaps` children, and
`BenchmarkCodeStoreReloadAtBound` all trigger through a 0-page module, so the least-gas
denominator in SPEC §30's resolution rule is `0` and the 2× ratio is undefined.

**Decision: add a SPEC-wide minimum per-call charge**, not a narrow per-operation term. See
§2 below for the mechanism. This is the broader of the two options the ticket posed — it touches
every already-priced operation's ratio, not only the zero-gas ones — chosen because a single
principled floor is easier to reason about and re-verify than five independent unconditional
terms, and because it closes the same gap for any future operation that turns out to have a
zero-gas trigger, not only the ones E2-11's suite happens to cover.

**Consequence:** every existing `metering_version = 1` operation's "least gas that triggers it"
grows by the new floor charge, so every ratio in the results table (§3 below) must be computed
against the *floor-adjusted* denominator, not the raw pre-floor one. This is why the results
table's calibration column carries the floor value alongside `ns_per_gas` — both are needed to
reproduce any row's ratio.

### OQ2 — The OD-4 fixture shape

E2-11's `BenchmarkResultBlobAtBound` used a 1-page module returning a blob `len(frame)` bytes short
of `MaxResultBlob` (~1002 least gas), not a 2-page module at exactly 64 KiB (2000 least gas) — the
literal consensus bound the resolution rule's "measured at its consensus bound" language names.

**Decision: report both, with the true 2-page/64 KiB bound as the primary number.** The true-bound shape is `BenchmarkResultBlobAtTrueBound` in zeno-executor's `plugins/wasm/bench_test.go`. See §5.

### OQ3 — `Store.Accessor`'s per-input leaf copy

A second state-size-scaling cost (`internal/state/store.go:89-97`), distinct from
`Store.Prove`'s per-witnessed-key cost, that E2-11's suite never measured and that SPEC §30 never
named under `OD-4`/`OD-5`.

**Decision: out of scope for closing `OD-4`/`OD-5` in this ticket** — it is not a resolution-rule
question, since the rule only classifies operations §30 already names. **Filed as its own ticket,
`E2-12-state-store-scaling.md`**, despite having no measurement evidence yet (unlike
`Store.Prove`, which has three real smoke-run data points already). That ticket's own first job
is to produce the evidence.

Ticket E2-12 measured it and recorded the decision in §8.

### OQ4 — The compile-miss fixture shape

`BenchmarkCompileMissAtBound` uses a 1 MiB module built as a dense chain of `unreachable`
instructions — the densest expansion `module.Instrument` produces — but nothing had shown this is
the shape with the highest compile cost per byte for the pinned engine (wazero).

**Decision: validate before trusting the number.** A second candidate shape — `MaxFunctions/2`
(4096) small functions instead of one giant `unreachable` chain, isolating wazero's per-function
compile overhead from its per-block instrumentation overhead — was added and compared against the
existing shape at a smoke level (§5). The two
shapes came out statistically indistinguishable on this non-reference machine (within run-to-run
noise), so neither was promoted to sole canonical fixture. **Report both in the real run**, the
same treatment as OD-4's dual-shape decision (OQ2) — a close result on a non-reference machine
should not be trusted to break the tie; the real hardware may separate them.

---

## 2. Proposed new term: a minimum per-call charge (`metering_version = 1` in place, OQ1)

**Working name:** `MinCallGas`. **Placement:** charged once per L2-gas-accounted input (the five
input kinds SPEC §10.1 already exempts from any L2 accounting — `DeployContractStart`,
`DeployContractChunk`, `DeployContractFinalize`, `UpgradeContract`,
`TransferContractOwnership` — stay exempt; this term only ever applies where `CallL2`/`Deposit`
already charge the existing initial-memory cost, i.e. alongside §10.1's pre-execution charging
step, in `wasm-gas-table-v1.md` §5's terms). Charged unconditionally, before instantiation is
attempted and before any opcode executes, so it applies regardless of whether the module has
declared memory, and regardless of whether instantiation or the first basic block ever completes.

**Formula:** a fixed integer floor, `MinCallGas`, added once per input, independent of module shape or size. **Value: 5,200**, sized from the `R1` run (§3) by the rule in §4. The floor covers the two cheapest rows that no other term charges. `InstantiateAtCaps/table-entries` (33.9 µs) needs 5,009 gas. `InstantiateAtCaps/data-bytes` (41.4 µs, paying 1002 initial-memory gas) needs 5,123. No single floor keeps every zero-gas operation under 2×, so the rest get their own terms on top of the floor (§4).

**SPEC location:** a new `### 10.1a Minimum per-call charge`, or an in-place amendment to `wasm-gas-table-v1.md` §5. Choose whichever reads more cleanly against §10.1's exemption list once the value is known.

---

## 3. Results table

One row per `OD-4`/`OD-5`(a)–(d) operation and child, one per control-transfer opcode and budget, and one per budget for the locals entry charge. Columns match E2-29's acceptance criteria and the resolution rule: median, spread, least gas, the calibration used, ratio against 2×, the machine it ran on, and the classification. The "Least gas (floor-adjusted)" column is the OQ1 consequence noted above.

### Reference run

This record is the definition of "reference executor hardware" for SPEC §30 and for every ratio in this table. The table's Machine column names it `R1`.

| Field | Value |
|---|---|
| Machine | `R1`: DigitalOcean General Purpose droplet `g-2vcpu-8gb`, region `lon1`, dedicated vCPU |
| CPU | Intel Xeon Platinum 8168 @ 2.70 GHz, x86_64, KVM guest, 2 vCPU (1 thread per core), 8 MiB L2 |
| Memory and OS | 7.76 GiB RAM; Ubuntu 24.04.5 LTS, kernel 6.8.0-147-generic |
| Toolchain | go1.23.12 linux/amd64, wazero v1.8.2 |
| Code | zeno-executor `4e9b8f3`, go-zenon `938fca3` |
| Run | 2026-11-07, 13:11:40Z to 14:03:24Z, `-count 10`, `scripts/bench/run-reference.sh` |
| CPU steal | `vmstat 1` over the whole run: average 0.01%, maximum 1%, 3,095 samples |
| Raw logs | zeno-executor `scripts/bench/results/20261107T131140Z/` |

**Calibration:** the reference `ns_per_gas` is **3.755**, the median of the `cost-1`, `cost-2` and `cost-5` children of `BenchmarkCalibrateNsPerGas` (medians 6.892, 3.615 and 3.755 ns/gas). The `cost-10` child (42.265 ns/gas) runs a `call_indirect`, so it measures call overhead, not straight-line code, and is left out.

**Ratio:** median time ÷ (least gas × `ns_per_gas`). The control-transfer and locals rows run until their gas budget runs out, so their least gas is the budget itself, and their ratio is the benchmark's reported `ns/gas` ÷ `ns_per_gas`. Their Median column is time per input; their Spread column is the `ns/gas` range.

**Floor:** `MinCallGas` has no value yet (§2), so every ratio below is computed before the floor. Rows with 0 least gas have no finite ratio until the floor exists. The floor is charged once per input, so it does not change the per-call `storage_len` rows.

| Item | Operation | Fixture | Median | Spread (min–max, 10 runs) | Least gas (floor-adjusted) | `ns_per_gas` | Ratio vs 2× | Machine | Classification |
|---|---|---|---|---|---|---|---|---|---|
| `OD-4` | Result-blob decode + derived-key computation | 2-page, exactly `MaxResultBlob` (64 KiB): **primary**, per OQ2 | 5.05 ms | 4.97–6.26 ms | 2002 + `MinCallGas` | 3.755 | 672× | `R1` | Priced |
| `OD-4` (secondary) | Same | 1-page, `MaxResultBlob − len(frame)`: E2-11's original shape, kept per OQ2 | 4.94 ms | 4.88–5.01 ms | 1002 + `MinCallGas` | 3.755 | 1312× | `R1` | Priced |
| `OD-5`(a) | Compile on cache miss | 1 MiB, dense `unreachable` chain: **primary**, per OQ4 | 22.0 ms | 21.8–23.6 ms | 0 + `MinCallGas` | 3.755 | no finite ratio | `R1` | Priced |
| `OD-5`(a) (secondary) | Same | 1 MiB, 4096 small functions (`many-functions`), per OQ4 | 24.0 ms | 23.5–24.3 ms | 0 + `MinCallGas` | 3.755 | no finite ratio | `R1` | Priced |
| `OD-5`(b) | Instantiation at a §25.1 structural cap | `globals` | 94.5 µs | 90.4–103.4 µs | 0 + `MinCallGas` | 3.755 | no finite ratio | `R1` | Priced |
| `OD-5`(b) | Same | `functions` | 175.8 µs | 174.2–177.7 µs | 0 + `MinCallGas` | 3.755 | no finite ratio | `R1` | Priced |
| `OD-5`(b) | Same | `data-segments` | 59.8 µs | 58.0–60.8 µs | 0 + `MinCallGas` | 3.755 | no finite ratio | `R1` | Priced |
| `OD-5`(b) | Same | `element-entries` | 128.8 µs | 124.5–143.9 µs | 0 + `MinCallGas` | 3.755 | no finite ratio | `R1` | Priced |
| `OD-5`(b) | Same | `table-entries` | 33.9 µs | 33.2–47.4 µs | 0 + `MinCallGas` | 3.755 | no finite ratio | `R1` | Priced |
| `OD-5`(b) | Same | `all` caps combined | 416.3 µs | 400.0–424.6 µs | 0 + `MinCallGas` | 3.755 | no finite ratio | `R1` | Priced |
| `OD-5`(b) | Same | `data-bytes` to `MaxCodeSize` | 41.4 µs | 39.4–42.3 µs | 1002 + `MinCallGas` | 3.755 | 11.0× | `R1` | Priced |
| `OD-5`(c) | Absent-key `storage_len` witness + `Store.Prove` | 10³ leaves | 104.5 µs | 104.0–133.8 µs | 100 per call (fixed §6 host cost) | 3.755 | 278× | `R1` | Priced |
| `OD-5`(c) | Same | 10⁵ leaves | 103.2 µs | 102.0–104.5 µs | 100 per call | 3.755 | 275× | `R1` | Priced |
| `OD-5`(c) | Same | 10⁶ leaves | 99.9 µs | 99.3–128.9 µs | 100 per call | 3.755 | 266× | `R1` | Priced |
| `OD-5`(d) | Code-store re-read + re-hash on warm cache | `MaxInstrumentedCodeSize` | 7.00 ms | 6.98–7.08 ms | 0 + `MinCallGas` | 3.755 | no finite ratio | `R1` | Priced |
| E2-29 | `call` (base 5) | `BenchmarkControlTransferLoopAtBudget/call` at `plasmaLimit`: 16 calls per loop iteration to a function with no locals, closed by `br`; 6 gas per call | 0.870 s | 85.39–88.85 ns/gas | 10⁷ (budget) | 3.755 | 23.2× | `R1` | Priced |
| E2-29 | Same | Same, at `MaxInputGas` | 85.8 s | 84.33–88.82 ns/gas | 10⁹ (budget) | 3.755 | 22.9× | `R1` | Priced |
| E2-29 | `call_indirect` (base 10) | `BenchmarkControlTransferLoopAtBudget/call_indirect` at `plasmaLimit`: same loop, each transfer `i32.const 0; call_indirect`; 12 gas per call | 0.449 s | 43.13–59.97 ns/gas | 10⁷ (budget) | 3.755 | 12.0× | `R1` | Priced |
| E2-29 | Same | Same, at `MaxInputGas` | 44.7 s | 43.91–46.76 ns/gas | 10⁹ (budget) | 3.755 | 11.9× | `R1` | Priced |
| E2-29 | `return` (base 2) | `BenchmarkControlTransferLoopAtBudget/return` at `plasmaLimit`: same loop as `call`, the callee's body is `return`; 7 gas per call | 0.755 s | 74.17–92.55 ns/gas | 10⁷ (budget) | 3.755 | 20.1× | `R1` | Priced |
| E2-29 | Same | Same, at `MaxInputGas` | 73.9 s | 73.64–74.93 ns/gas | 10⁹ (budget) | 3.755 | 19.7× | `R1` | Priced |
| E2-25 | Locals entry charge (`function_entry.locals_per_gas` = 2) | `BenchmarkLocalsLoopAtBudget` at `plasmaLimit`: the 69-byte module, a loop calling a function with 8,192 `i64` locals | 83.7 ms | 8.251–10.57 ns/gas | 10⁷ (budget) | 3.755 | 2.23× | `R1` | Priced |
| E2-25 | Same | Same, at `MaxInputGas` | 8.32 s | 8.198–8.558 ns/gas | 10⁹ (budget) | 3.755 | 2.22× | `R1` | Priced |

Classification per row: priced (a new or higher price in `metering_version = 1`, named per §4) if its ratio is over 2×; otherwise accepted, a bounded cost with its measured ratio recorded. Every row measured on `R1` is over 2×, so every row is priced.

### Inputs to pricing (§4)

The least gas each row would need to reach exactly 2× is median time ÷ (2 × 3.755):

- **`OD-4`:** 672,698 gas at the true bound and 657,487 at the 1-page shape, against 2002 and 1002 today.
- **`OD-5`(a):** 2,935,526 gas (`unreachable-chain`) and 3,190,213 (`many-functions`).
- **`OD-5`(b):** 4,508 (`table-entries`), 5,512 (`data-bytes`), 7,958 (`data-segments`), 12,587 (`globals`), 17,145 (`element-entries`), 23,408 (`functions`) and 55,430 (`all`). The cheapest zero-gas operation is `table-entries`, so a `MinCallGas` of at least 4,508 brings that one to 2×. Every other zero-gas row stays over 2× at that floor and needs its own term (§2).
- **`OD-5`(c):** about 13,900 gas per `storage_len` on an absent key, against 100 today. The time is flat from 10³ to 10⁶ leaves, so the cost does not grow with domain state.
- **`OD-5`(d):** 932,008 gas.

**Control transfers cost the same work.** Per transfer, `call` takes 526 ns, `return` 527 ns and `call_indirect` 542 ns. Their ratios differ only because they are priced 6, 7 and 12 gas per transfer today. Each needs about 70 to 72 gas per transfer to reach 2×. Instrumentation runs three helper calls on every call (`__zenon_enter`, `__zenon_charge` and `__zenon_exit`), which is the likely source of the shared cost. This run does not measure the helpers separately.

**Locals.** The 69-byte module needs about 1.11× its current gas per iteration. `BenchmarkLocalsZeroing` shows that small locals counts are further over: `flat-i32-64` runs at 20.96 ns/gas (5.58×) and `wide-i64-8192` at 18.24 ns/gas (4.86×). That excess is the per-call overhead above, spread over fewer locals, so a higher call price lowers it too.

**Worst-case batch.** One plain-call input at `MaxInputGas` takes 85.8 s on `R1`. A batch of `MaxBatchInputs` (64) such inputs takes 5,493 s, about 92 minutes, at today's prices.

---

## 4. Proposed in-place `metering_version = 1` amendment

**Status: proposal.** These values come from the `R1` run in §3. Nothing here is implemented, and the ratios below are predictions. Each one is the measured median time divided by the gas the row would pay under these prices. Confirm them with one more `R1` run after the change lands.

**Sizing rule.** Each value is the smallest one that puts the median of every row it affects at or under **1.8×** (10% headroom under the 2× rule for run-to-run variation), rounded up to two significant figures. The time one gas must cover at 1.8× is 1.8 × 3.755 = 6.759 ns.

| Term | Formula | Charged | Value |
|---|---|---|---|
| `MinCallGas` | fixed, once per L2-accounted input | before instantiation, alongside the initial-memory charge (§10.1) | 5,200 |
| `call` | opcode base cost (currently 5) | in the calling segment's single decrement, as today | 78 |
| `call_indirect` | opcode base cost (currently 10) | same | 79 |
| `return` | opcode base cost | same | 2 (unchanged) |
| `function_entry.gas_per_local` | `gas_per_local × L` per call, replacing `ceil(L / locals_per_gas)` (currently `ceil(L / 2)`) | in the callee's entry segment, as today | 2 |
| `InstantiateGas` | `9 × globals + 3 × functions + 4 × data_segments + 1 × element_entries + 1 × table_entries`, from the module's declared counts | once per L2-accounted input, with `MinCallGas` | per module |
| `CodeGas` | `150 × ceil(instrumented_bytes / 32)` | once per L2-accounted input, with `MinCallGas` | per module |
| `ResultBlobGas` | `370 × ceil(len(result_blob) / 32)` | when the contract returns, before the blob is decoded (§10.6) | per return |
| `WitnessKeyGas` | fixed, once per distinct state key an input witnesses | at the first `storage_len` or `storage_read` of the key, with its host cost; for a `StateDiff` key not already witnessed, with the post-execution effect charge | 16,000 |

Every operation at or under 2× would be recorded instead as an accepted bounded cost under `metering_version = 1`, with its measured ratio, and get no table row or code change. On `R1` no measured operation qualifies.

### Why each term has its shape

- **`call` and `call_indirect`.** Both do the same work, about 526 to 542 ns per transfer (§3). At 78 and 79, a transfer costs 79 and 81 gas (with the callee's `end`), and the least-gas loops land at 1.79×. `return` needs no change: it can only run after a `call`, and its loop lands at 1.79× once `call` is 78.
- **`gas_per_local`.** At `ceil(L / 2)` the 69-byte module is 2.19×. Even 1 gas per local leaves `LocalsZeroing/wide-i64-8192` (127 distinct callees, 8,192 locals each) at 2.41×, because it costs about 75 µs per call against 34 µs for the flat shape. It needs about 1.35 gas per local. `ceil(L / k)` with a whole-number `k` cannot charge more than 1 gas per local, so the formula becomes a whole number of gas per local.
- **`InstantiateGas`.** Instantiation time grows with each structural count, and every input instantiates the module. Each coefficient is the per-unit cost of its `InstantiateAtCaps` child above the `MinCallGas` floor. The table-entry term is 1 gas so the `all` child lands under 1.8× (1.86× without it).
- **`CodeGas`.** `loadInstrumented` reads and re-hashes the instrumented module on every call (`plugins/wasm/call.go:102`), and a compiled-cache miss adds compile on top. The cache state is node-local and gas must be deterministic, so the charge assumes a miss on every call. It is sized for the miss plus the reload (29 to 31 ms for 1 MiB). On a cache hit, a 1 MiB module lands at 0.38×.
- **`ResultBlobGas`.** The decode and key derivation run before validation, and a blob that fails validation pays no effect charge. The per-32-byte term is sized at the densest blob (minimum-size `StateDiff` entries).
- **`WitnessKeyGas`.** The batch driver runs `Store.Prove` for every witnessed key (`internal/batch/driver.go:459`): every key an input reads, present or absent, and every key it writes. The value is sized from the absent-key benchmark (104.5 µs on top of `storage_len`'s 100 gas). Its time does not grow from 10³ to 10⁶ leaves.

### Predicted ratios on `R1`

| Row | Gas under the proposal | Median | Slowest run |
|---|---|---|---|
| `call` loop | 1,266 per 16-call iteration | 1.79× | 1.83× |
| `call_indirect` loop | 1,298 per iteration | 1.79× | 2.39× |
| `return` loop | 1,282 per iteration | 1.79× | 2.19× |
| 69-byte locals module | 16,465 per iteration | 0.56× | 0.70× |
| `LocalsZeroing`, worst child (`flat-0`) | | 1.80× | 1.93× |
| `LocalsZeroing/wide-i64-8192` | | 1.21× | 1.24× |
| `InstantiateAtCaps`, worst child (`data-bytes`) | 6,205 | 1.78× | 1.82× |
| `InstantiateAtCaps/all` | 69,472 | 1.60× | 1.63× |
| Compile miss + reload, `many-functions` | 4,873,738 | 1.69× | 1.72× |
| Compile miss + reload, `unreachable-chain` | 4,920,403 | 1.57× | 1.66× |
| `OD-4` true bound | 764,962 | 1.76× | 2.18× |
| `OD-4` 1-page shape | 763,222 | 1.72× | 1.75× |
| Absent-key witness, worst (10³ leaves) | 16,100 per key | 1.73× | 2.21× |

Every median is at or under 1.8×. Four single slowest runs are over 2× (`call_indirect`, `return`, `OD-4` true bound, the witness at 10³ leaves). Each is one run well above that row's other nine.

**Worst-case batch under the proposal.** With every measured operation at or under 1.8×, one input at `MaxInputGas` takes at most about 6.8 s on `R1`, and a batch of `MaxBatchInputs` (64) about 433 s (7.2 minutes). That compares with 85.8 s and 92 minutes at today's prices. E2-29 step 5 states the budget this must fit.

### Decisions (taken 2026-11-07: 1 and 2 as written; 3 accepted; 4 kept at 1.8×; 5 sized on medians, outliers recorded). Added at implementation review: the two state keys the runtime proves on every call (code hash, pre code hash) pay `WitnessKeyGas` inside the pre-load charge (`runtime_witness_keys = 2`), and the quota leaf pays it at step 6a when read, so the charged key set equals the driver's proven set.

1. **Decided: price `CodeGas`, do not remove the cost.** Every call pays for its module's size: 153,600 gas for a 32 KiB instrumented module, and 4,915,200 for 1 MiB (0.5% of `MaxInputGas`, 49% of the default `plasmaLimit`). The compile miss drives the price; the per-call reload alone needs about 32 per 32 bytes. The reasons:
   - L2 gas is a budget the submitter sets, never paid in tokens (`../phase-1/SPEC.md` §10.1, §10.7). A higher price costs a user only budget headroom. Clients may need a default `plasma_limit` above 10⁷ for large modules.
   - A deterministic per-call charge bounds the compile-miss attack (calls cycled across more modules than the compiled cache holds) with no engine change.
   - Removal cannot bring the cost to zero. Keeping every deployed module compiled grows memory with every deploy, and deploys carry no gas. A persistent compile cache makes a miss cheaper, not free.
   - The cost of overpricing is bounded. A call to a module whose compiled form is already cached pays for a miss that does not happen, about 4× its cost, and Phase 2 re-derives the gas table from proving cost.
   - Skipping the per-call reload on a cache hit improves executor throughput but does not change the price, since gas must assume the miss. It is recorded in `../phase-2/OUTLINE.md` §11.
   - `CodeGas` and `InstantiateGas` are charged before the module loads, so the executor records each module's instrumented size and structural counts at deploy.
2. **Decided: price `WitnessKeyGas` at 16,000 per distinct key read or written.** Today a read costs 100 or 200 gas and a written entry 500. The reasons:
   - The batch driver runs `Store.Prove` once per distinct witnessed key, whatever the key's presence, so a per-key charge matches where the work happens.
   - L2 gas is a budget, not a fee (decision 1), so the higher price costs a user only budget headroom.
   - The first run measured absent keys only. The confirming `R1` run (`scripts/bench/results/20261107T170904Z/`, `BenchmarkPresentKeyWitness`) times present keys at 3.3 µs (10³ leaves) to 6.3 µs (10⁶ leaves), against about 100 µs absent. The 2× rule would allow about 830 gas for a present key. **Decided (2026-11-07): one price, 16,000, for Phase 1.** The charge is taken before the key is looked up, so a split price would move the charging point to after the lookup and change the conformance vectors and the generator cross-check; gas is a budget, so the overcharge is bounded headroom; Phase 2 re-derives the table from proving cost.
   - The charge is deterministic only if its per-input key set matches the driver's `witnessKeys` exactly: one charge per distinct key, whether the input first reads it or only writes it.
3. **The locals formula changes shape**, from `ceil(L / locals_per_gas)` to `gas_per_local × L`, and the field is renamed to match.
4. **The 1.8× sizing target and the rounding** are a choice, not part of the 2× rule. At exactly 2× the prices would be about 10% lower.
5. **The four slowest runs over 2×** come from single outliers. Sizing every value so the slowest run lands at or under 2× would raise `call_indirect` to 95, `ResultBlobGas` to 410 and `WitnessKeyGas` to 18,000.

---

## 5. Benchmark-code changes already landed (prep for the real run)

All of these are in zeno-executor's `plugins/wasm/bench_test.go`. The smoke numbers below come from developer machines, not the reference hardware.

The OD-4 true-bound and compile-miss shape-comparison benchmarks (zeno-executor commit `6feba36`):

- **OD-4 true-bound fixture (OQ2):** `BenchmarkResultBlobAtTrueBound`, a 2-page module returning
  exactly `MaxResultBlob` (64 KiB). Smoke run: `2002 gas/op`, against the existing
  `BenchmarkResultBlobAtBound`'s `1002 gas/op` (1-page, short of the bound) — matches the ticket's
  expected ~2000/~1002 split.
- **Compile-miss shape comparison (OQ4):** `BenchmarkCompileMissAtBound/unreachable-chain`
  (existing) vs. the new `BenchmarkCompileMissAtBound/many-functions` (4096 small functions at the
  same ~1 MiB instrumented-size budget, via a new `manyFunctionsModules` helper mirroring
  `boundModules`'s binary-search sizing). At `-count 5 -benchtime=3x` on this (non-reference)
  machine: `unreachable-chain` 10.62–10.94M ns/op, `many-functions` 10.66–11.02M ns/op — within
  noise of each other. Size-normalized (`many-functions` lands at ~98.8% of the size ceiling due
  to per-function framing overhead: a type index + code-length varint per function), the per-byte
  costs are ~10.19 ns/byte (unreachable-chain) vs. ~10.36 ns/byte (many-functions) — inside the
  observed run-to-run variance, not a real separation. Both benchmarks now exist side by side; the
  real run should report both rather than pick one.

The control-transfer benchmark (zeno-executor commit `4e9b8f3`, branch `feature/control-transfer-benchmarks`):

- **`BenchmarkControlTransferLoopAtBudget`:** `call`, `call_indirect` and `return` children, each at `plasmaLimit` and `MaxInputGas`. Smoke run at `plasmaLimit`, `-count 3`, against a straight-line calibration of about 2 to 4 ns/gas: `call` 43 to 55 ns/gas, `return` 37 ns/gas, `call_indirect` 22 ns/gas. At `MaxInputGas`, one `call` input took 43 s and one `call_indirect` input took 22 s.
- **Run time:** the full suite at `-count 10` runs well past Go's default 10-minute benchmark timeout. Run it with `-timeout 0`.

---

## 6. Sync checklist, once real numbers land and any term is added

Do all of these together in one change. A price change alters every frozen `gas_used` in the conformance suite.

1. Regenerate `execution-conformance-v1.json` once, in place. Every vector that makes a call changes, and that is expected.
2. Update every copy that `../artifacts/README.md` lists, each with the source's SHA-256. For the gas table: the source of record, zeno-executor `plugins/wasm/internal/module/wasm-gas-table-v1.json` (the `go:embed` source); its test copy `plugins/wasm/internal/module/testdata/wasm-gas-table-v1.json` (held equal by `TestArtifactDrift`); and this folder's `wasm-gas-table-v1.json` and `.md` (kept in sync by hand). For the execution suite: zeno-executor `plugins/wasm/testdata/execution-conformance-v1.json` and its README, and this folder's copies of both.
3. Edit `../phase-1/SPEC.md` §10.2 and §25 with the new prices and limits.
4. Replace the `OD-4` and `OD-5` mention in `../phase-1/SPEC.md` §30 with the closing text (§7 below), only once every operation either item names has been measured and classified.
5. Record the change in `../phase-1/CHANGELOG.md` as a pre-activation correction, and close the E2-25 known gap by naming E2-29's result.
6. Run `go test ./...` in zeno-executor, including `TestArtifactDrift`.

## 7. SPEC §30 closing-text template

**Consumed 2026-11-07:** `../phase-1/SPEC.md` §30 now holds the closing text for `OD-4`, `OD-5` and the control transfers, filled from §3. The template below is kept for the next amendment under the same rule.

> `OD-4` (closed, `metering_version = 1`). `[Result-blob decode + derived-key computation]` was measured at `MaxResultBlob` against `[TBD]`'s calibration: `[TBD]`× the least gas that triggers it. `[Accepted as a bounded cost | Priced as MinCallGas plus [term name], §10.6]`.
>
> `OD-5` (closed, `metering_version = 1`). Each of (a)–(d) was measured at its bound: `[TBD per-operation summary]`. `[Accepted | priced]` per operation, per §10.2.
>
> Control transfers (closed, `metering_version = 1`). `call`, `call_indirect` and `return` were measured in their least-gas loop shape at `plasmaLimit` and `MaxInputGas`: `[TBD ratios]`. `[Accepted | priced at [new base costs]]`.

Do not paste this until §3's table has no `[TBD]` cells left for the operations it names.

---

## 8. Measured outside the resolution rule: `Store.Accessor`'s per-input leaf copy (ticket E2-12)

`Store.Accessor` (zeno-executor `internal/state/store.go:89-97` at `23cae62`) copies every leaf into a fresh
map once per input, however many keys the input reads. SPEC §30 never names it under `OD-4`/`OD-5`
and §10.1 does not charge snapshot construction, so the resolution rule does not apply and this is
not a §3 row. It is recorded here because ticket E2-12 records its numbers beside E2-11's.

**These are not reference-hardware numbers.** No reference executor hardware was available, so
they ran on a developer machine and are not comparable to E2-11's reference pass.

**Machine:** Apple M1 Pro, 8 cores, 16 GiB, macOS 26.5 (arm64), battery power;
go version go1.27.1 darwin/arm64; zeno-executor `23cae62`, go-zenon `epic/settlement`@`8a299bc`;
run 2026-09-25T10:40Z.

**Commands:** `go test -run '^$' -bench '^BenchmarkAccessor$' -count 10 -timeout 0 ./internal/state/`,
and `^BenchmarkAbsentKeyWitness$` in `./internal/batch/` for the comparator W. The benchmark copies
a freshly built, presized map that has never been mutated, so its A(n) is a lower bound for a store
booted from the WAL and churned by `Apply` deletes.

| Benchmark | Leaves | Median | Spread (min–max, 10 runs) | Median B/op | allocs/op |
|---|---|---|---|---|---|
| `BenchmarkAccessor` | 10³ | 35.2 µs | 34.6–38.8 µs | 0.125 MiB | 8 |
| `BenchmarkAccessor` | 10⁵ | 4.05 ms | 4.03–4.09 ms | 8.01 MiB | 260 |
| `BenchmarkAccessor` | 10⁶ | 91.8 ms | 91.3–94.3 ms | 128 MiB | 4100 |
| `BenchmarkAbsentKeyWitness` (W) | 10⁶ | 72.4 µs | 71.9–83.8 µs | 6665 B (0.00636 MiB) | 170 |

**Rule (ticket E2-12):** G = A(10⁶)/A(10³), D = A(10⁶)/W. Fix if G ≥ 100 and D > 1; otherwise
accept. **Result:** G = 2610, D = 1270. At 10⁶ leaves, one full `MaxBatchInputs` (64) batch spends
5.88 s on snapshot copies alone.

**Decision: fix, filed.** The cost grows with total domain state and exceeds one witnessed read at
10⁶ leaves. The store-side fix is filed as
`../phase-1/tickets/epic-2-executor/E2-12-state-store-scaling.md`. It is not priced (§10.1).
