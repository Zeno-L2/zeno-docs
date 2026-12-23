# Phase 2 — Tickets

Implementation tickets for `../SPEC.md` v2.0.0. One epic per stage of `../SPEC.md` §25; numbering follows the intended landing order inside an epic, not a hard gate. Ticket ids are `E0N-NN` (two-digit epic), so they never collide with Phase 1's `E1-NN` / `E2-NN`.

**go-zenon branches.** A change to the L1 state root or `common/trie` is made on `feature/merkle-state-root`. Settlement work is on `feature/settlement`, which is rebased onto `feature/merkle-state-root` after every change there and before the next Settlement ticket starts.

| Epic | Stage (`SPEC.md` §25) | Repos | State |
|---|---|---|---|
| [epic-01-groundwork](epic-01-groundwork/README.md) | 1: Runtime-neutral groundwork against the Phase 1 executor: IMP-01 to IMP-07, R8, R9 | go-zenon, zeno-executor, zeno-client-ts, zeno-console, znn-typescript-sdk, zeno-devnet, zeno-docs | E01-01 to E01-22 built and pushed (2026-12-20); the closing devnet run passed on the pushed commits (2026-12-23). E01-20 run 8 remains: the zeno-docs commit and push, the first zeno-docs `check.yml` run, and the register rows that wait on them |
| epic-02-stf-crate | 2 — `zeno-stf`: core, `runtime-wasm`, worker; gated on the Phase 1 vectors | zeno-stf (new), zeno-executor | Outlined below; E02-01a closed (R12); spike briefs E02-03, E02-04 drafted |
| epic-03-guest-and-prover | 3 — the SP1 guest, witness, prover integration; R2, R3 measured | zeno-stf, zeno-executor | Outlined below; spike brief E03-07 drafted; waits on epic 02 |
| epic-04-settlement-verification | 4 — `SubmitBatch` verifies (R4), S1–S3, `ZK_VALIDITY` activation | go-zenon, zeno-executor | E04-01 to E04-04, E04-07, E04-08 drafted; E04-05, E04-06 outlined |
| epic-05-mainnet | 5 — pre-mainnet parameters, audit, activation spork, fresh genesis | go-zenon, zeno-docs | Outlined |

## Every ticket states

- **Size** — S (≤ 1 day), M (2–3 days), L (4–7 days), XL (> 1 week; must be split before it is run).
- **Run shape** — `one run` (fits one `/develop` run), `split: N runs` (the split is given), or `spike first` (a `/research` or `/investigate` run must answer the named question before `/develop` starts).
- **Depends on** — tickets that must land first.
- **Acceptance** — what verifies it, including conformance vectors where they apply.

## Epics 02–05 — outline

Full tickets are written when the stage before them closes; the outline fixes scope and the known spikes.

### epic-02-stf-crate
| Id | Ticket | Size | Run shape |
|---|---|---|---|
| E02-01 | `zeno-stf/core`: canonical codec (port of `internal/codec`), gated on the serialization vectors | L | one run |
| [E02-01a](epic-02-stf-crate/E02-01a-l2-smt-compaction-spike.md) | State tree compaction spike (R2 item 4) | M | closed 2026-11-17: `smt-v2` on both layers, decided in `R12-l2-smt-compaction.md`; built in E01-13, E01-15 and E01-17 |
| E02-02 | `core`: the `smt-v2` tree (port of `common/trie` and the executor store) and the application of an input's writes from its witnesses alone, gated on `smt-v2-test-vectors.json` including `CV-STATELESS-1` to `-3` | L | one run |
| [E02-03](epic-02-stf-crate/E02-03-stf-worker-boundary-spike.md) | `core`: `Runtime` trait, driver, commitments, `InputRecord` and chain recomputation, public outputs | L | spike closed 2026-11-18 (`R13-stf-worker-boundary.md`); the `core` build remains, one run |
| [E02-04](epic-02-stf-crate/E02-04-runtime-wasm-spike.md) | `runtime-wasm`: wasmi interpreter, gas table, structural limits, host functions, `WASM_DEPLOYER`; the per-contract custody ledger, the relayability fault and the operand-stack bound ported from the Go runtime (E01-16); a measurement of lazy function compilation in the guest against the 64 KiB module target (§C.8) | XL → split: validation+instrumentation / execution+effects / conformance | spike first — wasmi 2.x configuration and gas-metering injection parity with wazero — drafted; spike desk half recorded 2026-11-18 (`R14-wasmi-runtime-configuration.md`), decided; semantics parity measured 2026-12-02 |
| E02-05 | `worker`: the STF worker binary behind the domain worker (`EXECUTOR.md` §2, §3); state database and code store; `read` / `prove`; held roots; simulate mode; heartbeat frames | L | one run |
| E02-06 | The domain worker drives the STF worker (`EXECUTOR.md` §2); Go STF retired behind a build flag until the vectors match; the liveness model of `EXECUTOR.md` §8 (built in E01-15) extended to the STF worker: its `InputEnd` becomes the domain worker's progress frame, its handling time does not count against liveness, and its boot and commit report progress as the Go worker's do; `stfWorkerBinary`, `livenessDeadline` and `stableAfter` become configuration (`EXECUTOR.md` §11); following another member's batch re-executes it from a held root under its submitter, where E01-15 re-cuts. From epic 01: the `zeno-exec serve` handler writes its answer with no write deadline (zeno-executor `cmd/zeno-exec/main.go:223` sets only `ReadHeaderTimeout`; `plugins/wasm/zenoexec/serve.go:258-269`), and zeno-executor `docs/gateway.md:38` states the witness count and form 1 value bounds without the custody terms the codec adds (`internal/codec/bundle.go:172-204`) | L | one run |
| E02-07 | Conformance: execution vectors pass byte-for-byte in Rust; `runtimeConfig` header; drift test; a fuzz target shows that no input Settlement admits makes `apply_batch` halt or panic under an honest witness: every admitted input ends in a receipt, and only a malformed witness ends without a batch. From epic 01, when the suites are next re-cut: an execution vector covers a kind-8 call whose bytes do not match `total_size` or `payload_hash` (zeno-executor `plugins/wasm/call.go:77,137`) | M | one run |

### epic-03-guest-and-prover
| Id | Ticket | Size | Run shape |
|---|---|---|---|
| E03-01 | `guest`: SP1 entry point, witness-backed state, chain recomputation, public-outputs commit (`sha256`, masked); a chunked input whose bytes do not fold to its `chunks_hash` halts the batch | L | spike first — SP1 toolchain pin, `patch-sha3` precompile, zkVM adapter boundary |
| E03-02 | Witness generation in the worker (`apply_batch` returns the witness the guest consumes) | M | one run |
| E03-03 | Prover integration: local CPU proving, Groth16 wrap (PLONK backup selectable), proof artefacts into `proofData` | L | spike first — artefact download and the Docker-free native-gnark path |
| E03-04 | R2 measurement — done 2026-11-08 in `zeno-proving-bench` (wasmi-in-SP1 over the vectors; 4/16 and 8/32 tiers). Remaining, as one bundled run on the next reference machine (list in `research/proving/R2-wasm-proving-cost.md`, "Next measurement run"): the real `zeno-stf` guest, the deploy pipeline and lazy compilation, the 128 KiB module target, a batch above 11 M sp1_gas, the PLONK backup on 64 GB | M | research run (follow-up only) |
| E03-05 | R3 measurement — done 2026-11-08: SHA3-256 stays | S | closed |
| E03-06 | `metering_version = 2` final values: re-measure every row of SPEC §C.4's starting table with the `zeno-stf` guest under the decided rule (≤ 6 sp1_gas per gas, never below v1); isolate `InstantiateGas`, `ResultBlobGas` and the effect charges; measure `WitnessKeyGas` and `WitnessLevelGas`, and set `storage_read`'s per-32-byte price to cover hashing the value in the guest (R12, findings for E03-06); `wasm-gas-table-v2.json` and the `ZK_VALIDITY` execution vectors; `DeployGas` and `CodeGas` values that let a 64 KiB module deploy and be called within the default `max_input_gas` (§C.8); confirm `max_input_gas` 2 × 10⁶ and `T` 180 / `T₂` 540 on `R2`; E01-16's `__zenon_enter` and `__zenon_exit` run about 12 more unmetered instructions per call, so `BenchmarkControlTransferLoopAtBudget` (the `call` shape) is re-run for worst-case ns per gas | M | one run after E03-01 |
| [E03-07](epic-03-guest-and-prover/E03-07-proof-aggregation-spike.md) | Proof aggregation spike: SP1 aggregation of k compressed batch proofs into one Groth16; Settlement accepting a contiguous batch range; wrap cost per batch vs k | M | spike first — drafted |
| E03-08 | Prover defaults and operator runbook: `ELEMENT_THRESHOLD`, single worker pools, swap guidance for 16 GB, parallel provers for consecutive batches (`EXECUTOR.md` §6, §7) | S | one run after E03-03 |

### epic-04-settlement-verification
| Id | Ticket | Size | Run shape |
|---|---|---|---|
| [E04-01](epic-04-settlement-verification/E04-01-groth16-validity-verifier.md) | Built-in `VALIDITY` verifier: gnark Groth16 over the SP1 wrapping key (PLONK as a second `verifierId`); `verifierId`, `vk_root`, ceremony transcript hash, `MaxProofSize`, `VerifierPlasma`; real-proof fixture | L | one run (R4 done) — drafted |
| [E04-02](epic-04-settlement-verification/E04-02-verifier-registry-activation.md) | Registry activation: `RegisterVerifyingKey` (program `vkey_hash`), `profileConfig` `ZK_VALIDITY` arm, repoint path (D.5) | M | one run — drafted |
| [E04-03](epic-04-settlement-verification/E04-03-submitbatch-finality-and-verification.md) | `SubmitBatch` under `ZK_VALIDITY`: rebuild public outputs, `Verify`; acceptance is finality (S1) — relay is release, `ReleaseWithdrawals`, the release queue and `pendingWithdrawalReserve` removed, batch entry without state or `finalizeAtHeight`, batch cap checked against `assetFlowSummary` (SPEC §11.4, §12.2, §13, §21.9) | L | split: 2 runs (finality and relay-is-release / verification); the first has no proof dependency — drafted |
| [E04-04](epic-04-settlement-verification/E04-04-permissionless-fallback.md) | Permissionless fallback after `T₂` (S3); fee burn for non-member submitters; `ZK_VALIDITY` domains only | S | one run — drafted |
| E04-05 | Executor: the prove-then-submit pipeline, entitlement-aware proving start, the fallback policy, relay after acceptance (`EXECUTOR.md` §5, §9); the `provers`, `maxBatchGas`, `maxBatchModules`, `fallbackStagger` and `relayOwnBatches` settings of `EXECUTOR.md` §11; the executor set proven complete before proving starts (E04-09); following other members' batches is E01-15 | M | one run |
| E04-06 | Testnet activation of `ZK_VALIDITY` (spork), devnet flows, runbook; a recovery drill: with every executor stopped, an operator on a clean host with an archive node and the published artefacts replays a domain from layer one, proves, submits after `T₂` and relays a withdrawal, with time and cost recorded per stage. From epic 01: zeno-devnet `README.md:45` says `status`'s conservation check covers counters only, not Settlement's balance; `src/devnet.ts:380-382` and `:429-449` also check Settlement's balance of each token against what it owes, so the README sentence follows the code | M | one run |
| [E04-08](epic-04-settlement-verification/E04-08-withdrawal-window.md) | Withdrawal window and `MaxWindowWithdrawal` (§21.9), from the security review (ZR-SET-H02); the administration rules moved to E01-14 | M | one run — drafted |
| [E04-07](epic-04-settlement-verification/E04-07-groth16-ceremony-tooling-spike.md) | Groth16 phase-2 ceremony tooling: phase-1 source, circuit extraction, per-contribution cost on 16 GB, key hand-off into the SP1 wrap step; rehearsal with three contributors | M | spike first — drafted |
| E04-09 | The executor set is provable as complete: Settlement keeps a member count and one index key per member, so proofs at one height show the whole set. From E01-15 item 16a, whose executor proves only the members it already knows; a hidden member skews the turn, which costs a wasted proof once proofs exist | S | one run; lands before E04-05 |

### epic-05-mainnet
| Id | Ticket | Size | Run shape |
|---|---|---|---|
| E05-01 | Pre-mainnet parameters (SPEC §19.3): fee prices and bounds, `MaxBatchWithdrawal`, `MaxWindowWithdrawal`, `WithdrawalWindow`, `max_input_gas` per domain, `T`, `T₂`, `DomainActivationGrace`, `MaxRuntimeValueCeiling`, `VerifierPlasma`, `MinRuntimeUpgradeDelay`, `MaxPauseDuration`, `PauseCooldown`, `ChallengeValidityWindow`; the runtime-upgrade delay, `WithdrawalWindow` and `MaxWindowWithdrawal` are set together, since the window cap bounds what exits inside the delay (SPEC §6) | M | one run after epic 03 numbers |
| E05-02 | Administrator migration to a contract or multisig (carried item). The spike covers: what happens to challenges pending at the cutover; which pillar list a vote counts against and for how long; threshold signing over a Zenon Ed25519 address as the interim option (from tminusz's external research paper "Decentralized Network Administration", version 0.3, 2026-11-29) | M | spike first — governance design |
| E05-03 | Audit scope and fixes. The scope names the relation's soundness (no accepted proof for a statement outside the STF) beside matching outputs, and the wrapper circuit the ceremony fixes (E05-05) | XL | external |
| E05-04 | Mainnet genesis, activation spork, go-zenon release. Two gates from E01-16a: `StateRootSpork` gets a real id only after the next-tick election is measured cold on mainnet state against the slot-0 producer's 3-second broadcast cutoff, and the Settlement spork is enforced no earlier than `EmbeddedRefundSpork` | M | one run |
| [E05-05](epic-05-mainnet/E05-05-pillar-groth16-setup-ceremony.md) | Pillar Groth16 setup ceremony: public call, sequential contributions, transcript, verifying key and transcript hash shipped in the mainnet release; blocks E05-04 | L | coordinated operation, not a develop run — drafted |
| [E05-06](epic-05-mainnet/E05-06-production-release-process.md) | Production release process: main-only release gates, SDK and client release workflows with provenance, npm publishing scope, release versions, release-tarball installs with integrity and no `prepare`, repository tag and branch rulesets and immutable releases, light client checkpoints per release; the work phase 2 deferred from E01-20 | M | one run per repository plus owner settings — drafted |
