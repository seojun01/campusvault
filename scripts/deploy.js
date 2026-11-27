// 로컬 시연용 배포: 증명서·토큰·금고·선거. 계정 0 = 배포자(owner), 1 = 학교, 2 = 감사, 3 = 잔여금 수령.
// 실행: npx hardhat run scripts/deploy.js --network localhost
const { ethers } = require("hardhat");

const DAY = 86400;

async function main() {
  const [, school, auditor, residual] = await ethers.getSigners();
  const cert = await ethers.deployContract("StudentCertificate");
  await (await cert.registerIssuer(school.address, "Hallym University")).wait();
  const token = await ethers.deployContract("MockKRW", ["Mock KRW", "mKRW"]);
  const vault = await ethers.deployContract("DuesSafe", [token.target, cert.target, auditor.address, residual.address]);
  const now = (await ethers.provider.getBlock("latest")).timestamp;
  const election = await ethers.deployContract("Election", [
    cert.target, vault.target, 1, now + DAY, now + 2 * DAY, now + 3 * DAY, 365 * DAY,
  ]);
  await (await vault.setElection(election.target)).wait();
  console.log(JSON.stringify({
    StudentCertificate: cert.target, MockKRW: token.target, DuesSafe: vault.target, Election: election.target,
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
