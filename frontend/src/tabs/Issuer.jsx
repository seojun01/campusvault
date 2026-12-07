import React, { useState } from "react";
import { CRED_TYPES, cfg, short, studentKeyOf } from "../chain.js";

/// 학교(발급자) 전용: 학생 증명서 서명 발급과 폐기. 체험 사이트에서는 시연 발급 서버(api/issue.js)가 지갑 주소마다 대신 발급한다.
export default function Issuer({ c, s, account, setMsg, refresh }) {
  const [f, setF] = useState({ holder: "", email: "", id: "", secret: "", days: "365" });
  const [out, setOut] = useState("");
  const isSchool = account?.toLowerCase() === s.issuer.toLowerCase();
  const set = (k) => (x) => setF({ ...f, [k]: x.target.value });

  const issue = async () => {
    try {
      const signer = c.StudentCertificate.runner;
      const credential = {
        id: f.id, issuer: account, holder: f.holder, studentKey: studentKeyOf(f.secret, f.email.trim().toLowerCase()) /* 같은 학생(같은 식별값) = 같은 키 */, isStudent: true,
        expiresAt: String(s.now + Number(f.days) * 86400),
      };
      const domain = { name: "StudentCertificate", version: "1", chainId: cfg.chainId, verifyingContract: c.StudentCertificate.target };
      const json = JSON.stringify({ credential, signature: await signer.signTypedData(domain, CRED_TYPES, credential) }, null, 2);
      setOut(json);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      a.download = `credential-${f.email.split("@")[0] || f.id}.json`;
      a.click();
    } catch (e) { setMsg({ err: `발급 실패: ${e.shortMessage ?? e.message}` }); }
  };

  return (
    <section>
      <h2>발급 기관 (학교)</h2>
      <p><small>학교가 직접 발급하는 화면입니다: 학생 식별값(학교 메일·학번)과 <code>.env</code>의 <b>STUDENT_SECRET</b>을 넣으세요. 같은 학생에게는 항상 같은 값을 써야 1인 1표가 유지됩니다.</small></p>
      {!isSchool && <p><small>학교 계정(<span className="mono">{short(s.issuer)}</span>)으로 연결해야 서명할 수 있습니다.</small></p>}
      <div className="row">
        <input placeholder="학생 지갑 주소" value={f.holder} onChange={set("holder")} size={44} />
        <input placeholder="학생 식별값 (학교 메일·학번)" value={f.email} onChange={set("email")} size={24} />
        <input placeholder="증명서 번호" value={f.id} onChange={set("id")} size={8} />
        <input placeholder="STUDENT_SECRET (.env)" type="password" value={f.secret} onChange={set("secret")} />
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
  );
}
