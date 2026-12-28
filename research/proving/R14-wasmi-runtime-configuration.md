# R14 — Does wasmi admit and run what the Go runtime admits?

**Status:** Desk half decided 2026-11-18, from spike E02-04: the five decisions below. Question 4 measured 2026-12-02 and, on 2.0.6, 2026-12-28 (§ 6), and its stack vectors 2026-12-26 (§ 3). Question 3 ported 2026-12-26 and measured outside the bench repository (§ 7). Question 5 and the guest build of question 6 need SP1 and remain open, and so do two caps at deployment (§ 2). wasmi 2.0.1, the version this record pinned first, was yanked on 2026-11-19, so § 1 names 2.0.6.
**Spec:** `../../phase-2/SPEC.md` Part C §C.1, §C.7, §C.8; `../../phase-2/EXECUTOR.md` §3
**Read and run for this record:** zeno-executor `feature/phase-2` at `176ef66` (`plugins/wasm/internal/module`, `plugins/wasm/internal/engine/compile.go`, `plugins/wasm/deploy.go`, `plugins/wasm/limits.go`); wazero v1.8.2 (the version `go.mod` pins, same `go.sum` hash); wasmi 2.0.1 and wasmparser 0.228.0 from crates.io; `zeno-proving-bench/programs/wasm` (the R2 harness) and `vectors/prepared-v1.json`; `wasm-vm/execution-conformance-v1.json`. Both engines ran natively on x86-64 Linux. Nothing here ran in SP1. § 6 and § 7 read and ran zeno-executor `feature/phase-2` at `e739063`. The measurements of 2026-12-26 and 2026-12-28 ran zeno-executor `f229340`, release 0.1.1, with wasmi 2.0.6 on arm64 macOS and x86-64 Linux.

## Summary

- **Version.** Pin wasmi `=2.0.6`. crates.io lists 2.0.0, the version R2 measured, 2.0.1 and 2.0.2 as yanked. The R2 harness built unchanged against 2.0.1 and reproduced the Go outcome on 169 of 169 runs, with and without wasmi's `std` feature. 2.0.6 gives the outcome of the Go engine on all 179 `call` vectors that reach it.
- **Validation.** Port Zeno's own structural validator and use wasmi's built-in validator for type checking, the same split the Go pipeline has with wazero. Over 1 511 780 mutated conformance modules the two pipelines accept the same set, with one exception.
- **Four differences.** The Go pipeline deploys four kinds of module that wasmi rejects: a memory-access alignment above the natural one, a function type with more than 1 000 parameters, an export name longer than 100 000 bytes, and a function whose frame exceeds wasmi's 16-bit slot index. Four deploy rules close them.
- **Three more (2026-12-26).** Go deploys and wasmi rejects a `br_table` with more than 131 072 targets, and a module whose exports add up to too many parameters. These two are open and need deploy rules. The other way, Go rejects and wasmi accepts a `br_table` in unreachable code whose labels have different types. Core 1.0 forbids it, so the Rust pipeline checks it itself (§ 2).
- **Stack limits.** wasmi's default value stack is 1 000 000 bytes, 125 000 slots, against a `MaxOperandStackValues` of 2²⁰ slots. Left at the default, the engine decides outcomes. Both stack limits are set explicitly, above the injected bounds.
- **Guest.** wasmi 2.0.1 compiles and passes the 169 runs without `std`. It needs an allocator and nothing else: no clock, no random source. The build for the SP1 target is not confirmed.

## Findings

### 1. Engine version and configuration (question 1)

**Version.** wasmi 2.0.1 was published on 2026-11-17, and crates.io lists 2.0.0 as yanked. Cargo refuses `=2.0.0` in a new workspace; `zeno-proving-bench/programs/Cargo.lock` still resolves it because the lock file names it. The 2.0.1 release notes list 21 fixes. Three bear on Zeno:

| Fix | Bearing |
|---|---|
| `select` fused with a zero test of a slot operand miscompiled (#2048) | Reachable in Core 1.0 integer code. R2's 169 runs did not hit it: the outcomes matched on 2.0.0 and match on 2.0.1. |
| Fuel is charged for zero-initialising locals (#2041) | None. wasmi's fuel metering stays off; gas is charged by injected code. |
| `memory.grow` past the declared maximum bypassed the `ResourceLimiter` (#2084) | None in consensus: the injected memory-growth limiter decides. The store limit is a second line. |

The other miscompilation fix (#2088) needs a block with parameters, which the multi-value proposal adds and the configuration turns off.

**2.0.1 is yanked (2026-12-26).** It was yanked on 2026-11-19 and 2.0.2 on 2026-11-24, so a new workspace can no longer resolve `=2.0.1`. 2.0.6, published on 2026-12-11, is the newest version. By their release notes, the miscompilations fixed in 2.0.2 (#2106, #2108, #2109) need a branch that carries several values or a block with parameters, and the vulnerability fixed in 2.0.3 (GHSA-qrr7-2g7f-r9rg) needs `simd`. The configuration below turns all of these off. 2.0.6 translates `br_if` and `if` on a zero test in a new way (#2026), which Core 1.0 integer code does reach, so the new version was run and not only read about: the deployment pipeline of § 2 with the port of § 7, and 20 368 calls on both engines (§ 6). The notes of 2.0.4 and 2.0.5 name nothing that changes the result of a Core 1.0 integer module. The `Config` below builds unchanged on 2.0.6.

**Crate features.** `default-features = false`, then `validate`, `portable-dispatch`, `indirect-dispatch`, `prefer-btree-collections`. The worker adds `std`; the guest does not.

- `validate` compiles wasmparser's validator in. Without it wasmi does not validate.
- `portable-dispatch` and `indirect-dispatch` together select the switch-loop dispatch R1 chose and R2 measured.
- `prefer-btree-collections` keeps wasmi and wasmparser on `BTreeMap` if another crate in the workspace turns `hash-collections` on. Without `hash-collections` both already use `BTreeMap`.

**`Config`.** Every setting is written out, so no outcome depends on a default of the crate.

| Setting | Value | Reason |
|---|---|---|
| `wasm_mutable_global` | `true` | Core 1.0 as wazero's `CoreFeaturesV1` has it |
| `wasm_sign_extension`, `wasm_saturating_float_to_int`, `wasm_multi_value`, `wasm_multi_memory`, `wasm_bulk_memory`, `wasm_reference_types`, `wasm_tail_call`, `wasm_extended_const`, `wasm_custom_page_sizes`, `wasm_wide_arithmetic` | `false` | §C.1 |
| `floats` | `false` | §C.1 |
| `consume_fuel` | `false` | Gas is charged by injected code |
| `compilation_mode` | `Eager` at deployment | Every translation failure surfaces in `Module::new`, so acceptance does not depend on which functions a call reaches (§ 5) |
| `enforced_limits` | default (none) | `EnforcedLimits::strict()` rejects modules §C.7 admits |
| `allow_start_fn` | `false` | §C.8 rejects a start section; a second line |
| `ignore_custom_sections` | `true` | §C.8 rejects custom sections; the instrumenter emits none |
| `set_max_recursion_depth` | `2 × MaxStackDepth` = 1 024 | § 3 |
| `set_max_stack_height` | `2 × 8 × MaxOperandStackValues` bytes = 16 MiB at 2²⁰ | § 3 |

The store keeps the R2 harness's `StoreLimits` with `memory_size` at `MaxMemory`.

**Result on 2.0.1.** `programs/wasm/src/lib.rs` compiles against 2.0.1 without a change. The native replay of `prepared-v1.json` gives 169 matches, 0 mismatches, 1 not run, in each of six builds: the harness's configuration; the `Config` of the table above; that `Config` with `LazyTranslation`; and each of the three again with `std` off and `prefer-btree-collections` on. The compared fields are those of R2 §1.

### 2. Validation (question 2)

The Go deployment pipeline has two validators (`plugins/wasm/deploy.go`). `module.Validate` applies Zeno's rules: shortest-form LEB128, section order, no custom section, the instruction allow-list, imports and exports, the structural caps, segment bounds. It checks no types. wazero's compile step then type-checks the raw module and, after instrumentation, the instrumented one.

The Rust pipeline takes the same shape:

1. A port of `module.Validate`. No parser crate applies these rules. wasmparser accepts non-canonical LEB128 and reads custom sections.
2. wasmi's validator (`Module::new` with the `validate` feature, wasmparser 0.228.0) on the raw module and on the instrumented module, in place of wazero's.

A type checker written for Zeno is not needed. The evidence is a differential run of the two pipelines (`zeno-proving-bench/wasm-diff`): 1 511 780 mutants of the 195 unique raw modules in `execution-conformance-v1.json`, one to three byte replacements each.

| | Mutants |
|---|---|
| Rejected by `module.Validate` | 801 829 |
| Deployed by Go; wasmi accepts the raw and the instrumented module | 610 629 |
| Rejected by wazero; rejected by wasmi | 98 597 |
| Rejected by the instrumenter (instrumented size above 1 MiB) | 129 |
| Deployed by Go; rejected by wasmi | 596 |
| Rejected by wazero; accepted by wasmi | 0 |

All 596 are one construct, the first row below. Byte replacement cannot build the other three; hand-built modules that pass `module.Validate` show them.

| Module | Go pipeline | wasmi 2.0.1 | Cause |
|---|---|---|---|
| A load or store with alignment exponent 63 or above | deploys | rejects | Core 1.0 requires `2^align` to be at most the access width. `module.Validate` reads the field and does not bound it. wazero v1.8.2 computes `1<<align` in a 64-bit integer, which is negative at 63 and zero from 64. |
| A function type with 1 001 to 8 192 parameters | deploys | rejects | wasmparser allows 1 000 (`MAX_WASM_FUNCTION_PARAMS`). §C.7 allows 8 192. |
| An export name of 100 001 bytes or more | deploys | rejects | wasmparser allows 100 000 (`MAX_WASM_STRING_SIZE`). §C.7 bounds a name only through `MaxCodeSize`. |
| A function with 1 local and 65 534 live operands, or 8 191 locals and 57 340 | deploys | rejects: "translation requires more registers for a function than available" | wasmi addresses a frame's slots with 16 bits. wazero allows 2²⁷ operands. |

Alignment has no effect on execution in either engine, so the first row changes no result today. It widens the set of deployable modules beyond Core 1.0.

Two limits that look like differences are not. wasmparser 0.228.0 declares a 128 KiB function body limit; wasmi accepts a 200 000-byte body. wazero panics on some malformed modules: 377 of 97 200 mutants in a run without Zeno's validator. Behind `module.Validate` it panicked on none of the 709 951 mutants the validator admitted.

**Limit of the evidence.** The mutants are byte replacements around 195 real modules. They exercise the type checkers on altered real code and say nothing about constructs no vector uses. The harness is kept so the build can run it until the Go STF retires.

**Two more modules that Go deploys and wasmi rejects (2026-12-26).** Both are limits of wasmparser 0.228.0 that no cap of §C.7 covers. They were found by setting each of its limits, and each error of wasmi's translator, against those caps.

| Module | Smallest one found | Limit |
|---|---|---|
| A `br_table` with more than 131 072 targets | 131 139 bytes | `MAX_WASM_BR_TABLE_SIZE` |
| Imports and exports that add up to 999 999 or more, where a function counts 2 plus its parameters and results, and anything else 1. The two exports of the instrumenter count too | 6 938 bytes: one function with 1 000 parameters under 997 names | `MAX_WASM_TYPE_SIZE` |

wasmi has no setting for either, so a check in Rust cannot help. Two caps like those of decision 3 would close them, for example 65 536 targets for one `br_table`, and 512 exports: 512 functions with 1 000 parameters and a result each add up to 513 536.

**One difference the other way (2026-12-26).** Generated modules, which use what no vector uses, show a module that Go rejects and wasmi accepts:

```text
block (result i32)
  block (result i64)
    unreachable
    br_table 0 1
  end
  i32.wrap_i64
end
i64.extend_i32_s
```

The two labels have the types `i64` and `i32`. Core 1.0 gives all labels of a `br_table` one type, and wazero checks that as long as the reference-types feature is off. wasmparser 0.228.0 knows only the later rule, under which an operand of unreachable code fits every label, and no setting of it or of wasmi brings the older rule back. Such a module is `VALIDATION_FAILED` today, and would deploy in Rust.

Of 500 000 generated modules whose unreachable code uses operands of unknown type, wasmi accepts every one. The Go pipeline rejects 165 463 of them, and these are exactly the ones that break this rule: with the check added to the port of § 7, the two pipelines agree on all 500 000.

### 3. Stack limits (question 4, engine part)

wazero v1.8.2's interpreter stops at 2 000 call frames and has no value-stack limit. wasmi has both, and both report `StackOverflow`.

Measured on wasmi 2.0.1 with recursive modules, `f(n)` calling `f(n-1)`, with `L` declared locals and `H` operands live across the call:

| Measurement | Result |
|---|---|
| Frames allowed at `set_max_recursion_depth(d)` | `d`, counting the function the host calls |
| Slots per frame | parameters + locals + `H`, in all eight shapes tried (`L` 0 to 8 191, `H` 0 to 30 000) — the frame size §C.7 defines |
| Extra slots for the call from the host | parameters + locals + 2 |
| Bytes per slot | 8 |
| Depth reached at the default limits, `L` = 0, `H` = 1 000 | 124 frames: 124 127 slots against the default 125 000 |
| Bytes needed for 512 frames of 2 001 slots | 8 204 120 |

So at the default, a call that holds between 125 000 and 2²⁰ slots succeeds in Go and overflows in wasmi. With `set_max_stack_height` at twice the injected bound and `set_max_recursion_depth` at twice `MaxStackDepth`, the injected checks fire first provided wasmi's frame for a function is never more than twice the frame the instrumenter counts. The eight shapes show equality. The stack-bomb vector of E01-16 is the test: it reaches `MaxOperandStackValues` exactly and must succeed in Rust.

Measured on wasmi 2.0.6 with the instrumented modules of the port (2026-12-26): `CV-STACK-1`, whose live frames fill `MaxOperandStackValues` exactly, returns with the value and the gas of the Go engine, and `CV-STACK-2`, one slot above, faults with the same gas.

The helper functions the instrumenter adds run one frame above the contract's deepest frame, so the engine's depth limit must exceed `MaxStackDepth` by at least one.

### 4. Guest constraints (question 6)

| Constraint | Finding |
|---|---|
| `no_std` | wasmi, wasmi_core, wasmi_ir, wasmi_collections and wasmparser are `#![no_std]` with `alloc`. Without `std` the dependency tree is those five, `spin` 0.9.9, `libm` and `bitflags`. It compiles on the host and passes the 169 runs. |
| Allocator | Required. wasmi allocates the value stack, each instance's linear memory and the translated code on the heap. |
| Clock | None. No crate in the tree reads one. |
| Random source | None in this configuration. The only seeded hasher is behind `hash-collections`, which stays off. |
| Atomics | `spin` uses atomic compare-and-swap. The R2 guest already links `spin` through wasmi with `std`, for the same target. |

Not shown here: the build without `std` for `riscv64im-succinct-zkvm-elf`. This machine has no standard library for that target. The dependency tree without `std` is a subset of the tree R2 built for it.

One cost to measure with question 5: each call instantiates a module with up to 4 MiB of linear memory and a value stack that grows by reallocation. Whether the guest's allocator returns that memory between the inputs of a batch decides the guest's peak memory.

### 5. Lazy compilation (question 5, soundness only)

wasmi has three modes. `Eager` validates and translates every function in `Module::new`. `LazyTranslation` validates everything and translates a function on its first call. `Lazy` defers both.

- **At deployment: `Eager`.** Translation can fail on a valid module (§ 2, fourth row). Go has no such failure, so the Rust pipeline must find it at deployment, for every function, or acceptance would depend on the call path.
- **At a call: a lazy mode changes no result,** on one condition: the same wasmi version translated the whole module eagerly at deployment. `CodeHash` fixes the bytes and the guest program fixes the engine, so a function that translated then translates now. The 169 runs give the same outcomes under `LazyTranslation` (§ 1). What lazy compilation saves is for the bench machine to measure.

### 6. Semantics parity (question 4)

Both engines ran the same raw modules natively: wazero under the executor's configuration, wasmi under the `Config` of § 1 with the store's memory limit at 64 pages. Each module exports one function of two `i64` arguments. A call agrees when both engines return the same value, both trap, or both refuse the module. Totals over four seeds; the hand-built modules are the same in each, and the random operands and programs change.

| Set | Calls | Same value | Both trap | Both refuse | Disagree |
|---|---|---|---|---|---|
| Every Core 1.0 integer operator, on 36 edge values in every pairing and on random operands | 476 640 | 473 312 | 3 328 | 0 | 0 |
| Every load and store, at 22 addresses around the page boundary and the 4 GiB wrap, under 5 to 7 static offsets | 10 472 | 2 076 | 8 396 | 0 | 0 |
| `memory.grow` twice per call under 17 declared limits, minimum 0 to 64 pages and maximum none to 65 536; new pages read as zero | 5 144 | 5 144 | 0 | 0 | 0 |
| `unreachable`, `br_table`, `select`, a mutable global, `call_indirect` in range, null, of the wrong type and out of range | 424 | 348 | 76 | 0 | 0 |
| A data or element segment that does not fit | 12 | 4 | 0 | 8 | 0 |
| Recursion to a given depth | 84 | 44 | 16 | 0 | 24 |
| 200 000 random integer programs, three calls each | 600 000 | 292 414 | 307 586 | 0 | 0 |

- **The 24 disagreements are one case.** Recursion 1 025 to 2 000 frames deep returns in wazero and overflows in wasmi: wazero allows 2 000 frames and § 1 sets wasmi to 1 024. The injected limiter admits 512 frames, so no instrumented module reaches either limit.
- **The trap kind never reaches a receipt.** `classify` (`plugins/wasm/internal/engine/outcome.go`) asks three things in order: did the contract call `env.abort`, is `__zenon_gas` negative, did the call fail at all. The Rust runtime needs the same three facts and no table from wasmi's `TrapCode` to wazero's errors. The trap kinds seen pair one to one, except that wasmi splits wazero's "invalid table access" into `TableOutOfBounds` and `IndirectCallToNull`.
- **`memory.grow` at the limit is decided by the declared maximum.** The instrumenter rewrites every memory section to a maximum of `min(declared, MaxMemoryPages)` (`instrument.go:253`), so an instrumented module declares at most 64 pages and both engines honour that. Without the store limit, 393 of 1 286 grow calls on the raw modules differ, every one on a module with no maximum or a maximum above 64. On an instrumented module the store limit decides nothing, as § 1 states.
- **Segment bounds are the validator's.** wasmi checks data and element segment bounds at instantiation. wazero rejects an element segment that does not fit at compilation and a data segment at instantiation. The Go validator checks both at deployment, and `CV-FIT-DATA-1` and `CV-FIT-ELEM-1` pin them. In Rust the two ported checks are the only thing that rejects such a module at deployment.

Not covered by this table: host calls and whole instrumented modules, which the 169 runs of § 1 cover. Half of the random calls trap in both engines, so about 292 000 programs were compared to a returned value.

**Whole instrumented modules on 2.0.6 (2026-12-26).** The checks of § 7 also run `run` on both engines and compare the kind of outcome, the value, the abort code, the gas, the number of keys paid for, the result and the revert data. All 179 `call` vectors that reach the engine agree, host calls included, and so do 20 189 calls of the vectors' modules and of generated ones, 5 262 of which return a value.

**The sets of the table, on 2.0.6 (2026-12-28).** They are built anew in zeno-wasm-instrument, as whole modules. Each side instruments a module with its own pipeline and runs it, wazero under the executor's configuration and wasmi under § 1. A run agrees when the kind of outcome, the value, the gas, the keys paid for and the returned bytes are the same. A module that returns gives its whole memory.

| Set | Modules | Return | Trap, abort or run out of gas | Disagree |
|---|---|---|---|---|
| Every Core 1.0 integer operator on every pair of 36 edge values. Each operand is just computed, in a local or a constant, and the result is stored, tested, branched on or selected by: 3 762 153 results | 8 361 | 3 114 | 5 247 | 0 |
| Every load and store at 22 addresses around the end of the page and the 4 GiB wrap, under 7 static offsets | 5 852 | 1 558 | 4 294 | 0 |
| `memory.grow` twice under 17 declared limits; new pages read as zero | 4 896 | 4 896 | 0 | 0 |
| `br_table`, and `call_indirect` in range, null, of the wrong type and out of range | 1 728 | 1 488 | 240 | 0 |
| Random programs with calls, loops, memory, globals and host functions; in every fourth one to three bytes are changed, where the result still deploys | 64 000 000 | 55 005 002 | 8 994 998 | 0 |

- **What these sets can see.** wasmi translates an operator by where its operands are and by what uses the result, mostly with one line of a table for each case. Copies of wasmi were broken to see whether these sets notice: one such line (7 tried), or one operator at one edge (18 tried). Some modules ended in another way than on the unchanged wasmi every time but one, and that one was in a function wasmi does not call.
- **Not repeated:** segments that do not fit, which the ported validator refuses, and recursion beyond the injected limits, which no instrumented module reaches.

The first four sets and 100 000 programs are in [this run](https://github.com/edgepillar/zeno-wasm-instrument/actions/runs/52355791431), the 64 000 000 in [two](https://github.com/edgepillar/zeno-wasm-instrument/actions/runs/52342241708) [others](https://github.com/edgepillar/zeno-wasm-instrument/actions/runs/52352810753).

### 7. Instrumentation (question 3)

`Instrument` (`plugins/wasm/internal/module/instrument.go`) splices the module and does not re-encode it. Byte parity rests on this list:

| Part of the output | How its bytes are fixed |
|---|---|
| Section order | 1, 2, 3, 4, 5, 6, 7, 9, 10, 11. Types, functions, memory, globals, exports and code are always written. Imports, table, elements and data are written only when present, verbatim |
| Section lengths, body lengths, vector counts | Recomputed, in shortest-form LEB128 |
| The entries of an existing section | Copied byte for byte after the count |
| The memory section | Rewritten: flags `0x01`, the declared minimum, the maximum `min(declared, MaxMemoryPages)` |
| Appended entities | 4 types, 6 functions, 3 globals and 2 exports, in a fixed order with fixed bytes |
| A function body | Locals verbatim. Then `i32.const frame`, `call __zenon_enter`, `block`. Each instruction verbatim, with `i64.const cost`, `call __zenon_charge` before each segment leader of non-zero cost, `memory.grow` replaced by `call __zenon_grow`, and `return` preceded by `i32.const frame`, `call __zenon_exit`. Then the final `end`'s own charge, `end`, `i32.const frame`, `call __zenon_exit`, `end` |
| Injected constants | Shortest-form signed LEB128 |

The port needs four things beside the splicer: the opcode classifier (`binary.go`), the gas table with its segment rule (`gastable.go`), `frameSlots` (`frame.go`) and the LEB128 codec. That is about 2 400 lines of Go, none of which calls wazero.

The proof of parity extends `wasm-diff`: the Go pipeline and the Rust port each print the `SHA3-256` of every instrumented mutant, and the two lists are compared over every mutant the pipeline deploys, beside every `CodeHash` in the vectors.

**Ported (2026-12-26).** [zeno-wasm-instrument](https://github.com/edgepillar/zeno-wasm-instrument) holds the port, of `module.Validate` too: about 1 400 lines, `no_std`, no dependency. Against zeno-executor `f229340`, with wasmi 2.0.6 as its engine:

| Compared | Modules | Differences |
|---|---|---|
| The `CodeHash` of every module in `execution-conformance-v1.json`, or its refusal | 233, of which 189 get a `CodeHash` | 0 |
| The outcome of the pipeline on generated modules and on one- to three-byte mutants of both sets: the `CodeHash`, or the reason for the refusal | 1 520 233, of which 204 258 are deployed | 0 |
| The same on hand-built modules at the edge of each rule and on the 500 000 of § 2 | 504 347, of which 335 735 are deployed | 0 |
| `frameSlots` against the operand stack height of wasmparser's validator | every function of the deployed vector modules and of 4 000 generated ones | 0 |

The generated modules hold what byte replacement cannot build: nested blocks with and without a result, branch tables, calls, code after a divergence, and counts and indices on both sides of the one-byte LEB128 limit.

## Decisions

1. **Pin wasmi `=2.0.6`** with the features and `Config` of § 1, in the worker and the guest. The first pin, `=2.0.1`, is yanked.
2. **Validation is a port of `module.Validate` plus wasmi's validator.** No type checker of Zeno's own. One rule of types is added: the labels of a `br_table` have one type (§ 2).
3. **Four deploy rules**, in §C.7 and §C.8, built in the Go validator by E01-16 (items 8a and 15a) and pinned by vectors (E01-21 item 2j):
   - a load or store whose alignment exceeds its access width is `VALIDATION_FAILED`;
   - `MaxTypeParams` = 1 000: the parameter count of each declared function type. `MaxLocalsPerFunction` stays 8 192 for parameters plus locals;
   - `MaxExportNameLength` = 256 bytes;
   - `MaxFrameSlots` = 32 768: parameters, locals and maximum operand height of one function, as E01-16 run 2 computes a frame.

   Two more caps are proposed and not decided: the targets of one `br_table`, and the exports of a module (§ 2).
4. **Engine stack limits are derived from the injected bounds**: recursion depth `2 × MaxStackDepth`, value stack `2 × 8 × MaxOperandStackValues` bytes. E02-04's acceptance gains the E01-16 stack-bomb vector succeeding in Rust.
5. **The differential harness stays in the build.** E02-04 run 1 runs `wasm-diff` against the Rust validator once it exists, until the Go STF retires.

## Still open

| Question | Open part | Needs |
|---|---|---|
| 2 — validation | The two caps of § 2 for modules that Go deploys and wasmi rejects | A decision, then the rules in Go and a vector for each |
| 3 — instrumentation parity | Equal hashes on every mutant `wasm-diff` deploys, with the port of § 7 in place of the bare wasmi compile | The bench repository |
| 5 — compilation cost | Cycles for 16, 64, 128 and 256 KiB modules, eager and lazy, on wasmi 2.0.6; R2 §2's compile figure again on 2.0.6 | The bench machine: SP1's toolchain cannot be fetched where § 6 ran |
| 6 — guest | The build without `std` for the SP1 target; peak guest memory over a batch | The bench machine |

## Reproduce

`zeno-proving-bench/wasm-diff`: `./run.sh` for the mutation differential, `./probes/run.sh` for the limits and the stack measurements, `./semantics/run.sh` for § 6. `zeno-proving-bench/programs/wasm/examples/native.rs` for the 169 runs. [zeno-wasm-instrument](https://github.com/edgepillar/zeno-wasm-instrument): `cargo test --release` and `./check.sh` for the measurements of 2026-12-26 and 2026-12-28, `./programs.sh` for more random programs.

## Sources

- wasmi release notes, 2.0.1 to 2.0.6: <https://github.com/wasmi-labs/wasmi/releases>; GHSA-qrr7-2g7f-r9rg: <https://github.com/wasmi-labs/wasmi/security/advisories/GHSA-qrr7-2g7f-r9rg>
- wasmi crate features and versions: <https://docs.rs/crate/wasmi/latest/features>; crates.io version list (2.0.0, 2.0.1 and 2.0.2 yanked, 2.0.6 published 2026-12-11)
- wasmi `Config`: <https://docs.rs/wasmi/latest/wasmi/struct.Config.html>; stack defaults in `src/engine/limits/stack.rs` of the 2.0.1 crate
- wasmi 2.0 dispatch modes and 64-bit cells: <https://wasmi-labs.github.io/blog/posts/wasmi-v2.0/>
- wasmparser 0.228.0 `src/limits.rs`; wazero v1.8.2 `internal/wasm/func_validation.go` and `internal/engine/interpreter/interpreter.go`
