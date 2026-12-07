// 체험용 배포에 교수님이 처음 접속했을 때 볼 지출 상태를 만든다 (setup-council.js 다음에 실행)
// 시연을 위해 다음과 같이 진행: 실제로는 집행부가 필요할 때 제안하지만, 체험용으로 상태가 서로 다른 지출 5건을 미리 만든다
//   #0 소액 집행 완료 + 영수증 해시   #1 중액 공개 대기(이의 제기 가능)   #2 고액 납부자 투표 중(찬성 1표)
//   #3 감사가 동결(해제 투표 중)      #4 취소됨
// 제안·승인은 운영 지갑인 부회장·재정국장이 한다 (필요 승인 수 2). 다시 실행하면 이미 만든 건은 건너뛴다.
// 실행: npx hardhat run scripts/stage-showcase.js --network sepolia
const { ethers } = require("hardhat");
const { opsWallets, seedPayers, loadContracts } = require("./lib/ops");

const PLAN = [
  // [금액, 사유, 예상 구간]  시드 납부자 10명(120,000원) 기준: 소액 ≤ 6,000, 고액 ≥ 24,000, 소액+중액 7일 누적 ≤ 24,000
  [5000, "신입생 MT 간식", "소액"],
  [15000, "학과 축제 현수막 제작", "중액"],
  [30000, "축제 부스 무대 대여", "고액"],
  [1000, "학생회실 사무용품", "소액"],
  [2000, "회의 다과 (중복 제안)", "소액"],
];
const TIERS = ["소액", "중액", "고액"];

async function main() {
  const provider = ethers.provider;
  const chainId = (await provider.getNetwork()).chainId;
  const ops = opsWallets(provider);
  const [seed0] = seedPayers(provider, 1);
  const c = await loadContracts(chainId, provider);
  const v = c.DuesSafe;
  const wait = async (tx) => (await tx).wait();
  if (Number(await v.phase()) !== 2) throw new Error("금고가 운영 단계가 아닙니다. 환불 기간(10분)이 끝난 뒤 실행하세요");
  const shop = ops.voter1.address; // 지출 받는 곳 (업체 역할)

  for (let id = Number(await v.proposalCount()); id < PLAN.length; id++) {
    const [amount, reason, tier] = PLAN[id];
    await wait(v.connect(ops.vicePresident).propose(shop, amount, reason));
    const got = TIERS[Number((await v.getProposal(id)).tier)];
    if (got !== tier) throw new Error(`#${id} 구간이 ${got} (예상 ${tier}). 납부자 수가 달라졌으면 금액을 고치세요`);
    console.log(`#${id} 제안: ${reason} ${amount}원 (${got})`);
    if (id === 3) await wait(v.connect(ops.auditor).freeze(id)); // 승인 전에 감사가 동결
    else if (id === 4) await wait(v.connect(ops.vicePresident).cancel(id));
    else await wait(v.connect(ops.treasurer).approveProposal(id));
  }
  // #0 집행 + 영수증, #2 시드 1명 찬성
  if (Number((await v.getProposal(0)).status) === 1) await wait(v.connect(ops.treasurer).execute(0));
  if ((await v.getProposal(0)).receipt === ethers.ZeroHash) {
    await wait(v.connect(ops.treasurer).attachReceipt(0, ethers.id("영수증: 신입생 MT 간식 5,000원")));
  }
  if ((await v.getProposal(2)).votesFor === 0n) await wait(v.connect(seed0).vote(2, true));

  const S = ["승인 대기", "승인됨", "공개 대기", "납부자 투표", "동결", "가결", "집행됨", "부결·취소"];
  for (let id = 0; id < PLAN.length; id++) {
    const p = await v.getProposal(id);
    console.log(`#${id} ${p.reason}: ${S[Number(p.status)]}`);
  }
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
