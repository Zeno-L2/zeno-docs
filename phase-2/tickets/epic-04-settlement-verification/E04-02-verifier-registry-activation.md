# Ticket E04-02 — Verifier registry activation and the `ZK_VALIDITY` profile arm

**Status:** Draft · **Repos:** go-zenon
**Size:** M · **Run shape:** one run
**Depends on:** E04-01, E01-01
**Spec:** `../../SPEC.md` §5.5, §6, §6.3, §17, Part D §D.5

## Scope
1. `RegisterVerifyingKey(verifierId, verifyingKey)`: administrator only, time-challenged at `AdministratorDelay`, keyed network-wide. It appends a write-once `VerifierEntry { verifierId, verifyingKey, verifyingKeyHash }` under the next `verifyingKeyId : u32`, assigned from `0`. Core rejects it when `verifierId` names no activated verifier, when the verifier's key check rejects `verifyingKey`, or when `verifyingKey` exceeds `MaxVerifyingKeySize`. No method overwrites or deletes an entry.
2. `profileConfig` gains the `ZK_VALIDITY` arm: `verifyingKeyId : u32`, big-endian, nothing else. `RegisterDomain` rejects an id with no entry and an entry whose `verifierKind` is not `VALIDITY`.
3. `execProfile = ZK_VALIDITY` becomes registrable; `finalityModel` derives to `PROOF_VERIFIED`. The mainnet clamp rejects any other profile on mainnet; `ATTESTATION` stays registrable on test networks.
4. `verifyingKeyId` is folded into the derived `stfSpecHash` through `profileConfig` (§6).
5. The repoint (§D.5): a `RegisterDomain` reconfiguration that changes `profileConfig.verifyingKeyId` is a runtime-semantics change under the domain's runtime-upgrade delay. At completion Core checks that the entry exists, that its kind matches the arm, and that the challenge's `paramsHash` covers the new id. Accepted batches are untouched; the next `SubmitBatch` verifies against the new key.
6. Read access: registry entries and a domain's `verifyingKeyId` are provable Settlement storage, with exported key builders, as the other entities are.

The delay floor and the announced-window rules that also govern the repoint are E04-08's; this ticket uses the delay as the domain record holds it.

## Acceptance
- Tests: sequential ids from `0`; write-once; each rejection of item 1; registration and reconfiguration with a valid, a missing and a wrong-kind id; the mainnet clamp.
- A repoint completes only after the runtime-upgrade delay and only with matching parameters; a changed parameter restarts the challenge.
- `stfSpecHash` changes when `verifyingKeyId` changes, and matches the E01-21 derivation vectors.
- ABI and storage-key additions are documented in `definition/settlement.go`'s key-prefix table.
