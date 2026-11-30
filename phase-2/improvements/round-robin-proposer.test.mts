import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptRoundRobinPrefix, evaluateRoundRobinProposer } from "./round-robin-proposer.mts";
import type { RoundRobinView } from "./round-robin-proposer.mts";

const key = (index: number) => index.toString(16).padStart(64, "0");
const first = key(1);
const second = key(2);
const third = key(3);
const member = (key: string, timedOut = false, active = true) => ({ key, active, timedOut });

// The five successful deposits in the frozen R9 node recording, in ordinal order.
const confirmed = [84n, 86n, 101n, 109n, 109n];

function view(overrides: Partial<RoundRobinView> = {}): RoundRobinView {
    return {
        domainId: 0, height: 112n, epochLength: 30n, timeout: 12n, eligibilityChangedAt: 80n,
        admittedCount: BigInt(confirmed.length), consumedCount: 0n,
        receiveHeights: new Map(confirmed.map((height, index) => [BigInt(index), height])),
        members: [member(second), member(first)], ...overrides,
    };
}

test("selects the primary in byte order with the domain and epoch offset", () => {
    const v = view({ domainId: 2, members: [member(third), member(key(4), true), member(second),
        member(first), member(key(0), false, false)] });
    assert.equal(evaluateRoundRobinProposer(v, third).primary, third);
    assert.equal(evaluateRoundRobinProposer(v, key(0)).maySubmit, false);
});

test("an empty active set grants no submission right", () => {
    const v = view({ members: [member(first, false, false)] });
    assert.deepEqual(evaluateRoundRobinProposer(v, first), {
        primary: null, backlogSinceHeight: 84n, fallbackOpen: false, maySubmit: false, markTimedOut: null,
    });
});

test("an entirely timed-out active set can progress as soon as there is a backlog", () => {
    const v = view({ height: 109n, consumedCount: 3n, members: [member(first, true), member(second, true)] });
    const decision = evaluateRoundRobinProposer(v, second);
    assert.deepEqual(decision, {
        primary: null, backlogSinceHeight: 109n, fallbackOpen: true, maySubmit: true, markTimedOut: null,
    });
    const { next, backlogSinceHeight } = acceptRoundRobinPrefix(v, { submitter: second, start: 3n, end: 4n });
    assert.equal(backlogSinceHeight, 109n);
    assert.deepEqual(next.members, [member(first, true), member(second)]);
    assert.equal(next.eligibilityChangedAt, 109n);
});

test("recorded confirmations drive the deadline and later arrivals preserve it", () => {
    const before = view({ height: 103n, timeout: 20n, admittedCount: 3n });
    // The receive at 84 acknowledged 83. The fallback opens at 104.
    assert.equal(evaluateRoundRobinProposer(before, first).maySubmit, false);
    assert.equal(evaluateRoundRobinProposer({ ...before, height: 104n }, first).maySubmit, true);
    const withSuffix = { ...before, height: 109n, admittedCount: 5n };
    const decision = evaluateRoundRobinProposer(withSuffix, first);
    assert.equal(decision.backlogSinceHeight, 84n);
    assert.equal(decision.fallbackOpen, true);
});

test("accepted prefixes carry the new head age or clear it when they drain the backlog", () => {
    const initial = view();
    const aged = acceptRoundRobinPrefix(initial, { submitter: second, start: 0n, end: 1n });
    assert.equal(aged.backlogSinceHeight, 86n);
    assert.equal(evaluateRoundRobinProposer(aged.next, first).fallbackOpen, true);

    const young = acceptRoundRobinPrefix(aged.next, { submitter: second, start: 1n, end: 3n });
    assert.equal(young.backlogSinceHeight, 109n);
    assert.equal(evaluateRoundRobinProposer(young.next, first).fallbackOpen, false);

    const drained = acceptRoundRobinPrefix(young.next, { submitter: second, start: 3n, end: 5n });
    assert.equal(drained.backlogSinceHeight, null);
    assert.equal(evaluateRoundRobinProposer(drained.next, second).maySubmit, false);
    const heights = new Map(drained.next.receiveHeights).set(5n, 113n);
    const refilled = { ...drained.next, height: 113n, admittedCount: 6n, receiveHeights: heights };
    const decision = evaluateRoundRobinProposer(refilled, first);
    assert.equal(decision.backlogSinceHeight, 113n);
    assert.equal(decision.fallbackOpen, false);
});

test("epoch and eligible-set changes protect a new primary from premature marking", () => {
    const boundary = view({ height: 120n, timeout: 5n });
    const atStart = evaluateRoundRobinProposer(boundary, second);
    assert.equal(atStart.primary, first);
    assert.equal(atStart.fallbackOpen, true);
    assert.equal(atStart.markTimedOut, null);

    const lastMoment = { ...boundary, height: 124n };
    assert.equal(evaluateRoundRobinProposer(lastMoment, second).markTimedOut, null);
    const fullWindow = { ...boundary, height: 125n };
    assert.equal(evaluateRoundRobinProposer({ ...fullWindow, eligibilityChangedAt: 124n }, second).markTimedOut, null);
    const { next } = acceptRoundRobinPrefix(fullWindow, { submitter: second, start: 0n, end: 1n });
    assert.equal(next.members.find((member) => member.key === first)?.timedOut, true);
    assert.equal(next.eligibilityChangedAt, 125n);
    assert.equal(evaluateRoundRobinProposer(next, second).primary, second);
    assert.equal(fullWindow.members.find((member) => member.key === first)?.timedOut, false);
});

test("a competing prefix cannot reuse the cursor after the first acceptance", () => {
    const old = view();
    const { next } = acceptRoundRobinPrefix(old, { submitter: second, start: 0n, end: 1n });
    assert.throws(() => acceptRoundRobinPrefix(next, { submitter: first, start: 0n, end: 3n }), /advance the current cursor/);
    assert.equal(evaluateRoundRobinProposer(next, first).backlogSinceHeight, 86n);
    assert.equal(evaluateRoundRobinProposer(old, first).backlogSinceHeight, 84n);
});

test("the rotation and waiting time stay exact at the integer limits", () => {
    const height = (1n << 64n) - 1n;
    const v = view({ height, timeout: 2n, epochLength: 1n, domainId: 0xffff_ffff, admittedCount: 1n,
        receiveHeights: new Map([[0n, height - 1n]]), members: [member(third), member(first), member(second)] });
    const decision = evaluateRoundRobinProposer(v, first);
    assert.equal(decision.primary, first);
    assert.equal(decision.fallbackOpen, false);
    assert.throws(() => evaluateRoundRobinProposer({ ...v, height: height + 1n }, first), /Invalid u64/);
    assert.throws(() => evaluateRoundRobinProposer({ ...v, epochLength: 0n }, first), /Inconsistent proposer view/);
});

test("missing or future confirmation and ambiguous member keys fail closed", () => {
    const v = view({ receiveHeights: new Map([[0n, 84n]]) });
    assert.throws(() => acceptRoundRobinPrefix(v, { submitter: second, start: 0n, end: 1n }), /confirmation height/);
    assert.equal(v.consumedCount, 0n);
    assert.throws(() => evaluateRoundRobinProposer(view({ receiveHeights: new Map([[0n, 113n]]) }), second), /confirmation height/);
    assert.throws(() => evaluateRoundRobinProposer(view({ members: [member(first), member(first)] }), second), /duplicate proposer/);
    assert.throws(() => evaluateRoundRobinProposer(view({ members: [member(first + "\n")] }), second), /invalid or duplicate/i);
});

test("a zero confirmation from the Go lookup cannot mature the backlog", () => {
    const unresolved = view({ receiveHeights: new Map([[0n, 0n]]) });
    assert.throws(() => evaluateRoundRobinProposer(unresolved, first), /confirmation height/);
});
