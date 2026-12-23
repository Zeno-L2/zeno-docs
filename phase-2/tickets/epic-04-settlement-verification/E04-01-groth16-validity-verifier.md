# Ticket E04-01 — Built-in `VALIDITY` verifier: Groth16 over the SP1 wrapping key

**Status:** Draft · **Repos:** go-zenon
**Size:** L · **Run shape:** one run
**Depends on:** — (R4 is closed; the fixture exists)
**Spec:** `../../SPEC.md` §5.5, Part D §D.3, §D.4; `../../../research/proving/R4-onchain-snark-verify.md`

## Scope
1. The built-in verifier table in Core: entries keyed by `verifierId : u16`, typed by `verifierKind`, each with a maximum proof size, a fixed plasma cost and a key check for registry entries. Dispatch `Verify(verifierId, verifyingKey, publicInputs, proof) → accept | reject`: pure, deterministic, and rejecting — never erroring or panicking — on malformed input.
2. The Groth16 `VALIDITY` verifier for the pinned SP1 circuit version: upstream gnark `groth16.Verify` over BN254 against the embedded wrapping verifying key (492 B), with the embedded recursion `vk_root` and the ceremony transcript hash. Test networks embed the key of Succinct's ceremony; the mainnet key is E05-05's.
3. `proofData := proof_nonce : bytes32 || proof : Bytes`, `proof` in gnark's compressed encoding, at most `MaxProofSize = 1 KiB`.
4. The five public inputs, rebuilt by the caller's side of the interface: the program `vkey_hash` from the registry entry, `committed_values_digest = SHA-256(publicInputs)` with the top three bits of byte 0 cleared, `exit_code = 0`, `vk_root`, `proof_nonce`.
5. The key check for a registry entry: `verifyingKey` is exactly 32 bytes.
6. `VerifierPlasma` for this `verifierId` as a named constant, set from the measured 1.26 ms against go-zenon's time-per-plasma calibration; the final value is E05-01's.
7. `gnark` and `gnark-crypto` pinned by exact version; the Go toolchain raised to what they compile under. Activation of the `verifierId` is spork-gated.
8. The PLONK backup is not built here. The table and dispatch must admit a second `verifierId` without change.

## Acceptance
- The real SP1 6.10.0 Groth16 proof from the R4 fixture (`zeno-proving-bench`, `results/20261108T121401Z/fixture/groth16/`) verifies; the fixture is copied into go-zenon's test data.
- Negative tests reject: one flipped bit in the proof, in each public input and in the nonce; a truncated and an over-long proof; a proof over `MaxProofSize`; a `verifyingKey` that is not 32 bytes; an unknown or not-yet-activated `verifierId`. None panics.
- A benchmark records single-threaded verification time on the CI machine.
- The embedded key, `vk_root` and transcript hash are each checked against a published hash in a test, so a silent change of an embedded constant fails the build.
- `go build` and the full go-zenon test suite pass on the raised toolchain.

## Carried from epic 01
go-zenon follow-ups from epic 01, owned by the first go-zenon run of epic 04. This ticket carries them, and the first epic 04 ticket to change go-zenon builds them. Each needs a test that fails without its change, where one applies. Line numbers are at go-zenon `feature/settlement` 1622f433.

| Follow-up | From |
|---|---|
| Three tests in `vm/embedded/tests` set `MinRuntimeUpgradeDelay` and do not restore it (`settlement_commitment_v2_test.go:20`, `settlement_proposer_test.go:121`, `settlement_refused_burn_test.go:83`) | E01-21 run 3 |
| Three rollback and `Init` paths from `dev` have no state-tree test (E01-20 run 1, follow-up 8 in its `changes.md`) | E01-20 run 1 |
| Settlement's spork gate and release rate limit are tested narrowly: add a `Deposit` and a payable `CallL2` before activation asserting the sender's balance is unchanged, a send that acknowledges the last momentum before the enforcement height, and two `ReleaseWithdrawals` received against the same frontier momentum. If E04-03 lands first, the `ReleaseWithdrawals` test is dropped, since E04-03 removes `ReleaseWithdrawals` | External report on zeno-devnet (mrstockholmz, with a static review by edgepillar) |
| Two send-validation checks Settlement lacks: `Pause` accepts a global set that also names a non-zero `domainId` and ignores the id (`vm/embedded/implementation/settlement.go:808-825`), and Settlement send data above `MaxDataLength` is refused only once the dynamic-plasma spork is enforced (`vm/plasma.go:160-185`, `EmbeddedSendBasePlasma`). Refuse both at send validation | External pull request 4 on `digitalSloth/go-zenon` (edgepillar), written against the earlier branch |
| The read-only ledger manager test of local commit ef85ba54 (`common/db/readonly_manager_test.go`), which no pushed branch holds. 1622f433 holds the production fix it covers: `NewReadOnlyLevelDBManager` builds its manager through the shared `newLDBManager` (`common/db/versioned_db.go:575-585`) | E01-20 run 8 Part A, the pins step |
