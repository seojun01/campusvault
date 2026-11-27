const { ethers } = require("hardhat");
const { time, setBalance } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { signCredential, studentKeyOf } = require("../scripts/lib/credential");

const FEE = 12000n;
const DAY = 86400;
// 기획서 기간: 환불 14일, 공개 대기 3일, 투표 3일, 누적 창 7일, 청구 90일
const SPEC = [14 * DAY, 3 * DAY, 3 * DAY, 7 * DAY, 90 * DAY];

// 학생 지갑과 증명서를 만들어 주는 작은 발급소. 학번마다 studentKey가 고정된다.
async function makeIssuer(cert, school) {
  const chainId = (await ethers.provider.getNetwork()).chainId;
  let nextId = 1;
  const expiresAt = (await time.latest()) + 400 * DAY;
  return (holder, studentNo, extra = {}) =>
    signCredential(school, cert.target, chainId, {
      id: nextId++, holder, studentKey: studentKeyOf("secret", studentNo), expiresAt, ...extra,
    });
}

async function newWallet() {
  const w = ethers.Wallet.createRandom().connect(ethers.provider);
  await setBalance(w.address, ethers.parseEther("10"));
  return w;
}

async function payAs(vault, token, issue, wallet, studentNo) {
  const { cred, sig } = await issue(wallet.address, studentNo);
  await token.mint(wallet.address, FEE);
  await token.connect(wallet).approve(vault.target, FEE);
  return vault.connect(wallet).pay(cred, sig);
}

/// 금고 배포 → 회장·부회장 권한 부여(owner 경로) → 재정국장 임명·확인 → 납부 n명 → (기본) Operating까지 시간 이동
async function deployVault({ payers = 0, tokenName = "MockKRW", toOperating = true } = {}) {
  const [owner, school, president, vp, treasurer, staff, auditor, residual, outsider] = await ethers.getSigners();
  const cert = await ethers.deployContract("StudentCertificate");
  await cert.registerIssuer(school.address, "Hallym");
  const token = tokenName === "MockKRW"
    ? await ethers.deployContract("MockKRW", ["Mock KRW", "mKRW"])
    : await ethers.deployContract(tokenName);
  const vault = await ethers.deployContract("DuesSafe", [token.target, cert.target, auditor.address, residual.address, SPEC, false]);
  const issue = await makeIssuer(cert, school);

  const p = await issue(president.address, 1);
  const v = await issue(vp.address, 2);
  const ref = ({ cred }) => ({ issuer: cred.issuer, id: cred.id, expiresAt: cred.expiresAt });
  const termEnd = (await time.latest()) + 365 * DAY;
  await vault.grantExecutive(president.address, vp.address, ref(p), ref(v), termEnd);
  const t = await issue(treasurer.address, 3);
  await vault.connect(president).appointTreasurer(treasurer.address, t.cred, t.sig);
  await vault.connect(vp).confirmTreasurer();
  const s = await issue(staff.address, 4);
  await vault.connect(president).addStaff(staff.address, s.cred, s.sig);

  const wallets = [];
  for (let i = 0; i < payers; i++) {
    const w = await newWallet();
    await payAs(vault, token, issue, w, 1000 + i);
    wallets.push(w);
  }
  if (toOperating) await time.increase(14 * DAY);
  return {
    cert, token, vault, issue, wallets, termEnd, creds: { p, v, t, s },
    owner, school, president, vp, treasurer, staff, auditor, residual, outsider,
  };
}

module.exports = { FEE, DAY, SPEC, deployVault, makeIssuer, newWallet, payAs };
