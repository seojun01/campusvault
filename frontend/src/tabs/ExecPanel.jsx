import React, { useState } from "react";
import { ethers } from "ethers";
import { credArgs, demoCred, short } from "../chain.js";

/// 다른 사람(재정국장·실무진)을 등록할 때는 그 사람의 증명서 JSON이 필요하다. 시연용은 자동으로 찾는다.
async function credOf(addr, pasted) {
  if (pasted.trim()) return JSON.parse(pasted);
  const d = await demoCred(addr);
  if (!d) throw new Error("이 주소의 증명서 JSON을 붙여 넣으세요");
  return d;
}

export default function ExecPanel({ c, s, account, run }) {
  const v = c.DuesSafe;
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("20000");
  const [why, setWhy] = useState("");
  const [who, setWho] = useState("");
  const [pasted, setPasted] = useState("");
  const [rid, setRid] = useState("0");
  const isPres = account?.toLowerCase() === s.president.toLowerCase();
  const isVp = account?.toLowerCase() === s.vicePresident.toLowerCase();

  const receipt = async (file) => {
    const hash = ethers.keccak256(new Uint8Array(await file.arrayBuffer())); // 원본은 오프체인, 해시만 기록
    run(`#${rid} 영수증 기록`, () => v.attachReceipt(rid, hash));
  };

  return (
    <>
      <section>
        <h2>지출 제안 {s.isExec ? "(집행부)" : s.isStaff ? "(실무진)" : ""}</h2>
        <div className="row">
          <input placeholder="받는 주소" value={to} onChange={(x) => setTo(x.target.value)} size={44} />
          <input placeholder="금액(원)" value={amount} onChange={(x) => setAmount(x.target.value)} size={10} />
          <input placeholder="사유" value={why} onChange={(x) => setWhy(x.target.value)} />
          <button className="act" disabled={!(s.isExec || s.isStaff) || s.phase !== 2}
            onClick={() => run("지출 제안", () => v.propose(to, amount, why))}>제안</button>
        </div>
        <small>구간(소액·중액·고액)은 금액과 누적 한도로 컨트랙트가 정합니다.</small>
      </section>
      {(isPres || isVp) && <section>
        <h2>재정국장·실무진</h2>
        <p>재정국장: <span className="mono">{short(s.treasurer)}</span> {s.pendingTreasurer !== ethers.ZeroAddress && `(확인 대기: ${short(s.pendingTreasurer)})`}</p>
        <div className="row">
          <input placeholder="대상 주소" value={who} onChange={(x) => setWho(x.target.value)} size={44} />
          <button className="act" disabled={!isPres}
            onClick={() => run("재정국장 지명", async () => v.appointTreasurer(who, ...credArgs(await credOf(who, pasted))))}>재정국장 지명</button>
          <button className="act" disabled={!isPres}
            onClick={() => run("실무진 등록", async () => v.addStaff(who, ...credArgs(await credOf(who, pasted))))}>실무진 등록</button>
          <button className="act" disabled={!isPres} onClick={() => run("실무진 해제", () => v.removeStaff(who))}>실무진 해제</button>
          <button className="act" disabled={!isVp || s.pendingTreasurer === ethers.ZeroAddress}
            onClick={() => run("재정국장 확인", () => v.confirmTreasurer())}>재정국장 확인 (부회장)</button>
        </div>
        <textarea placeholder="대상의 증명서 JSON (시연 계정이면 비워 두세요)" value={pasted} onChange={(x) => setPasted(x.target.value)} />
      </section>}
      {s.isExec && <section>
        <h2>영수증·해산</h2>
        <div className="row">
          <input value={rid} onChange={(x) => setRid(x.target.value)} size={4} />
          <input type="file" disabled={!s.isExec} onChange={(x) => x.target.files[0] && receipt(x.target.files[0])} />
          <small>집행된 제안 번호와 영수증 파일을 고르면 파일 해시를 기록합니다.</small>
        </div>
        <div className="row">
          <button className="act" disabled={s.phase !== 2} onClick={() => run("해산", () => v.dissolve())}>
            해산 {s.now >= Number(s.termEnd) ? "(임기 종료: 누구나)" : "(집행부 2명 필요)"}
          </button>
          <button className="act" disabled={s.phase !== 3 || s.now < Number(s.claimDeadline)} onClick={() => run("잔여금 이전", () => v.sweep())}>
            잔여금 이전 (청구 기한 후)
          </button>
        </div>
      </section>}
    </>
  );
}
