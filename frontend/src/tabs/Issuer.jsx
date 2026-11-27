import React, { useState } from "react";
import { CRED_TYPES, cfg, short, studentKeyOf } from "../chain.js";

/// 학교(발급자) 전용: 학생 증명서 서명 발급과 폐기. 공개 시연에서는 메일 인증 서버가 대신 발급한다.
export default function Issuer({ c, s, account, setMsg, refresh }) {
  const [f, setF] = useState({ holder: "", studentNo: "", id: "", secret: "", days: "365" });
  const [out, setOut] = useState("");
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

  return (
    <section>
      <h2>발급 기관 (학교)</h2>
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
  );
}
