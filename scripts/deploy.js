// 증명서·토큰·금고·선거 배포. 계정 0 = owner, 1 = 학교, 2 = 감사, 3 = 잔여금 수령.
// 실행: npx hardhat run scripts/deploy.js --network localhost  → frontend/src/contracts.<chainId>.json 생성
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
const { ethers } = hre;

const DAY = 86400;
const HOUR = 3600;
// 기간 [환불, 공개 대기, 투표, 누적 창, 청구]
// 기획서 값
const SPEC = [14 * DAY, 3 * DAY, 3 * DAY, 7 * DAY, 90 * DAY];
// 시연을 위해 다음과 같이 진행: 검증용 배포는 시나리오를 해산까지 1시간 남짓에 끝내도록 짧게
const VERIFY = [900, 600, 600, 7 * DAY, 900];
// 시연을 위해 다음과 같이 진행: 체험용 배포는 곧 운영 단계로 넘어가고, 언제 접속해도 이의·투표가 열려 있도록 길게
const SHOWCASE = [600, 21 * DAY, 21 * DAY, 7 * DAY, 90 * DAY];
const NAMES = ["StudentCertificate", "MockKRW", "DuesSafe", "Election"];

/// 배포 계정(owner)은 첫 signer. school·auditor·residual 주소, 기간, 늦은 납부, 선거 일정은 인자로 받는다.
async function deployAll({
  school, auditor, residual, durations = SPEC, late = false, minVotes = 1,
  registerEnd = DAY, commitEnd = 2 * DAY, revealEnd = 3 * DAY, termLength = 365 * DAY, out,
} = {}) {
  if (!school) {
    const s = await ethers.getSigners();
    [school, auditor, residual] = [s[1].address, s[2].address, s[3].address];
  }
  const startBlock = await ethers.provider.getBlockNumber();
  const cert = await ethers.deployContract("StudentCertificate");
  await cert.waitForDeployment(); // 공개 RPC는 배포 확정 전 가스 추정이 틀릴 수 있다
  await (await cert.registerIssuer(school, "Hallym University (demo)")).wait();
  const token = await ethers.deployContract("MockKRW", ["Mock KRW", "mKRW"]);
  await token.waitForDeployment();
  const vault = await ethers.deployContract("DuesSafe", [token.target, cert.target, auditor, residual, durations, late]);
  await vault.waitForDeployment();
  const now = (await ethers.provider.getBlock("latest")).timestamp;
  const election = await ethers.deployContract("Election", [
    cert.target, vault.target, minVotes, now + registerEnd, now + commitEnd, now + revealEnd, termLength,
  ]);
  await election.waitForDeployment();
  await (await vault.setElection(election.target)).wait();
  const c = { StudentCertificate: cert, MockKRW: token, DuesSafe: vault, Election: election };
  // 보고서의 "배포 트랜잭션 해시"
  c.deployTxs = Object.fromEntries(NAMES.map((n) => [n, c[n].deploymentTransaction()?.hash ?? null]));
  c.constructorArgs = {
    StudentCertificate: [], MockKRW: ["Mock KRW", "mKRW"],
    DuesSafe: [token.target, cert.target, auditor, residual, durations.map(String), late],
    Election: [cert.target, vault.target, String(minVotes), String(now + registerEnd), String(now + commitEnd), String(now + revealEnd), String(termLength)],
  };
  writeConfig(c, startBlock, out);
  return c;
}

/// 주소·ABI·배포 tx를 JSON으로. 기본은 프론트엔드 설정 frontend/src/contracts.<chainId>.json
function writeConfig(c, deployBlock, file) {
  const out = { chainId: Number(hre.network.config.chainId ?? 31337), addresses: {}, abis: {} };
  out.deployBlock = deployBlock; // 이벤트 조회 시작 블록 (공개 RPC는 조회 범위 제한이 있다)
  out.deployTxs = c.deployTxs;
  out.constructorArgs = c.constructorArgs;
  for (const n of NAMES) {
    out.addresses[n] = c[n].target;
    out.abis[n] = hre.artifacts.readArtifactSync(n).abi;
  }
  file ??= path.join(__dirname, `../frontend/src/contracts.${out.chainId}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out.addresses, null, 2));
}

module.exports = { deployAll, DAY, HOUR, SPEC, VERIFY, SHOWCASE };

if (require.main === module) deployAll().catch((e) => { console.error(e); process.exitCode = 1; });
