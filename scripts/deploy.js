// 증명서·토큰·금고·선거 배포. 계정 0 = owner, 1 = 학교, 2 = 감사, 3 = 잔여금 수령.
// 실행: npx hardhat run scripts/deploy.js --network localhost  → frontend/src/contracts.json 생성
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
const { ethers } = hre;

const DAY = 86400;
const NAMES = ["StudentCertificate", "MockKRW", "DuesSafe", "Election"];

async function deployAll({ registerEnd = DAY, commitEnd = 2 * DAY, revealEnd = 3 * DAY } = {}) {
  const [, school, auditor, residual] = await ethers.getSigners();
  const cert = await ethers.deployContract("StudentCertificate");
  await (await cert.registerIssuer(school.address, "Hallym University")).wait();
  const token = await ethers.deployContract("MockKRW", ["Mock KRW", "mKRW"]);
  const vault = await ethers.deployContract("DuesSafe", [token.target, cert.target, auditor.address, residual.address]);
  const now = (await ethers.provider.getBlock("latest")).timestamp;
  const election = await ethers.deployContract("Election", [
    cert.target, vault.target, 1, now + registerEnd, now + commitEnd, now + revealEnd, 365 * DAY,
  ]);
  await (await vault.setElection(election.target)).wait();
  const c = { StudentCertificate: cert, MockKRW: token, DuesSafe: vault, Election: election };
  writeFrontendConfig(c);
  return c;
}

function writeFrontendConfig(c) {
  const out = { chainId: Number(hre.network.config.chainId ?? 31337), addresses: {}, abis: {} };
  for (const n of NAMES) {
    out.addresses[n] = c[n].target;
    out.abis[n] = hre.artifacts.readArtifactSync(n).abi;
  }
  const file = path.join(__dirname, "../frontend/src/contracts.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out.addresses, null, 2));
}

module.exports = { deployAll, DAY };

if (require.main === module) deployAll().catch((e) => { console.error(e); process.exitCode = 1; });
