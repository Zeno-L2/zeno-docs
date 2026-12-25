# The console

**Repository:** `Zeno-L2/zeno-console`. One Vue 3 web app built on `nom-ui`, `znn-typescript-sdk` and `zeno-client`.

The console is the web app for Zeno. Anyone reads domains, batches, contracts and receipts without a wallet. With the Zenon web wallet connected, a user deploys, upgrades, calls and manages WASM contracts, relays and releases withdrawals, and the network administrator reaches the administrator methods.

**Normative source:** [SPEC](../phase-2/SPEC.md), with [STATUS](../phase-2/STATUS.md) for what release 0.1.1 implements of it.

## Why it exists

Zeno needs no wallet of its own. Every L2 action is an L1 send to Settlement, so signing an account block is the only capability a user supplies, and the Zenon web wallet already does that. The console builds each send as an unsigned `AccountBlockTemplate` with the Settlement SDK and asks the wallet to sign and publish it through the injected `window.zenon` provider. It holds no keys.

Before the wallet prompt, the console requires the wallet's chain to equal the chain of its node. After the reply, the console requires its node to show the named block within 60 seconds, signed by the expected account, with the contents the console asked for, and otherwise does not count the send as sent. A hostile wallet extension runs inside the page and can change what the console checks, so the checks catch an honest wallet's mistakes, not a hostile extension.

Reading needs no wallet. The console reads L1 state from a znnd node through [the Settlement SDK](settlement-sdk.md) and L2 state from a gateway through [the client SDK](client-sdk.md), and checks each L2 value that carries a proof against the roots Settlement accepted. A value without a proof is marked as the gateway's word.

## What it does

| Page | Content |
|---|---|
| Dashboard | L1 height, domain count, inputs received, paused domains, and a card per domain |
| Network | Pause state, domains, prices, pending time challenges, executors and fees, custody |
| Domain | Overview, Batches, Inputs, Events, Outbox and Contracts for one domain |
| Contracts | A verified overview, Call, State, Events, Activity, Manage (with a wallet) and the interface file |
| Deploy | Load a module, configure, review the plan and fees, send each chunk through the wallet, resume after a reload, upgrade |
| Withdrawals | A domain's outbox withdrawals, relay with a proof check against the batch's `outboxRoot`, and release |
| Admin | Pause and resume, and every time-challenged administrator change, for the administrator of the node's network |
| Send tracker | One send from Published through Received, Executed and Submitted to Finalized |
| Playground | One raw `zeno_*` request to the gateway, unverified |

The console knows the administrator of chain 1 (a mainnet build) and chain 69 (the docker devnet, a `devnet` build), and keeps the admin area closed on any other chain.

**Verification badges.** Every L2 value carries one of four badges, and Verified is relative to the node the console reads. **Verified**: your console checked this value against the root that Settlement, read from your node, records for its batch. **Pending**: not checked yet, because the console has not confirmed this answer against Settlement at the height it read. **Gateway**: reported by the gateway with no proof, so the console has not checked it. **Inconsistent**: the domain is inconsistent or a check failed; treat this value as untrusted, and the console shows a banner and the last verified data. In Phase 1 a Verified value rests on a batch Settlement accepted under `ATTESTATION`; in Phase 2 it rests on the validity proof Settlement verified at `SubmitBatch`.

**Typed calls and state.** With a contract's interface file, the Call tab renders a form per method, the State tab lists the declared storage entries, and events and return data decode to names and fields. A `readonly` method runs through `simulate` with no send and no fee.

**Test before deploy.** The Deploy page runs a module against zeno-executor's local runner, `zeno-exec serve`, on the user's own machine. Nothing is sent or signed. `zeno-exec serve` prints a session token when it starts, and the console sends it on every request.

**Runtime independence.** The console never branches on `runtimeKind`. Contract features are gated on the `contracts/1` profile and its feature flags, and decoding follows the interface file's `encoding`. Most calls and reads of a new runtime reach the console as a dependency bump; deploying, upgrading, transferring ownership and the list of deployments use the WASM runtime's `WASM_DEPLOYER`.

## What it does not do

- It holds no keys and stores no secrets. The wallet adapter loads when the user clicks Connect, or at start in a browser that has connected before. Local storage holds settings, interface files, deploy journals and pending administrator proposals.
- It never signs. Every write goes through `window.zenon`, one send at a time.
- It never upgrades a value to Verified. The badge comes from the checks the console and the client ran, never from a flag the gateway sends.
- It does not submit batches or run contracts. The executor relays its own withdrawals; the console's Relay and Release cover a stalled executor.

## What it needs

A znnd node with the Settlement spork active, a gateway that lists the console's origin in `allowedOrigins`, and, for writes, the Zenon web wallet on the same network. Only a gateway beside the executor serves `pending`; elsewhere the console falls back to `latest`.

## Where to read more

In the `zeno-console` repository: `README.md` for the pages and how to run it, `AGENTS.md` for the layout and rules, and `docs/faq.md` for reading data, fees, contracts, wallet setup and local devnet values.

In these docs: [EXECUTOR](../phase-1/EXECUTOR.md) for the gateway the console reads from, and [the contract SDK](contract-sdk.md) for the reference vault and counter it deploys.
