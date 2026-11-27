import React, { useState } from "react";
import { CRED_TYPES, api, cfg, demoCred, isLocal, saveCred, short, studentKeyOf } from "../chain.js";

export default function Credentials({ c, s, account, cred, setMsg, refresh }) {
  const [f, setF] = useState({ holder: "", studentNo: "", id: "", secret: "", days: "365" });
  const [out, setOut] = useState("");
  const [paste, setPaste] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const isSchool = account?.toLowerCase() === s.issuer.toLowerCase();
  const set = (k) => (x) => setF({ ...f, [k]: x.target.value });

  const issue = async () => {
    try {
      const signer = c.StudentCertificate.runner;
      const credential = {
        id: f.id, issuer: account, holder: f.holder, studentKey: studentKeyOf(f.secret, f.studentNo), isStudent: true,
        expiresAt: String(s.now + Number(f.days) * 86400),
      };
      const domain = { name: "StudentCertificate", version: "1", chainId: cfg.chainId, verifyingContract: c.StudentCertificate.target };
      const json = JSON.stringify({ credential, signature: await signer.signTypedData(domain, CRED_TYPES, credential) }, null, 2);
      setOut(json);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      a.download = `credential-${f.studentNo || f.id}.json`;
      a.click();
    } catch (e) { setMsg({ err: `발급 실패: ${e.shortMessage ?? e.message}` }); }
  };

  /// 증명서가 내 주소 것이고 체인에서 유효할 때만 보관한다.
  const keep = async (obj) => {
    if (!obj || obj.credential.holder.toLowerCase() !== account.toLowerCase()) return setMsg({ err: "내 주소로 발급된 증명서가 아닙니다" });
    const [valid] = await c.StudentCertificate.verify(obj.credential, obj.signature, account);
    if (!valid) return setMsg({ err: "체인 검증 실패 (서명·발급자·만료·폐기 확인)" });
    saveCred(account, obj);
    setMsg({ ok: "증명서를 이 브라우저에 보관했습니다" });
    refresh();
  };

  const requestCode = async () => {
    try {
      await api("request-code", { email, address: account });
      setSent(true);
      setMsg({ ok: `${email}로 인증 코드를 보냈습니다 (스팸함도 확인하세요)` });
    } catch (e) { setMsg({ err: e.message }); }
  };
  const issueByMail = async () => {
    try { await keep(await api("issue", { email, address: account, code })); } catch (e) { setMsg({ err: e.message }); }
  };

  return (
    <>
      {!isLocal && (
        <section>
          <h2>학생 증명서 받기 (학교 메일 인증)</h2>
          <p><small>학번 메일(<b>학번@hallym.ac.kr</b>)만 쓸 수 있고, 학번 1개당 1명으로 인정됩니다. 지갑을 바꿔 다시 받아도 한 번만 납부·투표할 수 있습니다.</small></p>
          <div className="row">
            <input placeholder="20231234@hallym.ac.kr" value={email} onChange={(x) => setEmail(x.target.value)} size={34} />
            <button className="act" disabled={!account || !email} onClick={requestCode}>인증 코드 받기</button>
          </div>
          <div className="row">
            <input placeholder="메일로 받은 10자리 코드" value={code} onChange={(x) => setCode(x.target.value)} size={14} />
            <button className="act" disabled={!account || !sent || code.trim().length !== 10} onClick={issueByMail}>증명서 발급</button>
          </div>
        </section>
      )}
      <section>
        <h2>학생 지갑</h2>
        <p>{cred ? <>보관 중: 번호 {cred.credential.id}, 발급자 <span className="mono">{short(cred.credential.issuer)}</span></> : "보관한 증명서 없음"}</p>
        <div className="row">
          <input type="file" accept=".json" disabled={!account} onChange={async (x) => keep(JSON.parse(await x.target.files[0].text()))} />
          {isLocal && <button className="act" disabled={!account} onClick={async () => keep(await demoCred(account))}>시연용 증명서 불러오기</button>}
        </div>
        <textarea placeholder="또는 증명서 JSON 붙여 넣기" value={paste} onChange={(x) => setPaste(x.target.value)} />
        <button className="act" disabled={!account || !paste} onClick={() => keep(JSON.parse(paste))}>붙여 넣은 증명서 보관</button>
      </section>
      <section>
        <h2>발급자 (학교)</h2>
        {!isSchool && <p><small>학교 계정(<span className="mono">{short(s.issuer)}</span>)으로 연결해야 서명할 수 있습니다.</small></p>}
        <div className="row">
          <input placeholder="학생 지갑 주소" value={f.holder} onChange={set("holder")} size={44} />
          <input placeholder="학번" value={f.studentNo} onChange={set("studentNo")} size={10} />
          <input placeholder="증명서 번호" value={f.id} onChange={set("id")} size={8} />
          <input placeholder="학교 비밀값" type="password" value={f.secret} onChange={set("secret")} />
          <input placeholder="유효 일수" value={f.days} onChange={set("days")} size={5} />
          <button className="act" disabled={!isSchool} onClick={issue}>서명·발급 (JSON 다운로드)</button>
        </div>
        <div className="row">
          <input placeholder="폐기할 증명서 번호" id="rv" size={10} />
          <button className="act" disabled={!isSchool}
            onClick={() => c.StudentCertificate.revoke(document.getElementById("rv").value).then((t) => t.wait()).then(refresh, (e) => setMsg({ err: e.shortMessage }))}>
            폐기 (휴학·졸업)
          </button>
        </div>
        {out && <textarea readOnly value={out} />}
      </section>
    </>
  );
}
