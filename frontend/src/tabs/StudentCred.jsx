import React, { useState } from "react";
import { demoCred, isLocal, saveCred, short } from "../chain.js";
import { DemoIssueButton } from "../student/StudentApp.jsx";

export default function StudentCred({ c, account, cred, setMsg, refresh }) {
  const [paste, setPaste] = useState("");
  /// 증명서가 내 주소 것이고 체인에서 유효할 때만 보관한다.
  const keep = async (obj) => {
    if (!obj || obj.credential.holder.toLowerCase() !== account.toLowerCase()) return setMsg({ err: "내 주소로 발급된 증명서가 아닙니다" });
    const [valid] = await c.StudentCertificate.verify(obj.credential, obj.signature, account);
    if (!valid) return setMsg({ err: "체인 검증 실패 (서명·발급자·만료·폐기 확인)" });
    saveCred(account, obj);
    setMsg({ ok: "증명서를 이 브라우저에 보관했습니다" });
    refresh();
  };

  return (
    <>
      {!isLocal && account && (
        <section>
          <h2>학생 증명서 받기</h2>
          <DemoIssueButton c={c} account={account} setMsg={setMsg} refresh={refresh} />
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
    </>
  );
}
