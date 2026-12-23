# R8 — Can the verifying key replace `stfSpecHash` and Settlement's version checks?

**Status:** Findings collected 2026-11-05; decided 2026-11-06 as proposed
**Spec:** `../../phase-2/SPEC.md` §18 (versioning), §13 (`SubmitBatch`), §6 (`stfSpecHash` fold), §5.5 and Part D §D.4–§D.5 (program key per domain, wrapping key per verifier)
**Answers:** whether the eight non-`protocol_version` version fields stay Settlement-enforced; what `stfSpecHash` still pins once a program key exists; what a runtime upgrade is under proofs
**Depends on:** R4 (decided: registry entry = 32-byte program `vkey_hash`; wrapping key per `verifierId`)

## Problem restatement

Phase 1 commitments carry nine `u16` version fields and Settlement rejects any batch whose eight non-`protocol_version` fields differ from the values fixed for the recognised `protocol_version`. The domain's `stfSpecHash` separately pins the STF implementation and folds every semantics-defining domain field. Under `ZK_VALIDITY` the proof verifies against a program key that commits to the exact guest binary — and so to every codec, state-diff, result, receipt, outbox and metering format that binary implements. If that key already gives each consumer of the version rejection the same guarantee, Settlement can stop rejecting on the eight fields (they may stay in encodings for off-chain clients), and `stfSpecHash` may reduce to the fields Settlement itself reads.

## Method

1. Locate every check, store and read of the nine fields in Settlement; every producer and consumer in the executor; every read in the clients.
2. For each field: who writes, who reads, what Settlement's rejection protects against, whether the program key gives the same protection, what is lost if rejection stops.
3. Separate `stfSpecHash` into what the program key covers and what Settlement reads itself (`runtimeConfig`, `genesisStateRoot`, profiles), and decide whether it survives as a fold.
4. Describe the runtime-upgrade path as a key repoint and list what Settlement checks there.

## Findings

Survey date 2026-11-05 against go-zenon `feature/settlement` @ 938fca3, zeno-executor `main`, zeno-client-ts `main`, zeno-console `main`. `znn-typescript-sdk` (Settlement TS SDK) was not surveyed. Tags: verified (file:line), inferred.

### 1. Where Settlement enforces the nine fields
One loop in `decodeBatchCommitment` checks all nine against constants (`vm/embedded/implementation/settlement.go:1404-1408`; constants `vm/constants/settlement.go:26-36`); any mismatch is `ErrForbiddenParam` at send validation (`:1631`). `protocol_version` is not distinguished from the other eight. Only `protocol_version` is stored (`:1418`; `definition/settlement.go:593`) and exposed over RPC. `acceptBatch` (`:1528-1606`) consults no version (verified).

### 2. `stfSpecHash` has no on-chain consumer
Settlement reads it only in the `RegisterDomain` fold: store (`:257`), `specChanged` compare (`:304`), the time-challenge `paramsHash` (`:322-329`), apply (`:339`). It is never read at `SubmitBatch`, `RelayMessage` or the escape hatch. Nothing derives or validates the value: Settlement stores the 32 bytes the administrator sends. The executor takes it from `executor.json` (`internal/supervisor/config.go:66`) and uses it to tag and gate local snapshots (`recovery/boot.go:298-330`, `state/snapshot.go:104-120`); the gateway reads the on-chain value to tag its own snapshots and report `zeno_chainInfo` (`gateway/cache.go:216-227`, `gateway/api.go:173`). No component compares its binary to it; devnet uses `0x…01` (verified).

### 3. Which fields exist outside the commitment
Only `protocol_version`, `runtime_profile_version` (input frame), `executionresult_version` and `receipt_version` are also carried inside another structure. `metering_version`, `serialization_version`, `statediff_version`, `outbox_version` and `damode_version` exist only as commitment fields and compile-time constants (`zeno-executor/internal/codec/constants.go:6-16`). The executor's own decoder enforces all nine, but only ever on bytes its own codec produced (verified).

### 4. Clients
`zeno-client-ts` rejects `executionResultVersion ≠ 1` (`decode.ts:182-185`) but reads `receiptVersion` unchecked (`decode.ts:44-61`); its gateway `checkBatch` compares seven roots and no version field (`gateway/verify.ts:164-176`). `zeno-console` displays `protocolVersion` and takes `stfSpecHash` as an admin form input. Neither decodes a commitment (verified).

### 5. Per-field result

| Field | Settlement rejection protects against | Program key gives the same? | Lost if rejection stops |
|---|---|---|---|
| `protocol_version` | Misparsing the commitment itself (`= 2` inserts `mintFlowSummary`) | **No** — parsed before any proof | Keep enforced |
| `runtime_profile_version` | A batch built against another frame/host ABI | **Yes** — ABI is in the guest ELF | Nothing; the frame never leaves the worker |
| `metering_version` | Another gas table | **Yes** — compiled in; `gas_used` reaches `receiptRoot` | Nothing |
| `serialization_version` | Other §27.0 primitives behind the roots | **Yes** for receipts, outbox, SMT; **no** for the bundle and `inputRoot`, which are not public outputs | Bundle has no in-band version; a client detects a layout change only by `DAHash` recomputation |
| `statediff_version` | Another StateDiff encoding behind `postStateRoot` | **Yes** | Nothing; StateDiff rides inside the self-versioned `ExecutionResult` |
| `executionresult_version` | Another per-input result layout | **Yes** on-chain; self-versioned off-chain | Low |
| `receipt_version` | Another receipt layout behind `receiptRoot` | **Yes** | Nothing; self-versioned, executor rejects |
| `outbox_version` | Another `OutboxMessage` layout behind `outboxRoot` — and `RelayMessage` **decodes** messages on-chain with a fixed 133-byte parser (`settlement.go:1690-1708`) | **Yes** for the root; **no** for the relay parser | The STF ↔ `RelayMessage` layout contract; `OutboxMessage` has no in-band version |
| `damode_version` | Bundle layout for the `DAMode` | **No** — bundle and `DAHash` are outside the proof (S4) | The "`DAMode 0` is one layout" guarantee; detectable only by `DAHash` recomputation |

### 6. What `stfSpecHash` folds that the key cannot cover
`runtimeKind` (clamp, gateway dispatch), `runtimeConfig` (Settlement bound-checks it at registration and reads three bounds at admission), the profile enums and `chainBinding` (select Settlement's own behaviour), `profileConfig` (which *points at* the key), and `genesisStateRoot` (Settlement compares the first batch against it). The STF implementation, engine, codec, gas table, SMT and internal caps are exactly what the program key covers (inferred).

### 7. Upgrade path
Today: `RegisterDomain` reconfigure with a new `stfSpecHash`, delay = `RuntimeUpgradeDelay ≥ WithdrawalDelay`, two-call time challenge (`:288-342`). Nothing happens to batches, and a stale executor keeps being accepted unless a version constant also changed. Under D.4/D.5 the repoint must check: the target `verifyingKeyId` exists (write-once, `AdministratorDelay`, `:329-333`); `verifierKind = VALIDITY` matches the arm (`:335`); the delay floor; `paramsHash` includes the new key id; and the Phase-1 rule rejecting any `profileConfig` change (`:293`) is widened. After the repoint a stale executor's proof fails against the key — the eight fields never detected staleness; only a constants mismatch did (inferred).

### 8. Side findings
- SPEC v2.0.0 §6 says Settlement "MUST NOT check `genesisStateRoot`" while §13 compares the first batch against it; the intended meaning is "MUST NOT derive or validate it". Wording fix.
- `zeno-client-ts` `decodeReceipt` should check `receiptVersion` as `decodeExecutionResult` does.

## Mapping to the spec's open items

**Resolution (decided 2026-11-06):**

1. **§13 commitment, §18.** Under `protocol_version = 2` the commitment carries `protocol_version`, `outbox_version` and `damode_version` only. The other six leave the commitment: the program key binds them. `protocol_version` stays Settlement-enforced because it is parsed before the proof. `outbox_version` stays Settlement-enforced because `RelayMessage` parses messages on-chain. `damode_version` stays because the bundle is outside the proof under S4. The self-versioned structures (`ExecutionResult`, receipt, frame, metadata) keep their in-band `u16`s for off-chain clients.
2. **§6 `stfSpecHash`.** Becomes a value Settlement derives, not one the administrator supplies: `SHA3-256` over the record's Settlement-read fields (`runtimeKind`, `genesisStateRoot`, `runtimeConfig`, the profile enums, `profileConfig` including `verifyingKeyId`, `chainBinding` identity). It leaves the `RegisterDomain` ABI. Every current use (executor snapshot tag, gateway `zeno_chainInfo`, `specChanged`) is served by the derived value, and the runtime-upgrade delay triggers on any change to a folded field — which is what repointing the key does. On `ATTESTATION` test networks, where there is no key, the fold covers the same fields and the executor's `executor.json` value is dropped in favour of the on-chain one.
3. **D.5 upgrade.** A runtime upgrade = `RegisterVerifyingKey` (new program key, `AdministratorDelay`) then a `RegisterDomain` reconfigure that repoints `profileConfig.verifyingKeyId` under `MinRuntimeUpgradeDelay`; the derived `stfSpecHash` changes as a consequence. A zkVM upgrade = a new `verifierId` by spork (R4) and the same repoint.
4. **Wording:** §6 `genesisStateRoot` sentence → "Settlement MUST NOT derive or validate it".
