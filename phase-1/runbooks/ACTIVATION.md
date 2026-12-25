# Phase 1 activation runbook

**Status: draft.** Every devnet step was run on the local devnet of zeno-devnet. The runs are recorded in "Devnet run record" at the end. On release 0.1.1 the devnet ran B.1 to B.10, D.1, D.3 and the flows of F.9. The other devnet steps last ran on earlier commits, some of them in an earlier form, and their text now follows the code of the release. C.11 is new, and the steps marked `not run on devnet` have never run there. A.1 was rehearsed on five separate local networks whose genesis leaves out its four sporks, the last of them set up like a testnet, with parts of A.2, A.4, B and D. A sixth network ran what waits a testnet's day: the second sends of B.9 and B.10, the flows up to a paid withdrawal, D.4 and D.5.

Testnet activation is a later ticket. This runbook is its input, and it is not part of Ticket E2-27.

> **Phase 1 activates a single point on a general trust surface: attestation by one administrator-registered pillar, with no external inputs and no bond. It is not trustless execution, and it runs on testnet only.** This is normative context for the entire specification and **MUST** be communicated to users and integrators without qualification or obfuscation.

Release 0.1.1, which this runbook activates, widens the trusted set. Any active pillar may register an executor, and each batch rests on the word of the member that submits it, so every registered pillar is trusted, not one that the administrator chose (`../../phase-2/SPEC.md` §6.3). The disclosure of H.1 says so. `../../phase-2/STATUS.md` lists what the release implements; "Phase 2 SPEC" below is `../../phase-2/SPEC.md`.

## Conventions

The runbook is one ordered list of steps with ids `<stage>.<n>`, for example `C.2`, in stages A to H. The list order is the testnet order, except that H.1 comes before B.6. On the devnet the steps run in list order, except that a `run by` step happens inside the earlier step it names.

Each step has five fields:

- **Call or command**: what is sent or run.
- **Expected**: the result when the step works.
- **Check**: the read that proves it.
- **Rollback or pause**: the step id that undoes it, or `none`.
- **Devnet**: one of the four markers below.

The Devnet markers:

- `run`: the step's own command or call ran on the devnet as written.
- `run by <step id>`: on the devnet, the command of the named earlier step performs this step, so it has no command of its own there. The Check still runs.
- `devnet only`: a public network skips the step (the devnet's genesis, bring-up and wipe, the scripted flows, the vault-testhook deploy and its call, stopping the executor and relaying by hand).
- `not run on devnet`: a public-network step, written out but not run there.

**Calls that wait a delay are sent twice.** They are `SetAssetConfig`, `SetPeripheryConfig`, `SetDomainConfig`, `SetApprovedDAModes` and a `RegisterDomain` that changes `runtimeConfig`. The first send only records the change, and `embedded.settlement.getTimeChallengesInfo` then lists it with its `dueHeight` and `expiresAtHeight`. The same call, sent again once the delay has passed and at most 8,640 momentums later, applies it; a later send starts over, and so does one with any other value (go-zenon `vm/embedded/implementation/settlement.go:203-237`). One send alone changes nothing. Write down the exact values of the first send. Settlement keeps only their hash, and the console fills them in again only in the browser that sent them. If they are lost, the block of the first send still holds them. While a `PAUSE_SUBMIT` or `PAUSE_RELAY` that covers the call is in force, the second send is refused, and the delay then counts from the end of the pause. A global pause covers every call, a pause of a domain only the calls for that domain, and the status `PAUSED` none. `SoftDelay` below is 8,640 momentums on testnet and 6 on the devnet build.

A rollback step carries its own marker. It is `run` only when a flow or the console run exercises it, and otherwise `not run on devnet`.

The devnet commands run from the zeno-devnet checkout. `URL` below is the node's HTTP RPC: `http://127.0.0.1:35997` on the devnet, the testnet node's URL on testnet. `status` reads the devnet only: on testnet, check B.3 to B.5 with `embedded.plasma.get` for the address, and B.7 with `embedded.settlement.getExecutorSet`. Where a step asks for the `conservation` line, read `getAssetInfo` there: `totalReleased` plus `pendingWithdrawalReserve` is at most `totalDeposited`.

The devnet publishes every port on `127.0.0.1` only, so only the Docker host reaches it. zeno-devnet's override replaces the ports of go-zenon's services, so `DEVNET_BIND_ADDRESS` and the `DEVNET_*_PORT` variables do not move them (zeno-devnet `docker/go-zenon.override.yml:5-31`), and the gateways publish on `127.0.0.1` too (`docker-compose.yml:73,108,132`). `status` prints a `FAIL ports` line for any container of the project that publishes on another host IP (`scripts/devnet.sh:276-288`). The devnet keys are public, so a port open on a shared network would let any host on it publish to the devnet. The zeno-devnet line numbers in this runbook are at zeno-devnet ffe87b4; every file they cite is the same at 16c2520.

## A. Release and sporks

### A.1 Release the sporks

- **Call or command**: the spork release flow of go-zenon `common/types/spork.go:18-31`, for four sporks that are placeholders in this release: `DynamicPlasmaSpork`, `StateRootSpork`, `OffchainExecutionSpork` and `EmbeddedRefundSpork`. Settlement needs the last three (go-zenon `vm/embedded/embedded.go:359`, Phase 2 SPEC §5.1), and `StateRootSpork` needs the first. Both spork calls come from the `SporkAddress` of the testnet's genesis, because the community spork address works only inside mainnet height windows (go-zenon `vm/embedded/definition/spork.go:43-73`).
  1. Send `CreateSpork` once per spork, with the spork's name in `spork.go` as its name (5 to 40 characters). The hash of each send is the spork's real id. Wait until `embedded.spork.getAll` lists all four. The `SporkAddress` needs fused QSR for its sends, 25 for each one that waits for its momentum and a little more once `DynamicPlasmaSpork` is enforced, or proof of work.
  2. Put the four ids in `spork.go` and cut one release, which serves all four activations. Check its binary with A.2, whose read after B.6 comes later, and run it on every node before the first `ActivateSpork`. Set `"LogLevel": "debug"` in the `config.json` of every pillar's node before this restart, for the check in 3. A node without the id of an enforced spork stops at the momentum before the enforcement height. It keeps running, prints `Detected an unimplemented spork`, and logs `can't insert momentum because don't have all sporks implemented`. It goes on once the new binary runs on the same data folder.
  3. Check that every pillar's node has built its state tree up to the chain height. At log level `debug` a node that keeps up writes one `state-tree build batch` line per momentum, whose `to` is that momentum's height. At the default level it writes a line only for a batch of two or more momentums, so silence there proves nothing: a tree that keeps up and a build that has stopped are both silent. No `background state-tree build stopped` line may be in the log since the start of the node (go-zenon `chain/state_tree.go:695-717`). Do not wait for `state tree reached the chain frontier`, which comes only once the spork enforces. A node whose tree is behind at that height accepts no new momentum until the tree has caught up.
  4. Send `ActivateSpork` for `DynamicPlasmaSpork`. Wait until the chain is past the `enforcementHeight` that `getAll` now shows for it, 6 momentums after the activation.
  5. Repeat the check of 3, and then do the same as in 4 for `StateRootSpork`. The pillars' nodes can then go back to their usual log level at their next restart.
  6. Do the same as in 4 for `OffchainExecutionSpork` and `EmbeddedRefundSpork`.

  An activation cannot be undone, and no code checks the order, so before each `ActivateSpork` compare its id with the name in `getAll`. With `StateRootSpork` enforced and `DynamicPlasmaSpork` not, the chain seems to work, but a pillar fills a momentum up to the plasma budget, room for 200 plain transfers by default, while every node still refuses one with more than 100 blocks (go-zenon `pillar/worker_momentum.go:40-53`, `verifier/momentum.go:314-326`). A pillar that selects more than 100 waiting blocks cannot produce its momentum and logs `momentum content is too big`. Soon no pillar can, and the `ActivateSpork` that would repair it is not confirmed either. If that happens, stop every node of the network, not only the pillars' nodes, so that all are down at the same time, and then start them. The waiting blocks are kept in memory only, but a node left running sends them to every node that connects to it (go-zenon `protocol/handler.go:371`). If some nodes cannot be stopped, cut the nodes of all pillars off from them while all of the pillars' nodes are down, for example with a firewall that lets the P2P port through between the pillars only, and connect them again once `DynamicPlasmaSpork` is enforced. The nodes left out then catch up by themselves. A pillar produces only while it has at least `MinPeers` peers, 8 by default (go-zenon `p2p/config.go:25`, `protocol/readiness.go:130-135`), so before the start set `MinPeers` in the pillars' nodes no higher than the number of the other pillars' nodes. Then send `ActivateSpork` for `DynamicPlasmaSpork` again, and let nobody else send until it is enforced. Wait with it until `nextFusionPrice` and `nextWorkPrice` of the newest momentum are back at 1,000: they rise in busy momentums and fall by about 5% with each empty one, and pillars leave out a block that pays less (go-zenon `pillar/content_selector.go:334`). The users' blocks that waited are lost, so a sender sends again what is not confirmed, and only that. The pillars make the receives of the contracts again by themselves.
- **Expected**: all four sporks are active and enforced, in the order above. Momentums have version 2 from the one after `DynamicPlasmaSpork`'s enforcement height, and version 3 with a `stateRoot` from the one after `StateRootSpork`'s. While any of the three sporks of Settlement is not enforced, its address resolves to no contract and the node refuses every call to it with `contract doesn't exist`. The reads still answer, as if nothing were registered.
- **Check**: `embedded.spork.getAll` with params `[0, 20]` lists each spork with `activated` and `enforcementHeight`. Compare the enforcement heights, `DynamicPlasmaSpork`'s included, with the frontier's height. `ledger.getStateRoot` for `StateRootSpork`'s enforcement height plus 1, asked at every pillar's node within a day, returns the same root.
- **Rollback or pause**: A.4.
- **Devnet**: `not run on devnet`

### A.2 Confirm the network administrator address

- **Call or command**: run `go version -m <znnd>` on the released binary, then read `types.NetworkAdmin` in the source at the release commit (go-zenon `common/types/address.go:116`, which names another constant of the same file). The source constant cannot show the binary's build tags. A `devnet` build (`common/types/address_devnet.go:9`) replaces it with devnet index 1, whose key derives from the public devnet mnemonic, and cuts `MinAdministratorDelay` to 12 and `WithdrawalDelayMin` to 30 (`vm/constants/embedded_devnet.go:18-20`). The address has no on-chain setter, so SPEC §25.2 requires this check before activation. Then give the console the address: it takes the administrator from the node's chain id, knows ids 1 and 69 only, and on any other chain keeps the Admin area closed, so it could send none of the pauses below. Copy the entry of chain 1 in zeno-console `src/config.ts:57-74` to the testnet's chain id, put this address in it, and build the console.
- **Expected**: the address is the intended Phase 1 administrator, and the binary is not a `devnet` build.
- **Check**: the `go version -m` output shows no `-tags` build setting that contains `devnet`, and the `Commit hash` that `<znnd> version` prints equals the release commit (the release build stamps it and turns off Go's own `vcs.revision`, go-zenon `.github/workflows/znn_builder.yml:114-117`). The source constant at that commit is the intended address. Both are recorded in the run record. With this address connected, the console built above shows the Admin area. After B.6, `getDomainInfo` for domain 1 reads back the registration: B.6 is sent from this address and succeeds only if the binary's `NetworkAdmin` equals it (go-zenon `vm/embedded/implementation/settlement.go:328`). Make that read at once: Settlement takes deposits of user-issued tokens as soon as the domain is registered, and ZNN from the second send of B.9.
- **Rollback or pause**: none. Cut a new binary release if the address is wrong.
- **Devnet**: `not run on devnet`

### A.3 Devnet genesis sporks

- **Call or command**: none. The devnet genesis activates `az`, `htlc`, `dynamic-plasma`, `merkle-state-root`, `embedded-refund` and `offchain-execution` at height 0 and `libp2p` at height 10, and leaves `bridge-liq` inactive (go-zenon `docker/devnet/genesis.json:107-164`). The three sporks Settlement needs all enforce at height 0 (go-zenon `docker/devnet/README.md:73`), so the devnet does not exercise their ordering.
- **Expected**: the devnet nodes accept Settlement blocks from the first momentum.
- **Check**: B.2 finishes and `scripts/devnet.sh status` prints only `ok` lines.
- **Rollback or pause**: none.
- **Devnet**: `devnet only`

### A.4 Roll back or pause the sporks

- **Call or command**: nothing undoes an activated spork. Before the last of Settlement's three sporks is activated, do not activate it: Settlement stays unreachable, and it refuses the pauses too. If `StateRootSpork` is active without `DynamicPlasmaSpork`, still activate `DynamicPlasmaSpork` (A.1). Once all three are activated, wait until they are enforced, pause both scopes globally, and, if B.6 has registered domain 1, set it `PAUSED` (B.11).
- **Expected**: the global pause halts batch submission, every new input, withdrawal relay and release, fee settlement and `CollectReward` (go-zenon `vm/embedded/implementation/settlement.go:1404,1857,2197,2317,1074,1216`). A refused deposit or call returns its value. A pause lapses by itself after `MaxPauseDuration`, 60,480 momentums or 7 days (420 momentums on the devnet build), and the same scope cannot be set again for `PauseCooldown`, 8,640 momentums (60), after it ends. The `PAUSED` status of B.11 does not lapse, and it keeps new value out after the pause has ended.
- **Check**: `embedded.settlement.getPauseState` with params `[]` shows `global` with `submitPaused: true` and `relayPaused: true`, which mean in force now, and `submitEndHeight` and `relayEndHeight`, the heights at which they lapse. After B.11, `getDomainInfo` shows `status` `1`, which is `PAUSED` (go-zenon `vm/embedded/definition/settlement.go:414-417`). Before the human approves each Pause send, the wallet popup's signer equals the A.2 address. The console reports a send signed by any other account as "Published, refused", and it reports a Pause as sent only once `getPauseState` shows it (zeno-console `src/core/admin-service.ts:94-120,204-240`, `src/pages/Admin.vue:123`). The pause holds only once the read shows it.
- **Rollback or pause**: none.
- **Devnet**: `not run on devnet`

## B. Bring-up

On testnet the calls of this stage are sent one at a time. First publish H.1 and do the preparation 1 to 3 of stage E with the administrator's account. Send B.6, B.9, B.10 and, when needed, B.11 from the console's Admin area. The console has no form for B.3 to B.5 and B.7, so send those with znn-typescript-sdk (`embedded.plasma.fuse`, `embedded.settlement.registerExecutor`), B.7 with the pillar's block-producing key. The script after B.11 does it.

### B.1 Wipe the devnet

- **Call or command**: `scripts/devnet.sh wipe`. Skip it on a checkout that has never run `up`: the Compose files it reads are not there yet, and it exits 1.
- **Expected**: the containers, volumes and console state are gone.
- **Check**: `docker ps -a --filter label=com.docker.compose.project=zeno-devnet` lists nothing.
- **Rollback or pause**: none.
- **Devnet**: `devnet only`

### B.2 Bring the devnet up

- **Call or command**: `scripts/devnet.sh up` (zeno-devnet `scripts/devnet.sh:311-349`). In pinned mode it first fetches each `sources.txt` commit that `.sources/` does not hold and prints `fetching <path> at <12-character commit>` for each (`:99`). It then prints `sources: <source root>`, one `<repo>: pinned <7-character commit>` line each for go-zenon, zeno-executor, zeno-console and zeno-contract-sdk-rs, and the two package pins of the devnet's lock, `zeno-client: pinned <commit>` and `znn-typescript-sdk: pinned <commit>` (`:319-323`, `:333-334`, `:155-164`). It runs `npm ci` in zeno-devnet when the install is missing, older than `package.json` or the lock, or links the SDK (`:336-338`). With `ZENO_DEVNET_LOCAL=1` it prints six repository lines instead, zeno-client-ts and znn-typescript-sdk included, each with the checkout's branch and commit, and overlays the local client and SDK builds (`:305-309`, `:324-331`). It then builds the images, starts the nodes and the explorer, starts the console from the zeno-console checkout on `http://127.0.0.1:36003`, sends B.3 to B.10, starts the executor and the gateway, and runs `status` (`:340-348`). Its `preflight` reinstalls a zeno-console install older than its package files with `npm ci` in pinned mode, and refuses one with `ZENO_DEVNET_LOCAL=1` (`:177-183`). `up` restarts a running console whose zeno-console commit or installed packages changed (`:196-207`).
- **Expected**: the command exits 0 after about 20 minutes on a cold machine. Every published port binds to `127.0.0.1`.
- **Check**: `scripts/devnet.sh status` prints only `ok` lines (`scripts/devnet.sh:264-297`, `src/cli.ts:66-122`): `ok container <service>` for each of pillar, pillar2, pillar3, rpc, observer, explorer, executor and gateway, then `ok ports`, `ok console`, `ok node`, `ok configuration`, the `ok conservation:` line and `ok gateway`. `ok ports` means that every host IP the project's containers publish on is `127.0.0.1`. `docker ps --filter label=com.docker.compose.project=zeno-devnet` shows the same.
- **Rollback or pause**: B.1, then B.2 again.
- **Devnet**: `devnet only`

### B.3 Fuse QSR for the administrator

- **Call or command**: `plasma.fuse(admin, 10,000 QSR)` from the administrator (`src/configure.ts:49-53`). No delay.
- **Expected**: the administrator's account has plasma.
- **Check**: `status` prints `ok configuration`, which reports a missing `fuse:admin` otherwise.
- **Rollback or pause**: none.
- **Devnet**: `run by B.2`

### B.4 Fuse QSR for the executor

- **Call or command**: `plasma.fuse(executor, 10,000 QSR)` from the administrator (`src/configure.ts:49-53`). No delay.
- **Expected**: the executor's account has plasma.
- **Check**: `status` prints `ok configuration`.
- **Rollback or pause**: none.
- **Devnet**: `run by B.2`

### B.5 Fuse QSR for the user

- **Call or command**: `plasma.fuse(user, 10,000 QSR)` from the user (`src/configure.ts:49-53`). No delay. Testnet amounts are set in the testnet ticket.
- **Expected**: the user's account has plasma.
- **Check**: `status` prints `ok configuration`.
- **Rollback or pause**: none.
- **Devnet**: `run by B.2`

### B.6 Register domain 1

- **Call or command**: `RegisterDomain` for domain 1 with the fields of `src/devnet.ts:79-89` and `:103-113`, sent by `src/configure.ts:55-57`. They are the same on both networks except the two delays of C.1 and C.2. `RegisterDomain` takes no `stfSpecHash`: Settlement derives it from the other fields (section C notes). The first registration has no delay. In the console's form set the proposer policy to 3, `ROUND_ROBIN`: the form starts it at 0, and it cannot be changed after the registration (zeno-console `src/core/admin-actions.ts:339`, go-zenon `vm/embedded/implementation/settlement.go:424`).
- **Expected**: domain 1 is `ACTIVE` with the delays of C.1 and C.2.
- **Check**: `embedded.settlement.getDomainInfo` as in C.1, with `status` `0`, which is `ACTIVE`, and `proposerPolicy` `3`. On testnet the send comes from the A.2 address, so the read also confirms the administrator gate.
- **Rollback or pause**: B.11.
- **Devnet**: `run by B.2`

### B.7 Register the executor

- **Call or command**: `RegisterExecutor(<executor address>)` from pillar dev1's block-producing address, devnet account index 0 (`src/configure.ts:59-63`, `src/devnet.ts:119-123`), after the administrator fuses 10,000 QSR for that address (`src/configure.ts:49-53`). Settlement takes an executor registration only from an active pillar's block-producing address and applies it at once, with no time challenge (go-zenon 1622f433 `vm/embedded/implementation/settlement.go:1259-1313`).
- **Expected**: the executor set lists the executor as `ACTIVE`.
- **Check**: `status` prints `ok configuration`.
- **Rollback or pause**: first set `PAUSE_SUBMIT` and `PAUSE_RELAY` for domain 1. Both apply at once (go-zenon 1622f433 `vm/embedded/implementation/settlement.go:827-900`, no time challenge) and stop the wrong executor's batches and withdrawals. Then the pillar's block producer registers a replacement executor address, which applies at once. `getPauseState` shows both scopes `true` for domain 1.
- **Devnet**: `run by B.2`

### B.8 Approve the DA mode

- **Call or command**: none. Registering the domain approves `BEST_EFFORT`, the only mode there is (go-zenon `vm/embedded/implementation/settlement.go:402,716-721`).
- **Expected**: domain 1 approves `BEST_EFFORT`.
- **Check**: C.6.
- **Rollback or pause**: none.
- **Devnet**: `run by B.2`

### B.9 Set the ZNN asset limit

- **Call or command**: `SetAssetConfig(1, <ZNN asset id>, MaxBatchWithdrawal)` from the administrator (`src/configure.ts:73-78`), sent twice, `SoftDelay` apart (Conventions). Until the second send, every ZNN deposit is refused.
- **Expected**: ZNN is custodyable on domain 1 with the C.3 limit.
- **Check**: C.3.
- **Rollback or pause**: C.10.
- **Devnet**: `run by B.2`

### B.10 Set the byte prices

- **Call or command**: `SetPeripheryConfig(znnPerByteOfPayload, znnPerByteOfState, fallbackDelay)` from the administrator, with 1,000, 1,000 and 15 on the devnet (`src/configure.ts:79-84`, `src/devnet.ts:43-47`). It is sent twice, `SoftDelay` apart (Conventions). Until the second send, no chunked input can be finalized, no storage bought, and no member but the primary may submit.
- **Expected**: the two prices are the C.4 and C.5 values and the fallback delay is the C.11 value.
- **Check**: C.4, C.5 and C.11.
- **Rollback or pause**: C.9.
- **Devnet**: `run by B.2`

### B.11 Roll back or pause the bring-up

- **Call or command**: set domain 1 `PAUSED` through `RegisterDomain` status, with every other field as `getDomainInfo` returns it: Settlement refuses the call when a fixed field or a delay differs, and the console's form starts `proposerPolicy` at 0 while domain 1 holds 3 (`settlement.go:416-430`, zeno-console `src/core/admin-actions.ts:339`). It applies at once, outside any time challenge (go-zenon `vm/embedded/implementation/settlement.go:462-467`).
- **Expected**: domain 1 accepts no new value: of the inputs, only a `CallL2` with nothing attached still enters, so users can still withdraw (`settlement.go:1399-1418,2891`). Batches and withdrawals continue while the domain is `PAUSED`: a `PAUSED` domain still accepts `SubmitBatch` (go-zenon `vm/embedded/implementation/settlement_test.go:2054`), and a relay does not read the status. `PAUSE_SUBMIT` and `PAUSE_RELAY` (C.10) are the only controls that stop them.
- **Check**: `getDomainInfo` shows `status` `1`, which is `PAUSED`.
- **Rollback or pause**: none.
- **Devnet**: `not run on devnet`

On the devnet the rollback of the whole stage is B.1, then B.2.

### Script for the sends without a console form

It sends the calls of B.3 to B.5, B.7, D.4 and D.5 from an account of a go-zenon key file, such as the block-producing account of a pillar's node. It stops when the node is on another chain than the one you name, asks for the password, shows the sender, sends after a `yes`, and prints whether the contract accepted the call. Save it as `settlement-send.mjs` in a zeno-devnet checkout where `npm ci` has run, since it takes the SDK from there, and run it on a host that may hold the key. The index is the account's place in the key file: for the block-producing address the `Index` in the `Producer` part of the node's `config.json`. The account pays with its fused QSR, or else with proof of work.

```js
// Usage: node settlement-send.mjs <node URL> <chain id> <key file> <index> <call> [argument ...]
//   fuse <address> <whole QSR>       fuses QSR for the address
//   register-executor <address>      from the pillar's block-producing address
//   collect-reward                   from the pillar's reward address
import { readFile } from "node:fs/promises"
import { createInterface } from "node:readline/promises"
import { Writable } from "node:stream"
import { Address, KeyFile, Zenon } from "znn-typescript-sdk"

const [url, chain, file, index, call, ...args] = process.argv.slice(2)
const calls = {
  fuse: (z) => z.embedded.plasma.fuse(Address.parse(args[0]), BigInt(args[1]) * 100_000_000n),
  "register-executor": (z) => z.embedded.settlement.registerExecutor(Address.parse(args[0])),
  "collect-reward": (z) => z.embedded.settlement.collectReward(),
}
const stop = (reason) => {
  console.error(reason)
  process.exit(1)
}
if (!Object.hasOwn(calls, call ?? "")) stop(`the call is one of ${Object.keys(calls).join(", ")}`)

const silent = new Writable({ write: (_chunk, _encoding, done) => done() })
async function ask(question, hidden = false) {
  process.stdout.write(question)
  const lines = createInterface({ input: process.stdin, output: hidden ? silent : process.stdout, terminal: hidden })
  const answer = await lines.question("")
  lines.close()
  return answer
}

Zenon.setChainID(Number(chain))
Zenon.setNetworkID(Number(chain))
const zenon = Zenon.getInstance()
await zenon.initialize(url)
const frontier = await zenon.ledger.getFrontierMomentum()
if (frontier.chainIdentifier !== Number(chain)) stop(`the node is on chain ${frontier.chainIdentifier}, not ${chain}; nothing was sent`)
const { nextFusionPrice } = (await zenon.ledger.getMomentumHeaders(frontier.height, 1)).list[0]
if (nextFusionPrice > 1000) stop(`plasma costs more than usual now (nextFusionPrice ${nextFusionPrice}); nothing was sent, try again when it is back at 1000`)

const password = await ask(`Password of ${file}: `, true)
const store = await KeyFile.setPassword(password)
  .decrypt(JSON.parse(await readFile(file, "utf8")))
  .catch((e) => stop(`\nthe key file did not open with this password: ${e.message}`))
const key = store.getKeyPair(Number(index))
const question = `\n${[call, ...args].join(" ")}\nfrom ${key.address}, momentum ${frontier.height} of chain ${chain}. Type yes to send: `
if ((await ask(question)) !== "yes") stop("nothing was sent")

const block = await zenon.prepareBlock(calls[call](zenon), key)
console.log(`sending ${block.hash}`)
await zenon.ledger.publishRawTransaction(block).catch((e) => {
  // Without a reply the node may hold the block all the same.
  if (!e.outcomeUnknown) stop(`the node refused it: ${e.message}`)
})
for (const end = Date.now() + 600_000; Date.now() < end; ) {
  const sent = await zenon.ledger.getAccountBlockByHash(block.hash).catch(() => null)
  const answer = sent?.pairedAccountBlock?.data.at(-1)
  // A contract's receive ends in 1 when it carried the call out, and in 2 when it refused it.
  if (answer !== undefined) {
    console.log(answer === 1 ? "accepted" : "refused")
    process.exit(answer === 1 ? 0 : 1)
  }
  await new Promise((resolve) => setTimeout(resolve, 5000))
}
stop("no answer after 10 minutes. Do not send it again: the block may still wait. ledger.getAccountBlockByHash finds it once a momentum holds it, and ledger.getUnconfirmedBlocksByAddress before that")
```

## C. Parameters

Phase 1 never activates on mainnet (SPEC §1), so the "pre-mainnet" values are the values the testnet activation uses. The devnet uses the testnet value unless a flow would then not finish in practical time. The testnet keeps today's placeholder ceilings, because SPEC §25.2 and go-zenon `vm/constants/settlement.go:41-43` finalize them before mainnet, which Phase 1 never reaches. Every value below is inside its bound on the build it is for.

Line numbers in the Core bounds column are go-zenon `vm/constants/settlement.go` unless named otherwise. The Check column reads `embedded.settlement` methods over JSON-RPC, so the same check works on testnet with another `URL`:

```
curl -s -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"<method>","params":<params>}' URL
```

| Parameter | Setter | Core bounds | Testnet value | Devnet value | Reason | Check |
|---|---|---|---|---|---|---|
| Withdrawal delay | `RegisterDomain` initial delays (`SetDomainConfig` later) | `WithdrawalDelayMin` 8,640 (30 on the devnet build, `embedded_devnet.go:20`) to `WithdrawalDelayMax` 120,960 (placeholder), `:47,49,129-131` | 8,640 momentums (1 day) | 30 (devnet `WithdrawalDelayMin`) | The Core floor `WithdrawalDelayMin` on a non-devnet build. In Phase 1 it is the administrator's window to see a bad batch and set `PAUSE_RELAY` before its withdrawals release (SPEC §1, §21). At 8,640 every flow's finality wait takes a day, so the devnet must differ. | `getDomainInfo` (`rpc/api/embedded/settlement.go:208`), params `[1]`, field `withdrawalDelay` |
| Runtime-upgrade delay | `RegisterDomain` initial delays (`SetDomainConfig` later) | At least `MinRuntimeUpgradeDelay` 17,280 (60 on the devnet build, `embedded_devnet.go:26`) and the domain's withdrawal delay, at most `WithdrawalDelayMax` 120,960 (`IsRuntimeUpgradeDelayValid`, `:62,162-164`) | 17,280 momentums (2 days) | 60 (devnet `MinRuntimeUpgradeDelay`) | The Core floor on a non-devnet build. It is the users' window to exit before a `runtimeConfig` change (Phase 2 SPEC §6). `flow:runtime-config` waits it twice, so the devnet must differ. | `getDomainInfo`, params `[1]`, field `runtimeUpgradeDelay` |
| `MaxBatchWithdrawal` (domain 1, ZNN) | `SetAssetConfig` | `MaxBatchWithdrawalFloor` 1 to `MaxBatchWithdrawalCeiling` 100,000,000,000,000 (1,000,000 ZNN, placeholder), `:74,76,141-146` | 100,000,000,000 (1,000 ZNN) | same | Bounds what one dishonest batch can release (SPEC §1). Core refuses any later decrease (SPEC §23), so it starts at the smallest value above honest per-batch use and only rises. A raise waits `MinAdministratorDelay` instead of `SoftDelay`. | `getAssetInfo` (`:449`), params `[1, "0000000000000000000000000000000000000000000014e66318c6318c6318c6"]`, field `maxBatchWithdrawal` |
| `znnPerByteOfPayload` | `SetPeripheryConfig` | `ZnnPerByteOfPayloadFloor` 1 to `ZnnPerByteOfPayloadCeiling` 100,000,000 (placeholder), `:119,121,181-186` | 1,000 base units per byte | same | Testnet ZNN has no market value, so the price only deters spam: a 256 KiB deploy costs 2.62 ZNN. The measured-cost derivation of SPEC §32 is a mainnet requirement. | `getPeripheryConfig` (`:383`), params `[]`, field `znnPerByteOfPayload` |
| `znnPerByteOfState` | `SetPeripheryConfig` | `ZnnPerByteOfStateFloor` 1 to `ZnnPerByteOfStateCeiling` 100,000,000 (placeholder), `:122,124,190-195` | 1,000 base units per byte | same | Same reason. One 96-byte balance leaf costs 0.00096 ZNN. | `getPeripheryConfig`, params `[]`, field `znnPerByteOfState` |
| Fallback delay `T` | `SetPeripheryConfig` | `FallbackDelayMin` 60 to `FallbackDelayMax` 2,160 (6 and 15 on the devnet build, `embedded_devnet.go:23-24`), `:99,103,135-137` | 180 momentums (30 minutes) | 15 (devnet `FallbackDelayMax`) | How long a domain's inputs wait with no batch accepted before any active member may submit. 180 is the value of Phase 2 SPEC §6.2. On the devnet a fee epoch is 60 momentums, so `T` must be shorter for a fallback to open in it. | `getPeripheryConfig`, params `[]`, field `fallbackDelay` |
| Approved DA modes (domain 1) | `RegisterDomain` sets it | none: a set of DA mode values, not a bounded number | `[BEST_EFFORT]` | same | The Phase-1 DA mode the executor serves. | `getDomainInfo`, params `[1]`, field `approvedDAModes` |
| `max_input_gas` (domain 1) | `RegisterDomain`, in `runtimeConfig` | below 2^63 − 1 (`IsInputGasInBounds`, `:169-171`) | 100,000,000 | same | Ticket E2-29 set it on the reference hardware: one input runs for at most about 0.7 s and a worst-case batch of 64 for about 43 s (SPEC §25.1). A later change is a `runtimeConfig` change and waits the runtime-upgrade delay. | `getDomainInfo`, params `[1]`, field `runtimeConfig`: base64 of the encoded `RuntimeConfig`, which the SDK's `decodeRuntimeConfig` reads |
| Network administrator address | none: build-time `types.NetworkAdmin` | none | the address in the released binary (go-zenon `common/types/address.go:116`), confirmed in A.2 | devnet index 1, `z1qq6eg8n43g032hanpsfp02qcdmv7zfj3y2lt5d` (`common/types/address_devnet.go:9`) | SPEC §25.2 requires confirming the released binary's address before activation, since it has no on-chain setter. | no RPC read: on testnet the `go version -m` result and the source constant of A.2 (go-zenon `address.go:116`), on the devnet `address_devnet.go:9` |

Also recorded here:

- `MaxBatchMint` (SPEC §25.2, reserved): not set, because ESCROW is the only custody mode and nothing reads it (`:112-116`).
- `MinAdministratorDelay` / `MinSoftDelay`: 17,280 / 8,640 on a non-devnet build; 12 / 6 on the devnet build (`vm/constants/embedded_devnet.go:18-19`), so a two-step admin call takes about 2 minutes.
- `MaxPauseDuration` / `PauseCooldown`: 60,480 / 8,640 on a non-devnet build; 420 / 60 on the devnet build (`embedded_devnet.go:27-28`).
- `FeeEpochMomentums` / `UpdateMinNumMomentums`: 8,640 / 300 on a non-devnet build; 60 / 30 on the devnet build, so `flow:fees` settles an epoch in about 15 minutes.
- Domain 1 registration fields: `src/devnet.ts:63-113`, identical on both networks except the two delays. Settlement derives domain 1's `stfSpecHash` from them on both networks, and `getDomainInfo` returns it; the testnet run record holds the value. The executor's `workers[].stfSpecHash` is a separate, required setting that only tags the worker's snapshots: a worker refuses to load a snapshot tagged with another value (zeno-executor `internal/state/snapshot.go:266`), so it stays the same for the life of a domain directory. The devnet sets the placeholder `00…01` there (zeno-devnet `src/devnet.ts:34-36`), which is devnet only and never used on testnet. On testnet set it once, to the `stfSpecHash` `getDomainInfo` returns after B.6, and keep it when the `runtimeConfig` changes.
- Fused QSR: 10,000 QSR each for admin, executor, user and pillar dev1's block producer on the devnet (`src/devnet.ts:57`, `src/configure.ts:49-53`); testnet amounts are not run on devnet.

### C.1 Withdrawal delay

- **Call or command**: the `withdrawalDelay` of B.6.
- **Expected**: 30 on the devnet, 8,640 on testnet.
- **Check**: the table's `getDomainInfo` read, field `withdrawalDelay`.
- **Rollback or pause**: C.9.
- **Devnet**: `run by B.6`

### C.2 Runtime-upgrade delay

- **Call or command**: the `runtimeUpgradeDelay` of B.6.
- **Expected**: 60 on the devnet, 17,280 on testnet.
- **Check**: the table's `getDomainInfo` read, field `runtimeUpgradeDelay`. `status` also prints `ok configuration`, which reports a conflict otherwise.
- **Rollback or pause**: C.9.
- **Devnet**: `run by B.6`

### C.3 `MaxBatchWithdrawal`

- **Call or command**: the `SetAssetConfig` of B.9.
- **Expected**: 100,000,000,000 on both networks.
- **Check**: the table's `getAssetInfo` read, field `maxBatchWithdrawal`.
- **Rollback or pause**: C.10.
- **Devnet**: `run by B.9`

### C.4 `znnPerByteOfPayload`

- **Call or command**: the `SetPeripheryConfig` of B.10.
- **Expected**: 1,000 on both networks.
- **Check**: the table's `getPeripheryConfig` read, field `znnPerByteOfPayload`.
- **Rollback or pause**: C.9.
- **Devnet**: `run by B.10`

### C.5 `znnPerByteOfState`

- **Call or command**: the `SetPeripheryConfig` of B.10.
- **Expected**: 1,000 on both networks.
- **Check**: the table's `getPeripheryConfig` read, field `znnPerByteOfState`.
- **Rollback or pause**: C.9.
- **Devnet**: `run by B.10`

### C.6 Approved DA modes

- **Call or command**: the approval of B.8.
- **Expected**: `[BEST_EFFORT]` on both networks. The read returns the number, so `[0]` means `[BEST_EFFORT]`.
- **Check**: the table's `getDomainInfo` read, field `approvedDAModes`.
- **Rollback or pause**: none.
- **Devnet**: `run by B.8`

### C.7 `max_input_gas`

- **Call or command**: the `runtimeConfig` of B.6.
- **Expected**: 100,000,000 on both networks.
- **Check**: the table's `getDomainInfo` read, field `runtimeConfig`, decoded.
- **Rollback or pause**: a `RegisterDomain` with another `runtimeConfig`, sent again once the runtime-upgrade delay has passed.
- **Devnet**: `run by B.6`

### C.8 Network administrator address

- **Call or command**: none. It is a build-time constant (A.2).
- **Expected**: the devnet build carries index 1, `z1qq6eg8n43g032hanpsfp02qcdmv7zfj3y2lt5d`. The testnet build carries the address confirmed in A.2 and is not a `devnet` build.
- **Check**: on the devnet, read go-zenon `common/types/address_devnet.go:9` at the commit in the run record. On testnet, repeat the A.2 `go version -m` check on the binary and read `address.go:116`.
- **Rollback or pause**: none. Cut a new release.
- **Devnet**: `run`

### C.9 Roll back a parameter

- **Call or command**: send the setter with the earlier value, wait for its delay, and send it again (Conventions). A shorter delay waits out the delay it replaces.
- **Expected**: the earlier value is back.
- **Check**: the table's read for that parameter.
- **Rollback or pause**: none.
- **Devnet**: `not run on devnet`

### C.10 Roll back `MaxBatchWithdrawal`

- **Call or command**: Core refuses any decrease, so pause with `PAUSE_RELAY` for domain 1.
- **Expected**: no withdrawal relays or releases, until the pause is lifted or lapses. It lapses after 60,480 momentums (420 on the devnet build) and cannot be set again for 8,640 (60) after it ends.
- **Check**: `getPauseState` shows `relayPaused: true` for domain 1, and in `relayEndHeight` the height at which it lapses. Before the human approves the send, the wallet popup's signer equals the A.2 address. The console reports a send signed by any other account as "Published, refused", and it reports the Pause as sent only once `getPauseState` shows it. The pause holds only once the read shows it.
- **Rollback or pause**: none.
- **Devnet**: `not run on devnet`

### C.11 Fallback delay `T`

- **Call or command**: the `SetPeripheryConfig` of B.10.
- **Expected**: 15 on the devnet, 180 on testnet.
- **Check**: the table's `getPeripheryConfig` read, field `fallbackDelay`.
- **Rollback or pause**: C.9.
- **Devnet**: `run by B.10`

## D. Executor and gateway

### D.1 Executor start and catch-up

- **Call or command**: `scripts/devnet.sh:246-262` sends the missing configuration, starts the executor and the gateway, and waits up to 5 minutes for `zeno_getHead` to return `OK`. On testnet, start an executor built without `-tags devnet` (zeno-executor `docs/executor.md:8`). The devnet images carry that tag, and with it a fee epoch is 60 momentums, so on testnet they would compute the wrong primary once the set has two members. The node that the executor reads runs with `StateTreeArchive = true`, set before domain 1's first batch, as the devnet's `rpc` node does (zeno-devnet `README.md:82`). A default node keeps about 2 days of state, so it is enough only while the domain is younger than that. If the network's `libp2p` spork is enforced, a node that starts with an empty data folder finds no peer and stays at height 1 until its `config.json` has, under `Net`, `"P2PBackend": "libp2p"` (go-zenon `node/config.go:211-216`) and `BootstrapPeers` with libp2p addresses of the network, since the release has none built in (`p2p/config.go:49-51`). Its `MinPeers`, 8 by default, must not be above the number of peers it can have, or it does not sync (`protocol/sync.go:187-190`).

  The example configurations are the devnet's (zeno-devnet `config/executor.json`, zeno-executor `docker/executor.json`). On testnet these fields differ (zeno-executor `docs/executor.md:14-31`):
  - `networkName`: `testnet`, in the executor of every pillar and in every gateway. The name goes into the chain id that contracts see and into every contract id (Phase 2 SPEC §C.3). The only check of it is at start, where `mainnet` needs a node on chain 1 and any other name a node on another chain, so nothing tells `testnet` from `devnet`. The first accepted batch with a successful deploy decides the name for good. An executor with another name halts at that batch with `does not reproduce Settlement's accepted entry`, and a re-sync halts there again. Correct `networkName` first, then remove the domain's directory and re-sync. If the name and the build match those of the other executors, treat the accepted batch as bad and pause (A.4).
  - `executorAddress`, `pillarName` and `submissionKeySource`: the address registered in B.7, its pillar's name and the address's own key. The devnet's key is public.
  - `znndEndpoint`: `https`, or `http` on a loopback IP address, and no `allowPlaintextZnndEndpoint`.
  - `confirmationDepth`: 10, as in zeno-executor's example. A reorg deeper than this value halts the domain, and the devnet uses 3.
  - `workers[].stfSpecHash`: from `getDomainInfo` after B.6 (section C notes).
- **Expected**: `gateway OK`.
- **Check**: `scripts/devnet.sh status` prints `ok container executor`, `ok container gateway` and `ok gateway`. On testnet the executor's log has the line `runtime: executor … registered domain 1 …, ready at momentum height …` (zeno-executor `runtime/runtime.go:281`).
- **Rollback or pause**: D.3.
- **Devnet**: `run by B.2`

### D.2 Stand up the public gateway

- **Call or command**: start the gateway of Ticket E2-22 with `gateway -config <file>` (zeno-executor `docs/gateway.md:5-38`), after H.1 is published. It is built without `-tags devnet`, and its node keeps every state version (D.1). `networkName`, `znndEndpoint`, `allowPlaintextZnndEndpoint` and `confirmationDepth` are as in D.1. With a wrong name other than `mainnet` the gateway still answers `OK`, but its previews run under a wrong chain id. Leave out the devnet's `simulation.allowUnisolated`. Without previews, set `simulation.enabled` to `false` and run the gateway as its own non-root uid (zeno-executor `docs/gateway.md:36`). With previews it needs root on Linux with `simulation.uid`, cgroup v2 limits and network namespaces (`docs/gateway.md:25-26`). The devnet's `listenAddress` `0.0.0.0` serves plain HTTP on every interface, so listen on loopback behind a TLS proxy that limits connections and requests per client (zeno-executor `docs/gateway-api.md:66`). On a host without the executor's directory, set `source` to `REMOTE`, with the URL of a gateway that runs beside an executor in `upstreams`, in place of `executorStoragePath`. List the console's origin in the gateway's `allowedOrigins` and in the node's `WSOrigins`: both refuse a browser from any other origin, and the check below, sent with `curl`, does not show it.
- **Expected**: the public gateway serves domain 1 with status `OK`. It opens only after the H.1 disclosure is public, because E and F take deposits.
- **Check**: `zeno_getHead` returns `OK` from the public endpoint, and `zeno_chainInfo` returns `networkName` `testnet`, both with params `[1]`. The second read shows the name of this gateway only: compare the executors' configurations by hand.
- **Rollback or pause**: D.3.
- **Devnet**: `not run on devnet`

### D.3 Replace the executor or recover from a crash

- **Call or command**: the executor-replacement and crash-recovery flows of F.9 (`npm run flow:executor-replacement`, `npm run flow:crash-recovery`), which drive the devnet only. On testnet, the rollback of B.7 replaces the executor, and a crashed executor is started again on the same `storagePath`.
- **Expected**: both flows end with `PASS`.
- **Check**: the flow output, and `scripts/devnet.sh status` afterwards. On testnet, the executor runs and its log says nothing of `HALTED` or `CONFIG_ERROR` since the start, D.2's `zeno_getHead` from a gateway beside it returns `OK`, and the next batch of its turn names its pillar as `executorPillar` in `getBatch`. The log line of D.1 is not enough, because it comes before an executor has caught up. Nor is `OK` alone: it says that the executor has rebuilt every accepted batch, and stays when the executor stops until another batch is accepted.
- **Rollback or pause**: none.
- **Devnet**: `run`

### D.4 Add another pillar's executor

- **Call or command**: any active pillar may register an executor, without the administrator (B.7), and no call removes a member again (Phase 2 SPEC §16.2). In each fee epoch, 8,640 momentums, one member submits the domain's batches (Phase 2 SPEC §6.2). While that member does not run, or has not caught up, an input of its turn waits for the fallback delay `T` (C.11), 180 momentums or about half an hour. So the operator of the new executor registers last, and not before `getPeripheryConfig` returns the values of B.10: until then no other member may step in, and the domain would stand still for the rest of the epoch.
  1. Set up a node as in D.1, with `StateTreeArchive = true` from its first start, and let it sync.
  2. Start the executor with the fields of D.1: the operator's own `executorAddress`, `pillarName` and key, and the same `networkName` as the other executors. It follows the domain without a registration, rebuilds every accepted batch and submits none.
  3. Start a gateway beside it, with `source` `LOCAL` (D.2). Wait until its `zeno_getHead` returns `OK` and a `latest.batchId` one below the `inputCursor.nextBatchId` that `getDomainInfo` returns. A domain without a batch has nothing to compare. Then check that the executor still runs and that its log says nothing of `HALTED` or `CONFIG_ERROR`.
  4. Fuse QSR for the executor's address and for the pillar's block-producing address, as in B.4 but from any account. Then send `RegisterExecutor(<executor address>)` from the block-producing address (B.7), with the script after B.11. It applies at once and can move the turn to the new member in the running epoch.
- **Expected**: the members take turns by epoch, and each executor follows the batches of the others.
- **Check**: `getExecutorSet` lists the new member with `status` 0, which is `ACTIVE`, and not `timedOut`. In its epochs `getBatch` names its pillar as `executorPillar`. In the others its log says `is not the primary … and the fallback is not open` when a batch is due.
- **Rollback or pause**: none, since no call removes a member. When another executor submits in the fallback after the member has held its turn for `T`, the member is marked `timedOut` and left out for the rest of that epoch and the whole next one. Then it gets a turn again, and if it still does not run, the wait comes back. During the first 8,640 momentums after the domain's registration, or after its return from `PAUSED` (B.11), nobody is marked, and every batch of such a turn waits (go-zenon `vm/embedded/implementation/settlement.go:989-991`). So keep the executor running, or register the address of one that runs for the same pillar: it applies at once, and the old address can submit nothing from then on. That also stops a wrong executor. If its batches are in doubt, ask the administrator to pause first (B.7).
- **Devnet**: `not run on devnet`

### D.5 Collect an executor's fees

- **Call or command**: `CollectReward()` from the pillar's reward address, `withdrawAddress` in `embedded.pillar.getAll`, with the script after B.11, since the console has no form for it. The fees of a batch go to the pillar that submitted it. Settlement settles them by fee epoch, with the first `Update` after the epoch has ended and its last batch is final, up to about a day after the epoch. It burns 30% and credits the rest to the reward address that the pillar has at that moment (go-zenon `vm/constants/settlement.go:31`, `vm/embedded/implementation/settlement.go:1064-1146`). After a change of that address, collect the earlier credit from the old one. A pillar that is no longer active by then gets nothing.

  The pillars send `Update` by themselves, but only with fused QSR on their block-producing address: 25 to 35 for each of the six contracts they update, and more while `nextFusionPrice` is up (go-zenon `pillar/worker_updater.go:113-125`). If no pillar has it and nobody else sends `Update`, no fees are settled, and no pillar, stake or sentinel rewards either. A pillar without it logs `failed to update embedded-contract` with `not enough plasma on account`.
- **Expected**: Settlement sends the credited ZNN to the reward address, which receives it like any transfer. With nothing credited it refuses the call.
- **Check**: in `getFeeInfo`, `totalFeesCredited` grows when an epoch settles, and `totalRewardsCollected` by the amount collected. No read returns the credit of one address.
- **Rollback or pause**: none. A global `PAUSE_RELAY` holds both back while it is in force (A.4).
- **Devnet**: `run by F.9`

## E. Vault deployment

Preparation, done once by the human before E.1:

1. In nom-webwallet `feature/wallet-connect` at the commit in the run record: `npm install`, `npm run build:extension`, load `dist-extension/` unpacked in Chrome. No `.env` is needed, because the console uses the injected provider, not WalletConnect.
2. Devnet only: in the wallet, import the devnet mnemonic (`src/devnet.ts:115-117`) with any password, add accounts until index 1 and 8 show, and set chain id 69, network id 69, node `ws://localhost:35998`. The devnet mnemonic and every key in zeno-devnet are public. They must never hold testnet funds. On testnet the operator uses the operator's own accounts and the testnet chain id and node.
3. Devnet only for the values: in the console at `http://127.0.0.1:36003` (zeno-devnet `scripts/devnet.sh:20-25`), the same network in the network indicator; gateway `http://127.0.0.1:35999` and domain 1 in Settings. On testnet use the console built in A.2, which knows the testnet's administrator, and set in the network indicator the WebSocket URL of the testnet's node (`ws` or `wss`), its chain id, and the same number as network id. The node's `WSOrigins` lists the console's origin already for B.6, since by default it admits `http://localhost` and the node's own host name only (go-zenon `rpc/server/websocket.go:87-92`). It also listens on `127.0.0.1` only until `WSHost` is set (`node/defaults.go:47`). The wallet publishes through the node set in the wallet, and as a browser extension it connects with an origin of its own, `chrome-extension://<id>`, so that node lists this one too; no rehearsal has used the wallet with a restricted node. After D.2, set the gateway's URL in Settings.
4. Keep Chrome out of macOS native fullscreen (nom-webwallet `README.md:78`), and expect an unlock prompt after 30 idle minutes.
5. Keep `vault.wasm`, `vault.interface.json`, `vault-testhook.wasm` and `vault-testhook.interface.json` from `zeno-contract-sdk-rs/examples/vault/artifacts/` to hand.

No scripted flow runs during E.1 to F.8, since the wallet and the flows both send from index 8. After the steps named in the run record the tester runs `scripts/devnet.sh status` and records the `conservation` line. That line checks the domain 1 ZNN and fee counters, and checks Settlement's balance of each token against what it owes for custody and unpaid fees, with each token's surplus (zeno-devnet `src/devnet.ts:380-382`, `:429-449`, `src/cli.ts:97-98`).

The `/tx` page shows the stages Published, Received, Executed, Submitted and Finalized (zeno-console `src/components/SendStages.vue:10-19`). This runbook names them by those labels, with the gateway tag in brackets: Executed (`pending`), Submitted (`latest`), Finalized (`finalized`).

The ZNN asset id is `0000000000000000000000000000000000000000000014e66318c6318c6318c6` (zeno-docs `artifacts/serialization-conformance-v1.json:107`). The index 9 address is `z1qqcam4ycu0ta8333hx38r5j2z3ry9jjfxkc7t5` (go-zenon `docker/devnet/README.md:245`).

The record notes per send:

- Input sends (E.2's Finalize, E.3, F.1, F.2's Finalize and BuyStorage, F.3, F.4): the human opens each send's `/tx` page and records the stage reached, the receipt badge and whether any field shows "(unchecked)". Finalized with a Verified badge and no "(unchecked)" mark is the evidence that the receipt passed the console's check at `finalized`. The tester reads `zeno_getReceipt` for each send and records the stage reached, `pending`, `latest` or `finalized`, with `verified` and the status.
- L1-only sends (the Start and chunks of E.2 and F.2, F.6 Relay and Release, F.8 Pause and Resume) end at Received on the `/tx` page, which shows no Executed step for them (zeno-console `src/components/SendStages.vue:21`). A Start and its chunks stage a payload in Settlement and are not inputs, so they have no receipt. For F.6 and F.8 the record notes Received plus one Settlement read by the tester, named in the step.
- F.6's Relay is root-checked: the Withdrawals view rebuilds the outbox root from the inclusion proof and matches it to Settlement's batch before it sends (zeno-console `src/core/withdrawal-read-service.ts:90-112`).

The `/tx` page checks each receipt with the zeno-client-ts receipt verifier (zeno-client-ts `src/gateway/verify.ts:587`, zeno-console `src/core/tx-tracker-service.ts:197`). At every stage it binds the receipt to the node's copy of the send block. From Submitted on it also checks the receipt against the batch Settlement accepted, and its return data, events and outbox items against the receipt's roots. So the receipt and proof criterion covers console-run inputs as well as the scripted flows.

### E.1 Connect the wallet

- **Call or command**: the human connects the wallet on index 8 in the console.
- **Expected**: the console shows the index 8 address and the devnet network, or on testnet your own address and the testnet.
- **Check**: `scripts/devnet.sh status` prints only `ok` lines. On testnet, the console's `/domains/1` page shows the status `OK`, which it reads from the gateway (zeno-console `src/pages/DomainLayout.vue:61`).
- **Rollback or pause**: none.
- **Devnet**: `run`

### E.2 Deploy the vault

- **Call or command**: the human opens `/deploy` and deploys `vault.wasm` as immutable (Start, each chunk, Finalize).
- **Expected**: Start and each chunk reach Received. Finalize reaches Executed (`pending`), Submitted (`latest`) and Finalized (`finalized`), and its `/tx` page reaches Finalized with the receipt badge Verified. The success link opens `/contracts/1/<id>`, and the console's code hash equals `vault.hashes.json` `code_hash`. The Finalize receipt's `codeHash` equals `vault.hashes.json` `instrumented_code_hash`.
- **Check**: the human opens the `/tx` page of Finalize from `/domains/1/inputs` and records Finalized with a Verified badge. The tester reads `zeno_getReceipt` for the Finalize send (status SUCCESS, `verified: true`) and `status` `conservation`.
- **Rollback or pause**: E.4.
- **Devnet**: `run`

### E.3 Buy storage

- **Call or command**: the human opens the Manage tab of the vault and buys 96 bytes of storage.
- **Expected**: the send reaches Executed (`pending`), Submitted (`latest`) and Finalized (`finalized`), and the `/tx` page reaches Finalized with the receipt badge Verified.
- **Check**: the human waits for Received before F.1, because the purchase is sent before the deposit, and returns to the `/tx` page for Finalized. The tester reads `zeno_getReceipt` at `latest`, then at `finalized`, and `status` `conservation`.
- **Rollback or pause**: none.
- **Devnet**: `run`

### E.4 Pause and replace a defective vault

- **Call or command**: the vault has no pause or owner (zeno-contract-sdk-rs `examples/vault/src/lib.rs`), so the only controls are domain-wide: `PAUSE_SUBMIT`, `PAUSE_RELAY` or domain status `PAUSED` (A.4, B.11). They reach every contract in domain 1, not one vault: `PAUSE_SUBMIT` stops all of them, `PAUSE_RELAY` stops every withdrawal, the defective vault's included, and `PAUSED` stops new value and deploys, while calls with nothing attached still run. A deploy needs both `PAUSE_SUBMIT` lifted and the status `ACTIVE`, so restore them before you deploy the fixed vault as a new contract. The vault is immutable.
- **Expected**: users move to the new vault. An immutable vault leaves users only its own methods. If the defect blocks them, users cannot exit the defective vault, and the new contract starts with its own state and balances.
- **Check**: the new vault's `/contracts/1/<id>` page.
- **Rollback or pause**: none.
- **Devnet**: `not run on devnet`

## F. Smoke flows

### F.1 Deposit

- **Call or command**: the human opens the Manage tab of the E.2 vault and deposits 1 ZNN.
- **Expected**: the send reaches Executed (`pending`), Submitted (`latest`) and Finalized (`finalized`), and the `/tx` page reaches Finalized with the receipt badge Verified.
- **Check**: the tester reads `zeno_getReceipt` at `latest`, then at `finalized`, `getAssetInfo(1, ZNN)` `totalDeposited`, and `status` `conservation`.
- **Rollback or pause**: none.
- **Devnet**: `run`

### F.2 Deploy the test vault

- **Call or command**: the human deploys `vault-testhook.wasm` and buys it 96 bytes of storage. It is the only artifact with a payable method (`claim_partial`).
- **Expected**: Start and each chunk reach Received. Finalize and the storage purchase reach Executed (`pending`), Submitted (`latest`) and Finalized (`finalized`), and their `/tx` pages reach Finalized with the receipt badge Verified. The Finalize receipt's `codeHash` equals `vault-testhook.hashes.json` `instrumented_code_hash`.
- **Check**: the tester reads `zeno_getReceipt` for the Finalize and BuyStorage sends and `status` `conservation`.
- **Rollback or pause**: none. Never deploy `vault-testhook` on a public network.
- **Devnet**: `devnet only`

### F.3 Payable call with refund

- **Call or command**: the human opens the Call tab of the test vault and calls `claim_partial(50000000)` with a 2 ZNN deposit, so 1.5 ZNN is refunded to the outbox.
- **Expected**: the send reaches Executed (`pending`), Submitted (`latest`) and Finalized (`finalized`), and the `/tx` page reaches Finalized with the receipt badge Verified.
- **Check**: the tester reads `zeno_getReceipt` at `latest`, then the batch's `isFinalized` and the receipt at `finalized`.
- **Rollback or pause**: none.
- **Devnet**: `devnet only`

### F.4 Withdrawal call

- **Call or command**: the human opens the Call tab of the E.2 vault and calls `withdraw(<ZNN asset id>, 50000000, <index 9 address>)`. On testnet the recipient is an address of your own, because the key of index 9 is public.
- **Expected**: the send reaches Executed (`pending`), Submitted (`latest`) and Finalized (`finalized`), and the `/tx` page reaches Finalized with the receipt badge Verified.
- **Check**: the tester reads `zeno_getReceipt` at `latest`, then the batch's `isFinalized` and the receipt at `finalized`. On testnet, where F.3 and F.5 to F.7 are skipped, the executor then relays and releases the withdrawal, and `getAssetInfo` shows `totalReleased` up by its amount.
- **Rollback or pause**: none.
- **Devnet**: `run`

### F.5 Stop the executor

- **Call or command**: once the receipts of F.3 and F.4 both read `latest`, the tester runs `docker stop $(docker ps -q --filter label=com.docker.compose.project=zeno-devnet --filter label=com.docker.compose.service=executor)`, so the executor cannot relay first. The executor relays and releases on its own (zeno-executor `internal/supervisor/relay.go:81`), so the console's Relay and Release are reachable only with it stopped.
- **Expected**: the executor container is stopped.
- **Check**: `docker stop` exits 0 before either batch's `finalizeAt`, and `getReleaseQueue(1, 0, 10)` is empty. From F.5 to F.7 `status` prints `FAIL container executor`, which is expected.
- **Rollback or pause**: F.7.
- **Devnet**: `devnet only`

### F.6 Relay and release

- **Call or command**: once the batch or batches of F.3 and F.4 show Finalized (30 momentums after Submitted), the human connects index 8, opens `/withdrawals`, turns "Mine only" off, and relays the F.3 refund (150,000,000 to index 8) and the F.4 withdrawal (50,000,000 to index 9). The view lists every withdrawal of the selected domain, and any account may relay any withdrawal. The human then releases once. One Release pays every entry in the queue.
- **Expected**: Relay is root-checked in the console. After the first Relay, `getReleaseQueue(1, 0, 10)` lists the F.3 refund. After the second, it lists both outbox ids. After Release, `getReleaseQueue` is empty, `totalReleased` rose by both amounts and `pendingWithdrawalReserve` is 0 (`rpc/api/embedded/settlement.go:481,449`).
- **Check**: the tester runs `getReleaseQueue(1, 0, 10)` after each Relay, then `getReleaseQueue` and `getAssetInfo` after Release. The `/tx` page of each Relay and Release ends at Received, so the record notes Received plus the read.
- **Rollback or pause**: none.
- **Devnet**: `devnet only`

### F.7 Restart the executor

- **Call or command**: the tester runs `scripts/devnet.sh config`, which starts the executor and waits for the gateway.
- **Expected**: `gateway OK`.
- **Check**: `scripts/devnet.sh status` prints only `ok` lines.
- **Rollback or pause**: none.
- **Devnet**: `devnet only`

### F.8 Pause and resume

- **Call or command**: the human switches the wallet to index 1, opens the Admin view, confirms that the approval popup shows the index 1 address, and approves a `PAUSE_SUBMIT` Pause for domain 1. After the pause reads back, the human resumes it the same way. The approval popup shows and signs with the account that was active when the request arrived (nom-webwallet `src/sw/router.ts:182-199`, `src/core/composables/useDappApprovals.ts:111-157`). Settlement refuses a Pause from any other account with no descendant block, and the console then reports "Published, refused".
- **Expected**: the `/tx` page of each send ends at Received, with no Executed step, because the sends never reach the domain. The Admin view reports each send only once `getPauseState` shows the change. After Pause, `getPauseState` lists domain 1 with `submitPaused: true` and `relayPaused: false`. After Resume, `submitPaused: false` (`rpc/api/embedded/settlement.go:343-380`). `getPauseState` lists every registered domain. The same scope cannot be paused again for 60 momentums on the devnet, 8,640 on testnet. For that day only a global pause can stop domain 1's submissions.
- **Check**: the tester runs `getPauseState` after each send. The wallet popup's signer equals the A.2 address before approval, and the pause holds only once `getPauseState` shows it.
- **Rollback or pause**: F.10.
- **Devnet**: `run`

### F.9 Scripted flows

- **Call or command**: `npm run flows`, the twenty-one flows in order.
- **Expected**: every flow ends with `PASS`. The command stops at the first failure: re-run that flow alone once, then run the ones after it by name. Once `flow:round-robin` has run, most other flows, D.3's two and `flow:pause` among them, refuse to start until B.1 and B.2 are run again.
- **Check**: the flow output, and `scripts/devnet.sh status` after the last flow.
- **Rollback or pause**: F.10.
- **Devnet**: `devnet only`

### F.10 Resume a paused domain

- **Call or command**: resume `PAUSE_SUBMIT` in the Admin view. `flow:pause` also clears a pause it left, as long as `flow:round-robin` has not run.
- **Expected**: `getPauseState` shows domain 1 `submitPaused: false`.
- **Check**: `getPauseState`.
- **Rollback or pause**: none.
- **Devnet**: `run`

## G. Acceptance checks

### G.1 zeno-executor CI steps

- **Call or command**: at the zeno-executor commit `up` prints, with go-zenon at the commit its `go.mod` pins in `../../zenon-network/go-zenon`, `{ go version && ./scripts/check-go-zenon.sh && go build ./... && go vet ./... && go test ./... && go test -tags devnet -count=1 -run '^TestDevnetBuild' ./internal/znnd/ ./internal/supervisor/ ./internal/gateway/ ./worker/ && ./scripts/check-go-zenon-test.sh; }`, the CI job's steps (`.github/workflows/ci.yml:49-55`). The §31 suites run in `./internal/codec` (serialization), `./plugins/wasm` (execution) and `./internal/state` (SMT).
- **Expected**: exit 0.
- **Check**: the log shows every package `ok`. It is the evidence that the §31 suites pass at that commit. The suites sync to disk thousands of times. On a slow disk a package can reach Go's limit of 10 minutes, which prints `panic: test timed out`, so put `TMPDIR` on a memory disk that only its owner can write to.
- **Rollback or pause**: none.
- **Devnet**: `run`

### G.2 zeno-executor CI run

- **Call or command**: `gh run list --repo <origin of zeno-executor> --workflow ci --commit <sha> --json conclusion,url`
- **Expected**: CI runs on pushes to `main` and on pull requests (`ci.yml:3-7`), so the released commit has a run and a commit of another branch without a pull request has none.
- **Check**: a run with conclusion `success` for the released commit closes the "in the executor's CI" part of the §31 criterion. An empty list leaves it open. zeno-executor f229340 has one: https://github.com/Zeno-L2/zeno-executor/actions/runs/50496731502
- **Rollback or pause**: none.
- **Devnet**: `run`

### G.3 go-zenon tests

- **Call or command**: at the go-zenon commit `up` prints, `go test -timeout 60m ./common/trie/... ./vm/embedded/... ./vm/constants/...`. `vm/embedded/tests` can take longer than Go's limit of 10 minutes, and the node's CI allows it 60 (go-zenon `.github/workflows/test.yml:83-91`).
- **Expected**: exit 0.
- **Check**: every package `ok`.
- **Rollback or pause**: none.
- **Devnet**: `run`

### G.4 go-zenon devnet-build tests

- **Call or command**: `go test -tags devnet ./vm/constants/...`
- **Expected**: exit 0.
- **Check**: every package `ok`.
- **Rollback or pause**: none.
- **Devnet**: `run`

## H. Trust-model disclosure

### H.1 Publish the disclosure

- **Call or command**: publish the SPEC §1 statement that Phase 1 is unbonded attestation on testnet, not trustless execution, with the SPEC §26 DA and trust limits. Both texts speak of a single executor, and §1 of one that the administrator registered. In release 0.1.1 any active pillar may register one, so publish them changed to say that every registered pillar is trusted for the batches it submits (Phase 2 SPEC §6.3).
- **Expected**: the statement is public before B.6, so before any user deposits. From the registration on, Settlement takes deposits straight from L1, with no gateway involved.
- **Check**: the published page carries the statement as changed.
- **Rollback or pause**: none.
- **Devnet**: `not run on devnet`

## Devnet run record

The latest pass ran on 2026-12-22 and 2026-12-23, the closing devnet run of Ticket E01-22 on the pushed commits, fetched from GitHub. It re-ran B.1, B.2, B.3 to B.10, D.1 and D.3. E.1 to F.8 keep their 2026-10-29 results, recorded under "2026-10-29 pass". Every other step run on the devnet keeps the result recorded under "2026-10-29 pass" or "2026-10-25 run".

### 2026-12-24 rehearsal of the activation

This is not a pass of the devnet. It ran the spork activation on five local networks at go-zenon 1622f43, without Docker, with the devnet's three pillars, and the steps that wait a day on a sixth. The first four are built with `-tags devnet`. Their genesis is the devnet's without `dynamic-plasma`, `merkle-state-root`, `embedded-refund` and `offchain-execution`, so all of them started with version 1 momentums. The second to fourth began as copies of the first, taken when its pillars changed to the new release. The release of A.1 was a second build whose `spork.go` holds the four real ids. The devnet genesis names the producer address of pillar dev1 as `SporkAddress`, and on the first four networks that account sent every spork call.

First network, in the order of A.1, with a fourth node that produces no momentums:

| What | Result |
|---|---|
| Before the sporks | `setAssetConfig` and `deposit` refused with `contract doesn't exist`; `getDomainInfo` answers `null` |
| `CreateSpork`, four sends | in momentums 15 to 18; `getAll` lists each send's hash as the id, not activated |
| New release | the three pillars were restarted one at a time and the chain went on; the fourth node kept the old binary. A pillar whose tree had kept up logged nothing about it at `info`, and one line per momentum at `debug` |
| `DynamicPlasmaSpork` | activated in momentum 40, enforced at 46, version 2 from 47. The fourth node stopped at 45 with `Detected an unimplemented spork`, and caught up once it ran the new binary |
| `StateRootSpork` | activated in 54, enforced at 60, version 3 from 61; `ledger.getStateRoot` for 61 returned the same root from all four nodes |
| `OffchainExecutionSpork` | activated in 70, enforced at 76; at 77 Settlement still refused both calls, since `EmbeddedRefundSpork` was missing |
| `EmbeddedRefundSpork` | activated in 78, enforced at 84 |
| B.3 to B.10, D.1 | pass: every call of `configure` accepted, the executor ready, `status` with `ok` lines only |
| F.9, three of the scripted flows | pass: deposit (8m52s), call-refund (9m11s) and withdrawal (9m56s), up to the released withdrawal |
| A new node with an empty data folder | stayed at height 1 with the default transport. With `"P2PBackend": "libp2p"`, and the pillars in `BootstrapPeers`, it synced from genesis through all four enforcement heights in about 7 minutes, most of them for a reward update that covers the 22 months since the devnet's genesis time, and returned the same state roots as pillar dev1 |

Second network, the three pillars only, with `StateRootSpork` first: activated in momentum 40, enforced at 46, and momentums went from version 1 to version 3. Two accounts then published 340 blocks in 34 seconds. Momentum 50 was the last one. For the next 70 seconds every pillar logged `momentum content is too big`, and an `ActivateSpork` for `DynamicPlasmaSpork` sent in that time was not confirmed. After all three pillars were stopped and started, momentum 51 followed without content, a new `ActivateSpork` was confirmed in 55, and the spork enforced at 61. The same load then went through, with 121 blocks in momentum 65.

Third network, the same with a fourth node that produces no momentums: 440 blocks in 11 seconds, and momentum 50 was again the last one. The three pillars were stopped and started while the fourth node kept running, and a minute later the chain still stood at 50 with the same error. After all four nodes were stopped and then started, momentum 51 came within 6 seconds, and `ActivateSpork` for `DynamicPlasmaSpork` was confirmed in 53.

Fourth network, as the third: 440 blocks in 9 seconds, and momentum 45 was the last one. The fourth node kept running. The three pillars were stopped, given other P2P ports and an empty peer store, so that they knew only each other, and started: momentum 46 followed within half a minute, and `DynamicPlasmaSpork` enforced at 53. After the pillars went back to their old ports, the fourth node caught up from 45 in under 45 seconds and dropped its waiting blocks, because they acknowledge a momentum from before the enforcement. The chain went on.

Fifth network, set up like a testnet: chain id 73404, a genesis time of that day, a `SporkAddress` of its own, and node, executor and gateway built without `-tags devnet`. The node was built with the flags of the release job, and its `NetworkAdmin` was a key at hand.

| Step | Result |
|---|---|
| A.1 | pass: four `CreateSpork` after 100 QSR were fused for the `SporkAddress` (the first one still needed proof of work, since the fusion had only just been confirmed); enforced at 33, 41, 49 and 50 |
| A.2 | `go version -m` shows no `-tags`, and `znnd version` prints the commit. With an entry for chain 73404 in its table, the console opened the Admin area for the administrator, and refused a withdrawal delay of 30 with the bounds 8,640 to 120,960 |
| B.3 to B.7 | pass; B.6 from the console's form, with 8,640 and 17,280 |
| B.9, B.10 | first sends only, the second ones ran on the sixth network: `getTimeChallengesInfo` lists them as due 8,640 momentums later. Until then a ZNN deposit came back, and a deposit of a token issued by a user was accepted and entered batch 0 |
| D.1, D.2 | pass: `ready at momentum height`, `zeno_getHead` `OK`, `zeno_chainInfo` with `networkName` `testnet` |
| A.4 | the two global pauses only, sent with the SDK: in force at once, ending after 60,480 momentums, and a deposit came back |

On the first network, an executor with an empty directory and `networkName` `testnet` halted at batch 0, which holds a deploy, while one with `devnet` rebuilt all 18 batches. A gateway with `testnet` there answered `OK`.

Sixth network, for the steps that wait a testnet's day: built like the fifth, with the four sporks enforced from genesis and one more change to the node, a block time of 1 second instead of 10 (go-zenon `vm/constants/consensus.go`). Every delay is a number of momentums and stayed the testnet's, so 8,640 momentums passed in 2 h 24 min.

| Step | Result |
|---|---|
| B.3 to B.7 | pass, with 8,640 and 17,280 in B.6 |
| B.9, B.10, domain 1 | first sends in momentums 868 and 870, due at 9,507 and 9,509, second sends in 9,514 and 9,516: applied, and gone from `getTimeChallengesInfo` |
| B.9 for a second domain, which was paused for inputs after the first send, from 907 to 1,040 | refused when repeated before the pause and again during it. The due height moved to 9,680, 8,640 after the end of the pause. The second send, from the console's form at about 9,830, applied it |
| A first send, then one with another limit | the second one replaced the first, and the wait started over |
| A second send after its last height, 18,320 | sent in 18,338 with the values of the first send: accepted, but nothing changed, and the list showed a new start, due at 26,977 |
| F.9, three of the scripted flows | pass: each deployed a vault right after the second sends. The deposit, the refund and the withdrawal reached `latest` within a minute, and `finalized` 8,640 momentums after their batches. The two payments were sent within 5 momentums of finality, and `totalReleased` rose by their exact sum, 1.9 ZNN |
| E.2, E.3, F.1 and F.4 from the console, with a stand-in for the wallet | pass up to Submitted (`latest`), every receipt Verified. The contract page showed both code hashes of `vault.hashes.json` |
| D.4, with pillar dev2, a node of its own that synced from genesis, and `confirmationDepth` 10 | the executor followed all 15 batches before it was registered, and logged `ready at momentum height 0` before the first of them. Registered in 18,795, it had the turn at once, and the next two inputs were in its batches 12 momentums after their receipt |
| The same executor stopped in its own turn | an input waited 190 momentums, then dev1's executor submitted it in the fallback and dev2 was marked `timedOut`. The next input took 12 again. The gateway beside the stopped executor said `SYNCING`. Started again, the executor followed the missed batches within seconds. Stopped once more in its turn and left off, it was marked again. It was left out for the next epoch, where an input took 13 momentums. In the one after it had the turn again: an input waited 197, and it was marked a third time |
| D.5 | the fees of fee epoch 1, 0.53353 ZNN, were settled within 100 momentums after its last batch was final: 30% burned, 70% credited. `CollectReward` from dev1's reward address paid out the whole credit. It was refused from another address, and a second time |
| The script after B.11 | `fuse` from the administrator and `register-executor` with the key file of a pillar's node accepted; `collect-reward` refused without a credit. It sent nothing with a wrong password, another chain id or any answer but `yes` |
| `MinPeers` left at its default of 8, with at most three peers | a new node stayed at height 1, and a pillar kept up with the chain but produced nothing. Both went on once `MinPeers` was lowered |

Not covered: a long chain, where a tree takes hours to build; a firewall, since the fourth network changed ports instead; and operators on separate machines.

### 2026-12-23 pass

Dates: 2026-12-22 (B.1, B.2) to 2026-12-23 (the last flow)

| Repo | Branch | Commit |
|---|---|---|
| go-zenon | feature/settlement | 1622f43 |
| zeno-executor | main | f229340 (tag `zeno-exec-v0.1.1`) |
| zeno-console | main | 6c60b6f |
| znn-typescript-sdk | feature/settlement | 36b1681 |
| zeno-client-ts | main | 7221729 |
| zeno-contract-sdk-rs | main | af3ca6a |
| zeno-devnet | main | ffe87b4 for three of the flows D.3 ran in (attack-submit, custody and attack-pause); 16c2520 for B.1, B.2 and every other step. The two commits hold the same `scripts/`, `src/`, `sources.txt`, `package.json` and lock |

The four `sources.txt` repositories were fetched from GitHub in pinned mode: `up` printed `fetching <path> at <commit>` for each, then `go-zenon: pinned 1622f43`, `zeno-executor: pinned f229340`, `zeno-console: pinned 6c60b6f`, `zeno-contract-sdk-rs: pinned af3ca6a`, `zeno-client: pinned 7221729` and `znn-typescript-sdk: pinned 36b1681`. Every checkout and package pin equalled the pushed head of its repository before and after the flows. The executor binary in the running image shows `vcs.revision=f229340d6544e69a1fd94a090ba32579f9bf1d2f`, `vcs.modified=false`, `-tags=devnet`, go1.27.5 and the go-zenon dependency `v0.0.0-20261210093545-1622f4339e3a`.

| Step | Result | Duration | Findings |
|---|---|---|---|
| B.1 | pass: `ZENO_DEVNET_LOCAL=1 scripts/devnet.sh wipe` exited 0, since the kept volumes came from local mode, and left no container or volume of project `zeno-devnet` | not timed | |
| B.2 | pass: `scripts/devnet.sh up` in pinned mode. The first attempt fetched the four commits and built every image, then failed to create network `znnd-devnet` because Docker's address pools were exhausted. After twelve empty `_default` networks were removed, the second attempt exited 0. Every published port binds `127.0.0.1` (35991, 35997, 35998, 35999, 36000), and `status` printed only `ok` lines | about 20 min over both attempts | |
| B.3 to B.10 | pass (`ok configuration`) | in B.2 | |
| D.1 | pass (`gateway OK`; `ok container executor`, `ok container gateway`, `ok gateway`) | in B.2 | |
| D.3 | pass: executor-replacement (870 s) and crash-recovery (998 s) ended with PASS, in the run of all twenty-one flows and the console's live suite, which all passed | 15 min and 17 min | custody failed twice at zeno-devnet 16c2520 on a read race in the flow and passed after the ffe87b4 flow fix; ffe87b4's changes to burn, fees and round-robin ran in zeno-devnet's offline suite only |

After B.2, `status` printed `ok conservation: domain 1 ZNN and fee counters hold, and Settlement's balance of ZNN, ZDEV and every token it holds covers custody and unpaid fees (zts1znnxxxxxxxxxxxxx9z4ulx surplus 0)`. The console listened only on `127.0.0.1:36003` and answered 200. A CORS preflight from `Origin: http://127.0.0.1:36003` got 204, and one from `Origin: http://localhost:36003` got 403.

### 2026-10-29 pass

Date: 2026-10-29

| Repo | Branch | Commit |
|---|---|---|
| go-zenon | feature/settlement | 938fca3 |
| zeno-executor | dev | 4d4df30 |
| zeno-console | main | 9e06bca (the pass ran this commit; main is now 1cb0a8b, which adds the N-1 fix) |
| znn-typescript-sdk | feature/settlement | e3b7518 |
| zeno-client-ts | main | 35610d2 |
| zeno-devnet | main | c9401de |
| nom-webwallet | feature/wallet-connect | 731436d, built with `npm run build:extension` |
| zeno-contract-sdk-rs | main | f616b1c |

| Vault | zeno-contract-sdk-rs commit | `code_hash` | `instrumented_code_hash` |
|---|---|---|---|
| `vault.wasm` | f616b1c | `f7de3e6f84434ce1ade0c45d91c0720c36d2892db3eef80c1e742717753569ff` | `29f032c42a1c22e66389f27ac64f0ab90da09e7fa86b1c7a16a09b8e56d0405f` |
| `vault-testhook.wasm` | f616b1c | `41c9278ed7f69351fc64154e4984ea736b8e8d5a6946cf2f439a5e9103005b4e` | `f254bb5dd0bcd78f4ab4da192e024786d31bf3388d37b74e35ac4292648be358` |

No release tag exists for the vault artifact yet, so the commit and the hashes identify it. The push-time steps of Ticket E2-28 tag it `v0.1.0`.

| Step | Result | Duration | Findings |
|---|---|---|---|
| B.1 | pass | not timed | |
| B.2 | pass: every published port binds `127.0.0.1` (35991, 35997, 35998, 35999, 36000) | about 10 min | |
| B.3 to B.10 | pass (`ok configuration`) | in B.2 | |
| D.1 | pass | in B.2 | |
| D.3 | pass (executor-replacement and crash-recovery flows ended with PASS, see F.9) | 37 min | |
| E.1 | pass after clearing the console's `localStorage` | not timed | N-1 |
| E.2 | pass | not timed | |
| E.3 | pass | 5m42s from `pending` to `finalized` | |
| F.1 | pass | not timed | |
| F.2 | pass | not timed | |
| F.3 | pass | not timed | |
| F.4 | pass | not timed | |
| F.5 | pass: the executor stopped at 11:01:33, before either `finalizeAt`, and `getReleaseQueue` was empty | not timed | |
| F.6 | pass: the human relayed the F.4 withdrawal from index 7 with "Mine only" off, and released from index 9 | not timed | |
| F.7 | pass | not timed | |
| F.8 | pass on the first attempt: the popup showed index 1 for Pause and Resume, with no window closed after the account switch | not timed | |
| F.9 | pass in the zeno-devnet test run that finished on 2026-10-29, against the zeno-executor tree of 4d4df30: all ten flows ended with PASS (deploy-quota 11m28s, deposit 9m59s, call-refund 9m57s, withdrawal 11m9s, force-inclusion 6m30s, worker-crash 12m18s, crash-recovery 17m30s, executor-replacement 19m1s, pause 11m16s, fees 22m19s). `flow:deposit` passed again after that change's last fix | 131 min | |
| F.10 | pass (F.8 Resume) | in F.8 | |

Input receipts, read by the tester with `zeno_getReceipt` at `finalized`. Each has status SUCCESS and `verified: true`:

| Step | Send | Hash | Batch |
|---|---|---|---|
| E.2 | Start | `b7e001e8…` | 0 |
| E.2 | Chunk | `3ad3b71b…` | 1 |
| E.2 | Finalize | `b6070c8e…` | 2 |
| E.3 | BuyStorage | `564cd262…` | 3 |
| F.1 | Deposit | `e52b3135…` | 4 |
| F.2 | Start | `58731fd6…` | 5 |
| F.2 | Chunk | `d3ac7408…` | 5 |
| F.2 | Finalize | `2f147607…` | 6 |
| F.2 | BuyStorage | `5e01cfc3…` | 7 |
| F.3 | `claim_partial` | `00cced4f…` | 8 |
| F.4 | `withdraw` | `43e983b6…` | 9 |

The E.2 Finalize `codeHash` is `29f032c4…405f` and the F.2 Finalize `codeHash` is `f254bb5d…e358`. Each equals its artifact's `instrumented_code_hash`. The vault is contract `4dbe92ec…` and the test vault is contract `a2e74c9a…`.

L1-only sends, each read back from Settlement:

- F.6: the Relay of the F.3 refund from index 8 (Settlement height 39), the Relay of the F.4 withdrawal from index 7, then Release from index 9 (height 44). After Release, `getReleaseQueue` is empty, `totalReleased` is 200,000,000 and `pendingWithdrawalReserve` is 0.
- F.8: Pause from index 1 (height 46) left domain 1 at `submitPaused: true`, `relayPaused: false`. Resume from index 1 (height 47) set `submitPaused: false`.

Conservation evidence: `status` printed `ok conservation` after E.2, E.3, F.1, F.2, F.7 and F.8. It was not taken after F.3, F.4, F.5 or the F.6 sends. For those steps the `getAssetInfo` reads are the evidence. Before the F.6 Relays, `totalDeposited`, `pendingWithdrawalReserve` and `totalReleased` read 300,000,000, 200,000,000 and 0. After Release they read 300,000,000, 0 and 200,000,000, so the asset inequality held at each read.

Final `scripts/devnet.sh status` after F.8: only `ok` lines, `ok configuration` and `ok conservation` included.

Console checklist, from zeno-console `docs/smoke-checklist.md`:

| Item | Steps | Result |
|---|---|---|
| Deploy | E.2, F.2 | pass |
| Call | F.3, F.4 | pass |
| Manage | E.3, F.1 | pass |
| Withdrawals | F.5, F.6, F.7 | pass |
| Admin | F.8 | pass |

The pass records no result for the Redeploy, Upgrade, Domain 2, Events and Sidebar items.

New finding:

- N-1 (zeno-console, defect, fixed in 1cb0a8b): a deploy journal is keyed `domainId:deployer:codeHash` with no chain identity, and a finished journal stayed saved. After the wipe, deploying `vault.wasm` from index 8 resumed the previous chain's finished journal: the page showed Start, Chunk and Finalize as published and sent nothing. The same happened on any network when one address deployed the same code twice. The fix starts a new journal whenever the stored one finished (zeno-console `src/core/composables/useDeploy.ts:111,229`), and the Deploy page can discard a stale pending journal.

Open criteria, each quoting an E2-27 acceptance criterion the pass leaves open:

1. "All §31 conformance suites green in the executor's CI and the node's trie/embedded tests": zeno-executor has no remote yet, so no CI run exists (F-22, accepted). The push-time steps of Ticket E2-28 make CI able to build it, and G.2 closes the criterion after the push.
2. "`totalReleased + pendingWithdrawalReserve ≤ totalDeposited` per (domain, asset) at every step" and the fee conservation criterion: the `conservation` line was not taken after F.3, F.4, F.5 or the F.6 sends (see "Conservation evidence"). No fee-counter reading exists for those states.

The receipt and proof criterion is met: every input receipt above verified at `finalized`, F.2 included, and the console's `/tx` page checks each receipt with the zeno-client-ts verifier, as the scripted flows do.

### 2026-10-25 run

The Ticket E2-27 run. Its findings, and how Ticket E2-28 closed each one, are in `phase-1/tickets/epic-2-executor/E2-27-findings.md`. The steps below were not re-run on 2026-10-29.

| Repo | Branch | Commit |
|---|---|---|
| zeno-devnet | pipeline/e2-27-activation-runbook | 2eb05a2 |
| go-zenon | pipeline/e2-27-devnet-repo | 2679182 |
| go-zenon version (built with `-tags devnet`) | | v0.0.9-alphanet-266-g2679182 |
| zeno-executor | dev | 828e0fc |
| znn-typescript-sdk | feature/settlement | e3b7518 |
| zeno-client-ts | main | 7697e35 |

| Step | Result | Duration | Findings |
|---|---|---|---|
| A.3 | pass | 1 s | |
| C.1 | pass | <1 s | |
| C.2 | pass | <1 s | |
| C.3 | pass | <1 s | |
| C.4 | pass | <1 s | |
| C.5 | pass | <1 s | |
| C.6 | pass | <1 s | F-20 |
| C.7 | pass | <1 s | |
| C.8 | pass | <1 s | |
| G.1 | pass | 142 s | |
| G.2 | pass (expected empty read) | 3 s | F-22 |
| G.3 | pass | 24 s | |
| G.4 | pass | 1 s | |
