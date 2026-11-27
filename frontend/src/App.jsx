import React, { useCallback, useEffect, useState } from "react";
import { connect, contractsFor, faucet, isLocal, reason, short, loadCred } from "./chain.js";
import Start from "./tabs/Start.jsx";
import Dashboard from "./tabs/Dashboard.jsx";
import PayRefund from "./tabs/PayRefund.jsx";
import Proposals from "./tabs/Proposals.jsx";
import Election from "./tabs/Election.jsx";
import ExecPanel from "./tabs/ExecPanel.jsx";
import Credentials from "./tabs/Credentials.jsx";

const TABS = [
  ["시작하기", Start], ["금고 대시보드", Dashboard], ["납부·환불", PayRefund], ["지출 목록", Proposals],
  ["선거", Election], ["집행부 패널", ExecPanel], ["발급자·학생 지갑", Credentials],
];

/// 화면 전체가 쓰는 체인 상태 한 묶음. 트랜잭션마다 다시 읽는다.
async function snapshot(c, account) {
  const v = c.DuesSafe;
  const [now, phase, balance, payerCount, totalRaised, refundableUntil, termEnd, president, vicePresident,
    treasurer, pendingTreasurer, auditor, owner, issuer, dissolved, claimDeadline, dissolveShare, allowLatePayment] = await Promise.all([
    v.runner.provider.getBlock("latest").then((b) => b.timestamp), v.phase(), c.MockKRW.balanceOf(v.target),
    v.payerCount(), v.totalRaised(), v.refundableUntil(), v.termEnd(), v.president(), v.vicePresident(),
    v.treasurer(), v.pendingTreasurer(), v.auditor(), v.owner(), c.StudentCertificate.issuer(), v.dissolved(),
    v.claimDeadline(), v.dissolveShare(), v.allowLatePayment(),
  ]);
  const me = account
    ? await Promise.all([v.isExecutive(account), v.isStaff(account), v.paid(account), c.MockKRW.balanceOf(account), v.claimed(account),
      v.runner.provider.getBalance(account)])
    : [false, false, false, 0n, false, 0n];
  const roles = [];
  if (!account) roles.push("읽기 전용");
  else {
    const a = account.toLowerCase();
    if (a === president.toLowerCase()) roles.push("회장");
    if (a === vicePresident.toLowerCase()) roles.push("부회장");
    if (a === treasurer.toLowerCase()) roles.push("재정국장");
    if (me[1]) roles.push("실무진");
    if (a === auditor.toLowerCase()) roles.push("감사");
    if (a === issuer.toLowerCase()) roles.push("학교(발급자)");
    if (a === owner.toLowerCase()) roles.push("owner");
    if (me[2]) roles.push("납부자");
  }
  return {
    now, phase: Number(phase), balance, payerCount, totalRaised, refundableUntil, termEnd, president, vicePresident,
    treasurer, pendingTreasurer, auditor, owner, issuer, dissolved, claimDeadline, dissolveShare, allowLatePayment,
    isExec: me[0], isStaff: me[1], isPayer: me[2], myBalance: me[3], claimed: me[4], eth: me[5], roles,
  };
}

export default function App() {
  const [tab, setTab] = useState(0);
  const [conn, setConn] = useState(null);
  const [s, setS] = useState(null);
  const [msg, setMsg] = useState(null);
  const [tick, setTick] = useState(0);

  const c = conn && contractsFor(conn.signer ?? conn.provider);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    connect().then((c) => { setConn(c); if (c.error) setMsg({ err: `지갑 연결 실패: ${c.error} (읽기 전용으로 보는 중)` }); });
  }, []);
  useEffect(() => {
    if (!window.ethereum) return;
    const reload = () => connect().then(setConn);
    const reloadPage = () => location.reload(); // 네트워크를 바꾸면 처음부터 다시 연결
    window.ethereum.on("accountsChanged", reload);
    window.ethereum.on("chainChanged", reloadPage);
    return () => {
      window.ethereum.removeListener("accountsChanged", reload);
      window.ethereum.removeListener("chainChanged", reloadPage);
    };
  }, []);
  useEffect(() => {
    if (c) snapshot(c, conn.account).then(setS).catch((e) => setMsg({ err: reason(e) }));
  }, [conn, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  /// 트랜잭션 한 건(또는 여러 건)을 보내고 결과를 알린 뒤 화면을 새로 읽는다.
  const run = async (label, fn) => {
    // 가스비가 없으면 MetaMask가 수수료 경고만 띄우므로 미리 막는다
    if (conn?.account && s?.eth === 0n) {
      return setMsg({ err: `${label}: 가스비(ETH)가 없습니다. ${isLocal ? '"로컬 테스트 ETH 받기"를 누르세요' : "\"시작하기\" 탭에서 Sepolia ETH 받는 법을 보세요"}` });
    }
    setMsg({ ok: `${label} 진행 중…` });
    try {
      for (const tx of [].concat(await fn())) await tx?.wait?.();
      setMsg({ ok: `${label} 완료` });
    } catch (e) {
      setMsg({ err: `${label} 실패: ${reason(e)}` });
    }
    refresh();
  };

  const Tab = TABS[tab][1];
  const ctx = { c, s, account: conn?.account, run, refresh, cred: loadCred(conn?.account), setMsg };
  return (
    <>
      <header>
        <h1>CampusVault</h1>
        <div>
          {s?.roles.map((r) => <span key={r} className="tag">{r}</span>)}
          <span className="mono">{conn?.account ? short(conn.account) : "지갑 없음"}</span>
        </div>
      </header>
      <nav>
        {TABS.map(([name], i) => (
          <button key={name} className={i === tab ? "on" : ""} onClick={() => setTab(i)}>{name}</button>
        ))}
      </nav>
      <main>
        {msg && <div className={`msg ${msg.err ? "err" : "ok"}`}>{msg.err ?? msg.ok}</div>}
        {isLocal && s && conn?.account && s.eth < 10n ** 17n && (
          <div className="msg err">
            이 계정에 가스비(ETH)가 없습니다.{" "}
            <button className="act" onClick={() => faucet(conn.account).then(() => { setMsg({ ok: "테스트 ETH 100개를 채웠습니다" }); refresh(); }, (e) => setMsg({ err: reason(e) }))}>
              로컬 테스트 ETH 받기
            </button>
          </div>
        )}
        {s ? <Tab {...ctx} key={tick} /> : <p>체인 읽는 중…{isLocal && " (로컬 노드가 켜져 있어야 합니다)"}</p>}
      </main>
    </>
  );
}
