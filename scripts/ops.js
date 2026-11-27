// 운영 명령: 부회장 지갑으로 승인하거나, 누구나 할 수 있는 확정·집행을 대신 한다.
// 실행: OP=approve ID=0 npx hardhat run scripts/ops.js --network sepolia
//   OP = approve | resolve | execute | dissolve | status
const { ethers } = require("hardhat");
const { opsWallets, loadContracts } = require("./lib/ops");

const STATUS = ["승인 대기", "승인됨", "공개 대기", "납부자 투표", "동결", "가결", "집행됨", "부결·취소"];

async function main() {
  const chainId = (await ethers.provider.getNetwork()).chainId;
  const { vicePresident } = opsWallets(ethers.provider);
  const c = await loadContracts(chainId, vicePresident);
  const v = c.DuesSafe;
  const op = process.env.OP ?? "status";
  const id = process.env.ID;
  const run = async (tx) => { const r = await (await tx).wait(); console.log(`${op} 완료 (tx ${r.hash})`); };

  if (op === "approve") await run(v.approveProposal(id));
  else if (op === "resolve") await run(v.resolve(id));
  else if (op === "execute") await run(v.execute(id));
  else if (op === "dissolve") await run(v.dissolve());
  else if (op !== "status") throw new Error(`알 수 없는 OP: ${op}`);

  const n = Number(await v.proposalCount());
  console.log(`단계 ${await v.phase()}, 납부자 ${await v.payerCount()}명, 잔액 ${await c.MockKRW.balanceOf(v.target)}원(모의)`);
  for (let i = 0; i < n; i++) {
    const p = await v.getProposal(i);
    console.log(`#${i} ${p.amount}원 ${STATUS[Number(p.status)]} 찬성 ${p.votesFor}/반대 ${p.votesAgainst} 이의 ${p.challenges} — ${p.reason}`);
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
