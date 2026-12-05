# R7 — Can the guest verify Ethereum?

**Status** Draft Ethereum light-client integration. Host journal checks and released and source-bound guest executions passed. Native Helios PLONK and outer Zeno recursion remain open.

**Spec** [Phase 2 §5 R7](../../phase-2/SPEC.md#5-research-items)

## Findings

Compare SP1 Helios recursive verification and an equivalent RISC Zero receipt path under R1's candidate backends. Pin the guest program, verifier identity, wrapper and Ethereum fork configuration. The light-client construction maintains a trusted checkpoint and sync committee and proves advances from it. SP1 Helios distinguishes a finalized execution-state root from a mode that also commits the execution block hash and receipts root. The choice depends on what the bridge proves. [SP1 Helios](https://github.com/succinctlabs/sp1-helios), [RISC Zero recursion](https://dev.risczero.com/api/recursion)

## Foreign statement

- Bootstrap with a chain-specific trusted finalized beacon checkpoint, its current sync committee commitment, and fork parameters. Bind the Ethereum genesis validators root and chain context to the registered source. Define checkpoint freshness and the authorized recovery path.
- Verify the sync aggregate signature in the correct domain, signer participation, next-committee proofs, finality branch and fork-specific execution payload linkage from the finalized beacon header. Require a finalized update under the bridge's participation policy. Advance monotonically from the currently accepted state. A stale or optimistic update cannot authorize an asset action. [Ethereum light-client sync protocol](https://ethereum.github.io/consensus-specs/specs/altair/light-client/sync-protocol/)
- For a storage claim, verify the account and storage proof under the finalized execution state root. For a log, verify the receipt under the finalized execution receipts root and bind the emitting contract, event, transaction index and log index. Check the configured asset mapping, recipient, quantity and source event identifier. The identifier is consumed once by the Zeno domain.

The recursive statement must bind the pinned inner verifier and digest, the previous accepted light-client state, the successor state and the foreign fact used by the STF. A source RPC can provide update data. Its reported state carries authority only after the pinned verifier checks it. Choose proof-carrying update inputs with sufficient witness data for replay. A library or program upgrade changes the foreign proof profile and requires an explicit activation boundary. [R8](R8-verifying-key-versioning.md)

### Source and journal profiles

SP1 Helios v1.3.0 separates the light-client and execution-header journals. Both carry the previous and successor checkpoints, sync committee commitments, execution block number, state root and optional storage attestations. The execution-header journal also carries the execution block hash and receipts root. The ABI has a 384-byte base for light-client mode and a 448-byte base for execution-header mode. Each storage attestation adds 96 bytes. [Pinned release types](https://github.com/succinctlabs/sp1-helios/blob/0dd8749f1e6c2c2302cd92931f8af63a6330af08/primitives/src/types.rs)

The candidate source-bound host gate checks a 141-byte frame around the ABI journal. The frame commits the mode, genesis validators root, eight fork configurations and verification slot. Select the verifier by the full wrapper registry ID and supply the separately registered program key. Open the source frame and check the previous checkpoint and verification slot after the selected backend authenticates the returned public values. The hosted synthetic controls exercise both modes and verify the source and checkpoint checks against independent byte fixtures. [Source-bound journal reference](https://github.com/edgepillar/zeno-phase2-experiments/blob/781056cf11bb3a5b5aa3e7506fb59e0a77ccf4a4/research/proving/helios-source-journal.mts) · [Hosted controls](https://github.com/edgepillar/zeno-phase2-experiments/blob/781056cf11bb3a5b5aa3e7506fb59e0a77ccf4a4/research/proving/helios-source-journal.test.mts)

### Released Gloas fixture execution

The pinned SP1 v6.8.1 core executor ran both committed Helios v1.3.0 ELFs
against both released Gloas fixtures. All four executions returned exit zero.
The TypeScript reader matched the prior and finalized checkpoints,
committee commitments and storage attestation between modes. The
execution-header output also carried the execution block hash and receipts
root.

| Gloas fixture | Beacon slot advance | Light-client journal bytes | Execution-header journal bytes | Light-client clock units | Execution-header clock units |
| --- | ---: | ---: | ---: | ---: | ---: |
| Current Gloas | 379,968 → 380,480 | 480 | 544 | 65,403,417 | 65,402,867 |
| Gloas and committee transition | 49,120 → 56,416 | 480 | 544 | 80,130,700 | 80,129,998 |

These are executor clock units for the released ELF and inputs. The
qualification pins the input and ABI digests for each mode. A release-matched proof for the
candidate source-bound program and verification inside the Zeno guest remain
open. [Execution records](https://github.com/edgepillar/zeno-phase2-experiments/blob/82f00996f296d474f7d28d314d6979d292f7f687/research/proving/helios-release-execution/results.json)

### Source-profile guest execution

Both patched guests built with the pinned SP1 v6.8.1 Linux amd64 image.
The core executor returned exit zero for all four Gloas fixture runs.
The host decoded the pinned CBOR inputs separately and matched the genesis
validators root, all eight fork records and verification slot against the
141-byte source frame. The 621-byte light-client and 685-byte
execution-header outputs each contained the exact released ABI bytes
for the same input and mode.

The observed frame emission added 2,094–2,150 executor clock
units over the corresponding released runs. The record binds both guest
ELF digests, the toolchain image, the patch and all four public-value
digests. [Source-profile results](https://github.com/edgepillar/zeno-phase2-experiments/blob/d964d804425f033c49d911d67851660ed3378259/research/proving/helios-release-execution/source-profile-results.json)


Independent rebuilds reproduced both patched ELF fingerprints and the
SP1 CLI reproduced both published program keys and derived distinct keys
from the two source-bound ELFs. The official SP1 v6.8.1 verifier guest accepted the unchanged
v6.1.0 TinyLlama PLONK fixture with the five R4 SHA-256 field words.
That covers the generic inner verifier path.
[Wrapper replay](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/v681-wrapper-replay/results.json) ·
[R4](R4-onchain-snark-verify.md#sp1-v681-compatibility)

### Registered verifier receipt

The candidate selects the fixed v6.8.1 PLONK wrapper. It checks the
program key, canonical SHA-256 statement, source profile, prior beacon
checkpoint, verification-slot window and bounds of both ABI layouts.
On success the guest commits these public values.

    "ZHR1" || SHA256(canonical ZHI1 policy) || verified ZHP1 source frame

The 254-byte ZHI1 policy binds the mode, program key, genesis root,
fork schedule, previous slot and roots, verification window and
storage-slot limit. Select the verifier guest key and full wrapper
registry ID from authenticated pre-state. Authenticate the entire
receipt and compare its policy digest and source frame against that
same state before returning the successor checkpoint and journal.
Rust controls checked the four retained frames. TypeScript reproduced
the four frozen Rust policy vectors and checked receipt framing with
an injected verifier. The pinned toolchain reproduced the verifier
guest ELF fingerprint and program key.
[Inner verifier controls](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/v681-wrapper-replay/helios-inner-verifier-results.json) ·
[Guest registration](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/v681-wrapper-replay/helios-verifier-guest-registration.json)

The native verifier transport accepts up to 2,097 bytes for ZHR1.
Light-client mode reaches the cap with 16 storage slots. The 15-slot
execution-header receipt is 2,065 bytes. Other public values retain
the 2,076-byte cap. TypeScript exercised both maximum receipts with
an injected verifier. Both Go profiles accepted the tagged input
bound and retained their cryptographic checks.
[Receipt bounds](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/helios-native-receipt-bounds.json)

For a storage action, require exactly one matching contract and key
entry and compare its 32-byte value to the consuming transition.
Return the verified observation, checkpoints, next committee, finalized
execution state root, verifier identity and policy and receipt digests.
Four reference tests covered all four frozen journals, mismatches and
duplicates with an injected verifier.
[Storage observation checks](https://github.com/edgepillar/zeno-phase2-experiments/blob/9a0ccef699b9099833c208e53939817c0b64b6d9/research/proving/helios-storage-observation-results.json)

### Proof generation and replay

The public handoff pins both source-bound Helios ELFs, the verifier
guest, both Gloas inputs and the four policy and journal vectors. A
second runner independently checked the package. The linked Linux
amd64 producer checked all four inputs in read-only mode. Its split
mode verifies and fingerprints the compressed proof before transfer.
The receiver verifies its digest, program key and journal before
shrink, wrap and PLONK. Two host tests covered the transfer encoding
and proof kind.
[Split producer receipts](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/helios-release-execution/split-producer-results.json)

The replay gate authenticates a 964-byte wrapped proof against the
registered program and exact source frame for the selected fixture.
It requires guest exit zero and the expected ZHR1 bytes. Host controls
checked the four retained receipt digests. Source-bound compression,
a matching native Helios PLONK proof, its successful verifier-guest
replay and an outer proof binding the result to the Zeno STF remain
open.
[Replay controls](https://github.com/edgepillar/zeno-phase2-experiments/blob/dbcc26bb8dfa264a05aec00057e611e9a99221dd/research/proving/sp1-plonk/v681-wrapper-replay/helios-proof-replay-results.json)

## Qualification

Use release-matched fixtures for finalized advancement, sync-committee
handoff, supported fork transitions, receipt and storage inclusion and
stale or unfinalized updates. Compare final state with an independent
Ethereum light client at the same checkpoint. Measure update cadence,
receipt or compressed-proof size, recursive verification cycles,
witness transport and bridge pricing. Pin the accepted fork range
and keep this qualification separate from the Zeno mainnet release.
