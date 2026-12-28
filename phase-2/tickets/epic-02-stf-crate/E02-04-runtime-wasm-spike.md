# Ticket E02-04 — `runtime-wasm`: wasmi configuration and instrumentation parity (spike), then the runtime

**Status:** Draft · spike desk half recorded 2026-11-18 in `../../../research/proving/R14-wasmi-runtime-configuration.md` (questions 1, 2, 6 and the engine part of 4; decided 2026-11-18). Question 4 measured 2026-12-02 and, on 2.0.6, 2026-12-28 (R14 § 6), its stack vectors 2026-12-26 (R14 § 3). Question 3 ported 2026-12-26 and measured outside `zeno-proving-bench` (R14 § 7). Question 5, the guest build of question 6 and two caps at deployment (R14 § 2) are open · **Repos:** zeno-stf, zeno-proving-bench, zeno-docs; zeno-executor if the caps are decided
**Size:** XL · **Run shape:** spike first — a `/research` run answers the questions below; then split: 3 runs (validation and instrumentation / execution and effects / conformance)
**Depends on:** E02-03
**Spec:** `../../SPEC.md` Part C (§C.1–§C.10), §12.1a, §12.2, §21.4, §21.9; `../../../wasm-vm/`; `../../../research/proving/R2-wasm-proving-cost.md` ("Next measurement run", item 2)
**Feeds:** E02-07, E03-01, E03-06

## Goal
Know that wasmi, configured once, executes every module the Phase 1 pipeline admits with the same results as the Go runtime, and that the Rust pipeline produces the same instrumented bytes. Then build the runtime.

## Why
`CodeHash` is `SHA3-256(instrumented_bytecode)` and is in receipts and vectors, so instrumentation must match the Go implementation byte for byte. Gas is charged by injected code, not by the engine, so the engine's own limits must never decide an outcome. The 64 KiB module target (SPEC §C.8) depends on what compiling a module costs in the guest.

## Questions the spike answers
1. **Engine configuration.** The wasmi version to pin and the configuration under which it accepts no more than §C.1 allows: every post-MVP proposal off, its own fuel metering off, and stack and memory limits set so that the injected limiters (§C.7) always fire first.
2. **Validation.** Whether the §C.8 validation is ported from the Go validator or built on a Rust parser, given the rules a general parser does not apply: shortest-form LEB128, rejection of every custom section before parsing, the structural caps, and the deploy-time segment bounds checks.
3. **Instrumentation parity.** A port of the Go instrumenter that reproduces every `CodeHash` in `execution-conformance-v1.json`: gas-metering injection points and block costs, the stack-depth limiter, the memory-growth limiter, and the encoding choices that affect bytes.
4. **Semantics parity with wazero.** Trap conditions and their mapping to receipt statuses, `memory.grow` results at the limit, call-stack exhaustion, and integer edge cases, checked on the conformance modules. `MaxOperandStackValues` (§C.7) is fixed by E01-16; confirm the engine's own stack limit never fires first.
5. **Compilation cost and lazy compilation.** In the SP1 guest: cycles to prepare a module of 16, 64, 128 and 256 KiB eagerly, and when only the functions a call reaches are compiled. Whether lazy compilation is sound here — the module was validated at deployment — and whether it changes any observable result.
6. **Guest constraints.** wasmi under the SP1 target: `no_std`, allocator, and anything that reads a clock or random source.

## Scope (after the spike)
1. **Run 1 — validation and instrumentation.** The §C.8 pipeline: a port of `module.Validate`, then wasmi's validator on the raw and the instrumented module (R14 §2); `DeployerCall` decoding and the three `WASM_DEPLOYER` operations; `DeployGas`.
2. **Run 2 — execution and effects.** The three host imports (§C.2), the gas table at the domain's `metering_version` (§C.4), `ContractEffects` validation (§C.9), deposit settlement and refund (§12.2), the per-contract custody ledger (§12.1a, §C.4 step 4a, §C.5) and the relayability fault (§21.4), both ported from the Go runtime of E01-16, the per-input withdrawal bound (§21.9), storage quota and `BuyStorage`.
3. **Run 3 — conformance.** The execution vectors pass byte for byte; hand-off to E02-07.

## Acceptance
- The six questions have written answers; question 5 has measurements recorded in `research/proving/R2-wasm-proving-cost.md`.
- Every `CodeHash` in the Phase 1 vectors is reproduced.
- Every execution vector produces the same receipt, `StateDiff`, outbox and roots as the Go runtime under `metering_version = 1`.
- wasmi is `=2.0.6` with the features and `Config` of R14 §1, in the worker and the guest. The stack-bomb vector of E01-16 succeeds at `MaxOperandStackValues` and faults one slot above it.
- `zeno-proving-bench/wasm-diff`, run with the Rust validator in place of the bare wasmi compile, reports no module on which the Go pipeline and the Rust pipeline disagree. It runs in CI until the Go STF retires.
- The custody-ledger, relayability and operand-stack vectors of E01-16 pass. New vectors cover `DeployGas` under `metering_version = 2` (values provisional until E03-06).
- `frameSlots` is ported exactly: the operand height is the operand stack of Core 1.0's appendix validation algorithm over the pre-instrumentation body, unreachable code included, and the frame is that maximum plus parameters plus declared locals. The port cross-checks the height against wasmparser's operand stack height, and `CV-STACK-1` succeeds under wasmi's 16 MiB stack height. A frame-rule vector pins which label `br_if` reads in unreachable code: an outer void block, an inner i64 block, then `unreachable; br_if 1` (bytes `02 40 02 7E 00 0D 01` P3 `0B 1A 0B 42 00 0B`, type 0) has frame 5; reading the top label's arity gives 6.
- A `br_table` whose labels have different types is `VALIDATION_FAILED`, in unreachable code too (R14 § 2). wasmi accepts it, so the port checks it, and a vector pins it.
- The two kinds of module that Go deploys and wasmi rejects (R14 § 2) are decided. The leaning is a cap on each: a rule in the Go validator and in the port, and a vector at the cap and one above it.
- The memarg alignment rule reads the flags as a raw `u32` and compares it with the access's natural exponent, so flags `0x42` are exponent 66 and `VALIDATION_FAILED` (`CV-ALIGN-5`). wasmparser enables multi-memory by default and decodes `0x42` as alignment 2 with a memory index, so the port disables multi-memory in its wasmparser and wasmi configuration and checks the raw flags itself.
- The port reproduces the deploy limits `MaxTypeParams` (1 000 per declared type, used or not) and `MaxExportNameLength` (256 bytes), decodes `ContractEffects` under the 7-field grammar alone with no `ExecutionResult` probe (`CV-ROOTS-2`), and prices `CV-SEG-LOOP-1`, `-BRTABLE-1`, `-ELSE-1` and `-INDIRECT-1` from the published gas table.
- A chunked finalize halts, with no receipt, when the supplied bytes do not fold to the input's `chunks_hash`, before any other check or state read. No execution vector carries a halt, so a port test pins it: bytes that match `payload_hash` and `total_size` but not `chunks_hash` halt.
