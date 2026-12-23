# wasm-gas-table-v1.md — Zenon WASM Layer Opcode Gas Table V1

**Companion to:** `wasm-gas-table-v1.json`
**Normative status:** This artifact and its JSON are normative companions of the Phase 1 spec `../phase-1/SPEC.md` (§10, §13.7). Where the JSON specifies a cost, that cost is binding and an implementation **MUST** reproduce it exactly.
**metering_version:** `1`
**Runtime profile:** WebAssembly Core 1.0 MVP, integer subset.

`wasm-gas-table-v1.json` is the machine-readable source of truth (Go, Rust, TypeScript consume it directly). This document explains the model and is normative where it states rules.

---

## 1. Scope and exclusions

**Normative:**

- The gas table covers every WebAssembly Core 1.0 instruction that survives the deployment validation pipeline (`../phase-1/SPEC.md` §7.2, §11.3).
- The following are **never metered** because they are rejected at deployment and can never appear in an instrumented module: all `f32.*`/`f64.*` floating-point instructions; all `v128` SIMD instructions; all threads/atomics instructions; all WASI imports. The sign-extension operators (`i32.extend8_s`, `i32.extend16_s`, `i64.extend8_s`, `i64.extend16_s`, `i64.extend32_s`) and saturating float-to-int conversions (`*.trunc_sat_*`) are outside the strict Core 1.0 MVP and are likewise rejected and unmetered.
- An instruction not present in `wasm-gas-table-v1.json` and not in the rejected set **MUST NOT** appear in a validated module; if encountered, the module **MUST** be rejected at deployment, not assigned an implicit cost.

The metered set is **104 opcodes** across nine groups: control, parametric, variable, memory, numeric constants, comparisons, i32 numeric, i64 numeric, and integer conversions.

---

## 2. Unit and cost principles

**Normative:**

- Costs are in L2 gas (plasma) units (`../phase-1/SPEC.md` §10.1). They are unrelated to L1 plasma.
- Every cost is a fixed non-negative integer. Costs **MUST NOT** change without a `metering_version` increment, because a validity proof proves execution under this exact table (`../phase-1/SPEC.md` §10.2).

The cost scale (informative rationale):

- `1` — trivial: integer constants, local access, `i32`/`i64` add, sub, and, or, xor, shifts, rotates, all comparisons, and integer conversions.
- `2` — light: loads and stores, `mul`, `clz`/`ctz`/`popcnt`, global access, `select`, `memory.size`.
- `5` — integer `div`/`rem` (variable-latency division) and the base cost of `memory.grow`.
- Control transfer is modeled explicitly: `br`/`br_if`/`br_table` and `return` cost `2`; `call` costs `78`; `call_indirect` costs `79` (table bounds check, type check, dispatch), both sized on the reference hardware (§10).

---

## 3. Basic-block metering model

**Normative:**

- Gas for straight-line instructions **MUST** be summed per basic block and decremented once at block entry (the standard fuel model). The observable gas cost of executing a basic block **MUST** equal the exact sum of its instructions' table costs, plus the function-entry locals charge below for a function's entry segment.
- The gas counter **MUST** be checked at each basic-block boundary, before each host-function call, and before the post-execution effect charge. On exhaustion at any of these points the input **MUST** fail `OUT_OF_GAS` with full rollback (`../phase-1/SPEC.md` §10.3–10.5).
- Instrumentation is deterministic (`../phase-1/SPEC.md` §11.3). Two compliant implementations **MUST** decrement identical gas totals for identical executed basic-block sequences.
- **Function-entry locals charge.** A locally defined function's entry segment (the segment led by the first instruction of its body) also costs `gas_per_local × L`, where `L` is the sum of the counts in the function's locals vector (declared locals; parameters are not counted) and `gas_per_local = 2` (`function_entry` in the JSON), so `L = 0` adds nothing. The entry segment's single decrement carries it, once per call (`call`, `call_indirect` or `run`), and no branch re-enters an entry segment (`../phase-1/SPEC.md` §10.2).

---

## 4. Surcharges

Two instructions carry a size-dependent surcharge on top of their base table cost. Control transfers carry none: `call` costs `78` and `call_indirect` `79` as base table costs, sized on the reference hardware (§10) so that a loop of plain calls to a function with no locals runs within 2× the time its gas buys.

**Normative:**

- `br_table`: total = base `2` + `1` per branch target in the table, counting the default target. A `br_table` with `N` labelled targets plus the default costs `2 + (N + 1)`.
- `memory.grow delta`: total = base `5` + `1000` per page grown, where one page is `65536` bytes. A `memory.grow` that would exceed the module's memory limit (`../phase-1/SPEC.md` §7.4) **MUST** return `-1`, grow nothing, and charge only the base `5`; the per-page charge is **not** applied to the rejected pages.

---

## 4a. Per-input charges

Four charges are paid once per L2-gas-accounted input (`CallL2` and `Deposit`; the other input kinds carry no budget, `../phase-1/SPEC.md` §10.1), alongside the initial-memory charge, before instantiation is attempted and before any opcode runs. They cover work the opcode table cannot see: loading and compiling the module, and instantiating it. Each is a function of the deployed module alone, so the runtime records a module's instrumented size and structural counts at deploy (`../phase-1/SPEC.md` §11.3) and reads them at every call.

**Normative:**

| Charge | Cost |
|---|---|
| `MinCallGas` | `5200`, fixed |
| `CodeGas` | `150 × ceil(instrumented_bytes / 32)`, where `instrumented_bytes` is the module's post-instrumentation size (`../phase-1/SPEC.md` §11.3) |
| `InstantiateGas` | `9 × globals + 3 × functions + 4 × data_segments + 1 × element_entries + 1 × table_entries`, from the deployed module's declared counts: globals, locally defined functions, data-section segments, element-segment entries summed across the element section, and the declared table minimum (the two globals and six functions instrumentation appends are not counted) |
| Runtime witness keys | `2 × WitnessKeyGas` (§4b) for the target's code-hash and pre-code-hash keys, which the runtime proves on every call |

If the budget cannot cover these charges plus the initial-memory charge, the input fails `OUT_OF_GAS` before the contract runs, with `gas_used` the whole budget. `CodeGas` assumes a compiled-cache miss on every call: the cache is node-local and gas must be the same on every node. Reference-hardware values: a 32 KiB instrumented module pays `153,600` `CodeGas`; a 1 MiB module `4,915,200`.

---

## 4b. Witness-key charge

The executor proves every state key an input touches, present or absent, read or written, once per distinct key (`../phase-1/EXECUTOR.md`, the batch witness). That work does not grow with the domain's state size. It does depend on the key's presence: on `R1` an absent-key proof takes about 100 µs and a present-key proof 3.3 to 6.3 µs. `WitnessKeyGas` is one price, sized on the absent-key cost, because the charge is taken before the key is looked up (§6, §7) and a split price would move the charging point to after the lookup. A present-key read or overwrite therefore pays 10 to 20× its cost; L2 gas is a budget, not a fee, so the overcharge costs a user only budget headroom. Phase 2 re-derives the table from proving cost (`../phase-2/SPEC.md` Part D).

**Normative:** `WitnessKeyGas = 16000` is charged once per distinct state key an input witnesses: at the first `storage_len` or `storage_read` of the key, together with that host function's cost (§6); and, for each `StateDiff` key the input did not already witness, together with the post-execution effect charge (§7). The storage-quota step charges it once more, before it reads the contract's quota leaf, when net state growth is non-zero. On every status other than `OUT_OF_GAS` an input's set of charged keys is exactly its witness set: the two runtime keys (§4a), each key the contract read, each `StateDiff` key, and the quota key when read — one charge per distinct key. The runtime's own reads never count as contract accesses.

---

## 5. Memory model

**Normative:**

- One WASM page is `65536` bytes.
- `memory.grow` base cost is `5` (in the opcode table); the per-page surcharge is `1000` (Section 4).
- Initial declared memory at instantiation **MUST** be charged as `1000 * initial_pages` against the input's L2 gas budget before execution begins. If the budget cannot cover it, the input fails `OUT_OF_GAS` before the contract runs.

---

## 6. Host-function gas

The Phase 1 host ABI has exactly three imports (`../phase-1/SPEC.md` §8.1). Host gas is charged at invocation, before the host function runs (`../phase-1/SPEC.md` §10.3).

**Normative:**

| Host function | Cost |
|---------------|------|
| `storage_len(key)` | `100` (fixed; key length bounded by `MaxStateKeySize = 32`, no per-byte term), plus `WitnessKeyGas` (`16000`) if `key` was not yet witnessed by this input (§4b) |
| `storage_read(key)` | `200 + 10 * ceil(value_bytes / 32)`; an absent key (returns `-1`) charges the base `200` only; plus `WitnessKeyGas` if `key` was not yet witnessed by this input (§4b) |
| `abort(code, data_ptr, data_len)` | `1 + 10 * ceil(data_len / 32)`; `data_len` read as unsigned, charged before the `MaxReturnData` check (`../phase-1/SPEC.md` §8.1) |

`ceil(n / 32) = (n + 31) / 32` integer division.

---

## 7. Post-execution effect charge

After the contract returns its `ExecutionResult` blob and before the `StateDiff` is applied, the runtime charges for declared effects from their serialized sizes (`../phase-1/SPEC.md` §10.4). If remaining gas cannot cover the full effect charge, the input fails `OUT_OF_GAS` with full rollback; no effects are applied.

**Normative:**

| Effect (per item) | Cost |
|-------------------|------|
| `ResultBlobGas` (once, before the blob is decoded) | `370 × ceil(len(result_blob) / 32)`; charged after the `MaxResultBlob` length check and before decoding (`../phase-1/SPEC.md` §10.6 step 0a), so a blob that fails validation has paid for its decode |
| `StateDiff` entry | `500 + 20 * ceil(value_bytes / 32)`; a deletion (EMPTY sentinel, `value_bytes = 0`) charges the base `500` only; plus `WitnessKeyGas` for a key the input did not already witness (§4b) |
| Event | `100 + 10 * ceil(data_bytes / 32)` |
| Outbox message | `200 + 5 * ceil(payload_bytes / 32)` |
| `ReturnData` (once) | `10 + 2 * ceil(return_bytes / 32)` |

---

## 8. Worked examples

These are illustrative; the JSON is authoritative.

- `storage_read` of a 100-byte value: `200 + 10 * ceil(100/32) = 200 + 10*4 = 240`.
- `StateDiff` entry writing a 64-byte value: `500 + 20 * ceil(64/32) = 500 + 20*2 = 540`.
- `StateDiff` deletion (EMPTY sentinel): `500`.
- `memory.grow` by 3 pages: `5 + 1000*3 = 3005`.
- `br_table` with 5 labelled targets plus default: `2 + (5 + 1) = 8`.
- An event with 200 bytes of data: `100 + 10 * ceil(200/32) = 100 + 10*7 = 170`.
- A function declaring 8,192 `i64` locals whose body is `end` costs `1 + 2 × 8192 = 16385` per call, plus the caller's `call` (`78`).
- A `CallL2` to a 32 KiB instrumented module with 16 globals, 40 functions, 2 data segments, 8 element entries and a table of 8, 1 page of memory: `MinCallGas 5200 + CodeGas 153,600 + InstantiateGas (144 + 120 + 8 + 8 + 8 = 288) + runtime witness keys 32,000 + initial memory 1000 = 192,088` before the first instruction.
- A contract that reads two distinct keys and writes one of them plus a third, growing its state: `WitnessKeyGas` three times for its own keys (`48,000`), once at the quota step (`16,000`), plus the two runtime keys inside the per-input charge; the second read of a witnessed key charges only `storage_read`.

---

## 9. Conformance

An implementation is gas-conformant iff:

- it assigns every metered opcode exactly the cost in `wasm-gas-table-v1.json`;
- it rejects (does not meter) every excluded instruction in Section 1;
- it applies the `br_table` and `memory.grow` surcharges exactly;
- it adds the function-entry locals charge to every locally defined function's entry segment;
- it charges `MinCallGas`, `CodeGas` and `InstantiateGas` once per budgeted input before instantiation (Section 4a), `ResultBlobGas` before decoding the returned blob, and `WitnessKeyGas` once per distinct witnessed key (Section 4b);
- it charges host functions and post-execution effects per Sections 6 and 7;
- it checks gas at every basic-block boundary, host call, and the effect charge, failing `OUT_OF_GAS` with full rollback on exhaustion;
- it produces identical total gas for identical executed instruction sequences as any other compliant implementation.

---

## 10. Reference hardware and the 2× rule

Every price above `1` and every per-input charge was sized on the reference executor hardware `R1` so that the median time of each measured operation is at or under 1.8× the time its gas buys, 10% under the 2× rule of `../phase-1/SPEC.md` §30, rounded up to two significant figures. The calibration is `ns_per_gas = 3.755` on `R1`, the median of metered straight-line code.

| Field | Value |
|---|---|
| `R1` | DigitalOcean General Purpose droplet `g-2vcpu-8gb`, `lon1`, dedicated vCPU |
| CPU | Intel Xeon Platinum 8168 @ 2.70 GHz, x86_64, KVM, 2 vCPU, 8 MiB L2 |
| Memory, OS | 7.76 GiB; Ubuntu 24.04.5 LTS, kernel 6.8.0-147 |
| Toolchain | go1.23.12 linux/amd64, wazero v1.8.2 |
| Run | 2026-11-07, `-count 10`, CPU steal 0.01% average; zeno-executor `scripts/bench/results/20261107T131140Z/` |

On `R1` one input at `MaxInputGas` (`10^8`) runs for at most about 0.7 s and a worst-case batch of `MaxBatchInputs` such inputs for about 43 s, inside the 60 s batch budget `../phase-1/SPEC.md` §25 states. The measurement method and every ratio are in `wasm-gas-table-v2-draft.md` §3; the ticket is `../phase-1/tickets/epic-2-executor/E2-29-reference-hardware-gas-calibration.md`.
