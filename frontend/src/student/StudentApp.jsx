import React, { useEffect, useState } from "react";
import { api, cfg, credArgs, demoCred, faucet, isLocal, preflight, saveCred, won } from "../chain.js";
import Dashboard from "../tabs/Dashboard.jsx";
import Election from "../tabs/Election.jsx";
import { STEPS, plainStatus, quorum, remaining, stepState, todos } from "./logic.js";

const FEE = 12000n;

/// 학생 화면: 처음엔 단계 안내, 다 끝나면(또는 "둘러보기") 내 학생증 + 지금 할 일
export default function StudentApp(ctx) {
  const { s, account, cred } = ctx;
  const st = stepState({ account, eth: s.eth, cred, isPayer: s.isPayer });
  const [browse, setBrowse] = useState(false);
  if (st.current < 3 && !browse) return <Steps {...ctx} st={st} onBrowse={() => setBrowse(true)} />;
  return <Home {...ctx} st={st} onSteps={() => setBrowse(false)} />;
}

function Receipt({ rows }) {
  return (
    <div className="slip">
      {rows.map(([k, v, tone]) => (
        <div className="line" key={k}><span>{k}</span><span className={tone}>{v}</span></div>
      ))}
    </div>
  );
}

// ───────── 단계 안내 ─────────

function Steps(ctx) {
  const { st, onBrowse } = ctx;
  const Body = [WalletStep, CredStep, PayStep][st.current];
  const status = (i) => (st.done[i] ? ["완료", "ok"] : i === st.current ? ["진행 중", ""] : ["대기", "muted"]);
  return (
    <div className="narrow">
      <div className="progress" aria-label={`${st.current + 1} / 3 단계`}>
        {STEPS.map((n, i) => <i key={n} className={st.done[i] ? "ok" : i === st.current ? "on" : ""} />)}
      </div>
      <p className="muted">{st.current + 1}단계 · {STEPS[st.current]}</p>
      <Body {...ctx} />
      <Receipt rows={STEPS.map((n, i) => [n === "회비 내기" ? "회비 12,000원" : n, ...status(i)])} />
      <button className="link" onClick={onBrowse}>단계는 나중에 하고 학생회 지출 먼저 둘러보기</button>
    </div>
  );
}

function WalletStep({ s, account, setMsg, refresh }) {
  if (!window.ethereum) {
    return (
      <section className="step">
        <h2>지갑 앱 MetaMask가 필요해요</h2>
        <p>블록체인에 투표하고 회비를 내려면 지갑이 있어야 합니다. 브라우저 확장 프로그램으로 설치하고 지갑을 만든 뒤 이 페이지를 새로고침하세요.</p>
        <a className="btn" href="https://metamask.io/download/" target="_blank" rel="noreferrer">MetaMask 설치하기</a>
      </section>
    );
  }
  if (!account) {
    return (
      <section className="step">
        <h2>지갑을 연결해 주세요</h2>
        <p>MetaMask에서 연결을 허락하고 {isLocal ? "Hardhat Local" : "Sepolia 테스트"} 네트워크로 바꿔 주세요.
          {!isLocal && " Sepolia가 안 보이면 MetaMask 설정에서 \"테스트 네트워크 보기\"를 켜세요."}</p>
        <button className="btn" onClick={() => location.reload()}>지갑 연결하기</button>
      </section>
    );
  }
  return (
    <section className="step">
      <h2>거래 수수료로 쓸 테스트 ETH를 받아요</h2>
      <p>투표·납부를 블록체인에 기록할 때 아주 적은 수수료가 듭니다. 시연용 테스트 ETH라 <b>실제 돈이 아니고 무료</b>예요. 0.01 ETH면 충분합니다.</p>
      {isLocal ? (
        <button className="btn" onClick={() => faucet(account).then(refresh, (e) => setMsg({ err: e.message }))}>로컬 테스트 ETH 받기</button>
      ) : (
        <>
          <ul>
            <li><a href="https://cloud.google.com/application/web3/faucet/ethereum/sepolia" target="_blank" rel="noreferrer">Google Cloud 파우셋</a>: 구글 계정으로 로그인하고 내 지갑 주소를 붙여 넣기</li>
            <li><a href="https://sepolia-faucet.pk910.de/" target="_blank" rel="noreferrer">PoW 파우셋</a>: 계정 없이 브라우저로 몇 분 채굴해서 받기</li>
          </ul>
          <p className="muted">내 지갑 주소: <span className="mono">{account}</span></p>
          <button className="btn" onClick={refresh}>받았어요, 잔액 다시 확인</button>
        </>
      )}
    </section>
  );
}

function CredStep({ c, account, setMsg, refresh }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [other, setOther] = useState(false);
  const [paste, setPaste] = useState("");

  /// 내 주소로 발급됐고 체인에서 유효한 증명서만 보관한다
  const keep = async (obj) => {
    if (!obj || obj.credential.holder.toLowerCase() !== account.toLowerCase()) return setMsg({ err: "내 지갑 주소로 발급된 증명서가 아니에요" });
    const [valid] = await c.StudentCertificate.verify(obj.credential, obj.signature, account);
    if (!valid) return setMsg({ err: "증명서가 유효하지 않아요 (만료·폐기되었거나 다른 네트워크용)" });
    saveCred(account, obj);
    setMsg({ ok: "학생 증명서를 받았어요" });
    refresh();
  };
  const sendCode = () => api("request-code", { email, address: account })
    .then(() => { setSent(true); setMsg({ ok: `${email}로 코드를 보냈어요. 학교 메일함(스팸함 포함)을 확인하세요` }); }, (e) => setMsg({ err: e.message }));
  const issue = () => api("issue", { email, address: account, code }).then(keep, (e) => setMsg({ err: e.message }));

  return (
    <section className="step">
      <h2>학교 메일로 학생임을 확인해요</h2>
      <p>학교 계정(@hallym.ac.kr) 1개당 한 명으로 인정돼요. 메일로 받은 코드를 붙여 넣으면 학생 증명서가 이 브라우저에 저장됩니다. 메일 주소는 블록체인에 올라가지 않아요.</p>
      {isLocal ? (
        <button className="btn" onClick={async () => keep(await demoCred(account))}>시연용 증명서 받기 (로컬)</button>
      ) : !sent ? (
        <div className="row">
          <input aria-label="학교 메일" placeholder="20231234@hallym.ac.kr" value={email} onChange={(x) => setEmail(x.target.value)} size={30} />
          <button className="btn" disabled={!email.trim()} onClick={sendCode}>인증 코드 보내기</button>
        </div>
      ) : (
        <div className="row">
          <input aria-label="인증 코드" placeholder="메일로 받은 10자리 코드" value={code} onChange={(x) => setCode(x.target.value)} size={16} />
          <button className="btn" disabled={code.trim().length !== 10} onClick={issue}>증명서 받기</button>
          <button className="link" onClick={() => setSent(false)}>메일 다시 보내기</button>
        </div>
      )}
      <button className="link" onClick={() => setOther(!other)}>{other ? "접기" : "증명서 파일이 이미 있어요"}</button>
      {other && (
        <div>
          <input type="file" accept=".json" aria-label="증명서 파일" onChange={async (x) => keep(JSON.parse(await x.target.files[0].text()))} />
          <textarea placeholder="또는 증명서 JSON 붙여 넣기" value={paste} onChange={(x) => setPaste(x.target.value)} />
          <button className="btn line" disabled={!paste} onClick={() => keep(JSON.parse(paste))}>붙여 넣은 증명서 쓰기</button>
        </div>
      )}
    </section>
  );
}

function PayStep({ c, s, cred, run, account }) {
  const v = c.DuesSafe;
  const canPay = s.phase === 1 || (s.allowLatePayment && s.phase === 2 && s.now < Number(s.termEnd));
  const hasToken = s.myBalance >= FEE;
  return (
    <section className="step">
      <h2>학생회비 12,000원을 내요</h2>
      <p>시연용 <b>모의 원화</b>로 냅니다. 버튼으로 무료로 받는 가짜 돈이에요. 회비를 내면 학생회 지출에 이의를 제기하고 투표할 수 있습니다.</p>
      {!canPay ? (
        <p className="warn">지금은 회비를 받는 기간이 아니에요{s.phase === 0 ? ". 학생회 선거가 진행 중이니 아래 \"둘러보기\"에서 선거에 참여하세요" : s.phase === 3 ? " (학생회 해산됨)" : ""}.</p>
      ) : (
        <div className="row">
          <button className="btn line" disabled={hasToken} onClick={() => run("모의 원화 받기", () => c.MockKRW.mint(account, FEE))}>
            {hasToken ? "모의 원화 12,000원 있음 ✓" : "① 모의 원화 12,000원 받기"}
          </button>
          <button className="btn" disabled={!hasToken || !cred}
            onClick={() => run("회비 내기", async () => {
              // 허락이 블록에 기록된 뒤 납부한다. MetaMask가 예전 블록 기준으로 가스를 추정해 "허락 없음"으로 실패하지 않게 한도를 직접 준다
              if ((await c.MockKRW.allowance(account, v.target)) < FEE) await (await c.MockKRW.approve(v.target, FEE)).wait();
              await preflight(v, "pay", credArgs(cred), account);
              return v.pay(...credArgs(cred), { gasLimit: 400_000n });
            })}>
            ② 회비 내기
          </button>
        </div>
      )}
      {canPay && <p className="muted">②에서 MetaMask 확인 창이 두 번 떠요: 토큰 사용 허락 → 납부.</p>}
    </section>
  );
}

// ───────── 홈: 내 학생증 + 지금 할 일 ─────────

function Home(ctx) {
  const { c, s, account, cred, run, st, onSteps } = ctx;
  const v = c.DuesSafe;
  const [list, setList] = useState(null);
  const [mine, setMine] = useState({ voted: new Set(), challenged: new Set() });
  const [ledger, setLedger] = useState(false);

  useEffect(() => {
    (async () => {
      const n = Number(await v.proposalCount());
      const ps = await Promise.all([...Array(n).keys()].map(async (id) => ({ ...(await v.getProposal(id)).toObject(), id })));
      setList(ps.reverse());
      if (!account) return;
      // 컨트랙트에 "내가 투표했는지" 조회 함수가 없어 이벤트에서 내 주소를 찾는다
      // shortcut: 동결 해제 투표 같은 두 번째 투표 라운드는 구분하지 않는다. 라운드가 생기면 이벤트 블록과 라운드 시작을 비교
      const from = cfg.deployBlock ?? 0;
      const [voted, challenged] = await Promise.all([v.queryFilter("Voted", from), v.queryFilter("Challenged", from)]);
      const me = account.toLowerCase();
      const ids = (logs, i) => new Set(logs.filter((l) => l.args[i].toLowerCase() === me).map((l) => Number(l.args[0])));
      setMine({ voted: ids(voted, 1), challenged: ids(challenged, 1) });
    })().catch(() => setList([]));
  }, [v, account]);

  const items = list ? todos(list, s, mine) : [];
  const q = quorum(s.payerCount);
  return (
    <div className="narrow">
      <h2>내 학생증</h2>
      <Receipt rows={[
        ["학생 증명서", cred ? "확인됨" : "없음", cred ? "ok" : "muted"],
        ["회비", s.isPayer ? `${won(FEE)} 납부` : "미납", s.isPayer ? "ok" : "muted"],
        ["투표권", s.isPayer ? "있음" : "회비를 내면 생겨요", s.isPayer ? "ok" : "muted"],
      ]} />
      {st.current < 3 && <button className="link" onClick={onSteps}>남은 단계 이어서 하기 ({STEPS[st.current]})</button>}

      {s.phase === 0 && (
        // 학생회가 아직 없으면(선거 진행 중) 후보 등록·투표를 여기서 한다
        <>
          <h2 className="gap">학생회 선거 진행 중</h2>
          <Election {...ctx} />
        </>
      )}

      <h2 className="gap">지금 할 일</h2>
      {list === null ? <p className="muted">불러오는 중…</p> : items.length === 0 ? (
        <p className="muted">{s.isPayer ? "지금 투표하거나 이의를 낼 지출이 없어요. 아래 지출 내역을 둘러보세요." : "회비를 내면 학생회 지출에 투표할 수 있어요."}</p>
      ) : items.map((t) => t.kind === "claim" ? (
        <div className="todo" key="claim">
          <span className="due">학생회 해산 · 환급 마감 {remaining(t.deadline - s.now)}</span>
          <div className="total"><b>남은 회비 돌려받기</b><span className="num">{won(s.dissolveShare)}</span></div>
          <button className="btn" onClick={() => run("해산 환급 받기", () => v.claimDissolution())}>돌려받기</button>
        </div>
      ) : (
        <div className="todo" key={`${t.kind}-${t.p.id}`}>
          <span className="due">{t.kind === "vote" ? "투표" : "이의 제기"} 마감 {remaining(t.deadline - s.now)}</span>
          <div className="total"><b>{t.p.reason}</b><span className="num">{won(t.p.amount)}</span></div>
          {t.kind === "vote" ? (
            <>
              <p className="muted">찬성 {String(t.p.votesFor)} · 반대 {String(t.p.votesAgainst)} · 정족수 {q}표
                {Number(t.p.votesFor + t.p.votesAgainst) < q && ` (${q - Number(t.p.votesFor + t.p.votesAgainst)}표 더 필요)`}</p>
              <button className="btn" onClick={() => run("찬성 투표", () => v.vote(t.p.id, true))}>찬성</button>{" "}
              <button className="btn line" onClick={() => run("반대 투표", () => v.vote(t.p.id, false))}>반대</button>
            </>
          ) : (
            <>
              <p className="muted">이 지출이 의심스러우면 이의를 내세요. 납부자 10%({Math.ceil(Number(s.payerCount) / 10)}명)가 이의를 내면 납부자 투표로 넘어갑니다. 지금 {String(t.p.challenges)}명.</p>
              <button className="btn line" onClick={() => run("이의 제기", () => v.challenge(t.p.id))}>이의 제기</button>
            </>
          )}
        </div>
      ))}

      <h2 className="gap">학생회 지출 내역</h2>
      {list && list.length === 0 && <p className="muted">아직 제안된 지출이 없어요.</p>}
      {list && list.length > 0 && (
        <div className="slip">
          {list.map((p) => (
            <div className="line" key={p.id}>
              <span>{p.reason} · {won(p.amount)}</span>
              <span className={["가결", "집행됨"].includes(plainStatus(p, s)) ? "ok" : ["투표 중", "이의 받는 중"].includes(plainStatus(p, s)) ? "due" : "muted"}>{plainStatus(p, s)}</span>
            </div>
          ))}
        </div>
      )}

      <button className="link gap" onClick={() => setLedger(!ledger)}>{ledger ? "장부 접기" : "금고 장부 전체 보기 (잔액·이력)"}</button>
      {ledger && <Dashboard {...ctx} />}
    </div>
  );
}
