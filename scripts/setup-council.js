// 공개 시연용 학생회 준비: 배포 → 운영 지갑 가스비 → 선거(회장 = 운영자) → 재정국장 → Operating
// 회장은 개인키 없이 PRESIDENT_ADDRESS만 주면, 회장이 할 일(후보 등록·재정국장 임명)에서 멈추고 사이트 버튼을 기다린다
// 실행: npx hardhat run scripts/setup-council.js --network sepolia   (로컬 확인: --network localhost, ELECTION_STEP_SEC=5)
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");
const { deployAll, DEMO, SPEC } = require("./deploy");
const { signCredential } = require("./lib/credential");
const { opsWallets, seedPayers } = require("./lib/ops");

const env = (k, d) => {
  const v = process.env[k] ?? d;
  if (v === undefined) throw new Error(`.env에 ${k} 필요`);
  return v;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wait = async (tx) => (await tx).wait();
const OUT = path.join(__dirname, "../.ops"); // 회장이 사이트에서 불러올 증명서 JSON (git·볼트 사본 제외)

/// 회장이 사이트에서 버튼을 누를 때까지 10초마다 확인한다
async function waitFor(check, what) {
  console.log(`\n⏸  ${what}`);
  for (;;) {
    try { if (await check()) return console.log("   확인됨, 계속합니다"); } catch { /* RPC 일시 오류는 다음 확인에서 */ }
    await sleep(10000);
  }
}
const saveJson = (name, obj) => {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, name);
  fs.writeFileSync(file, JSON.stringify(obj, null, 2));
  return file;
};

async function untilTime(t) {
  for (;;) {
    try {
      const now = (await ethers.provider.getBlock("latest")).timestamp;
      if (now >= t) return;
      process.stdout.write(`\r  다음 단계까지 ${t - now}초…   `);
      await sleep(Math.min(15, t - now) * 1000);
      if (network.name === "localhost" || network.name === "hardhat") await network.provider.send("evm_mine");
    } catch (e) {
      console.log(`\n  RPC 오류, 15초 뒤 다시 시도: ${e.shortMessage ?? e.message}`); // 공개 RPC 일시 오류로 35분을 날리지 않게
      await sleep(15000);
    }
  }
}

async function main() {
  const [deployer] = await ethers.getSigners();
  const provider = ethers.provider;
  const school = new ethers.Wallet(env("SCHOOL_KEY"), provider);
  // 회장: 키가 있으면 스크립트가 대신, 없으면 PRESIDENT_ADDRESS로 사이트에서 직접 (권장: 메인 계정 키를 파일에 두지 않음)
  const president = process.env.PRESIDENT_KEY
    ? new ethers.Wallet(process.env.PRESIDENT_KEY, provider)
    : { address: ethers.getAddress(env("PRESIDENT_ADDRESS")) };
  const manual = !president.signTransaction;
  const ops = opsWallets(provider);
  const step = Number(env("ELECTION_STEP_SEC", "600"));
  const seeds = seedPayers(provider, Number(env("SEED_PAYERS", "10")));
  const termEnd = Math.floor(new Date(env("TERM_END", "2026-12-31T23:59:00+09:00")).getTime() / 1000);
  const chainId = (await provider.getNetwork()).chainId;
  const local = chainId === 31337n;

  console.log(`네트워크 ${network.name} (${chainId}), 배포자 ${deployer.address}`);
  console.log(`회장 ${president.address}, 부회장 ${ops.vicePresident.address}, 재정국장 ${ops.treasurer.address}, 감사 ${ops.auditor.address}`);

  // 1. 가스비 분배 (Sepolia ETH, 실제 가치 없음). 이미 있으면 건너뛴다. 학교 지갑은 서명만 해서 필요 없다
  // 지갑마다 넣어 주는 가스비. 각 지갑은 트랜잭션 2–4건만 보낸다
  const need = ethers.parseEther(local ? "1" : env("FUND_PER_WALLET", "0.002"));
  const wallets = [president, ...Object.values(ops), ...seeds];
  if (!local) {
    // 필요 금액 = 분배액 + 배포·선거 가스(약 1,200만 가스)를 지금 가스비의 3배로 잡은 여유
    const gasPrice = (await provider.getFeeData()).gasPrice ?? 0n;
    const estimate = need * BigInt(wallets.length) + 12_000_000n * gasPrice * 3n;
    const have = await provider.getBalance(deployer.address);
    console.log(`필요 예상 ${ethers.formatEther(estimate)} ETH, 보유 ${ethers.formatEther(have)} ETH (가스비 ${ethers.formatUnits(gasPrice, "gwei")} gwei)`);
    if (have < estimate) throw new Error(`배포 지갑 Sepolia ETH 부족 (${deployer.address}). 파우셋에서 더 받거나 가스비가 내려갈 때 다시 실행하세요`);
  }
  for (const w of wallets) {
    if ((await provider.getBalance(w.address)) < need) await wait(deployer.sendTransaction({ to: w.address, value: need }));
  }

  // 2. 배포: 시연 기간·늦은 납부 허용, 투표 최소 3표
  const now0 = (await provider.getBlock("latest")).timestamp;
  const buffer = local ? 5 : 120; // 배포에 걸리는 시간 여유
  // 회장이 직접 등록하면 사이트를 열고 버튼을 누를 시간이 필요하다
  const reg = manual ? Number(env("REGISTER_SEC", "1800")) : step;
  const revealEnd = now0 + reg + 2 * step + buffer;
  const c = await deployAll({
    school: school.address, auditor: ops.auditor.address, residual: deployer.address,
    durations: local && process.env.USE_SPEC ? SPEC : DEMO, late: true, minVotes: 3,
    registerEnd: reg + buffer, commitEnd: reg + step + buffer, revealEnd: reg + 2 * step + buffer,
    termLength: Math.max(termEnd - revealEnd, Number(DEMO[0]) + 3600),
  });

  // 3. 운영자 쪽 증명서 (학교 키로 직접 서명, 메일 인증 불필요)
  const expiresAt = Math.floor(new Date("2027-01-31T00:00:00+09:00").getTime() / 1000);
  let nextId = 1n;
  const credFor = async (w, role) => {
    const { cred, sig } = await signCredential(school, c.StudentCertificate.target, chainId, {
      id: nextId++, holder: w.address, studentKey: ethers.id(`campusvault-ops:${role}`), expiresAt,
    });
    return [cred, sig];
  };

  // 4. 선거: 회장(운영자)·부회장 팀 등록 → 투표자 3명 commit → reveal → finalize
  const presCred = await credFor(president, "president");
  if (manual) {
    const file = saveJson("president-credential.json", { credential: { ...presCred[0], id: presCred[0].id.toString(), expiresAt: presCred[0].expiresAt.toString() }, signature: presCred[1] });
    await waitFor(async () => (await c.Election.teamCount()) > 0n && (await c.Election.candidates(1)).president === president.address, [
      `회장 후보 등록을 기다립니다 (${Math.round(reg / 60)}분 안에):`,
      `   1) 다른 터미널: cd frontend && VITE_CHAIN_ID=${chainId} npm run dev → http://localhost:5173`,
      `   2) MetaMask ${president.address} 계정, ${local ? "Hardhat Local" : "Sepolia"} 네트워크로 연결`,
      `   3) 2단계(학생 증명서) → "증명서 파일이 이미 있어요" → 파일: ${file}`,
      `   4) "학생회 지출 먼저 둘러보기" → "학생회 선거 진행 중" → 러닝메이트 ${ops.vicePresident.address} 입력 → "회장 후보 등록"`,
    ].join("\n"));
  } else {
    await wait(c.Election.connect(president).registerCandidate(...presCred, ops.vicePresident.address));
  }
  await wait(c.Election.connect(ops.vicePresident).joinTeam(1, ...(await credFor(ops.vicePresident, "vp"))));
  console.log("후보 등록 완료. 투표 단계를 기다립니다");
  await untilTime(Number(await c.Election.registerEnd()));
  const salts = {};
  for (const v of ["voter1", "voter2", "voter3"]) {
    salts[v] = ethers.hexlify(ethers.randomBytes(32));
    const commitment = ethers.solidityPackedKeccak256(["uint256", "bytes32", "address"], [1, salts[v], ops[v].address]);
    await wait(c.Election.connect(ops[v]).commitVote(commitment, ...(await credFor(ops[v], v))));
  }
  console.log("\n투표 제출 완료. 공개 단계를 기다립니다");
  await untilTime(Number(await c.Election.commitEnd()));
  for (const v of ["voter1", "voter2", "voter3"]) await wait(c.Election.connect(ops[v]).revealVote(1, salts[v]));
  console.log("\n투표 공개 완료. 확정을 기다립니다");
  await untilTime(Number(await c.Election.revealEnd()));
  await wait(c.Election.finalize());
  if ((await c.DuesSafe.president()) !== president.address) throw new Error("선거 무효: 회장이 선출되지 않았습니다");

  // 5. 재정국장 임명(회장) → 확인(부회장)
  const v = c.DuesSafe;
  const tCred = await credFor(ops.treasurer, "treasurer");
  if (manual) {
    const file = saveJson("treasurer-credential.json", { credential: { ...tCred[0], id: tCred[0].id.toString(), expiresAt: tCred[0].expiresAt.toString() }, signature: tCred[1] });
    await waitFor(async () => (await v.pendingTreasurer()) === ops.treasurer.address, [
      "회장 당선! 재정국장 지명을 기다립니다:",
      `   "집행부 패널" 탭 → 대상 주소 ${ops.treasurer.address} 입력`,
      `   → 아래 칸에 이 파일 내용을 붙여 넣기: ${file}`,
      `   → "재정국장 지명"`,
    ].join("\n"));
  } else {
    await wait(v.connect(president).appointTreasurer(ops.treasurer.address, ...tCred));
  }
  await wait(v.connect(ops.vicePresident).confirmTreasurer());

  // 6. 시드 납부자: 아침 제안 시점의 잔액·구간 기준. 투표는 하지 않는다 (수강생 몫)
  const fee = await v.FEE();
  for (const [i, w] of seeds.entries()) {
    await wait(c.MockKRW.connect(w).mint(w.address, fee));
    await wait(c.MockKRW.connect(w).approve(v.target, fee));
    await wait(v.connect(w).pay(...(await credFor(w, `seed${i}`))));
  }
  const total = await v.totalRaised();
  console.log(`\n시드 납부자 ${seeds.length}명, 모금 총액 ${total}원(모의)`);
  console.log(`  아침 제안 기준: 소액 ≤ ${total / 20n}원(3만 원 이하), 고액 ≥ ${total / 5n}원, 그 사이 중액`);
  console.log(`  소액+중액 합계가 ${total / 5n}원을 넘으면 이후 제안은 고액으로 올라갑니다`);

  console.log(`\n완료: 회장 ${await v.president()}, 재정국장 ${await v.treasurer()}`);
  console.log(`환불 기간 끝 ${new Date(Number(await v.refundableUntil()) * 1000).toLocaleString("ko-KR")} 이후 운영 단계`);
  console.log(`임기 끝 ${new Date(Number(await v.termEnd()) * 1000).toLocaleString("ko-KR")}`);
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
