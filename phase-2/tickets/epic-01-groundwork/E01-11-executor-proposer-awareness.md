# Ticket E01-11 — Executor: round-robin entitlement and fallback timing

**Status:** Draft · **Repos:** zeno-executor
**Size:** S · **Run shape:** one run
**Depends on:** E01-06
**Spec:** `../../SPEC.md` §6.2; IMP-02

## Scope
1. Compute `primary(d, E)` and the fallback height from proven L1 state; submit only when entitled or when the fallback is open.
2. Under `SINGLE` behaviour is unchanged.

## Carried from E01-06
- Executor-address ownership check: `RegisterExecutor` is first-come-wins on an executor address, so another pillar can register an address first and have this executor's batches attributed to it (fees, mark clearing). Before submitting, the executor reads the executor-set member that holds its address and stops with a clear error unless that member names its configured pillar.

## Acceptance
- Unit tests against fixtures of the executor set and `backlogSinceHeight`.
