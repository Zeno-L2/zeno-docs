# R8 — Can the verifying key replace `stfSpecHash` and Settlement's version checks?

**Status** Draft two-layer registry and versioning decision. Verifier integration pending.

**Spec** [Phase 2 §4.9 and §5](../../phase-2/SPEC.md#49-proof-policy-and-key-registry)

## Findings

In the verified node, `DomainRecord.StfSpecHash` identifies the configured STF. The executor recovery path checks it against snapshot tags. The gateway uses it when opening a snapshot and surfaces it to clients. Phase 1 `decodeBatchCommitment` checks all nine version fields and requires empty `proofData`. The registry at `validityKeyRegistryPrefix = 0x11` reserves an entry keyed by a 32-byte identifier. The reserved schema does not power verification yet.

## Program identity and wrapping policy

| Layer | Authority | Update rule |
| --- | --- | --- |
| Domain STF | Keep `DomainRecord.StfSpecHash`. For a validity domain the value is its canonical `stfProgramVKey`. | A delayed domain update selects the new program key and its allowed state transition. Bind the runtime, metering, input, SMT and result profiles to a registered manifest digest tied to the key. |
| Global verifier registry | Key `0x11 || registryId` selects an immutable record with the proof format, `zkVMWrapKey`, `vk_root` or the backend's control-root equivalent, and the public-input rules. | A scoped activation schedule selects an approved entry at a consensus height. A compatible wrap update preserves domain program keys. |

Bind each identifier to a canonical encoding of the full key and profile parameters. Resolve the registry from L1 state and confirm the public statement matches the selected entry and the domain's program key. For an SP1 candidate, supply the pinned `stfProgramVKey`, the independently rebuilt claim digest, the expected success code, the registered `vk_root` and the canonical proof nonce to the wrap verifier. A short selector in proof bytes is a consistency check. Use the complete registry key to select the authority. [R4](R4-onchain-snark-verify.md)

The candidate SP1 v6.1.0 registry entry binds the masked SHA-256 digest
rule and successful execution policy. Provide an independently
authorized registry identity for a profile with another digest rule.
[Release profile evidence](https://github.com/edgepillar/zeno-phase2-experiments/blob/b9c289092fed469af637c671e77738be2c168cac/research/proving/sp1-plonk/wrapper-profile-conformance.json)

A delayed wrap rotation supports a compatible zkVM revision and allows grace only for explicitly authorized profiles. An emergency pause covers acceptance under an affected verifier. A separate delayed domain rekey requires explicit snapshot and root linkage. Reuse of the same executable alone does not establish program-key compatibility.

### Historical policy lookup

For historical verification, select the successful Settlement receive that accepted the recorded batch and use the policy from that receive's evaluation context. The reference takes the chain identity, the height and hash of the acknowledged momentum, and the height and hash of the Settlement account store immediately before the receive. Resolve the account base with `AccountBlock.Previous()`, which handles preceding descendant sends. Use the acknowledged height for activation checks and the confirming momentum for locating the recorded batch. Two receives can share an acknowledged momentum while using different account stores, so both authenticated positions are needed for policy lookup.

Retain the registry payload and enough history to recover the selected policy after later rotations and pruning. The reference selects wrapper epochs 4 and 5 for two synthetic receives under the same acknowledged momentum and then reopens the first receive under epoch 4. Both use the same program key. Other controls cover a separate domain rekey and the reference's activation and pause rules. These checks exercise policy selection with synthetic registry records. Native archive reconstruction, governance delay, and proof verification across a deployed registry rotation remain open. [Historical policy reference](https://github.com/edgepillar/zeno-phase2-experiments/blob/f93b8bdb411760f9a4548e789d47849060b3796d/research/proving/validity-acceptance-history.mts) · [Policy tests](https://github.com/edgepillar/zeno-phase2-experiments/blob/f93b8bdb411760f9a4548e789d47849060b3796d/research/proving/validity-acceptance-history.test.mts)

### Native account store control

Two synthetic Settlement receives at account heights 3 and 6 both acknowledged
momentum 108. Each included a descendant send. The pinned account-block codec
and `AccountBlock.Previous()` selected the account versions at heights 1 and 4.
The native versioned in-memory store then decoded the domain and reserved
verifier records. The two versions returned wrapper epochs 4 and 5 with the
same program key. The earlier key remained recoverable after a later rekey.

Three Go runs exported identical registry bytes. Five Node tests passed,
including a test that consumed the Go export and selected epochs 4, 5 and 4.
The blocks and activation selector are fixture data. The node's ordinary
account pool does not serve versions older than its stable account store.
Independent chain archive discovery, deployed governance and proof verification
across a deployed rotation remain open.
[Qualification receipt](https://github.com/edgepillar/zeno-phase2-experiments/blob/11f5af53e169d426504a9bc1c08677dbb887a03f/research/proving/native-verifier-history-results.json) · [Pinned account pool](https://github.com/digitalSloth/go-zenon/blob/2835c436b197fece5c76adf4ba8dc1decca2e3ea/chain/account_pool.go#L400-L420)

## Version checks

Keep independent L1 checks for `protocol_version`, `outbox_version` and `damode_version` because the node decodes the envelope, proves or relays withdrawals and validates DA mode policy. Under the new validity profile, remove the independent L1 checks for the six guest-internal versions below. The program and manifest bind their semantics and the explicit codec version still gates decoding.

- `runtime_profile_version` and `metering_version`.
- `serialization_version` and `statediff_version`.
- `executionresult_version` and `receipt_version`.

Version-aware clients, gateway and workers continue to check the formats they parse. For any internal fields retained on the wire, authenticate them against the selected manifest and bind them to the verified claim. Allocate a distinct commitment profile as part of the validity upgrade. Account for the Phase 1 reservation of `protocol_version = 2` for a mint-flow format before assigning the validity version. Preserve Phase 1 decoding and snapshot identity under its recorded profile.

## Qualification

Trace every reader of STF identity and every wire-format check. Test a compatible wrap rotation with the same program key, a domain upgrade with an explicit root boundary and a historic snapshot reopened under its original identity. Qualify deterministic rejection of wrong keys, wrong claim context, unapproved wrapping profiles and unsupported external formats. Verify the administrator delay, pause, reorg and historical lookup boundaries independently.
