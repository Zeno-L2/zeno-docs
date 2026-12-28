# Proving

Phase 2 validity-proof research. `../../phase-2/SPEC.md` §5 defines each item: the question, the method and the data to collect. One file per item holds its findings and ends in measured data or a decision record.

| Item | Question | File | Status |
|---|---|---|---|
| R1 | Which zkVM? | `R1-zkvm-selection.md` | Decided: SP1 primary, RISC Zero fallback, S3 on local CPU proving. Amended 2026-11-07: Groth16 wrap primary, PLONK backup |
| R2 | What does proving WASM cost? | `R2-wasm-proving-cost.md` | Measured 2026-11-08: ≈ 5 cycles/gas typical, 20 adversarial; core proofs bounded at ≈ 15 GiB with SP1 settings; ≈ 24 min per 64-input batch on 8 vCPU / 32 GB. Decided 2026-11-11: tier 8 vCPU / 32 GB, `max_input_gas` 2 × 10⁶, `T` 180 / `T₂` 540, proving-weighted `metering_version = 2`. Open as a spike: aggregation |
| R3 | Keep SHA3-256 for the SMT? | `R3-smt-hash.md` | Decided 2026-11-08: SHA3-256 stays (575 cycles/node with SP1's precompile); tree shape decided in R12 |
| R4 | Can an embedded contract verify the SNARK? | `R4-onchain-snark-verify.md` | Closed 2026-11-08: real SP1 Groth16 proof verifies under upstream gnark v0.14.0 and v0.16.4 in 1.26 ms; proof 164 B compressed, key 492 B. PLONK backup proof check pending a 64 GB tier |
| R5 | Who pays for proving? | `R5-proving-economics.md` | Decided 2026-11-08: operators carry it (rewards + 70 % fee share); per-domain proving budget is the backup; no call or withdrawal fee |
| R6 | How does Ethereum learn Zenon finality? | `R6-zenon-finality-on-ethereum.md` | Not started |
| R7 | Can the guest verify Ethereum? | `R7-guest-verifies-ethereum.md` | Not started |
| R8 | Can the verifying key replace `stfSpecHash` and the version checks? | `R8-verifying-key-versioning.md` | Decided 2026-11-06: three version fields stay (`protocol`, `outbox`, `damode`); `stfSpecHash` derived by Settlement |
| R9 | Can the input hash chain replace per-input assignment records? | `R9-input-chain-records.md` | Decided 2026-11-06: one 109 B record per input; fee bound through `InputRecord` (F-A); sweep removed |
| R12 | Compact the state tree? | `R12-l2-smt-compaction.md` | Decided 2026-11-17: one branch-only tree, `smt-v2`, for the L2 tree and the L1 state root, 12–26 SHA3 calls per witnessed read against 257; witness gas charged per proof level |
| R13 | How do the Go shell and the Rust STF meet? | `R13-stf-worker-boundary.md` | Decided 2026-11-18: Go domain worker with the Rust STF worker as its child; the existing frame format with canonical bytes inside, a session per batch; one `no_std` core for worker and guest; L1 reads by callback. `InputRecord` gains `global_input_index` and `momentum_input_ordinal`, which the proof did not bind |
| R14 | Does wasmi admit and run what the Go runtime admits? | `R14-wasmi-runtime-configuration.md` | Desk half decided 2026-11-18, its pin moved 2026-12-26: pin wasmi 2.0.6; port Zeno's structural validator and use wasmi's for types; four deploy rules close the modules Go deploys and wasmi rejects; engine stack limits set above the injected bounds. Semantics parity measured 2026-12-02 and, on 2.0.6, 2026-12-28: no difference an instrumented module can reach. Instrumenter ported 2026-12-26: byte for byte the Go output on every module compared. Three more differences found the same day: one closed in the port, two need a deploy rule in Go. The SP1 measurements are open |

R6 and R7 serve an Ethereum bridge and are not on the mainnet path; they are tracked here because they share the zkVM.
