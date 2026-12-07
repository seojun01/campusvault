// 학생 화면의 판단 로직 테스트: node --test (frontend 폴더에서 npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { stepState, todos, plainStatus, remaining, quorum, startView, explorerUrl } from "./logic.js";

const S = { Proposed: 0, Approved: 1, Timelock: 2, Voting: 3, Frozen: 4, Passed: 5, Executed: 6, Rejected: 7 };
const base = { now: 1000, phase: 2, isPayer: true, claimed: false, claimDeadline: 0n, payerCount: 11n };
const p = (id, status, extra = {}) => ({ id, status: BigInt(status), timelockEnd: 0n, voteEnd: 0n, votesFor: 0n, votesAgainst: 0n, ...extra });
const none = { voted: new Set(), challenged: new Set() };

test("steps: first unfinished step is current, all done = 3", () => {
  assert.deepEqual(stepState({ account: null, eth: 0n, cred: null, isPayer: false }).current, 0);
  assert.deepEqual(stepState({ account: "0x1", eth: 0n, cred: null, isPayer: false }).current, 0); // 가스비 없음
  assert.deepEqual(stepState({ account: "0x1", eth: 1n, cred: null, isPayer: false }).current, 1);
  assert.deepEqual(stepState({ account: "0x1", eth: 1n, cred: {}, isPayer: false }).current, 2);
  const all = stepState({ account: "0x1", eth: 1n, cred: {}, isPayer: true });
  assert.equal(all.current, 3);
  assert.deepEqual(all.done, [true, true, true]);
});

test("todos: open vote and challenge I have not done yet, soonest deadline first", () => {
  const list = [
    p(0, S.Executed),
    p(1, S.Timelock, { timelockEnd: 3000n }),
    p(2, S.Voting, { voteEnd: 2000n }),
    p(3, S.Voting, { voteEnd: 900n }), // 이미 마감
    p(4, S.Frozen, { voteEnd: 5000n }),
  ];
  const t = todos(list, base, none);
  assert.deepEqual(t.map((x) => [x.kind, x.p.id]), [["vote", 2], ["challenge", 1], ["vote", 4]]);
  const done = todos(list, base, { voted: new Set([2, 4]), challenged: new Set([1]) });
  assert.equal(done.length, 0);
});

test("todos: non-payers get none; dissolution claim appears once", () => {
  assert.equal(todos([p(2, S.Voting, { voteEnd: 2000n })], { ...base, isPayer: false }, none).length, 0);
  const claim = todos([], { ...base, phase: 3, claimDeadline: 9000n }, none);
  assert.deepEqual(claim.map((x) => x.kind), ["claim"]);
  assert.equal(todos([], { ...base, phase: 3, claimDeadline: 9000n, claimed: true }, none).length, 0);
});

test("plain status words depend on time", () => {
  assert.equal(plainStatus(p(1, S.Timelock, { timelockEnd: 3000n }), base), "이의 받는 중");
  assert.equal(plainStatus(p(1, S.Timelock, { timelockEnd: 500n }), base), "집행 대기");
  assert.equal(plainStatus(p(1, S.Voting, { voteEnd: 3000n }), base), "투표 중");
  assert.equal(plainStatus(p(1, S.Voting, { voteEnd: 500n }), base), "결과 확정 대기");
  assert.equal(plainStatus(p(1, S.Rejected), base), "부결·취소");
});

test("remaining time and quorum (ceil 20%)", () => {
  assert.equal(remaining(5 * 3600 + 12 * 60), "5시간 12분 남음");
  assert.equal(remaining(40), "곧 마감");
  assert.equal(remaining(-1), "마감됨");
  assert.equal(quorum(11n), 3);
  assert.equal(quorum(40n), 8);
  assert.equal(quorum(0n), 0);
});

test("startView: no wallet → read-only home; unfinished steps → steps unless browsing; all done → home", () => {
  assert.equal(startView({ account: null, st: { current: 0 }, browse: false }), "home");
  assert.equal(startView({ account: "0x1", st: { current: 1 }, browse: false }), "steps");
  assert.equal(startView({ account: "0x1", st: { current: 1 }, browse: true }), "home");
  assert.equal(startView({ account: "0x1", st: { current: 3 }, browse: false }), "home");
});

test("explorerUrl: sepolia links, none for local chain", () => {
  assert.equal(explorerUrl(11155111, "tx", "0xab"), "https://sepolia.etherscan.io/tx/0xab");
  assert.equal(explorerUrl(11155111, "address", "0xcd"), "https://sepolia.etherscan.io/address/0xcd");
  assert.equal(explorerUrl(31337, "tx", "0xab"), null);
});
