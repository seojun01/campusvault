import React, { useCallback, useEffect, useState } from "react";
import { connect, contractsFor, credArgs, ethBalance, faucet, isLocal, reason, short, loadCred } from "./chain.js";
import Start from "./tabs/Start.jsx";
import Dashboard from "./tabs/Dashboard.jsx";
import PayRefund from "./tabs/PayRefund.jsx";
import Proposals from "./tabs/Proposals.jsx";
import Election from "./tabs/Election.jsx";
import ExecPanel from "./tabs/ExecPanel.jsx";
import StudentCred from "./tabs/StudentCred.jsx";
import Issuer from "./tabs/Issuer.jsx";
import StudentApp from "./student/StudentApp.jsx";
import DemoNotice from "./DemoNotice.jsx";

/// 역할별로 보이는 탭. 역할은 체인에서 읽은 주소로 정한다 (화면에서 숨길 뿐, 권한 검사는 컨트랙트가 한다)
const TABS = [
  ["시작하기", Start, (r) => r.student],
  ["금고 대시보드", Dashboard, () => true],
  ["지출 목록", Proposals, (r) => r.student || r.exec || r.staff || r.auditor],
  ["납부·환불", PayRefund, (r) => r.student],
  ["선거", Election, (r) => r.student || r.exec || r.staff],
  ["학생 증명서", StudentCred, (r) => r.student],
  ["집행부 패널", ExecPanel, (r) => r.exec || r.staff],
  ["발급 기관", Issuer, (r) => r.school],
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
  const stored = loadCred(account);
  const me = account
    ? await Promise.all([v.isExecutive(account), v.isStaff(account), v.paid(account), c.MockKRW.balanceOf(account), v.claimed(account),
      ethBalance(account), stored ? c.StudentCertificate.verify(...credArgs(stored), account).then(([ok]) => ok, () => false) : false])
    : [false, false, false, 0n, false, 0n, false];
  // 저장된 증명서는 열 때마다 체인에서 다시 확인한다 (만료·폐기·체인 재배포면 무효)
  if (stored && !me[6]) localStorage.removeItem(`cred:${account.toLowerCase()}`);
  const roles = [];
  const a = account?.toLowerCase();
  const role = {
    exec: !!a && [president, vicePresident, treasurer].some((x) => x.toLowerCase() === a),
    staff: me[1],
    school: !!a && a === issuer.toLowerCase(),
    auditor: !!a && a === auditor.toLowerCase(),
  };
  // 집행부·실무진·기관(학교·감사)이 아니면 학생 화면 (당선 전 회장 후보도 여기)
  role.student = !(role.exec || role.staff || role.school || role.auditor);
  // 오른쪽 위에는 대표 역할 하나만 (우선순위 순). 역할이 없으면 학생
  if (!account) roles.push("읽기 전용");
  else {
    const label = [
      [a === president.toLowerCase(), "회장"], [a === vicePresident.toLowerCase(), "부회장"],
      [a === treasurer.toLowerCase(), "재정국장"], [me[1], "학생회원"], [a === auditor.toLowerCase(), "감사"],
      [a === issuer.toLowerCase(), "학교"],
    ].find(([hit]) => hit);
    roles.push(label ? label[1] : "학생");
  }
  return {
    now, phase: Number(phase), balance, payerCount, totalRaised, refundableUntil, termEnd, president, vicePresident,
    treasurer, pendingTreasurer, auditor, owner, issuer, dissolved, claimDeadline, dissolveShare, allowLatePayment,
    credValid: me[6], role, isExec: me[0], isStaff: me[1], isPayer: me[2], myBalance: me[3], claimed: me[4], eth: me[5], roles,
  };
}

export default function App() {
  const [tabName, setTabName] = useState(null);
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

  const visible = s ? TABS.filter(([, , show]) => show(s.role)) : [];
  const current = visible.find(([n]) => n === tabName) ?? visible[0]; // 계정을 바꿔 탭이 사라지면 첫 탭으로
  const Tab = current?.[1];
  const ctx = { c, s, account: conn?.account, run, refresh, cred: s?.credValid ? loadCred(conn?.account) : null, setMsg };
  return (
    <>
      <header>
        <h1>CampusVault <small>시연용 · 실제 돈 없음</small></h1>
        <div>
          {s?.roles.map((r) => <span key={r} className="tag">{r}</span>)}
          <span className="mono">{conn?.account ? short(conn.account) : "지갑 없음"}</span>
        </div>
      </header>
      {!s?.role.student && <nav>
        {visible.map(([name]) => (
          <button key={name} className={name === current?.[0] ? "on" : ""} onClick={() => setTabName(name)}>{name}</button>
        ))}
      </nav>}
      <main>
        {!isLocal && <DemoNotice />}
        {msg && <div className={`msg ${msg.err ? "err" : "ok"}`}>{msg.err ?? msg.ok}</div>}
        {isLocal && s && conn?.account && s.eth < 10n ** 17n && (
          <div className="msg err">
            이 계정에 가스비(ETH)가 없습니다.{" "}
            <button className="act" onClick={() => faucet(conn.account).then(() => { setMsg({ ok: "테스트 ETH 100개를 채웠습니다" }); refresh(); }, (e) => setMsg({ err: reason(e) }))}>
              로컬 테스트 ETH 받기
            </button>
          </div>
        )}
        {s?.role.student ? <StudentApp {...ctx} key={tick} /> : s && Tab ? <Tab {...ctx} key={tick} /> : <p>체인 읽는 중…{isLocal && " (로컬 노드가 켜져 있어야 합니다)"}</p>}
      </main>
    </>
  );
}
