# Ticket E04-07 — Groth16 phase-2 ceremony tooling (spike)

**Status:** Draft · **Repos:** zeno-ceremony (new), zeno-docs
**Size:** M · **Run shape:** spike first — a `/research` run answers the five questions below before any `/develop` run
**Depends on:** R1 Amendment 2026-11-07 (Groth16 primary); the pinned SP1 version from E03-03
**Spec:** `../../SPEC.md` §5.5 (ceremony transcript hash), Part D §D.1, §D.5; `../../../research/proving/R1-zkvm-selection.md` Amendment
**Feeds:** E05-05 (the ceremony itself)

## Goal
Know, with measured numbers, what one pillar must do to contribute to a Zeno-run phase-2 trusted setup over SP1's Groth16 wrapper circuit, and have the coordinator and contributor tooling ready for E05-05. End state: a rehearsal ceremony with three contributors on test machines produces a proving key and verifying key that SP1's wrap step accepts and upstream gnark `groth16.Verify` verifies.

## Why
The Groth16 wrap's parameters are circuit-specific. Zeno launches development and testnet on Succinct's published key (18-party phase 2, no public call). For mainnet the key rests on a ceremony run by Zenon pillars: the key is sound if one contributor out of n deletes their randomness, once, and nothing has to stay secret afterwards. That asks less of the same parties than the bridge TSS key does: the bridge needs a threshold of signers to stay honest, and their key shares to stay secret, for as long as the bridge runs. The transcript hash is recorded with the `verifierId` (§5.5).

## Questions the spike answers
1. **Phase 1 source.** Which public BN254 powers-of-tau does SP1's own setup consume, and what power does the pinned circuit need? The power follows from the circuit's constraint count (question 2): SP1's setup notes pick the file by `NB_CONSTRAINTS_LOG2`. Can gnark's `mpcsetup` phase 2 start from that file directly, or only through the importer SP1's ceremony tool uses (`semaphore-gnark-11`, `p1i`)? Record the file's URL, byte length and hash, its Perpetual Powers of Tau ancestry and the download size. The default is a fresh phase 2 from the phase-1 file. Extending Succinct's phase 2 is recorded as the alternative, with what it saves and what it inherits.
2. **Circuit extraction.** How is the SP1 wrapper circuit at the pinned version obtained as a gnark constraint system for `mpcsetup` (built from `sp1-recursion-gnark-ffi` sources, or the circuit artefact SP1 downloads)? The circuit hash must be reproducible by every contributor.
3. **Per-contribution cost.** On a 4 vCPU / 16 GB machine: wall time, peak RSS, disk, and the size of the parameters a contributor downloads and uploads. If 16 GB is not enough, the minimum that is. A contribution that completes only by swapping is recorded as such: the contributor's randomness can then reach the swap device, so the runbook requires encrypted swap or the larger machine.
4. **Key hand-off.** The ceremony's output proving key replaces Succinct's artefacts in the SP1 wrap step (which files, where SP1 reads them, how the `vk_root`/`vkey_hash` inputs are unaffected). The verifying key verifies under upstream gnark at the version E04-01 pins.
5. **Contributor identity.** How a contribution is tied to its contributor without trusting the coordinator. Candidate: the pillar sends an account block from its own address that carries the contribution hash, which costs it only plasma, and the pillar is counted against the pillar list at a momentum height the call names. How sentinels and open-tier contributors are named in the transcript.

## Scope (after the spike)
1. `zeno-ceremony` repository: `coordinator` (publishes the current parameters, verifies each contribution against the previous one, appends to the transcript; slot schedule with a no-show timeout that re-queues the contributor at the end of its tier; a live transcript page) and `contribute` (downloads, contributes with locally generated randomness, destroys it, uploads, prints the contribution hash) — thin wrappers over gnark `mpcsetup`. `contribute` builds reproducibly from a pinned source revision and the release publishes its binary hash, so a contributor can build it themselves. The transcript proves each step was well formed. It does not prove a binary kept its randomness private, so one compromised binary shared by every contributor would defeat the ceremony.
2. Transcript format: ordered list of `(tier, contributor id, contribution hash, parameters hash after)`, with the contributor id and its attestation as question 5 decides; the ceremony transcript hash §5.5 records is `SHA3-256` of the canonical transcript.
3. Rehearsal with three contributors; the resulting key wraps a trivial SP1 guest proof and verifies in Go. The rehearsal also shows: a verifier script that recomputes the circuit hash, the phase-2 initial parameters and every transcript step from public data alone; a proof made with Succinct's key rejected under the rehearsal key, and the reverse; a transcript forked at one contribution detected by that script; the proof's size against `MaxProofSize`.
4. Contributor runbook: hardware, time, steps, how to verify your own contribution appears in the transcript.

## Acceptance
- The five questions have written answers, questions 1 to 4 measured, in `research/proving/` (new file `R10-groth16-ceremony.md`, linked from the proving README).
- Rehearsal transcript, key hashes and a verified proof are in the results bundle.
- Any contributor can recompute the circuit hash and every transcript step from public data.
- A second host with no access to the coordinator's disk fetches the rehearsal's public artefacts (phase-1 file reference, circuit, initial and final parameters, transcript, keys) and verifies them.
