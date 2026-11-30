const maxU64 = (1n << 64n) - 1n;
const maxDomainId = 0xffff_ffff;

export interface ProposerMember {
    readonly key: string;
    readonly active: boolean;
    readonly timedOut: boolean;
}

/** The pre-acceptance state at one authenticated L1 height. */
export interface RoundRobinView {
    readonly domainId: number;
    readonly height: bigint;
    readonly epochLength: bigint;
    readonly timeout: bigint;
    readonly eligibilityChangedAt: bigint;
    readonly admittedCount: bigint;
    readonly consumedCount: bigint;
    readonly members: readonly ProposerMember[];
    /** Canonical confirmation height of the successful receive at each ordinal. */
    readonly receiveHeights: ReadonlyMap<bigint, bigint>;
}

export interface PrefixSubmission {
    readonly submitter: string;
    readonly start: bigint;
    readonly end: bigint;
}

function headHeight(view: RoundRobinView, cursor: bigint): bigint | null {
    if (cursor === view.admittedCount) return null;
    const height = view.receiveHeights.get(cursor);
    if (typeof height !== "bigint" || height <= 0n || height > view.height) {
        throw new Error("Missing or invalid confirmation height for the backlog head");
    }
    return height;
}

export function evaluateRoundRobinProposer(view: RoundRobinView, submitter: string) {
    if (!Number.isInteger(view.domainId) || view.domainId < 0 || view.domainId > maxDomainId) {
        throw new Error("Invalid domain ID");
    }
    for (const value of [view.height, view.epochLength, view.timeout, view.eligibilityChangedAt,
        view.admittedCount, view.consumedCount]) {
        if (typeof value !== "bigint" || value < 0n || value > maxU64) throw new Error("Invalid u64 field in proposer view");
    }
    if (view.epochLength === 0n || view.eligibilityChangedAt > view.height || view.consumedCount > view.admittedCount) {
        throw new Error("Inconsistent proposer view");
    }

    const keys = new Set<string>();
    const eligible: string[] = [];
    let activeCount = 0;
    let submitterActive = false;
    for (const member of view.members) {
        if (!/^[0-9a-f]{64}$/.test(member.key) || member.key.length !== 64 || keys.has(member.key)) {
            throw new Error("Invalid or duplicate proposer member key");
        }
        keys.add(member.key);
        if (!member.active) continue;
        activeCount++;
        if (!member.timedOut) eligible.push(member.key);
        if (member.key === submitter) submitterActive = true;
    }
    // Fixed-width lowercase hex sorts in the same order as the storage bytes.
    eligible.sort();
    const epoch = view.height / view.epochLength;
    const primary = eligible.length === 0 ? null
        : eligible[Number((epoch + BigInt(view.domainId)) % BigInt(eligible.length))];
    const backlogSinceHeight = headHeight(view, view.consumedCount);
    const fallbackOpen = backlogSinceHeight !== null && activeCount > 0
        && (primary === null || view.height - backlogSinceHeight >= view.timeout);
    const maySubmit = backlogSinceHeight !== null && submitterActive && (primary === submitter || fallbackOpen);

    let markTimedOut: string | null = null;
    if (fallbackOpen && maySubmit && primary !== null && primary !== submitter && backlogSinceHeight !== null) {
        const epochStart = epoch * view.epochLength;
        // Require one full window since all three clocks had started.
        if ([epochStart, backlogSinceHeight, view.eligibilityChangedAt].every((height) => view.height - height >= view.timeout)) {
            markTimedOut = primary;
        }
    }
    return { primary, backlogSinceHeight, fallbackOpen, maySubmit, markTimedOut };
}

/** Apply the scheduling effects of a prefix that passed normal batch validation. */
export function acceptRoundRobinPrefix(view: RoundRobinView, submission: PrefixSubmission) {
    if (submission.start !== view.consumedCount || submission.end <= submission.start || submission.end > view.admittedCount) {
        throw new Error("Accepted prefix must advance the current cursor within the admitted range");
    }
    const decision = evaluateRoundRobinProposer(view, submission.submitter);
    if (!decision.maySubmit) throw new Error("Submitter is ineligible at this cursor");
    const backlogSinceHeight = headHeight(view, submission.end);
    let eligibilityChanged = false;
    const members = view.members.map((member) => {
        const timedOut = member.key === submission.submitter ? false
            : member.key === decision.markTimedOut || member.timedOut;
        if (timedOut === member.timedOut) return member;
        eligibilityChanged = true;
        return { ...member, timedOut };
    });
    const next: RoundRobinView = {
        ...view, consumedCount: submission.end, members,
        eligibilityChangedAt: eligibilityChanged ? view.height : view.eligibilityChangedAt,
    };
    return { next, backlogSinceHeight };
}
