const maxU64 = (1n << 64n) - 1n;
const nativeMaxInputGas = 100_000_000n;
export const maxBatchInputs = 64;

export const inputKinds = [
    "CallL2", "Deposit", "DeployStart", "DeployChunk", "DeployFinalize", "Upgrade", "TransferOwnership", "BuyStorage",
] as const;
export type InputKind = (typeof inputKinds)[number];

export interface BatchBudgetPolicy {
    readonly maxBatchGas: bigint;
    readonly maxAuthorizedInputGas: bigint;
    readonly batchOverheadGas: bigint;
    readonly structuralGas: Readonly<Record<InputKind, bigint>>;
    readonly maxCompilerInputs?: number;
}

export interface BudgetInput {
    readonly ordinal: bigint;
    readonly kind: InputKind;
    readonly authorizedGas: bigint;
}

type StopReason = "admitted-tip" | "input-count-limit" | "batch-gas-limit" | "input-over-budget" | "compiler-input-limit";

function requireU64(value: bigint, field: string): void {
    if (typeof value !== "bigint" || value < 0n || value > maxU64) throw new RangeError(`Invalid ${field}`);
}

function hasExecutionBudget(kind: InputKind): boolean {
    return kind === "CallL2" || kind === "Deposit";
}

export function validateBatchBudgetPolicy(policy: BatchBudgetPolicy): void {
    requireU64(policy.maxBatchGas, "maximum batch gas");
    requireU64(policy.maxAuthorizedInputGas, "maximum authorized input gas");
    requireU64(policy.batchOverheadGas, "batch overhead gas");
    if (policy.maxBatchGas === 0n || policy.maxAuthorizedInputGas > nativeMaxInputGas) {
        throw new RangeError("Budget policy is outside the native input envelope");
    }
    const compilerLimit = policy.maxCompilerInputs;
    if (compilerLimit !== undefined && (!Number.isInteger(compilerLimit) || compilerLimit < 1 || compilerLimit > maxBatchInputs)) {
        throw new RangeError("Invalid compiler input limit");
    }

    for (const kind of inputKinds) {
        const structural = policy.structuralGas[kind];
        requireU64(structural, `${kind} structural gas`);
        const largestInput = structural + (hasExecutionBudget(kind) ? policy.maxAuthorizedInputGas : 0n);
        if (policy.batchOverheadGas + largestInput > policy.maxBatchGas) {
            throw new RangeError(`${kind} cannot fit alone at its configured maximum`);
        }
    }
}

/** Select a contiguous prefix of the bounded authenticated input window. */
export function selectBatchBudgetPrefix(
    policy: BatchBudgetPolicy, start: bigint, admittedEnd: bigint, inputs: readonly BudgetInput[],
) {
    validateBatchBudgetPolicy(policy);
    requireU64(start, "start ordinal");
    requireU64(admittedEnd, "admitted endpoint");
    const pending = admittedEnd - start;
    const window = pending > BigInt(maxBatchInputs) ? BigInt(maxBatchInputs) : pending;
    if (pending < 0n || BigInt(inputs.length) !== window) throw new Error("Inputs do not cover the required bounded window");
    for (const [offset, input] of inputs.entries()) {
        if (input.ordinal !== start + BigInt(offset) || !inputKinds.includes(input.kind)) {
            throw new Error("Input ordinal or kind does not match the budget window");
        }
        requireU64(input.authorizedGas, "authorized input gas");
        if (!hasExecutionBudget(input.kind) && input.authorizedGas !== 0n) {
            throw new Error("Structural input carries an execution allowance");
        }
    }

    let accepted = 0;
    let authorizedGas = 0n;
    let structuralGas = 0n;
    let batchOverheadGas = 0n;
    let totalBatchGas = 0n;
    let compilerInputs = 0;
    const compilerLimit = policy.maxCompilerInputs ?? maxBatchInputs;
    let stopReason: StopReason = pending > window ? "input-count-limit" : "admitted-tip";
    for (const input of inputs) {
        if (input.authorizedGas > policy.maxAuthorizedInputGas) {
            stopReason = "input-over-budget";
            break;
        }
        const overhead = accepted === 0 ? policy.batchOverheadGas : 0n;
        const structural = policy.structuralGas[input.kind];
        const charge = overhead + structural + input.authorizedGas;
        if (charge > policy.maxBatchGas - totalBatchGas) {
            stopReason = "batch-gas-limit";
            break;
        }
        // Finalize and upgrade can each run the deployment compiler once.
        const compilerCharge = input.kind === "DeployFinalize" || input.kind === "Upgrade" ? 1 : 0;
        if (compilerInputs + compilerCharge > compilerLimit) {
            stopReason = "compiler-input-limit";
            break;
        }
        accepted++;
        compilerInputs += compilerCharge;
        batchOverheadGas += overhead;
        authorizedGas += input.authorizedGas;
        structuralGas += structural;
        totalBatchGas += charge;
    }
    return { start, end: start + BigInt(accepted), accepted, authorizedGas, structuralGas,
        batchOverheadGas, totalBatchGas, stopReason };
}

/** Check the exact charge for a nonempty claimed prefix under its selected policy. */
export function checkClaimedBatchGas(
    policy: BatchBudgetPolicy, start: bigint, end: bigint, inputs: readonly BudgetInput[], claimedGas: bigint,
): void {
    requireU64(claimedGas, "claimed batch gas");
    const checked = selectBatchBudgetPrefix(policy, start, end, inputs);
    if (checked.accepted === 0 || checked.end !== end || checked.totalBatchGas !== claimedGas) {
        throw new Error("Claimed totalBatchGas differs from the budgeted prefix");
    }
}
