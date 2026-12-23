# Ticket E01-08 — Executor: `RuntimeConfig` plumbing

**Status:** Draft · **Repos:** zeno-executor
**Size:** XL · **Run shape:** split: 6 runs — (a0) compile against the go-zenon stack; (a) `internal/codec` takes a `RuntimeConfig` parameter and the constants move; (b1) `plugins/wasm` reads it; (b2) worker start proves the record, pins the config per storage tree, halts on a change; (b3) gateway read path; (b4) simulation
**Depends on:** E01-01
**Spec:** `../../SPEC.md` §9.2, §21.13; IMP-03

## Before run (a): build against the go-zenon stack
zeno-executor imports go-zenon's `definition` types through the `go.mod` replace of the local checkout, so on the E01-01..07 go-zenon stack it does not compile. Run (a) starts with the minimal compile fix, behaviour unchanged where the L1 surface allows, and leaves the behaviour to E01-09:
- E01-03 removed the deploy, upgrade and ownership method names: `internal/ledger/decode.go:136-165`, `decode_test.go:100-110` stop decoding them (E01-09 (a)/(b) add kind 8 and `WASM_DEPLOYER`).
- E01-04 removed `RecordsSweptThrough` / `SweptInputCount` from the input cursor and the deposit/fee columns from the per-input record: `internal/settlement/anchor.go` `settled()` and its tests (E01-09 (a) gives the walk its new bound).
- E01-05 removed `InputRoot` and `EventRoot` from `BatchEntry`: `internal/settlement/anchor.go:433,435` (`EntryMatches`), `internal/ipc/messages.go:1040,1080`, `internal/gateway/chain.go:1258,1260`, tests `runtime/align_test.go:33,35`, `internal/settlement/anchor_test.go:176-177,353,355` (E01-09 (c) adds `FeeTotal` to `EntryMatches` and the `Accepted` IPC message; the comparison holds because Settlement stores the wire `feeTotal`).
- Verify: `go build ./... && go vet ./... && go test ./...` against go-zenon `pipeline/e01-07-l1-burn-outbox`.

## Scope
1. `domain.RuntimeConfig` struct decoded from the domain record at worker start (proven L1 read at the sync height); refused if it fails the same bounds Settlement applies.
2. `internal/codec`: the moved constants become fields; `input`, `effects`, `event`, `outbox` decoders take the struct.
3. `plugins/wasm`: the moved bounds leave `limits.go`; WASM-internal caps stay; `call.go`, `effects.go`, `internal/engine/{host,outcome}.go` read the struct.
4. `internal/simipc`: the worker-start message carries it. `internal/gateway`: per-domain bounds in responses and simulation limits.

## Carried into run (b)
- **Which config applies.** A `RegisterDomain` reconfiguration can lower `runtimeConfig`. Run (b) passes the config in force when an artifact was produced, not the domain's current one, wherever it decodes history: persisted and accepted batches (`internal/recovery/boot.go`, `runtime/loop.go`, `internal/batch/withdrawals.go`, `internal/gateway/chain.go` `checkBatch`), and inputs admitted under the old bound and executed after the change (`internal/batch/driver.go`). Bundle witness values are pre-state written under the old `max_state_value_size`; a lowered bound must not make `EncodeBundle` fail. The split of call sites is in run (a)'s Seam section.
- Run (b) owns the end-to-end half of the `max_events_per_execution` acceptance (`plugins/wasm/effects.go` reads the domain's config).

## Acceptance
- All Phase 1 execution and serialization vectors pass with the Phase 1 values supplied as a header — the §19.2 values with `max_input_gas = 10⁸`, which is what the vectors were cut against; a vector with a different `max_events_per_execution` fails where expected.
