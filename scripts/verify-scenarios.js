// 검증용 배포: 같은 컨트랙트를 짧은 기간으로 배포하고 정상·위반 시나리오를 해산까지 실행해 증빙을 남긴다.
// 시연을 위해 다음과 같이 진행:
//   - 기간을 [환불 15분, 공개 대기 10분, 투표 10분, 누적 창 7일, 청구 15분], 선거 단계 각 5분으로 줄인다 (기획값은 14일·3일·3일·7일·90일)
//   - 회장·부회장·재정국장·감사·투표자·학생 13명을 모두 운영자 니모닉에서 만든 지갑이 맡는다
//   - 위반 시나리오는 실패할 거래를 일부러 보내 체인에 "Fail" 기록을 남긴다
// 실행: npx hardhat run scripts/verify-scenarios.js --network sepolia   (로컬: --network hardhat)
// 끊기면 같은 명령을 다시 실행: evidence/<net>-verify.json에 기록된 단계는 건너뛴다
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");
const { deployAll, VERIFY } = require("./deploy");
const { signCredential, studentKeyOf } = require("./lib/credential");
const { openEvidence } = require("./lib/evidence");
const { untilTime, verifyWallets, isLocalNet } = require("./lib/ops");

const FEE = 12000n;
const STEP = 300; // 선거 단계 길이(초)
const NAMES = ["StudentCertificate", "MockKRW", "DuesSafe", "Election"];
const tag = network.name; // hardhat · localhost · sepolia 기록을 섞지 않는다
const DIR = path.join(__dirname, "../evidence");
const EV_FILE = path.join(DIR, `${tag}-verify.json`);
const CFG_FILE = path.join(DIR, `contracts.${tag}-verify.json`);
const expiresAt = BigInt(Math.floor(new Date("2027-03-31T00:00:00+09:00").getTime() / 1000));

async function main() {
  const provider = ethers.provider;
  const [deployer] = await ethers.getSigners();
  const W = verifyWallets(provider);
  const school = process.env.SCHOOL_KEY ? new ethers.Wallet(process.env.SCHOOL_KEY) : ethers.Wallet.createRandom();
  const ev = openEvidence(EV_FILE);
  const chainId = (await provider.getNetwork()).chainId;
  const names = new Map([
    [W.president.address, "회장"], [W.vicePresident.address, "부회장"], [W.treasurer.address, "재정국장"],
    [W.auditor.address, "감사"], [W.outsider.address, "미납 외부인"], [W.duplicate.address, "학생0의 두 번째 지갑"],
    ...W.voters.map((w, i) => [w.address, `투표자${i + 1}`]), ...W.students.map((w, i) => [w.address, `학생${i}`]),
  ]);
  const who = (w) => names.get(w.address) ?? w.address;
  console.log(`네트워크 ${network.name} (${chainId}), 배포자 ${deployer.address}, 기록 ${path.relative(process.cwd(), EV_FILE)}`);

  // 1. 가스비 분배 (배포 전에: 배포 뒤 선거 등록 시간이 5분뿐이다)
  const all = [W.president, W.vicePresident, W.treasurer, W.auditor, ...W.voters, ...W.students, W.outsider, W.duplicate];
  const gasPrice = (await provider.getFeeData()).gasPrice ?? 1n;
  // 지갑당 거래 최대 ~10건 × 30만 가스, 가스비가 3배까지 올라도 버티게. 최소 0.0002 ETH
  const need = [gasPrice * 3_000_000n * 3n, ethers.parseEther("0.0002")].reduce((a, b) => (a > b ? a : b));
  if (!ev.done("deploy")) {
    const have = await provider.getBalance(deployer.address);
    const estimate = need * BigInt(all.length) + 15_000_000n * gasPrice * 3n;
    console.log(`필요 예상 ${ethers.formatEther(estimate)} ETH, 보유 ${ethers.formatEther(have)} ETH`);
    if (have < estimate) throw new Error("배포 지갑 Sepolia ETH 부족");
  }
  for (const w of all) {
    if ((await provider.getBalance(w.address)) < need / 2n) await (await deployer.sendTransaction({ to: w.address, value: need })).wait();
  }

  // 2. 배포 (한 번만). 기록 파일에 주소가 있으면 다시 붙는다
  let c;
  if (!ev.done("deploy")) {
    const now = (await provider.getBlock("latest")).timestamp;
    const buffer = isLocalNet() ? 30 : 240; // 배포 거래 4~6건이 확정되는 시간
    c = await deployAll({
      school: school.address, auditor: W.auditor.address, residual: deployer.address, durations: VERIFY, late: false, minVotes: 2,
      registerEnd: STEP + buffer, commitEnd: 2 * STEP + buffer, revealEnd: 3 * STEP + buffer, termLength: 6 * 3600, out: CFG_FILE,
    });
    ev.note({ id: "deploy", network: network.name, chainId: Number(chainId), addresses: Object.fromEntries(NAMES.map((n) => [n, c[n].target])), deployTxs: c.deployTxs, constructorArgs: c.constructorArgs, startedAt: now });
  }
  const dep = ev.done("deploy");
  const cfg = JSON.parse(fs.readFileSync(CFG_FILE));
  c = Object.fromEntries(NAMES.map((n) => [n, new ethers.Contract(dep.addresses[n], cfg.abis[n], provider)]));
  const v = c.DuesSafe;
  const e = c.Election;
  console.log("주소", dep.addresses);

  // 증명서: 역할마다 번호·studentKey 고정 (다시 실행해도 같은 증명서)
  const SECRET = process.env.STUDENT_SECRET ?? "verify-secret";
  const cred = async (w, no, id = no) => {
    const { cred: cr, sig } = await signCredential(school, dep.addresses.StudentCertificate, chainId, {
      id: BigInt(id), holder: w.address, studentKey: studentKeyOf(`${SECRET}:verify`, no), expiresAt,
    });
    return [cr, sig];
  };
  const NO = { president: 1, vicePresident: 2, treasurer: 3, auditor: 4 };
  const meta = (id, scenario, fn, caller, input, condition, expected) => ({ id, scenario, fn, caller: who(caller), input, condition, expected });
  const ok = (m, send) => ev.step(m, send);
  const bad = (m, error, contract, method, args, signer) => ev.fail({ ...m, error }, contract, method, args, signer);

  // 3. 선거: 후보 등록 → commit → reveal → 확정 (집행부 권한 부여)
  const S1 = "① 선거(commit-reveal)";
  await ok(meta("reg-pres", S1, "registerCandidate", W.president, "증명서, 러닝메이트=부회장", "등록 기간, 유효한 증명서", "1번 팀 등록"),
    async () => e.connect(W.president).registerCandidate(...(await cred(W.president, NO.president)), W.vicePresident.address));
  await ok(meta("join-vp", S1, "joinTeam", W.vicePresident, "teamId=1, 증명서", "지명된 러닝메이트", "부회장 후보 합류"),
    async () => e.connect(W.vicePresident).joinTeam(1, ...(await cred(W.vicePresident, NO.vicePresident))));
  await bad(meta("x-auditor-cand", S1, "registerCandidate", W.auditor, "감사의 증명서", "감사는 집행부 겸직 불가", "거부"), "NotAllowed",
    e, "registerCandidate", [...(await cred(W.auditor, NO.auditor)), W.treasurer.address], W.auditor);
  await untilTime(Number(await e.registerEnd()));

  const salt = (i) => ethers.id(`verify-salt-${i}`);
  const commitOf = (choice, s, voter) => ethers.solidityPackedKeccak256(["uint256", "bytes32", "address"], [choice, s, voter]);
  const original = commitOf(1, salt(0), W.voters[0].address);
  for (const [i, w] of W.voters.entries()) {
    // 투표자3은 투표자1의 commit 값을 그대로 복사해 제출한다 (제출 자체는 허용, reveal에서 막힌다)
    const commitment = i === 2 ? original : commitOf(1, salt(i), w.address);
    await ok(meta(`commit-${i}`, S1, "commitVote", w, i === 2 ? "투표자1의 commit 값 복사" : "keccak(선택=1, salt, 내 주소)", "투표 기간, 유효한 증명서", "commit 기록"),
      async () => e.connect(w).commitVote(commitment, ...(await cred(w, 100 + i))));
  }
  await untilTime(Number(await e.commitEnd()));
  for (const i of [0, 1]) {
    await ok(meta(`reveal-${i}`, S1, "revealVote", W.voters[i], "선택=1, salt", "공개 기간, 해시 일치", "1번 팀 득표"),
      () => e.connect(W.voters[i]).revealVote(1, salt(i)));
  }
  await bad(meta("x-copy-reveal", S1, "revealVote", W.voters[2], "투표자1의 선택·salt", "해시에 투표자 주소 포함", "복사한 commit은 공개 불가"), "NotAllowed",
    e, "revealVote", [1, salt(0)], W.voters[2]);
  await untilTime(Number(await e.revealEnd()));
  await ok(meta("finalize", S1, "finalize", W.voters[0], "-", "공개 기간 종료, 최소 2표", "1번 팀 당선 → 금고에 회장·부회장 권한"),
    () => e.connect(W.voters[0]).finalize());

  // 4. 모금 단계: 재정국장, 납부 13명, 환불 1명, 위반
  const S2 = "② 집행부 구성·회비 납부";
  if ((await v.treasurer()) === ethers.ZeroAddress) {
    await ok(meta("appoint-treasurer", S2, "appointTreasurer", W.president, "재정국장 주소, 증명서", "회장만", "재정국장 대기"),
      async () => v.connect(W.president).appointTreasurer(W.treasurer.address, ...(await cred(W.treasurer, NO.treasurer))));
    await ok(meta("confirm-treasurer", S2, "confirmTreasurer", W.vicePresident, "-", "부회장만", "재정국장 확정"),
      () => v.connect(W.vicePresident).confirmTreasurer());
  }
  // 학생 13명 납부 (지갑이 달라 동시에 보낸다)
  await Promise.all(W.students.map(async (w, i) => {
    if (ev.done(`pay-${i}`)) return;
    const t = c.MockKRW.connect(w);
    if ((await t.balanceOf(w.address)) < FEE) await (await t.mint(w.address, FEE)).wait();
    if ((await t.allowance(w.address, v.target)) < FEE) await (await t.approve(v.target, FEE)).wait();
    await ok(meta(`pay-${i}`, S2, "pay", w, "증명서 (회비 12,000원 승인 후)", "모금 기간, 유효한 증명서, 처음 납부", "납부자 등록"),
      async () => v.connect(w).pay(...(await cred(w, 1000 + i))));
  }));
  await ok(meta("refund", S2, "claimRefund", W.students[12], "-", "환불 기간 안, 납부자", "12,000원 환불, 납부자 13→12명"),
    () => v.connect(W.students[12]).claimRefund());
  // 같은 학생(studentKey)이 지갑을 바꿔 재발급받아 두 번 납부
  {
    const t = c.MockKRW.connect(W.duplicate);
    if (!ev.done("x-double-pay")) {
      if ((await t.balanceOf(W.duplicate.address)) < FEE) await (await t.mint(W.duplicate.address, FEE)).wait();
      if ((await t.allowance(W.duplicate.address, v.target)) < FEE) await (await t.approve(v.target, FEE)).wait();
    }
    await bad(meta("x-double-pay", S2, "pay", W.duplicate, "학생0과 같은 studentKey로 재발급된 증명서", "studentKey당 1회", "거부 (1인 1표)"), "NotAllowed",
      v, "pay", await cred(W.duplicate, 1000, 2000), W.duplicate);
  }
  // 남의 증명서 사용: 회장이 학생1의 증명서로 외부인을 실무진에 등록하려 한다 (기간 조건이 없는 함수라 Sepolia 지연에도 안전)
  await bad(meta("x-others-cred", S2, "addStaff", W.president, "외부인 주소 + 학생1의 증명서", "증명서 holder = 등록 대상", "거부"), "InvalidCredential",
    v, "addStaff", [W.outsider.address, ...(await cred(W.students[1], 1001))], W.president);

  // 5. 운영 단계: 지출
  await untilTime(Number(await v.refundableUntil()));
  const S3 = "③ 지출 규칙";
  await bad(meta("x-late-refund", S2, "claimRefund", W.students[0], "-", "환불 기간 종료 후", "거부"), "WrongPhase", v, "claimRefund", [], W.students[0]);
  const shop = W.outsider.address; // 지출 받는 곳 (업체 역할)
  const propose = (id, amount, reason, tierName) => ok(
    meta(id, S3, "propose", W.president, `${Number(amount).toLocaleString()}원, "${reason}"`, "집행부, 운영 단계", `${tierName}으로 분류`),
    () => v.connect(W.president).propose(shop, amount, reason));
  const tierOf = async (id) => ["소액", "중액", "고액"][Number((await v.getProposal(id)).tier)];
  const expectTier = async (id, name) => { const t = await tierOf(id); if (t !== name) throw new Error(`제안 ${id} 구간 ${t}, 예상 ${name}`); };

  await bad(meta("x-student-propose", S3, "propose", W.students[0], "5,000원", "집행부·실무진만 제안", "거부"), "NotAllowed",
    v, "propose", [shop, 5000, "학생 임의 지출"], W.students[0]);
  // #0 소액
  await propose("p0", 5000, "MT 간식", "소액"); await expectTier(0, "소액");
  await bad(meta("x-exec-1-approval", S3, "execute", W.president, "id=0", "승인 2명 필요 (제안자 1명뿐)", "거부"), "NotAllowed", v, "execute", [0], W.president);
  await ok(meta("p0-approve", S3, "approveProposal", W.vicePresident, "id=0", "집행부", "승인 2명 → 집행 가능"), () => v.connect(W.vicePresident).approveProposal(0));
  await ok(meta("p0-execute", S3, "execute", W.treasurer, "id=0", "승인 완료", "5,000원 송금"), () => v.connect(W.treasurer).execute(0));
  await ok(meta("p0-receipt", S3, "attachReceipt", W.treasurer, "id=0, keccak(영수증)", "집행 완료, 집행부", "영수증 해시 기록"),
    () => v.connect(W.treasurer).attachReceipt(0, ethers.id("receipt: MT 간식 5,000원")));
  // #1 중액 → 이의 10% → 투표
  await propose("p1", 20000, "축제 현수막", "중액"); await expectTier(1, "중액");
  await ok(meta("p1-approve", S3, "approveProposal", W.vicePresident, "id=1", "집행부", "공개 대기(이의 기간) 시작"), () => v.connect(W.vicePresident).approveProposal(1));
  for (const i of [0, 1]) {
    await ok(meta(`p1-challenge-${i}`, S3, "challenge", W.students[i], "id=1", "납부자, 공개 대기 중", i ? "이의 2명(10%) → 납부자 투표 시작" : "이의 1명"),
      () => v.connect(W.students[i]).challenge(1));
  }
  // #2 고액 → 바로 투표
  await propose("p2", 40000, "축제 무대 대여", "고액"); await expectTier(2, "고액");
  await ok(meta("p2-approve", S3, "approveProposal", W.treasurer, "id=2", "집행부", "납부자 투표 시작"), () => v.connect(W.treasurer).approveProposal(2));
  // #3 쪼개기: 4,000원은 단건으로는 소액이지만 7일 누적(5,000+20,000+4,000) > 모금액 20% → 고액으로 승격
  await propose("p3", 4000, "간식 추가 구매", "고액(누적 한도로 승격)"); await expectTier(3, "고액");
  await ok(meta("p3-cancel", S3, "cancel", W.president, "id=3", "제안자 또는 집행부", "취소 (누적에서 빠짐)"), () => v.connect(W.president).cancel(3));
  // #4 감사 동결 → 해제 투표
  await propose("p4", 2000, "사무용품", "소액"); await expectTier(4, "소액");
  await bad(meta("x-freeze-not-auditor", S3, "freeze", W.students[0], "id=4", "감사만 동결", "거부"), "NotAllowed", v, "freeze", [4], W.students[0]);
  await ok(meta("p4-freeze", S3, "freeze", W.auditor, "id=4", "감사, 집행 전 제안", "동결 + 해제 투표 시작"), () => v.connect(W.auditor).freeze(4));

  // 납부자 투표: #1 찬성 4, #2 찬성 3·반대 1, #4 해제 찬성 3 (정족수 = 12명의 20% = 3)
  const S4 = "④ 납부자 투표";
  const votes = [[1, [true, true, true, true]], [2, [true, true, true, false]], [4, [true, true, true]]];
  for (const [id, list] of votes) {
    for (const [i, yes] of list.entries()) {
      await ok(meta(`vote-${id}-${i}`, S4, "vote", W.students[i], `id=${id}, ${yes ? "찬성" : "반대"}`, "납부자, 투표 기간, 처음 투표", "표 집계"),
        () => v.connect(W.students[i]).vote(id, yes));
    }
  }
  await bad(meta("x-vote-nonpayer", S4, "vote", W.outsider, "id=2, 찬성", "납부자만", "거부"), "NotAllowed", v, "vote", [2, true], W.outsider);
  await bad(meta("x-vote-twice", S4, "vote", W.students[0], "id=2, 찬성", "제안당 1표", "거부"), "NotAllowed", v, "vote", [2, true], W.students[0]);
  await bad(meta("x-execute-before-vote", S4, "execute", W.treasurer, "id=2", "투표 기간 종료 전", "거부"), "NotAllowed", v, "execute", [2], W.treasurer);

  const ends = await Promise.all([1, 2, 4].map(async (id) => Number((await v.getProposal(id)).voteEnd)));
  await untilTime(Math.max(...ends));
  await ok(meta("p1-execute", S4, "execute", W.treasurer, "id=1", "투표 종료, 정족수·과반 충족", "가결 확정 후 20,000원 송금"), () => v.connect(W.treasurer).execute(1));
  await ok(meta("p2-execute", S4, "execute", W.treasurer, "id=2", "투표 종료, 찬성 3 > 반대 1", "가결 확정 후 40,000원 송금"), () => v.connect(W.treasurer).execute(2));
  await ok(meta("p4-resolve", S4, "resolve", W.students[5], "id=4", "해제 투표 종료, 가결", "동결 해제 → 승인 대기로 복귀"), () => v.connect(W.students[5]).resolve(4));

  // 6. 해산 → 균등 환급 → 잔여금 정리
  const S5 = "⑤ 해산·정산";
  await ok(meta("dissolve-1", S5, "dissolve", W.president, "-", "임기 중엔 집행부 2명", "해산 승인 1명"), () => v.connect(W.president).dissolve());
  await ok(meta("dissolve-2", S5, "dissolve", W.vicePresident, "-", "임기 중엔 집행부 2명", "해산, 1인 환급액 확정"), () => v.connect(W.vicePresident).dissolve());
  for (const i of [0, 1, 2, 3]) {
    await ok(meta(`claim-${i}`, S5, "claimDissolution", W.students[i], "-", "납부자, 청구 기한 안", "1인 몫 환급"), () => v.connect(W.students[i]).claimDissolution());
  }
  await bad(meta("x-claim-twice", S5, "claimDissolution", W.students[0], "-", "1회만", "거부"), "NotAllowed", v, "claimDissolution", [], W.students[0]);
  await bad(meta("x-claim-nonpayer", S5, "claimDissolution", W.outsider, "-", "납부자만", "거부"), "NotAllowed", v, "claimDissolution", [], W.outsider);
  await bad(meta("x-sweep-early", S5, "sweep", W.students[5], "-", "청구 기한 이후", "거부"), "WrongPhase", v, "sweep", [], W.students[5]);
  await untilTime(Number(await v.claimDeadline()));
  await ok(meta("sweep", S5, "sweep", W.students[5], "-", "청구 기한 지남", "남은 돈을 지정 주소로"), () => v.connect(W.students[5]).sweep());

  // 7. 결과 요약
  const share = await v.dissolveShare();
  ev.note({ id: "summary", payers: Number(await v.payerCount()), dissolveShare: share.toString(), finalBalance: (await c.MockKRW.balanceOf(v.target)).toString() });
  fs.writeFileSync(EV_FILE.replace(/\.json$/, ".md"), ev.toMarkdown() + "\n");
  const n = ev.records.filter((r) => r.tx);
  console.log(`\n완료: 정상 ${n.filter((r) => r.result === "성공").length}건, 위반 ${n.filter((r) => r.result.startsWith("실패")).length}건 → ${path.relative(process.cwd(), EV_FILE.replace(/\.json$/, ".md"))}`);
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
