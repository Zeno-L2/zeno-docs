# Ticket E05-06: Production release process

**Status:** Draft · **Repos:** zeno-executor, znn-typescript-sdk, zeno-client-ts, zeno-console, zeno-devnet, zeno-contract-sdk-rs
**Size:** M · **Run shape:** one run per repository, plus repository settings the owner applies by hand
**Depends on:** phase 2 complete; the settlement work merged into each repository's release branch
**Blocks:** E05-04 (the mainnet release is cut through this process)

## Goal
Replace phase 2's development releases with a production release process: every release comes from the release branch, after the tests, as a pinned artefact that consumers install by integrity without running a build toolchain, and the repositories stop a tag or a push from replacing what was released.

During phase 2, releases are development releases (v0.1.1 of the executor and the other Zeno repositories), cut from development branches with no release-branch gate. CI on push, SHA-pinned actions, the executor's reproducible build, its go-zenon pin check and its refusal to publish over an existing release already hold; this ticket adds what phase 2 leaves out.

## Scope
1. **Executor release gate.** A `zeno-exec-v*` release runs only for a commit on `main`, resolved by its full ref name (`refs/remotes/origin/main`) so a tag named `origin/main` cannot stand in for it, with a self-test in CI.
2. **SDK releases.** znn-typescript-sdk gains a GitHub release workflow for its settlement line: a gate (the tag's commit is on the release branch and the tag matches `package.json`), the tests, a build and `npm pack` in a read-only job, a build provenance attestation in its own job that runs no repository code, and a final job that alone holds `contents: write` and runs `gh release create --verify-tag`. The release notes give the tarball's integrity and the `gh attestation verify` command with `--signer-workflow` and `--source-ref`.
3. **npm publishing.** The SDK's `publish.yml` publishes only tags on `main`, holds `id-token: write` only on the publish job, installs with `npm ci --ignore-scripts` plus an explicit build, and runs the tests in a job without `id-token`. npm's trusted publisher names `publish.yml`, and the `NPM_TOKEN` secret is deleted.
4. **Release versions.** The SDK's settlement line takes a version npm's `main` line cannot collide with, and the client takes its first release version. The client's peer range on the SDK names the settlement line.
5. **Client releases and install chains.** zeno-client-ts gains a release workflow on the SDK's pattern. The client and the SDK stop building in `prepare`, and zeno-console and zeno-devnet pin both as release tarballs over HTTPS with `integrity`, so an install runs no dependency's build toolchain. Each consumer's CI checks the install with `npm ci --ignore-scripts`. The client also binds a batch for a string tag that is no known tag name, in `expectBatch` and in `checkPage`'s `toBatch` check (zeno-client-ts `src/gateway/verify.ts:197`, `:985`), and its README states the client's trust text as `../../../clients/client-sdk.md` does: the node sources default to the node's header, a `LightClient` gives finality, a value under `unverified` is wholly unverified, and the finality limits by reference to `../../../clients/settlement-sdk.md`.
6. **Repository settings** (owner, by hand, before the first production tag):
   - Zeno-L2/zeno-executor: immutable releases; a tag ruleset restricting create, update and delete of `zeno-exec-v*`.
   - digitalSloth/znn-typescript-sdk: a tag ruleset for `settlement-v*` and `v*` (immutable releases are already on); a branch ruleset that blocks force-push and deletion on the settlement release branch.
   - Zeno-L2/zeno-client-ts: immutable releases; a tag ruleset for `v*`; a branch ruleset on its release branch.
   A tag runs the workflow file at its own commit, so only these settings stop a tag on an older commit from running an older, ungated workflow.
7. **Light client checkpoints.** Each SDK release fills `LIGHT_NETWORKS.<network>.checkpoint` with a recent version-3 momentum hash for every network where `StateRootSpork` is enforced, and the release records it.
8. **Dependency decisions.** The SDK's `@open-rpc/client-js` pins `ws` 8.18.3, whose advisory every consumer's `npm audit` reports; `figlet` carries its own advisory and a runtime `commander` 14. Each is replaced or accepted with its reason.
9. **SDK tests, bounds and docs carried from epic 01.** A test catches a narrowed canonical asset id check in `src/settlement/commitment.ts`. `StakeList.fromJson` bounds the two amounts it parses with `BigInt` (`src/model/embedded/stake.ts:42-43`). `docs/state-root.md` states the five finality limits that `../../../research/state-root.md` §7 states; at 36b1681 it states two of them (`:126`).

## Register rows this ticket closes
ZR-AUD-ER-02 (main-only release and repository settings), ZR-AUD-CT-01 and ZR-TS-51 (the client's install chain and `prepare`), ZR-AUD-CON-01 and ZR-CON-68 (the console's git dependencies), ZR-AUD-X-03 (the SDK's version on npm), and the `ws` and `figlet` parts of ZR-AUD-TS-02.

## Carried from epic 01
Line numbers are at znn-typescript-sdk `feature/settlement` 36b1681 and zeno-contract-sdk-rs `main` af3ca6a.

| Follow-up | Repository | Owner | From |
|---|---|---|---|
| `.github/workflows/docs.yml:18,20,33,53` uses `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4` by tag in a workflow that grants `id-token: write` (`:46`); pin them by commit as the other workflows are | znn-typescript-sdk | The first epic 04 ticket that changes znn-typescript-sdk, else this ticket | The SDK's rebase onto `main`, security review; the residue of ZR-AUD-X-02 |
| cargo-zeno checks a resolved zeno-exec against the pinned checksum only under `build --check` (`crates/cargo-zeno/src/main.rs:116-119`). Under `build` and `test` it runs a binary named by `ZENO_EXEC` unchecked (`crates/cargo-zeno/src/zeno_exec.rs:95`), and with `ZENO_EXEC_SIBLING=1` it builds the sibling zeno-executor checkout and runs the result unchecked (`:149-152`). All three are explicit opt-ins | zeno-contract-sdk-rs | This ticket | The pins step, security review |
| `from_cache` and `check_pinned_sum` hash the cached zeno-exec by path and then execute that path (`crates/cargo-zeno/src/zeno_exec.rs:65`, `:202`), a race open to the same user on `~/.cache` | zeno-contract-sdk-rs | This ticket | The pins step, security review |

## Prior designs
Phase 2 designed and reviewed items 1 to 5, then removed them before they shipped. The designs, critiques and security reviews are in the pipeline folders:
- zeno-executor `.pipeline/develop/e01-20-2a-toolchain-release-ci/` (item 1; commits 200ed65, bfbe379, eeb7b43 on `pipeline/e01-20-2a-toolchain-release-ci`, removed by 11a7f7f).
- znn-typescript-sdk `.pipeline/develop/e01-20-3b-sdk-packaging-ci/` (items 2 and 3; commits 98454c9, 0974e33, f81f96b on `pipeline/e01-20-3b-sdk-packaging-ci`, removed by 5f5d499).
- zeno-client-ts `.pipeline/develop/e01-20-4-client-packaging/` (item 5, not coded).
- znn-typescript-sdk `.pipeline/proposals/fetch-http-client.md` and `figlet-banner.md` (item 8).

## Acceptance
- A `zeno-exec-v*` tag on a commit not on `main` releases nothing, and the CI self-test proves the gate.
- An SDK and a client release each carry a tarball whose integrity and provenance verify with the commands their notes give.
- zeno-console and zeno-devnet install with `npm ci --ignore-scripts` from release tarballs, and their tests pass.
- Each repository's settings in item 6 are on, confirmed read-only with `gh api`.
- Every row listed above has its final status in the register.
