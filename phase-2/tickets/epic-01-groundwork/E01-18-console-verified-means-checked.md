# Ticket E01-18 — Console: "Verified" means checked, and the signed action is the reviewed one

**Status:** Draft · **Repos:** zeno-console
**Size:** L · **Run shape:** split: 3 runs (verification display / signing / the rest)
**Depends on:** E01-12, E01-14, E01-17
**Spec:** `../../../phase-1/security-reivew/` (the review record; kept out of the repository history)

Closes the security review's findings on the console (H11 to H14, the console half of H5, and the rows below). It also builds E01-12's unbuilt console run, (b3), and moves the admin forms onto the surface E01-14 changed.

## Scope

### Run 1 — verification display (H5, H11, H12: ZR-CON-20, ZR-CON-21, ZR-H6-01, 02, 06; ZR-CON-22, 23, 60, 61, 62)
0. **E01-12 (b3).** The gateway views on the v2 surface: `L1_BURN` in outbox views, `feeTotal` on the batch page, proofs routed through the receipt, no `inputRoot` or batch `eventRoot`. The console's pinned copy of the gateway fixture is replaced by the one E01-17 run 2 records.
0a. **The client's run 2 surface.** zeno-console copies zeno-client-ts's re-recorded `gateway-go.json` byte for byte, with a pinned digest equal to the client's `GATEWAY_FIXTURE_SHA256`, and moves from `batches` to `settlement` with `nodeSettlementSource` and `nodeSendSource`.
1. A "Verified" badge is shown only for a value whose local check completed. `verificationState` reads the check result, never a flag the gateway sent, and there is a distinct "Gateway" state for data that has no proof.
2. Lists, heads, withdrawal rows and the batch page's input list each carry the state of their own data. `proofs: 0` is never silent.
2a. **Gateway answers from a different height.** The console handles zeno-client-ts's retryable `StaleAnswerError` (check `height lag`) before `GatewayVerificationError`: it retries or shows the answer as not yet checked, never as failed verification. Where the console shows a kind-8 payload, it passes each record's receipt status to `decodeBundle`, so `chunkData` is checked against `payload_hash` as well as `chunks_hash`.
3. The outbox page decodes the proven message bytes itself and recomputes the outbox id.
4. Tests assert the fixed behaviour. A positive "root matches Settlement" test uses a Settlement entry recorded independently of the gateway's answer.
5. README, `console.md` and the badge tooltip say what each state means.

### Run 2 — signing (H13, H14: ZR-CON-100, ZR-H6-05, 07, ZR-AUD-CON-03; ZR-CON-01, ZR-CON-12, ZR-H6-04, 08, 09; ZR-AUD-CON-02, 04)
6. The signed action is the plan the user reviewed. The deploy plan `{mode, domainId, upgradeContractId, codeHash, metadataHash, steps}` is captured at review, its target is shown on every step, a resumed journal is validated against it, and any change resets the flow.
7. A relay is built only from a message whose recomputed outbox id is the one the user chose.
8. The administrator check compares the wallet's account with Settlement's administrator before the wallet publishes. Every send checks the signer the wallet reports and fails when another account signed.
9. A deposit entered earlier is not attached to a later `CallL2` once the deposit form is hidden.
10. An admin form shows "Ready to execute" only when every field the call carries matches the pending challenge.
10a. **The changed surface.** The admin forms and status views follow E01-14: the escape hatch and `minExecutors` are gone, a pause shows its expiry and cooldown, a challenge shows its validity window, and a `PAUSED` domain shows that value-less calls are still admitted. The periphery form bounds `T` by the target network's `FallbackDelayMax` (`FeeEpochMomentums / 4`: 2160 on mainnet, 15 on the devnet build), never a hard-coded `MomentumsPerEpoch / 4`. A new domain needs no `SetApprovedDAModes` step before its first batch.
10b. **Deploy follow-ups.** The "Unfinished deploys" card shows the upgrade policy and owner a resume needs and links upgrade journals; a finalize refused at the receive ends the step with its reason; `waitForChunks` stops at the record's expiry; a retry after a lowered `maxInputGas` does not resend the stored `plasmaLimit`. The two unanchored `toThrow()` assertions are anchored, and a non-canonical asset id gets the console's own message.

### Run 3
10c. **`zeno-exec` session token.** `zeno-exec serve` prints a per-session token at start-up and refuses any request without `Authorization: Bearer <token>`, `GET /v1/version` included. zeno-console's local runner takes the token from the operator and sends it on every request; a missing or wrong token shows as "zeno-exec refused the session token", not as a connection failure.
10d. **Follow-ups from runs 1 and 2.** The Manage tab's owner gate (`src/core/composables/useContractManage.ts`) reads a contract view only when its root was checked. After a send, the console reads the block back from its node by the hash the wallet returned and compares its address, so an honest wallet that misreports its signer is caught; the doc says a hostile wallet extension cannot be caught this way. A wallet that never replies times out, so the send queue moves on. The Withdrawals relay rereads the pause state at the click, as the admin forms reread their record, so a pause set while the page is open blocks the relay.
11. The remaining rows below.

### Run 4 — live devnet acceptance (after E01-22 run 1)
11a. **`nom-ui` is now `nom-ui-vue` on npm** (user, 2026-12-14). zeno-console depends on `nom-ui` through a GitHub commit (`package.json:19`, `github:digitalSloth/nom-ui#64a90f3…`, resolved in `package-lock.json:5326-5329`). The package is renamed `nom-ui-vue` and published to npm, so the console takes it from the npm registry at its published version, and every import of `nom-ui` (`src/App.vue`, `src/main.ts`, `src/core/composables/useDeploy.ts`, the `nom-ui/style.css` import named in `src/zeno-theme.css:1`, and any other) names `nom-ui-vue`. The lock changes with it. The run may not install packages, so the user regenerates the lock. This lands before item 12, since the console must build for the live run, and before E01-22 builds the console for the devnet.
12. **Live devnet run.** Once E01-22 run 1 puts zeno-devnet on the E01 stack, the console devnet harness built in run 3 runs end to end: deploy, call, upgrade, transfer ownership, withdraw and relay, against a gateway the test controls that lies on each answer in turn. This closes the acceptance's devnet line. The same run checks in a real browser that the console's runner token flow works against `zeno-exec serve` (no token, a wrong token, the right one, and serve stopped) and that the CSP reports an inline script. Before the live run, the harness reads the domain's `withdrawalDelay` and sizes H7's wait from it, makes H6's gateway-word assertions depend on the lie, and adds a lie row or a stated reason for each method H8 reports. The Call tab, read at the Finalized tag just after an upgrade, encodes a call with the interface of the code the latest tag holds, or refuses until both tags agree.

## Remaining findings (17)
Each row is checked against the code as it stands on the stack. A finding that still holds is fixed, with a test that fails without the fix. A finding that no longer holds, or is accepted, is closed with its reason. Either way the run writes the row's final status to the review's disposition register. Rows marked `removed` are expected to be gone already: confirm and record. Full entries and reproductions are in the review record, by ID.

| ID | Severity | Finding |
|---|---|---|
| ZR-CON-02 | Low | Listed in the review record under this ID. |
| ZR-CON-03 | Low | No CSP; local runner URL. |
| ZR-CON-10 | Low | `resume` treats a deploy record not yet visible on the node as never started and republishes every step, each refused on chain at a plasma cost; steps show "Published" on the wallet's publish alone. |
| ZR-CON-24 | Low | Interface binding trusts the gateway's `sourceCodeHash` without reading `check`; a saved interface is preferred for ever and is stale after an upgrade. |
| ZR-CON-25 | Low | Persisted settings and node URL are adopted at boot without shape validation. |
| ZR-CON-64 | Low | Admin tests name a post-publish detection a "refusal"; no pre-send gate test; the wallet reply shape is unpinned. |
| ZR-CON-66 | Low | A wallet reply without `hash` marks a step published with an empty hash; resume skips it and the L1 record expires. |
| ZR-CON-67 | Low | `MaxCallPayload` is bounded only on the raw-hex path; `simulate` posts unbounded. |
| ZR-CON-101 | Low | The outbox page's request-id guard covers the proof assignment but not the state assignment after the next `await`, so an older request can overwrite a newer page's state. |
| ZR-H6-11 | Low | A contract's saved interface is used without re-checking its `code_hash` against the contract's current code, and saved interfaces override the built-in reference interfaces for every contract with that code hash, which itself comes from an unproven gateway read. |
| ZR-H6-12 | Low | A wallet on another chain or node than the console is shown as an alert; no send is blocked. |
| ZR-AUD-CON-05 | Info | Gateway-supplied amount strings go to `BigInt()` during render, so a malformed amount throws inside the component's render instead of showing an error. |
| ZR-AUD-CON-06 | Info | The bundle ships the SDK's PoW initialiser, which holds the only `new Function` and, on its browser path, injects an inline module script importing `${powBasePath}pow.js`; the console never calls it. |
| ZR-CON-11 | Info | `pause()` reports success whenever the stored state matches the request, even if it already did. |
| ZR-CON-26 | Info | Tracker re-check cache keyed on receipt JSON; "read at latest" shows the gateway's `batchId`. |
| ZR-CON-69 | Info | `test/*.ts` not type-checked; no `engines`; `checkResult` skips four fields; 12 of 33 recorded calls unused. |
| ZR-H6-13 | Info | Fixture integrity holds; two gaps in what is pinned. |

## Acceptance
- The review's console reproductions are added to the suite, inverted.
- A test for each of items 1 to 10 fails without it.
- Devnet end to end from the console: deploy, call, upgrade, transfer ownership, withdraw and relay, against a gateway the test controls that lies on each answer in turn.
- H11 to H14 and every row of the table have a final status in the disposition register.
