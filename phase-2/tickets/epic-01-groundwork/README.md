# Epic 01 — Groundwork

Stage 1 of `../../SPEC.md` §25: the runtime-neutral changes from IMP-01 to IMP-07, R8 and R9, landed against the Phase 1 executor and the Phase 1 attested profile, so that a second runtime (an EVM) can be built against the final Settlement surface while epics 02–04 proceed. Everything here is testnet-only until epic 04 activates `ZK_VALIDITY`.

## What epic 01 leaves as it is

`../../SPEC.md` describes the end state of Phase 2. The groundwork testnet still runs the Phase 1 attested profile, so a develop run **MUST NOT** remove or add the following on the strength of the SPEC alone; each stays as `../../../phase-1/SPEC.md` defines it until the ticket named:

| Stays as Phase 1 in epic 01 | Changes in |
|---|---|
| Withdrawal delay, the submitted/finalized split, `ReleaseWithdrawals`, the release queue, `pendingWithdrawalReserve`, per-batch withdrawal totals at relay | E04-03 |
| No `MaxWindowWithdrawal` and no withdrawal window | E04-08 |
| No proof, empty `proofData`, no verifier registry activation, no permissionless fallback (`T₂`) | E04-01 to E04-04 |
| The Go STF: `metering_version = 1` and `gasUsed = 0` for deployer ops | E03-06 |
| `max_input_gas = 10⁸` for the attested test domain (the `2 × 10⁶` default of SPEC §19.2 is for `ZK_VALIDITY` domains under `metering_version = 2`) | E03-06 |

Landing order is the ticket order. The testnet takes the epic by re-genesis: no ticket adds a spork gate, and `protocol_version = 1` is not accepted at any height.

| Tickets | Repository | What |
|---|---|---|
| E01-01 to E01-07 | go-zenon | The Settlement surface |
| E01-08 to E01-11 | zeno-executor | The executor on that surface |
| E01-12 | SDK, client, console | The clients on that surface, as far as built at the pause |
| E01-13 | go-zenon, `feature/merkle-state-root` | The `smt-v2` tree, then the state root and trie findings; then the rebase |
| E01-14 | go-zenon, `feature/settlement` | Settlement findings, follow-ups and input binding |
| E01-15, E01-16 | zeno-executor | The executor on `smt-v2`, then the executor runtime; WASM runtime |
| E01-16a | go-zenon, both branches | The producer schedule in the momentum header, the rebase, and two Settlement follow-ups; beside E01-16 |
| E01-17, E01-18 | SDK and client; console | Client-side findings, the rest of E01-12, and the changed surface |
| E01-19, E01-20 | contract SDK; all | Contract SDK findings; build, release and CI |
| E01-21 | zeno-docs, zeno-executor, go-zenon | Conformance vectors, cut once everything that changes them has landed |
| E01-22 | zeno-devnet, zeno-docs | Devnet findings and flows, docs, and the closing check |

Each repository is passed once after the pause: go-zenon, then the executor, then the clients. E01-16a is the one planned return to go-zenon, decided on 2026-11-25. A ticket that finds it needs a change in a repository already passed stops and says so.

**State root changes go on `feature/merkle-state-root`.** Anything that touches the L1 state root or `common/trie` — the tree, its proofs, the momentum fold, the chain-cache coupling — is made on `feature/merkle-state-root`, never on `feature/settlement`. `feature/settlement` is then rebased onto it before the next go-zenon ticket starts. A Settlement ticket that finds it needs such a change stops and hands it to that branch.

**One tree.** The L1 momentum state root and the L2 executor tree are both `smt-v2` (`../../SPEC.md` §10; `../../../research/proving/R12-l2-smt-compaction.md`). E01-13 changes the tree in go-zenon, against the suite in `../../../artifacts/smt-v2-test-vectors.json`. E01-15 run 0 moves the executor and changes the bundle's witness entries so that a value is carried only when it was read (SPEC §14), E01-17 moves the SDK verifier, and E01-21 checks that no published vector still holds an `smt-v1` value. Gas does not change in this epic.

| Id | Ticket | Size | Run shape | Depends on |
|---|---|---|---|---|
| E01-01 | Domain record v2: `runtimeConfig`, `genesisStateRoot`, `runtimeKind = EVM`, derived `stfSpecHash` | L | one run | — |
| E01-02 | Asset classes: uncapped custody for user-issued tokens | S | one run | — |
| E01-03 | Chunked input in Settlement: `ChunkedInputStart/Chunk/Finalize`, kind 8, deploy methods removed | L | one run | E01-01 |
| E01-04 | Input hash chain and the per-input record | L | one run (spike done) | E01-01, E01-03 |
| E01-05 | Batch commitment `protocol_version = 2`: three version fields, `feeTotal`, no `inputRoot` or batch `eventRoot` | M | one run | E01-04 |
| E01-06 | Round-robin proposer with open fallback; Phase-2 `RegisterExecutor` | M | one run | — |
| E01-07 | `L1_BURN` outbox kind | S | one run | — |
| E01-08 | Executor: `RuntimeConfig` plumbing | L | split: 2 runs | E01-01 |
| E01-09 | Executor: chunked input, context additions, input chain, commitment v2 | XL | split: 3 runs (below) | E01-03, E01-04, E01-05, E01-08 |
| E01-10 | Executor: genesis check, dispatch by `runtimeKind`, gateway reader fallback | S | one run | E01-01 |
| E01-11 | Executor: round-robin entitlement and fallback timing | S | one run | E01-06 |
| E01-12 | Clients: `zeno-client-ts`, `zeno-console`, Settlement TS SDK on the v2 surface | L | closed at the pause with what is built; (a4b) and (b3) move to E01-17 and E01-18 | E01-03, E01-05, E01-09 |
| [E01-13](E01-13-state-root-and-trie-hardening.md) | State root: the `smt-v2` tree, and trie hardening (`feature/merkle-state-root`) | XL | split: 3 runs | — |
| [E01-14](E01-14-settlement-administration-and-hardening.md) | Settlement: administration rules, hardening, input binding | XL | split: 3 runs | E01-01 to E01-07, E01-13 and the rebase |
| [E01-15](E01-15-executor-runtime-hardening.md) | Executor runtime: state tree and witness entries, liveness, sends, L1 following, isolation, other members' batches | XL | split: 6 runs | E01-11, E01-13, E01-14 |
| [E01-16](E01-16-wasm-runtime-custody-ledger-and-bounds.md) | WASM runtime: custody ledger, operand-stack bound, effects grammar, input binding | XL | split: 4 runs | E01-09, E01-14, E01-15 |
| [E01-16a](E01-16a-momentum-producer-schedule-commitment.md) | go-zenon: the producer schedule in the momentum header, then the Settlement follow-ups | L | spike first, then split: 3 runs | E01-13, E01-14 |
| [E01-17](E01-17-clients-verification-bound-to-request.md) | Clients: every check is bound to the request | L | split: 3 runs | E01-12 to E01-16a |
| [E01-18](E01-18-console-verified-means-checked.md) | Console: "Verified" means checked, and the signed action is the reviewed one | L | split: 3 runs | E01-12, E01-14, E01-17 |
| [E01-19](E01-19-contract-sdk-build-integrity.md) | Rust contract SDK: build integrity and the harness | M | split: 2 runs | E01-16 |
| [E01-20](E01-20-build-release-and-ci-integrity.md) | Build, release and CI integrity | M | split: one run per repository | go-zenon toolchain upgrade |
| [E01-21](E01-21-conformance-vectors-v2.md) | Conformance vectors: `runtimeConfig` header, kind 8, `InputRecord` chain, commitment v2, `L1_BURN` | M | one run | E01-04, E01-05, E01-07, E01-13 to E01-16 |
| [E01-22](E01-22-devnet-and-docs.md) | Devnet: review findings, flows, docs and the closing check | L | split: 4 runs | every other ticket |

## Security review closure

The Phase 1 security review is closed inside this epic. Its disposition register lists every finding with an owner and a status; it is kept with the review, outside the repository history, because the review also covers upstream go-zenon.

| Where a finding goes | Findings |
|---|---|
| Fixed, or checked and closed, by E01-13 to E01-22 | C3, H1 to H14 and 238 of the 267 Medium, Low and Info rows |
| Fixed, with a zeno-docs check pending for E01-20 run 8: the first zeno-docs `check.yml` run (ZR-AUD-X-01) and the zeno-docs commit of the drafted documents (ZR-DEV-02, ZR-DEV-15, ZR-SPEC-08) | 4 |
| Later epic, already specified: the production release process (E05-06, 7 rows, one of them item 8), proof-bound flows and the release queue (E04-03, 3), the withdrawal window (E04-08, 1), `DeployGas` (E03-06, 1) | 12 |
| No action: by design or no defect, reason recorded | 7 |
| Done before the epic | 2 |
| Upstream go-zenon, reported there | 4 of the 267 rows |

The epic is complete when every row of the register has a final status (E01-22's acceptance).

Spikes: **E01-04**'s is done (2026-11-06) — the receive context's frontier momentum is the send's confirming momentum, so no new lookup is needed. Splits: **E01-08** (2), **E01-09** (3), **E01-12** (2).
