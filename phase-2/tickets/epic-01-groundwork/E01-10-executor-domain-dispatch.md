# Ticket E01-10 — Executor: genesis check, dispatch by `runtimeKind`, gateway reader fallback

**Status:** Draft · **Repos:** zeno-executor
**Size:** S · **Run shape:** one run
**Depends on:** E01-01
**Spec:** `../../SPEC.md` §6, Part B; IMP-05

## Scope
1. At worker start the plugin's `Genesis()` root is compared with the record's `genesisStateRoot`; a mismatch refuses the domain and logs both roots.
2. The supervisor starts the worker binary registered for the domain's `runtimeKind`; an unknown kind fails start with the kind named.
3. Gateway: a kind with no reader answers runtime-specific reads with an "unsupported" error and serves the runtime-neutral ones.

## Acceptance
- Tests for the three behaviours; devnet boots the WASM domain with the zero root.
