import assert from "node:assert/strict";
import { test } from "node:test";
import { checkClaimedBatchGas, inputKinds, maxBatchInputs, selectBatchBudgetPrefix, validateBatchBudgetPolicy } from "./batch-budget.mts";
import type { BatchBudgetPolicy, BudgetInput, InputKind } from "./batch-budget.mts";

const policy: BatchBudgetPolicy = {
    maxBatchGas: 20_000n, maxAuthorizedInputGas: 5_000n, batchOverheadGas: 1_000n,
    structuralGas: { CallL2: 750n, Deposit: 500n, DeployStart: 100n, DeployChunk: 200n,
        DeployFinalize: 1_500n, Upgrade: 1_800n, TransferOwnership: 100n, BuyStorage: 200n },
};

const input = (ordinal: bigint, kind: InputKind, authorizedGas = 0n): BudgetInput => ({ ordinal, kind, authorizedGas });

// Authorized caps from the five successful deposits in the retained R9 ledger.
const archivedCaps = [5_000n, 5_000n, 5_000n, 5_000n, 5_000n];

// Input order and authorized gas from the retained version 2 deployment claim.
const deploymentKinds: readonly InputKind[] = [
    "DeployStart", "DeployChunk", "DeployChunk", "DeployFinalize", "BuyStorage", "CallL2", "TransferOwnership",
    "DeployStart", "DeployChunk", "Upgrade", "CallL2", "TransferOwnership", "TransferOwnership", "BuyStorage",
    "DeployStart", "DeployChunk", "DeployFinalize",
];
const deploymentInputs = deploymentKinds.map((kind, ordinal) => input(BigInt(ordinal), kind, kind === "CallL2" ? 10_000_000n : 0n));
const deploymentPolicy = { ...policy, maxBatchGas: 50_000_000n, maxAuthorizedInputGas: 10_000_000n };

test("all eight admitted kinds contribute structural gas", () => {
    const inputs = inputKinds.map((kind, i) => input(BigInt(i), kind, i < 2 ? 5_000n : 0n));
    const plan = selectBatchBudgetPrefix(policy, 0n, 8n, inputs);
    assert.deepEqual(plan, { start: 0n, end: 8n, accepted: 8, authorizedGas: 10_000n,
        structuralGas: 5_150n, batchOverheadGas: 1_000n, totalBatchGas: 16_150n, stopReason: "admitted-tip" });
});

test("archived admissions split into contiguous batches and charge overhead on each batch", () => {
    const inputs = archivedCaps.map((gas, i) => input(BigInt(i), "Deposit", gas));
    const cap = { ...policy, maxBatchGas: 12_500n };
    const first = selectBatchBudgetPrefix(cap, 0n, 5n, inputs);
    assert.deepEqual(first, { start: 0n, end: 2n, accepted: 2, authorizedGas: 10_000n,
        structuralGas: 1_000n, batchOverheadGas: 1_000n, totalBatchGas: 12_000n, stopReason: "batch-gas-limit" });
    const second = selectBatchBudgetPrefix(cap, first.end, 5n, inputs.slice(first.accepted));
    assert.equal(second.end, 4n);
    assert.equal(second.totalBatchGas, first.totalBatchGas);
    const last = selectBatchBudgetPrefix(cap, second.end, 5n, inputs.slice(Number(second.end)));
    assert.equal(last.end, 5n);
    assert.equal(last.totalBatchGas, 6_500n);
    assert.equal(last.stopReason, "admitted-tip");
});

test("zero execution gas does not exempt a deployment from the batch budget", () => {
    const cap = { ...policy, maxBatchGas: 3_000n, maxAuthorizedInputGas: 1_000n };
    const inputs = [input(0n, "DeployFinalize"), input(1n, "Upgrade")];
    const plan = selectBatchBudgetPrefix(cap, 0n, 2n, inputs);
    assert.equal(plan.end, 1n);
    assert.equal(plan.authorizedGas, 0n);
    assert.equal(plan.totalBatchGas, 2_500n);
    assert.equal(plan.stopReason, "batch-gas-limit");
});

test("a compiler input limit splits the archived deployment batch at exact ordinals", () => {
    const cap = { ...deploymentPolicy, maxCompilerInputs: 1 };
    const full = selectBatchBudgetPrefix(deploymentPolicy, 0n, 17n, deploymentInputs);
    assert.equal(full.end, 17n);
    assert.equal(full.authorizedGas, 20_000_000n);
    assert.equal(full.totalBatchGas, 20_009_100n);

    const first = selectBatchBudgetPrefix(cap, 0n, 17n, deploymentInputs);
    const next = selectBatchBudgetPrefix(cap, first.end, 17n, deploymentInputs.slice(first.accepted));
    const last = selectBatchBudgetPrefix(cap, next.end, 17n, deploymentInputs.slice(Number(next.end)));
    assert.deepEqual([first, next, last].map(({ start, end, totalBatchGas, stopReason }) =>
        [start, end, totalBatchGas, stopReason]), [
        [0n, 9n, 10_004_350n, "compiler-input-limit"],
        [9n, 16n, 10_004_250n, "compiler-input-limit"],
        [16n, 17n, 2_500n, "admitted-tip"],
    ]);
});

test("claim checking applies the same compiler limit to the claimed prefix", () => {
    const cap = { ...deploymentPolicy, maxCompilerInputs: 2 };
    const fits = selectBatchBudgetPrefix(cap, 0n, 17n, deploymentInputs);
    assert.equal(fits.end, 16n);
    checkClaimedBatchGas(cap, 0n, 16n, deploymentInputs.slice(0, 16), fits.totalBatchGas);
    assert.throws(() => checkClaimedBatchGas(cap, 0n, 17n, deploymentInputs, 20_009_100n), /budgeted prefix/);
});

test("the compiler limit always permits a single supported deployment input", () => {
    for (const maxCompilerInputs of [0, -1, 1.5, maxBatchInputs + 1]) {
        assert.throws(() => validateBatchBudgetPolicy({ ...policy, maxCompilerInputs }), /compiler input limit/);
    }
    const plan = selectBatchBudgetPrefix({ ...policy, maxCompilerInputs: 1 }, 0n, 1n, [input(0n, "Upgrade")]);
    assert.equal(plan.end, 1n);
    assert.equal(plan.authorizedGas, 0n);
});

test("a lowered input limit exposes the outstanding head without skipping it", () => {
    const inputs = [input(20n, "Deposit", 5_000n), input(21n, "DeployStart")];
    const reduced = { ...policy, maxAuthorizedInputGas: 4_000n };
    const plan = selectBatchBudgetPrefix(reduced, 20n, 22n, inputs);
    assert.equal(plan.end, 20n);
    assert.equal(plan.totalBatchGas, 0n);
    assert.equal(plan.stopReason, "input-over-budget");
    assert.equal(selectBatchBudgetPrefix(policy, 20n, 22n, inputs).end, 22n);
});

test("policy validation leaves room for each supported input to fit by itself", () => {
    assert.throws(() => validateBatchBudgetPolicy({ ...policy, maxBatchGas: 6_500n }), /CallL2 cannot fit alone/);
    assert.throws(() => validateBatchBudgetPolicy({ ...policy, structuralGas: {
        ...policy.structuralGas, DeployFinalize: 19_001n,
    } }), /DeployFinalize cannot fit alone/);
    assert.throws(() => validateBatchBudgetPolicy({ ...policy, maxAuthorizedInputGas: 100_000_001n }), /native input envelope/);
});

test("the bounded window preserves the 64-input limit and rejects gaps", () => {
    const inputs = Array.from({ length: maxBatchInputs }, (_, i) => input(BigInt(i), "DeployStart"));
    const plan = selectBatchBudgetPrefix(policy, 0n, 65n, inputs);
    assert.equal(plan.end, 64n);
    assert.equal(plan.stopReason, "input-count-limit");
    assert.throws(() => selectBatchBudgetPrefix(policy, 0n, 65n, inputs.slice(0, -1)), /bounded window/);
    assert.throws(() => selectBatchBudgetPrefix(policy, 0n, 1n, [input(1n, "DeployStart")]), /ordinal/);
    assert.throws(() => selectBatchBudgetPrefix(policy, 0n, 1n, [input(0n, "Upgrade", 1n)]), /execution allowance/);
});

test("the exact batch cap can be reached without overflowing the remaining budget", () => {
    const cap = (1n << 64n) - 1n;
    const structuralGas = Object.fromEntries(inputKinds.map((kind) => [kind, 1n])) as Record<InputKind, bigint>;
    const limits = { maxBatchGas: cap, maxAuthorizedInputGas: 100n, batchOverheadGas: cap - 101n, structuralGas };
    const plan = selectBatchBudgetPrefix(limits, 0n, 2n, [input(0n, "CallL2", 100n), input(1n, "DeployStart")]);
    assert.equal(plan.end, 1n);
    assert.equal(plan.totalBatchGas, cap);
    assert.equal(plan.stopReason, "batch-gas-limit");
    assert.throws(() => validateBatchBudgetPolicy({ ...limits, maxBatchGas: cap + 1n }), /Invalid maximum batch gas/);
});

test("an empty cursor pays no overhead and a claim commits to its exact nonempty prefix", () => {
    const empty = selectBatchBudgetPrefix(policy, 22n, 22n, []);
    assert.equal(empty.batchOverheadGas, 0n);
    assert.throws(() => checkClaimedBatchGas(policy, 22n, 22n, [], 0n), /budgeted prefix/);
    const inputs = [input(22n, "Deposit", 5_000n)];
    // A valid short claim can leave later admitted inputs for a different batch.
    checkClaimedBatchGas(policy, 22n, 23n, inputs, 6_500n);
    assert.throws(() => checkClaimedBatchGas(policy, 22n, 23n, inputs, 5_000n), /budgeted prefix/);
    assert.throws(() => checkClaimedBatchGas(policy, 22n, 23n, inputs, 6_501n), /budgeted prefix/);
});
