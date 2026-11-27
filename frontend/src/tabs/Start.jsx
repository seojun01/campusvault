import React from "react";
import { CHAIN_ID, PHASES, date, isLocal } from "../chain.js";

export default function Start({ s, account, cred }) {
  const done = (ok) => (ok ? "✅" : "⬜");
  return (
    <section>
      <h2>CampusVault 체험 안내</h2>
      <p>학생회비를 스마트 컨트랙트가 관리하는 시연입니다. 여러분은 <b>회비를 내는 학생(납부자)</b>으로 참여해,
        학생회가 올린 지출 계획을 확인하고 이의를 제기하거나 투표할 수 있습니다.</p>
      <p className="msg ok">이 사이트의 모든 돈은 시연용입니다. Sepolia 테스트넷 ETH와 모의 원화(mKRW)는 <b>실제 가치가 없고</b>, 실제 돈은 전혀 들지 않습니다.</p>
      <ol>
        <li>{done(!!window.ethereum)} 브라우저에 <a href="https://metamask.io/download/" target="_blank" rel="noreferrer">MetaMask</a>를 설치하고 지갑을 만든다</li>
        <li>{done(!!account)} MetaMask에서 {isLocal ? "Hardhat Local" : "Sepolia"} 네트워크로 바꾸고 이 사이트에 연결한다
          {!isLocal && <small> (MetaMask 설정 → 고급 → "테스트 네트워크 보기" 켜기)</small>}</li>
        <li>{done(s.eth > 0n)} 가스비용 테스트 ETH를 받는다 (무료)
          {!isLocal && <ul>
            <li><a href="https://cloud.google.com/application/web3/faucet/ethereum/sepolia" target="_blank" rel="noreferrer">Google Cloud Sepolia 파우셋</a> — 구글 계정만 있으면 됨, 메인넷 잔액 불필요</li>
            <li><a href="https://sepolia-faucet.pk910.de/" target="_blank" rel="noreferrer">PoW 파우셋</a> — 브라우저로 몇 분 채굴해서 받기, 계정 불필요</li>
            <li>메인넷 ETH 잔액을 요구하는 파우셋은 쓰지 마세요. 0.01 ETH면 충분합니다</li>
          </ul>}</li>
        <li>{done(!!cred)} "발급자·학생 지갑" 탭에서 <b>학교 메일(@hallym.ac.kr)</b>로 <b>학생 증명서</b>를 받는다</li>
        <li>{done(s.isPayer)} "납부·환불" 탭에서 모의 원화 12,000원을 받고 회비를 낸다</li>
        <li>⬜ "지출 목록" 탭에서 학생회 지출 계획을 보고 <b>이의 제기</b>(공개 대기 중) 또는 <b>찬성·반대 투표</b>(납부자 투표 중)를 한다</li>
      </ol>
      <dl>
        <dt>네트워크</dt><dd>{isLocal ? "로컬 Hardhat" : "Sepolia 테스트넷"} (체인 ID {CHAIN_ID})</dd>
        <dt>금고 단계</dt><dd>{PHASES[s.phase]}</dd>
        <dt>임기 종료</dt><dd>{date(s.termEnd)}</dd>
      </dl>
      <p><small>규칙: 3만 원 이하이면서 모금 총액의 5% 이하인 소액은 집행부 2명 승인으로 바로 집행, 중액은 공개 대기 중 납부자 10%가 이의를 내면 투표로, 고액은 납부자 투표(정족수 20%, 찬성 &gt; 반대)가 필요합니다.</small></p>
    </section>
  );
}
