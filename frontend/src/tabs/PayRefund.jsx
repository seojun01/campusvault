import React from "react";
import { credArgs, date, won } from "../chain.js";

export default function PayRefund({ c, s, account, run, cred }) {
  const v = c.DuesSafe;
  const fee = 12000n;
  return (
    <section>
      <h2>납부·환불</h2>
      <dl>
        <dt>내 토큰 잔액</dt><dd>{won(s.myBalance)}</dd>
        <dt>납부 여부</dt><dd>{s.isPayer ? "납부함" : "미납"}</dd>
        <dt>내 증명서</dt><dd>{cred ? `보관 중 (번호 ${cred.credential.id})` : "없음 — 발급자·학생 지갑 탭에서 불러오세요"}</dd>
        <dt>환불 가능 기간</dt><dd>{date(s.refundableUntil)}까지 (Collecting 단계)</dd>
      </dl>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="act" disabled={!account} onClick={() => run("모의 원화 받기", () => c.MockKRW.mint(account, fee))}>
          모의 원화 12,000원 받기
        </button>
        <button className="act" disabled={!cred || s.phase !== 1 || s.isPayer}
          onClick={() => run("회비 납부", async () => [await c.MockKRW.approve(v.target, fee), await v.pay(...credArgs(cred))])}>
          회비 납부 (approve → pay)
        </button>
        <button className="act" disabled={s.phase !== 1 || !s.isPayer} onClick={() => run("환불", () => v.claimRefund())}>
          환불 청구
        </button>
        <button className="act" disabled={s.phase !== 3 || !s.isPayer || s.claimed}
          onClick={() => run("해산 환급", () => v.claimDissolution())}>
          해산 환급 청구 ({won(s.dissolveShare)})
        </button>
      </div>
    </section>
  );
}
