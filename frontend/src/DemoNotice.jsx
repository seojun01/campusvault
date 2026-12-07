import React, { useState } from "react";
import deployments from "./deployments.json";
import { Ex } from "./tabs/Dashboard.jsx";

// 시연을 위해 다음과 같이 진행한 것들. 보고서·발표자료의 "시연 표기" 표와 같은 내용이다
export const DEMO_ITEMS = [
  ["학생 증명서", "학교 메일 인증 뒤 학교가 발급", "버튼 하나로 지갑 주소에 바로 발급 (주소 1개 = 학생 1명)"],
  ["가스비", "학생 본인이 부담", "발급 버튼이 Sepolia 테스트 ETH 0.01을 보내 줌"],
  ["회비 돈", "실제 원화 스테이블코인", "모의 원화 mKRW (누구나 발행, 실제 가치 없음)"],
  ["늦은 납부", "모금 기간(14일)에만 납부", "운영 단계에도 납부 허용 (체험하시는 분이 납부할 수 있도록)"],
  ["기간", "환불 14일 · 공개 대기 3일 · 투표 3일", "체험용 환불 10분 · 공개 대기 21일 · 투표 21일 (언제 접속해도 열려 있도록)"],
  ["학생회 구성", "학생들이 선거로 선출", "운영자 지갑이 회장단·재정국장·감사·학교·기존 납부자 10명 역할, 지출 5건은 스크립트로 미리 만듦"],
];

export default function DemoNotice() {
  const [open, setOpen] = useState(true);
  const v = deployments.verify;
  return (
    <div className="notice">
      <b>CampusVault</b> — 학생회비를 스마트 컨트랙트에 넣고, 선거로 뽑힌 집행부가 정해진 규칙(금액 구간별 승인·이의·납부자 투표) 안에서만 쓰게 하는 dApp입니다.{" "}
      <button className="link" onClick={() => setOpen(!open)}>{open ? "안내 접기" : "안내 펼치기"}</button>
      {open && (
        <>
          <p>시연을 위해 다음과 같이 진행합니다 (Sepolia 테스트넷, 실제 돈 없음):</p>
          <table>
            <thead><tr><th>항목</th><th>실제 서비스라면</th><th>이 체험에서는</th></tr></thead>
            <tbody>{DEMO_ITEMS.map(([k, real, demo]) => <tr key={k}><td>{k}</td><td>{real}</td><td>{demo}</td></tr>)}</tbody>
          </table>
          {v && (
            <p>
              이 사이트는 <b>체험용 배포</b>를 보여 줍니다. 같은 코드를 짧은 기간으로 배포해 정상·위반 시나리오를 해산까지 실행한 <b>검증용 배포</b>:{" "}
              {Object.entries(v.addresses).map(([n, a]) => <span key={n}>{n} <Ex kind="address" value={a} />{" "}</span>)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
