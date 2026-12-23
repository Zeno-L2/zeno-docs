# Ticket E02-03 — `zeno-stf` crate layout and the STF worker boundary (spike), then `core`

**Status:** Spike closed 2026-11-18; decided in `../../../research/proving/R13-stf-worker-boundary.md` and stated in `../../EXECUTOR.md` §2 and §3. The build (`core`, scope items 2 and 3) remains · **Repos:** zeno-stf (new), zeno-executor, zeno-docs
**Size:** L · **Run shape:** spike first — a `/research` run answers the questions below; the `/develop` run that follows builds `core`
**Depends on:** E02-01 (codec), E02-02 (SMT)
**Spec:** `../../SPEC.md` §3, §4.8, §9.3, Part B, Part D §D.2, §D.3; `../../EXECUTOR.md` §2, §3, §8
**Feeds:** E02-04, E02-05, E02-06, E03-01, E03-02

## Goal
Fix how the Go shell and the Rust STF meet, and how one crate serves both the native STF worker and the zkVM guest, before any runtime code is written against the boundary.

## Why
`apply_batch(prev_root, inputs, submitter)`, `read(root, path)` and `prove(root, paths)` are fixed by the SPEC; their transport, message shapes and process placement are not. Every epic 02 and 03 ticket builds on them.

## Questions the spike answers
1. **Process boundary.** `EXECUTOR.md` §2 keeps the Go domain worker and runs the STF worker as its child. Compare with (a) the Rust binary as the whole per-domain process and (b) the STF linked into the Go domain worker as a static library. For each: which Phase 1 code carries, where untrusted input bytes are decoded, crash and memory-limit behaviour, and how a heartbeat is produced during a long `apply_batch`.
2. **Transport and encoding.** Framing over the local channel, the encoding of each message (the canonical codec of §21, or a private one), the maximum message size against the bundle bounds of SPEC §14, and whether `apply_batch` results stream per input.
3. **Crate layout.** Workspace members `core`, `runtime-wasm`, `worker`, `guest`: what each depends on, which build for the SP1 target, `no_std` or not, and where the codec and the SMT live. The state trait: database-backed in the worker, witness-backed in the guest, with one driver above both.
4. **`apply_batch` inputs.** How an input carries what it needs from L1: its `InputRecord`, a chunked input's payload, and each `AssetConfig` cap read with its proof (SPEC §21.9).
5. **`apply_batch` outputs and the witness.** The result per input and per batch, and the witness the guest consumes: its relation to the bundle's `WitnessEntry` list (SPEC §14), and one multi-proof per batch against per-input proofs.
6. **Roots held.** The calls by which the domain worker releases a root or returns to an earlier one (`EXECUTOR.md` §3, §4); what that asks of the state database is E02-05's.
7. **Simulate mode.** The surface the gateway drives (`EXECUTOR.md` §12): state served by the caller, nothing persisted.

## Scope (after the spike)
1. `EXECUTOR.md` §2 and §3 state the decided boundary and lose their `[OPEN · E02-03]` markers.
2. The `zeno-stf` workspace with the decided members; `core` holds the `Runtime` trait (SPEC Part B), the driver, the commitments (`receiptRoot`, `outboxRoot`, `assetFlowSummary`, `feeTotal`), `InputRecord` and input-chain recomputation (§4.8), and the `PublicOutputs` encoding (§D.3).
3. A no-op runtime that proves the boundary: an empty and a one-input batch applied from a Go test over the decided transport.

## Acceptance
- The seven questions have written answers in the run's research document; the boundary decision is in `EXECUTOR.md`.
- `core` builds for the native target and for the SP1 target.
- `core` uses no floating point, clock, randomness, hash-map iteration on the consensus path, or I/O other than the state trait (SPEC §3); a lint or test enforces it.
- Input-chain and `PublicOutputs` bytes match the E01-21 vectors.
