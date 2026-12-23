# Phase 2 — Validity proofs on mainnet

**Status:** Planning. Epic 01 (groundwork) is built and pushed; epics 02 to 05 are to build.

Phase 2 makes Zeno a ZK rollup: every batch carries a validity proof, Settlement verifies it at `SubmitBatch`, and acceptance is finality. No executor, committee or watcher is trusted for correctness, and Settlement never executes a runtime. Phase 2 is the mainnet release; Phase 1 stays on test networks.

| File | What it is |
|---|---|
| [SPEC.md](SPEC.md) | The Phase 2 specification, v2.0.0 — the working copy for the phase and the build: protocol (Part A), runtime interface (Part B), WASM runtime (Part C), proof system (Part D), open items and delivery (Part E) |
| [STATUS.md](STATUS.md) | What the released code implements of SPEC.md, and what it does today where the specification is ahead of it |
| [EXECUTOR.md](EXECUTOR.md) | The Phase 2 executor architecture, v2.0.0: the Go shell, the Rust STF worker, the prove-then-submit pipeline, prover settings and hardware. Carries [../phase-1/EXECUTOR.md](../phase-1/EXECUTOR.md) for what it does not replace |
| [OUTLINE.md](OUTLINE.md) | The earlier outline, superseded by SPEC.md; kept for its research-item and risk tables until they move |
| [tickets/](tickets/README.md) | Implementation tickets, one epic per stage of SPEC.md §25; epic 01 (groundwork) built and pushed, epics 02–05 outlined |
| [improvements/](improvements/README.md) | One draft ticket per improvement to the Phase 1 design, from feedback and from the second-domain work; these come before the Phase 2 tickets |

SPEC.md is in the shape of [../phase-1/SPEC.md](../phase-1/SPEC.md); sections it carries unchanged are marked for a verbatim merge pass, and sections that wait on a research item are marked open. Implementation tickets follow the specification. The research the outline draws on lives in [../research/proving/](../research/proving/README.md).
