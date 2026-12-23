# Ticket E05-05 — Pillar Groth16 setup ceremony

**Status:** Draft · **Repos:** zeno-ceremony, go-zenon, zeno-docs
**Size:** L (calendar time dominates: contributions are sequential) · **Run shape:** not a `/develop` run — a coordinated operation with a go-zenon release at the end
**Depends on:** E04-07 (tooling and rehearsal), E04-01 (verifier), E05-03 (audit of the pinned SP1 version complete, so the circuit does not change after the ceremony)
**Spec:** `../../SPEC.md` §5.5, Part D §D.1, §D.5; `../../../research/proving/R1-zkvm-selection.md` Amendment
**Blocks:** E05-04 (mainnet genesis and activation spork embed this ceremony's verifying key)

## Goal
Produce the Groth16 proving and verifying keys the mainnet `VALIDITY` verifier rests on, through a public phase-2 ceremony contributed to by Zenon pillars, and ship the verifying key and the transcript hash in the go-zenon release E05-04 activates.

## Scope
1. **Public call.** Announce the ceremony, the circuit hash (pinned SP1 version), the phase-1 source and its transcript hash, the contributor runbook (E04-07), the contribution window, the slot order and the rules below. Contributors in three tiers, scheduled in this order: pillars; sentinels; anyone with the hardware who registers before the window closes. Soundness needs one honest contributor; the tiers widen the 1-of-n set and its independence, which is what outside reviewers rate (L2BEAT: 18 parties with no public call is red; 70–240 with a public call is yellow to green).
   - Minimum to close: 30 pillar contributions. If the window ends short, the window is extended; the ceremony never closes with fewer. Published with the call. A pillar contribution counts when it carries the pillar's attestation (E04-07 question 5) and the pillar is on the pillar list at the momentum height the call names.
   - Expected: pillars plus sentinels, 60–100 contributions. Sequential at the per-contribution time E04-07 measures (30–60 min assumed), that is 3–4 days of wall clock plus hand-offs.
   - Coordinator rules: fixed slots; a no-show is skipped after a timeout and re-queued at the end of its tier; the transcript page updates live.
2. **Run.** Sequential contributions through the coordinator; each contribution verified against the previous parameters before the next starts; the transcript published live. A contribution that fails verification is dropped and recorded as such.
3. **Close.** Publish the final proving key (hosted for executors; executors point the wrap step at it instead of Succinct's artefacts), the verifying key, the full transcript and its `SHA3-256`. The close publishes one manifest: the circuit hash, the phase-1 file hash, and the hashes of the initial parameters, the transcript, the final parameters, the proving key and the verifying key. Two parties other than the coordinator recompute every entry from public data before the release embeds the key. The full parameter set is hosted at two independently run locations.
4. **Ship.** go-zenon: the `VALIDITY` `verifierId` for mainnet embeds this verifying key and the transcript hash (§5.5); testnet keeps the Succinct-key `verifierId` until its own spork. Executor: default artefact source for the wrap step is the ceremony's proving key.
5. **Docs.** `research/proving/R10-groth16-ceremony.md` records the final transcript hash, contributor count and dates; `SPEC.md` §D.1 names the ceremony as the setup the mainnet key rests on. The record states what the ceremony does not give: the wrapper circuit's correctness is the audit's (E05-03), and the key is no stronger than its curve (§D.4).

## Repeat rule
The ceremony is repeated whenever the pinned SP1 wrapper circuit changes. D.5 makes that a spork-gated `verifierId`, so a new ceremony is part of that release's governance, never a silent key swap.

## Acceptance
- At least 30 pillar contributions, every contribution verifiable from the public transcript; the final contributor count, tier breakdown and dates recorded in `R10-groth16-ceremony.md`.
- A real batch proof wrapped with the ceremony's proving key verifies in `SubmitBatch` on a devnet built from the release candidate.
- The transcript hash in the release equals `SHA3-256` of the published transcript.
- Two parties other than the coordinator have recomputed every manifest entry from public data, and the parameter set has been fetched from both hosting locations.
