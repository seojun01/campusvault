// 로컬 시연 상태 만들기: 배포 → 선거(회장 4·부회장 5) → 재정국장 6·실무진 7 → 학생 8–19 납부 → 14일 경과.
// 실행: npx hardhat node (다른 창) 후 npx hardhat run scripts/seed-demo.js --network localhost
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");
const { deployAll, DAY } = require("./deploy");
const { signCredential, studentKeyOf } = require("./lib/credential");

const SECRET = "demo-secret";

async function warp(seconds) {
  await network.provider.send("evm_increaseTime", [seconds]);
  await network.provider.send("evm_mine");
}

async function main() {
  const s = await ethers.getSigners();
  const school = s[1];
  const c = await deployAll();  // 로컬 시연: 기획서 기간, 시간 이동으로 진행
  const chainId = (await ethers.provider.getNetwork()).chainId;
  const expiresAt = (await ethers.provider.getBlock("latest")).timestamp + 400 * DAY;

  const creds = {};
  let nextId = 1;
  for (let i = 4; i <= 19; i++) {
    const { cred, sig } = await signCredential(school, c.StudentCertificate.target, chainId, {
      id: nextId++, holder: s[i].address, studentKey: studentKeyOf(SECRET, 20260000 + i), expiresAt,
    });
    creds[s[i].address] = { credential: { ...cred, id: cred.id.toString(), expiresAt: cred.expiresAt.toString() }, signature: sig };
  }
  const C = (i) => [creds[s[i].address].credential, creds[s[i].address].signature];

  const e = c.Election;
  await (await e.connect(s[4]).registerCandidate(...C(4), s[5].address)).wait();
  await (await e.connect(s[5]).joinTeam(1, ...C(5))).wait();
  await warp(DAY);
  const salt = (i) => ethers.id(`demo-salt-${i}`);
  for (const i of [8, 9, 10]) {
    const commitment = ethers.solidityPackedKeccak256(["uint256", "bytes32", "address"], [1, salt(i), s[i].address]);
    await (await e.connect(s[i]).commitVote(commitment, ...C(i))).wait();
  }
  await warp(DAY);
  for (const i of [8, 9, 10]) await (await e.connect(s[i]).revealVote(1, salt(i))).wait();
  await warp(DAY);
  await (await e.finalize()).wait();

  const v = c.DuesSafe;
  await (await v.connect(s[4]).appointTreasurer(s[6].address, ...C(6))).wait();
  await (await v.connect(s[5]).confirmTreasurer()).wait();
  await (await v.connect(s[4]).addStaff(s[7].address, ...C(7))).wait();
  const fee = await v.FEE();
  for (let i = 8; i <= 19; i++) {
    await (await c.MockKRW.mint(s[i].address, fee * 3n)).wait(); // 시연용 여유분
    await (await c.MockKRW.connect(s[i]).approve(v.target, fee)).wait();
    await (await v.connect(s[i]).pay(...C(i))).wait();
  }
  await warp(14 * DAY);

  const file = path.join(__dirname, "../frontend/public/demo-credentials.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(creds, null, 2));
  console.log(`phase=${await v.phase()} payers=${await v.payerCount()} president=${await v.president()}`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
