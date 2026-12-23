# Ticket E01-05 — Batch commitment `protocol_version = 2`: three version fields, `feeTotal`

**Status:** Draft · **Repos:** go-zenon
**Size:** M · **Run shape:** one run
**Depends on:** E01-04
**Spec:** `../../SPEC.md` §13, §18, §21; R8, R9

## Scope
1. Commitment decode under `protocol_version = 2`: fields `protocol_version`, `outbox_version`, `damode_version`, then the Phase 1 body without `inputRoot` and `eventRoot` (`SPEC.md` §13: an input and an event are proven through the receipt under `receiptRoot`), with `feeTotal : u256` after `assetFlowSummary`; `proofData` stays the zero-length encoding until epic 04.
2. Settlement rejects an unrecognised `protocol_version`, an `outbox_version` other than its `RelayMessage` parser's, a `damode_version` other than the one fixed for the `DAMode`.
3. `protocol_version = 1` is no longer accepted after the spork height.
4. Fee accrual uses `feeTotal`; under the Phase 1 attested profile Settlement cannot check it, so the accrued amount is capped by the fee conservation guard (`totalFeesBurned + totalFeesCredited ≤ totalFeesCollected`, §16.4) — confirm the guard binds at accrual, not only at settlement, and test.
5. Stored batch entry keeps `protocolVersion`, gains `feeTotal` and loses the two dropped roots.

## Acceptance
- Tests for each rejection; the v2 encoding matches the E01-21 vector; the executor (E01-09) produces it.
