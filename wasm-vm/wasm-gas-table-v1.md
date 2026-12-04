# wasm-gas-table-v1.md — Zenon WASM Layer Opcode Gas Table V1

**Machine-readable gas table** [wasm-gas-table-v1.json](wasm-gas-table-v1.json)
**Normative status:** This artifact and its JSON are normative companions of the Phase 1 spec `../phase-1/SPEC.md` (§10, §13.7). Where the JSON specifies a cost, that cost is binding and an implementation **MUST** reproduce it exactly.
**metering_version:** `1`
**Runtime profile:** WebAssembly Core 1.0 MVP, integer subset.

The local JSON is the machine-readable copy of the E2-29 executor table. [Pinned source of record](https://github.com/Zeno-L2/zeno-executor/blob/a14bf0e08dad8eabeb1a0e0add9bbaf1e2adac9f/plugins/wasm/internal/module/wasm-gas-table-v1.json) · [Source and local SHA-256 checks](../artifacts/README.md#when-an-artifact-changes)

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
- Every cost is a fixed non-negative integer. The E2-29 prices apply to Phase 1's `metering_version = 1`. After activation, a cost change **MUST** increment `metering_version` because validity proofs bind to the exact table ([SPEC §10.2](../phase-1/SPEC.md#102-opcode-gas-table) and [§24](../phase-1/SPEC.md#24-versioning)).

The cost scale (informative rationale):

- `1` — trivial: integer constants, local access, `i32`/`i64` add, sub, and, or, xor, shifts, rotates, all comparisons, and integer conversions.
- `2` — light: loads and stores, `mul`, `clz`/`ctz`/`popcnt`, global access, `select`, `memory.size`.
- `5` — integer `div`/`rem` (variable-latency division) and the base cost of `memory.grow`.
- The control-transfer costs are `2` for `br`, `br_if`, `br_table` and `return`, `78` for `call`, and `79` for `call_indirect`.

---

## 3. Basic-block metering model

**Normative:**

- Gas for straight-line instructions **MUST** be summed per basic block and decremented once at block entry (the standard fuel model). The observable gas cost of executing a basic block **MUST** equal the exact sum of its instructions' table costs, plus the function-entry locals charge below for a function's entry segment.
- Each charge **MUST** be checked against the remaining gas at the point where it applies. An unaffordable charge yields `OUT_OF_GAS` with full rollback (`../phase-1/SPEC.md` §10.5–10.6).
- Instrumentation is deterministic (`../phase-1/SPEC.md` §11.3). Two compliant implementations **MUST** decrement identical gas totals for identical executed basic-block sequences.
- **Function-entry locals charge.** Add `2 × L` to the entry segment of each locally defined function. `L` is the count of declared locals, excluding parameters, and `function_entry.gas_per_local` sets the rate. The entry segment's single decrement includes this charge once per invocation through `call`, `call_indirect` or `run` (`../phase-1/SPEC.md` §10.2).

---

## 4. Surcharges

Two instructions carry a size-dependent surcharge on top of their base table cost.

**Normative:**

- `br_table`: total = base `2` + `1` per branch target in the table, counting the default target. A `br_table` with `N` labelled targets plus the default costs `2 + (N + 1)`.
- `memory.grow delta`: total = base `5` + `1000` per page grown, where one page is `65536` bytes. A `memory.grow` that would exceed the module's memory limit (`../phase-1/SPEC.md` §7.4) **MUST** return `-1`, grow nothing, and charge only the base `5`; the per-page charge is **not** applied to the rejected pages.

---

## 5. Memory model

**Normative:**

- One WASM page is `65536` bytes.
- `memory.grow` base cost is `5` (in the opcode table); the per-page surcharge is `1000` (Section 4).
- Initial declared memory **MUST** be charged as `1000 * initial_pages` before instantiation. An insufficient budget yields `OUT_OF_GAS` before allocation and execution.

### Per-input load charge

For each `CallL2` or `Deposit` targeting a deployed contract, apply `per_input_charges` before compilation, instantiation and the initial-memory charge. Charge `5200` plus `9` per defined global, `3` per defined function, `4` per data segment, `1` per element entry, `1` per table entry in the declared minimum, `150` per started 32 bytes of instrumented code and two witness-key charges of `16000` each for the target's code-hash keys. Defined global and function counts exclude instrumentation additions. The load charge is independent of caching. See [SPEC §10.2a](../phase-1/SPEC.md#102a-per-input-load-charge).

---

## 6. Host-function gas

The Phase 1 host ABI has three imports (`../phase-1/SPEC.md` §8.1). Charge each host base at invocation. For `storage_read`, charge the value-dependent term after the state lookup and before output buffer checks.

**Normative:**

| Host function | Cost |
|---------------|------|
| `storage_len(key)` | `100` (fixed; key length bounded by `MaxStateKeySize = 32`, no per-byte term) |
| `storage_read(key)` | `200 + 10 * ceil(value_bytes / 32)`. An absent key (returns `-1`) has no value-dependent term. |
| `abort(code, data_ptr, data_len)` | `1 + 10 * ceil(data_len / 32)`; `data_len` read as unsigned, charged before the `MaxReturnData` check (`../phase-1/SPEC.md` §8.1) |

`ceil(n / 32) = (n + 31) / 32` integer division.

The first `storage_len` or `storage_read` of each derived key per input also pays `witness_key.cost = 16000`, after the base charge and key-argument checks and before the state lookup. See [SPEC §10.3](../phase-1/SPEC.md#103-host-function-gas).

---

## 7. Post-execution effect charge

The contract returns a `ContractEffects` blob. After the bounds and length checks in §14.3 of the SPEC, pay `370 * ceil(result_len / 32)` for the blob before decoding it (`result_blob.per_32_bytes`). Charge the effects below at step 6, after the content checks in §10.6. An unaffordable charge yields `OUT_OF_GAS` with full rollback.

**Normative:**

| Effect (per item) | Cost |
|-------------------|------|
| `StateDiff` entry | `500 + 20 * ceil(value_bytes / 32)`; a deletion (EMPTY sentinel, `value_bytes = 0`) charges the base `500` only |
| Event | `100 + 10 * ceil(data_bytes / 32)` |
| Outbox message | `200 + 5 * ceil(payload_bytes / 32)` |
| `ReturnData` (once) | `10 + 2 * ceil(return_bytes / 32)` |

Step 6 includes `16000` for each derived `StateDiff` key that the input did not access through the host. In step 6a, pay `16000` before the runtime reads the quota key for a nonzero net state-byte delta.

---

## 8. Worked examples

The examples give individual charges. Total input gas includes every applicable charge.

- `storage_read` of a 100-byte value: `200 + 10 * ceil(100/32) = 200 + 10*4 = 240`.
- `StateDiff` entry writing a 64-byte value: `500 + 20 * ceil(64/32) = 500 + 20*2 = 540`.
- `StateDiff` deletion (EMPTY sentinel): `500`.
- `memory.grow` by 3 pages: `5 + 1000*3 = 3005`.
- `br_table` with 5 labelled targets plus default: `2 + (5 + 1) = 8`.
- An event with 200 bytes of data: `100 + 10 * ceil(200/32) = 100 + 10*7 = 170`.
- A function declaring 8,192 `i64` locals whose body is `end` costs `1 + 2 * 8192 = 16385` at entry.

---

## 9. Conformance

An implementation **MUST** apply the exact opcode costs and surcharges for each executed instruction sequence. It **MUST** also reproduce the per-input load, initial memory, host, blob, effect and witness charges in the order defined in §10 of the SPEC. The execution conformance suite fixes the resulting `gas_used` and receipt status for each vector.
