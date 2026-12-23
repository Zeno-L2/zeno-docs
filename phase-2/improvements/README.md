# Phase 2 — Improvement Drafts

General improvements to the Phase 1 design, from feedback and from the work to bring a
second domain. One draft ticket per idea. A draft states
the problem, the proposed design and its trade-offs. `../SPEC.md` governs on any conflict; a draft becomes normative once its text is in
`../SPEC.md` v2.0.0, which absorbs every draft below.

The improvements come before the Phase 2 tickets, so that a second domain can build against
the changed surface while the validity-proof work proceeds. The Phase 2 tickets cover the
validity-proof work itself.

File names: `IMP-NN-<short-slug>.md`, numbered in order of creation.

| Ticket | Title | Status |
|---|---|---|
| IMP-01 | Uncapped custody for user-issued tokens | Absorbed into `../SPEC.md` v2.0.0 |
| IMP-02 | Round-robin proposer with an open fallback | Absorbed into `../SPEC.md` v2.0.0 |
| IMP-03 | Per-domain execution limits in `runtimeConfig` | Absorbed into `../SPEC.md` v2.0.0 |
| IMP-04 | Runtime-neutral chunked input | Absorbed into `../SPEC.md` v2.0.0 |
| IMP-05 | `genesisStateRoot` and a second `runtimeKind` at `RegisterDomain` | Absorbed into `../SPEC.md` v2.0.0 |
| IMP-06 | Runtime-scoped identities and `InputContext` additions | Absorbed into `../SPEC.md` v2.0.0 |
| IMP-07 | Two fee layers: Settlement fees per input, runtime fees as custody movements | Absorbed into `../SPEC.md` v2.0.0 |
| IMP-08 | Skip the per-call module reload on a compiled-cache hit (executor-only; no spec change) | Draft |

## Candidates not yet drafted

None. Every candidate from the second-domain work is drafted above, and every open question in IMP-01 to IMP-07 is resolved. Dropping the on-chain DA
commitment and `inputSource` was assessed and rejected: both are kept, reserved for future domains
and for inputs that do not originate on L1 (`../SPEC.md` §14).
