import React, { useEffect, useState } from "react";
import { STATUSES, TIERS, date, short, won } from "../chain.js";

const S = { Proposed: 0, Approved: 1, Timelock: 2, Voting: 3, Frozen: 4, Passed: 5, Executed: 6, Rejected: 7 };

export default function Proposals({ c, s, account, run }) {
  const v = c.DuesSafe;
  const [list, setList] = useState([]);
  useEffect(() => {
    v.proposalCount().then((n) => Promise.all([...Array(Number(n)).keys()].map((i) => v.getProposal(i))))
      .then((ps) => setList(ps.map((p, id) => ({ ...p.toObject(), id })).reverse()));
  }, [v]);

  const isAuditor = account?.toLowerCase() === s.auditor.toLowerCase();
  return (
    <section>
      <h2>지출 목록 ({list.length}건)</h2>
      <table>
        <thead><tr><th>#</th><th>내용</th><th>구간·상태</th><th>진행</th><th>할 수 있는 일</th></tr></thead>
        <tbody>
          {list.map((p) => {
            const st = Number(p.status);
            const voting = st === S.Voting || st === S.Frozen;
            const voteOpen = voting && s.now < Number(p.voteEnd);
            const open = st !== S.Executed && st !== S.Rejected;
            const mine = account?.toLowerCase() === p.proposer.toLowerCase();
            return (
              <tr key={p.id}>
                <td>{p.id}</td>
                <td>
                  {won(p.amount)} → <span className="mono">{short(p.to)}</span><br />
                  {p.reason}<br /><small>제안자 {short(p.proposer)}</small>
                  {p.receipt !== "0x" + "0".repeat(64) && <><br /><small className="mono">영수증 {p.receipt.slice(0, 18)}…</small></>}
                </td>
                <td><span className="tag">{TIERS[Number(p.tier)]}</span><span className="tag">{STATUSES[st]}</span></td>
                <td>
                  {st === S.Timelock && <>공개 대기 끝: {date(p.timelockEnd)}<br />이의 {String(p.challenges)}건</>}
                  {voting && <>투표 끝: {date(p.voteEnd)}<br />찬성 {String(p.votesFor)} / 반대 {String(p.votesAgainst)}</>}
                  {st === S.Executed && <>집행: {date(p.executedAt)}</>}
                </td>
                <td>
                  {s.isExec && [S.Proposed, S.Approved, S.Timelock, S.Voting, S.Passed].includes(st) &&
                    <button className="act" onClick={() => run(`#${p.id} 승인`, () => v.approveProposal(p.id))}>승인</button>}
                  {s.isPayer && st === S.Timelock && s.now < Number(p.timelockEnd) &&
                    <button className="act" onClick={() => run(`#${p.id} 이의 제기`, () => v.challenge(p.id))}>이의 제기</button>}
                  {s.isPayer && voteOpen && <>
                    <button className="act" onClick={() => run(`#${p.id} 찬성`, () => v.vote(p.id, true))}>찬성</button>
                    <button className="act" onClick={() => run(`#${p.id} 반대`, () => v.vote(p.id, false))}>반대</button>
                  </>}
                  {voting && !voteOpen && <button className="act" onClick={() => run(`#${p.id} 결과 확정`, () => v.resolve(p.id))}>결과 확정</button>}
                  {[S.Approved, S.Timelock, S.Passed, S.Voting].includes(st) &&
                    <button className="act" onClick={() => run(`#${p.id} 집행`, () => v.execute(p.id))}>집행</button>}
                  {isAuditor && [S.Proposed, S.Approved, S.Timelock].includes(st) &&
                    <button className="act" onClick={() => run(`#${p.id} 동결`, () => v.freeze(p.id))}>동결</button>}
                  {open && (mine || s.isExec) &&
                    <button className="act" onClick={() => run(`#${p.id} 취소`, () => v.cancel(p.id))}>취소</button>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p><small>집행 조건(승인 수, 대기, 투표 가결)은 컨트랙트가 판단합니다. 안 되면 실패 이유가 위에 표시됩니다.</small></p>
    </section>
  );
}
