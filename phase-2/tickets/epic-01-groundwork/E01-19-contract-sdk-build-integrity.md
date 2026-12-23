# Ticket E01-19 — Rust contract SDK: build integrity and the harness

**Status:** Draft · **Repos:** zeno-contract-sdk-rs
**Size:** M · **Run shape:** split: 2 runs (cargo-zeno and the harness / macros, runtime and docs)
**Depends on:** E01-16 (the harness runs the real runtime)
**Spec:** `../../SPEC.md` Part C §C.2, §C.9; `../../../clients/`; `../../../phase-1/security-reivew/` (the review record; kept out of the repository history)

Closes the security review's findings on `zeno-contract-sdk-rs`.

## Scope

### Run 1 — `cargo zeno` and the harness
1. **One build describes one module** (ZR-RS-100). The interface file is produced from the same target and configuration as the module. A `#[cfg(test)]` method or a target-dependent type cannot appear in the interface or change a layout unseen by `--check`.
2. **`--check` keeps its baseline** (ZR-RS-101). The scratch copy never writes through a symlink into the tree under comparison.
3. **No stale artifact is deployed as fresh** (ZR-RS-102). The harness reads only artifacts the current build declared and rebuilt.
4. **The release profile is the one checked** (ZR-RS-40). A profile override from any cargo configuration layer is rejected or overridden, and `--check` proves it.
5. **Harness limits** (ZR-RS-44). Withdrawal caps and the gas budget are settable and documented, and default to the domain's values. `deploy()` honours the artifact's metadata. The harness runs with the custody ledger of E01-16. The SDK's AGENTS.md and `docs/api.md` stop calling `ctx.withdraw` unbounded: a withdrawal or burn above the contract's custody balance faults; the harness pin moves to a zeno-exec built with the ledger and E01-16's operand-stack instrumenter, and the five `*.hashes.json` artifacts the vault suite pins are re-cut, since every `CodeHash` moves with that instrumenter.

### Run 2
6. The remaining rows below.

## Remaining findings (26)
Each row is checked against the code as it stands on the stack. A finding that still holds is fixed, with a test that fails without the fix. A finding that no longer holds, or is accepted, is closed with its reason. Either way the run writes the row's final status to the review's disposition register. Rows marked `removed` are expected to be gone already: confirm and record. Full entries and reproductions are in the review record, by ID.

| ID | Severity | Finding |
|---|---|---|
| ZR-RS-01 | Low | The SDK imports two of the three host functions while its docs claim three; the executor accepts a subset. |
| ZR-RS-02 | Low | Listed in the review record under this ID. |
| ZR-RS-03 | Low | `hashes.json` lacks the executor revision it was generated against. |
| ZR-RS-10 | Low | The encoded `ContractEffects` blob can exceed the SDK's 12 KiB output buffer after every per-effect cap passed, aborting −4 at `finish`; `docs/api.md` justifies the arena size with a "16 KiB value cap" that does not bound effects. |
| ZR-RS-20 | Low | The interface type `bytes32` names both `[u8; 32]` and the canonical `AssetId`; TS encodes any 32 bytes while Rust aborts on a non-canonical asset, and no client can tell which `bytes32` is an asset. |
| ZR-RS-21 | Low | The interface file's `code_hash` is the pre-instrumentation hash (leaf `0x0002`) while `ctx.code_hash()` and the receipt carry the post-instrumentation `CodeHash` (leaf `0x0001`); the docs use one name for both. |
| ZR-RS-22 | Low | The 30-byte unhashed-key threshold is a bare literal in the macro, the runtime and the TS parser with no shared constant or cross-test. |
| ZR-RS-23 | Low | `storage::load` has no host-side test and no session test reads after `remove`. |
| ZR-RS-25 | Low | Missing negatives: JSON string escaping in the interface writer, three `check` paths, codec extremes. |
| ZR-RS-41 | Low | No rustc version check or record; `hashes.json` names no toolchain, so a toolchain override passes `--check` and a mismatch cannot be attributed. |
| ZR-RS-42 | Low | A failed or skipped download falls through to `go build` of `<workspace>/../zeno-executor` and runs the result before any revision check. |
| ZR-RS-43 | Low | `--check` tolerates a modified-tree executor and trusts a self-reported revision for `ZENO_EXEC` and sibling binaries. |
| ZR-RS-45 | Low | Artifacts are copied into `artifacts/` per artifact inside the build loop; a later failure leaves the directory inconsistent. |
| ZR-RS-60 | Low | `claim_partial` with no deposit or a zero claim writes a present zero leaf under the all-zero asset and emits `Deposited(0)`, against the vault's own invariant. |
| ZR-RS-62 | Low | Z0119 "fails to compile" holds only in const contexts; a runtime `Map::new()` compiles and aborts −8. |
| ZR-RS-63 | Low | "One export" is wrong: every module exports `memory` and `run`, as §27.1 requires. |
| ZR-RS-64 | Low | The reference vault's interface file has no source-level golden pin. |
| ZR-RS-65 | Low | Second-claim replacement, −4/−8/−9, the 32nd and 33rd withdrawal and cross-limb `InsufficientBalance` have no executor oracle. |
| ZR-RS-66 | Low | Artifact `name` is documented as required but defaults to the package name, which the repo relies on. |
| ZR-RS-04 | Info | Listed in the review record under this ID. |
| ZR-RS-11 | Info | Storage entry names are lower-cased identifiers with no duplicate check. |
| ZR-RS-24 | Info | `Interface::check` is weaker than the TS parser; the macro enforces the rest. |
| ZR-RS-46 | Info | The scaffold pins the SDK by a mutable git tag until the lockfile exists. |
| ZR-RS-47 | Info | Hand-formatted `hashes.json`; `ZENO_FRESH=1` bypasses the stale-artifact guard. |
| ZR-RS-67 | Info | Bundled doc drift: README vault section, `description` members, static SDK code list, `.gitignore`, "no alloc". |
| ZR-RS-68 | Info | "Production-quality custody" claims depend on ZR-SPEC-50's disposition. |

## Acceptance
- A test for each of items 1 to 5 fails without it; the review's codec differential and fuzz targets run in CI.
- All committed contract artifacts still reproduce byte for byte, and their hashes are re-recorded for the instrumentation change of E01-16.
- Every row of the table has a final status in the disposition register. ZR-RS-20 (the `assetId` type) and the codec differential's TypeScript half are E01-21 item 2q, and take their final status when E01-21 lands. ZR-RS-43's checksum check turns active when E01-20 item 6 fills the pin's `[sha256]` table after the user's push.
