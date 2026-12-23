# Ticket IMP-08 — Skip the per-call module reload on a compiled-cache hit

**Status:** Draft · **Repos:** zeno-executor
**Related:** `../../wasm-vm/wasm-gas-table-v1.md` §4a (`CodeGas`), `wasm-gas-table-v2-draft.md` §3 (`OD-5`(d)) and §4 decision 1; E2-29

## Problem
On every `CallL2` or `Deposit` the WASM plugin loads the target's instrumented module from
the code store and re-hashes it (`plugins/wasm/call.go:102`, `loadInstrumented`), then hands
the bytes to the engine. When the engine already holds the compiled module for that code hash,
`Engine.compiledModule` (`plugins/wasm/internal/engine/engine.go:289`) returns it by hash and
never reads the bytes it was passed. The read and re-hash are then wasted work: about 7 ms per
call for a 1 MiB module on the reference hardware (`BenchmarkCodeStoreReloadAtBound`, `R1`).

Gas does not see the difference. `CodeGas` is sized for a compiled-cache miss on every call,
because the cache is node-local and gas must be identical on every node. So the reload costs
the executor throughput, not the user gas, and removing it changes no price.

## Proposal
1. `applyCall` asks the engine whether it holds the code hash before loading the module. On a
   hit it calls `Run` with the hash alone; on a miss it loads through `loadInstrumented` as
   today. The engine gains one lookup method keyed by `CodeHash`; `Run`'s signature is
   unchanged.
2. The module shape the per-input charge needs (`InstantiateGas`, `CodeGas`) comes from the
   shape entry the gas-price work adds to the code store, so a hit needs no module bytes at
   all. The shape-fallback path (entry absent) still loads the module, as that work specifies.
3. Determinism is unaffected: the compiled module is a pure function of the instrumented bytes
   whose hash the engine keys on, and the hash was verified when the module was first loaded.

## Unchanged
- Every gas value. `CodeGas` still assumes a miss.
- The cold path, the re-derive path (`rederive_test.go`) and the shape fallback.
- Settlement, the wire formats, the conformance vectors.

## Trade-offs
- A node whose engine cache is poisoned (a compiled module that does not match its hash) is a
  node-local fault today and stays one; the skip removes a re-hash that would not have caught it
  either, since the bytes were never compared with the cache.
- Throughput gain is per call to a cached module: up to about 7 ms for the largest modules on
  `R1`, under 1 ms for typical ones.

## Open questions
1. Should the gateway's simulate path take the same shortcut? It uses the same engine; yes,
   unless simulation deliberately exercises the cold path.

## SPEC edits
None. `EXECUTOR.md`: one sentence in the call path description.

## Code touch points
- **zeno-executor** `plugins/wasm/call.go` (`applyCall`: engine lookup before
  `loadInstrumented`), `plugins/wasm/internal/engine/engine.go` (lookup by code hash),
  `plugins/wasm/bench_test.go` (a warm-cache call benchmark that shows the gain),
  `plugins/wasm/call_test.go` (a hit performs no code-store read of the module tiers).
