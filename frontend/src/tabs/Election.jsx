import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { commitOf, credArgs, date, short } from "../chain.js";

export default function Election({ c, s, account, run, cred }) {
  const e = c.Election;
  const [info, setInfo] = useState(null);
  const [mate, setMate] = useState("");
  const [teamId, setTeamId] = useState("1");
  const [choice, setChoice] = useState("1");
  const saltKey = `salt:${e.target}:${account}`; // 공개 때 다시 써야 하므로 브라우저에 보관

  useEffect(() => {
    (async () => {
      const [registerEnd, commitEnd, revealEnd, n, finalized, winner, validVotes, against, committed] = await Promise.all([
        e.registerEnd(), e.commitEnd(), e.revealEnd(), e.teamCount(), e.finalized(), e.winner(), e.validVotes(), e.tally(0),
        account ? e.hasCommitted(account) : false,
      ]);
      const teams = await Promise.all([...Array(Number(n)).keys()].map(async (i) => ({
        id: i + 1, ...(await e.candidates(i + 1)).toObject(), votes: await e.tally(i + 1),
      })));
      setInfo({ registerEnd, commitEnd, revealEnd, teams, finalized, winner, validVotes, against, committed });
    })();
  }, [e, account]);
  if (!info) return <p>선거 읽는 중…</p>;

  const t = s.now;
  const stage = t < info.registerEnd ? "후보 등록" : t < info.commitEnd ? "투표(commit)" : t < info.revealEnd ? "공개(reveal)" : "확정 가능";
  const saved = JSON.parse(localStorage.getItem(saltKey) ?? "null");

  const commit = () => run("투표 제출", () => {
    // 같은 선택이면 저장된 salt를 다시 쓴다: 제출을 두 번 눌러도 commitment가 같아 첫 표가 유효하다
    const old = JSON.parse(localStorage.getItem(saltKey) ?? "null");
    const salt = old?.choice === choice ? old.salt : ethers.hexlify(ethers.randomBytes(32));
    localStorage.setItem(saltKey, JSON.stringify({ choice, salt }));
    return e.commitVote(commitOf(choice, salt, account), ...credArgs(cred));
  });

  return (
    <>
      <section>
        <h2>선거 ({stage})</h2>
        <dl>
          <dt>후보 등록 마감</dt><dd>{date(info.registerEnd)}</dd>
          <dt>투표 마감</dt><dd>{date(info.commitEnd)}</dd>
          <dt>공개 마감</dt><dd>{date(info.revealEnd)}</dd>
          <dt>결과</dt><dd>{info.finalized ? (Number(info.winner) ? `${info.winner}번 팀 당선` : "무효 — 재선거 필요") : "미확정"} (유효 {String(info.validVotes)}표, 반대 {String(info.against)}표)</dd>
        </dl>
      </section>
      <section>
        <h2>후보 팀</h2>
        <table>
          <thead><tr><th>번호</th><th>회장</th><th>부회장</th><th>득표</th></tr></thead>
          <tbody>
            {info.teams.map((tm) => (
              <tr key={tm.id}><td>{tm.id}</td><td className="mono">{short(tm.president)}</td>
                <td className="mono">{tm.vicePresident === ethers.ZeroAddress ? `대기 (지명: ${short(tm.runningMate)})` : short(tm.vicePresident)}</td>
                <td>{String(tm.votes)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h2>참여</h2>
        <div className="row">
          <input placeholder="러닝메이트(부회장 후보) 주소" value={mate} onChange={(x) => setMate(x.target.value)} size={44} />
          <button className="act" disabled={!cred || stage !== "후보 등록"}
            onClick={() => run("후보 등록", () => e.registerCandidate(...credArgs(cred), mate))}>회장 후보 등록</button>
        </div>
        <div className="row">
          <input value={teamId} onChange={(x) => setTeamId(x.target.value)} size={4} />
          <button className="act" disabled={!cred || stage !== "후보 등록"}
            onClick={() => run("팀 합류", () => e.joinTeam(teamId, ...credArgs(cred)))}>부회장으로 합류</button>
        </div>
        <div className="row">
          <select value={choice} onChange={(x) => setChoice(x.target.value)}>
            {info.teams.map((tm) => <option key={tm.id} value={tm.id}>{tm.id}번 팀</option>)}
            <option value="0">반대 (단독 후보일 때)</option>
          </select>
          <button className="act" disabled={!cred || stage !== "투표(commit)" || info.committed} onClick={commit}>투표 제출</button>
          <button className="act" disabled={!saved || stage !== "공개(reveal)"}
            onClick={() => run("투표 공개", () => e.revealVote(saved.choice, saved.salt))}>내 투표 공개</button>
          <button className="act" disabled={stage !== "확정 가능" || info.finalized} onClick={() => run("선거 확정", () => e.finalize())}>결과 확정</button>
        </div>
        <small>투표 내용과 salt는 공개할 때까지 이 브라우저에만 저장됩니다{saved ? ` (저장됨: ${saved.choice}번)` : ""}.</small>
      </section>
    </>
  );
}
