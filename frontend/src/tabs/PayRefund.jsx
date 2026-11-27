import React from "react";
import { credArgs, date, won } from "../chain.js";

export default function PayRefund({ c, s, account, run, cred }) {
  const v = c.DuesSafe;
  const fee = 12000n;
  // 시연 배포는 운영 중에도 납부를 받는다 (기획서 규칙은 납부 기간에만)
  const canPay = s.phase === 1 || (s.allowLatePayment && s.phase === 2 && s.now < Number(s.termEnd));
  return (
    <section>
      <h2>납부·환불</h2>
      <p><small>회비는 <b>모의 원화(mKRW)</b>로 냅니다. 버튼으로 무료로 받는 시연용 토큰이며 실제 돈이 아닙니다.</small></p>
      <dl>
        <dt>내 토큰 잔액</dt><dd>{won(s.myBalance)}</dd>
        <dt>납부 여부</dt><dd>{s.isPayer ? "납부함" : "미납"}</dd>
        <dt>내 증명서</dt><dd>{cred ? `보관 중 (번호 ${cred.credential.id})` : "없음 — '학생 증명서' 탭에서 받으세요"}</dd>
        <dt>환불 가능 기간</dt><dd>{date(s.refundableUntil)}까지 (납부 기간에만 환불)</dd>
        {s.allowLatePayment && <><dt>늦은 납부</dt><dd>시연 배포라 운영 중에도 납부할 수 있습니다</dd></>}
      </dl>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="act" disabled={!account} onClick={() => run("모의 원화 받기", () => c.MockKRW.mint(account, fee))}>
          모의 원화 12,000원 받기
        </button>
        <button className="act" disabled={!cred || !canPay || s.isPayer}
          onClick={() => run("회비 납부", async () => {
            if ((await c.MockKRW.allowance(account, v.target)) < fee) await (await c.MockKRW.approve(v.target, fee)).wait();
            return v.pay(...credArgs(cred), { gasLimit: 400_000n }); // MetaMask의 낡은 가스 추정을 건너뛴다
          })}>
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
