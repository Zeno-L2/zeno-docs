# Ticket E01-12 — Clients: `zeno-client-ts`, `zeno-console`, Settlement TS SDK on the v2 surface

**Status:** Closed at the pause with what is built; (a4b) is in E01-17 and (b3) in E01-18 · **Repos:** zeno-client-ts, zeno-console, znn-typescript-sdk (feature/settlement)
**Size:** L · **Run shape:** split: 8 runs — (a1) SDK wire surface, (a2) SDK codecs and keys, (a3) client codecs, (a4) client gateway, (a5) client deployer; console (b1) deploy on chunked input, (b2) admin forms, (b3) gateway views
**Depends on:** E01-03, E01-05, E01-09
**Spec:** `../../SPEC.md` §5.3, §8, §13, §21, Part C §C.8

## Scope
1. Settlement TS SDK: new method ABIs (`ChunkedInput*`, `RegisterVerifyingKey`, producer `RegisterExecutor`), `RegisterDomain` without `stfSpecHash` and with `runtimeConfig`/`genesisStateRoot`, `DomainRecord` fields, commitment v2 decode; `SettlementInputCursor` without `recordsSweptThrough` / `sweptInputCount` and the single per-input record, plus `inputChainHead` per domain (E01-04).
2. `zeno-client-ts`: chunked-input flow replacing the deploy flow; `WASM_DEPLOYER` payload builders for deploy, upgrade and ownership transfer; kind 8 in input listings; `decodeReceipt` checks `receiptVersion` (R8 side finding); input and event proofs are built through the receipt — receipt under `receiptRoot`, event under the receipt's `eventRoot` — since commitment v2 has no `inputRoot` or batch `eventRoot` (`SPEC.md` §11.3, §13).
3. `zeno-console`: deploy service on the new flow (polling the chunked-input record); admin forms for `runtimeConfig` and `genesisStateRoot`; the `setAssetConfig` admin action (`src/core/admin-actions.ts`) is offered only for embedded-owned assets (ZNN, QSR, `BridgeContract`-owned), since Settlement rejects it for user-issued tokens; `L1_BURN` in outbox views; batch detail shows `feeTotal`; the gateway's `zeno_getBatch` no longer returns `inputRoot` or `eventRoot` (E01-09 (c2)), so `zeno-client-ts` `src/gateway/types.ts` (`Batch`) and `src/gateway/verify.ts` `checkBatch`, and `zeno-console` `src/pages/BatchDetail.vue` and `OutboxDetail.test.ts`, drop them and use the receipt-routed proofs.

## State at the pause
Built and at SHIP on their branches: SDK (a1), (a2); client (a3), (a5) and (a4a), the receipt verifier's first stage; console (b1), (b2). Not started: client (a4b), which re-records the gateway fixture and waits on executor E01-09 (c2), and console (b3), gateway views.

This ticket ends with what is built. The two unbuilt runs move, because the tickets between here and the clients change what they talk to: (a4b) is part of E01-17 and (b3) part of E01-18, where each is built once, on these branches, against the final surface.

## Acceptance
- Devnet end-to-end: deploy, call, upgrade, transfer ownership, withdraw, from the console.
