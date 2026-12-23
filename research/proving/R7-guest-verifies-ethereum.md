# R7 — Can the guest verify Ethereum?

**Status:** Not started
**Spec:** `../../phase-2/SPEC.md` §5 R7 (question, method, data to collect)
**Answers:** the ETH bridge
**Inputs:** tminusz's external research paper "Ethereum Finality Inside the Zeno Guest" (version 0.3, 2026-11-29). Three points to carry in: a client that authorises assets never takes a forced or optimistic update (Altair `process_light_client_store_force_update`), nor a committee derived from one; a deposit's replay identity survives verifier and runtime upgrades; `LIGHT_CLIENT` and `ZK_CONSENSUS` differ in what Core counts independently (§12.4).

## Findings

Not started. Findings go here: current state, constraints, options, unknowns, and the mapping back to the spec's open items.
