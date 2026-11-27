const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { DAY, SPEC, newWallet, payAs, makeIssuer } = require("./helpers");

// 시연 배포에서만 켜는 늦은 납부: 운영 중에도 납부할 수 있지만 환불은 여전히 납부 기간에만
async function vaultWith(late) {
  const [owner, school, p, v, , , auditor, residual] = await ethers.getSigners();
  const cert = await ethers.deployContract("StudentCertificate");
  await cert.registerIssuer(school.address, "H");
  const token = await ethers.deployContract("MockKRW", ["K", "K"]);
  const vault = await ethers.deployContract("DuesSafe", [token.target, cert.target, auditor.address, residual.address, SPEC, late]);
  const issue = await makeIssuer(cert, school);
  const ref = async (a, n) => { const { cred } = await issue(a, n); return { issuer: cred.issuer, id: cred.id, expiresAt: cred.expiresAt }; };
  await vault.grantExecutive(p.address, v.address, await ref(p.address, 1), await ref(v.address, 2), (await time.latest()) + 365 * DAY);
  return { vault, token, issue };
}

describe("늦은 납부 (시연 옵션)", () => {
  it("late payment allowed in Operating only when enabled", async () => {
    const off = await vaultWith(false);
    const on = await vaultWith(true);
    await time.increase(14 * DAY);
    await expect(payAs(off.vault, off.token, off.issue, await newWallet(), 10)).to.be.reverted;
    await expect(payAs(on.vault, on.token, on.issue, await newWallet(), 10)).to.emit(on.vault, "Paid");
    expect(await on.vault.payerCount()).to.equal(1n);
  });

  it("refund still only in Collecting with late payment", async () => {
    const { vault, token, issue } = await vaultWith(true);
    await time.increase(14 * DAY);
    const w = await newWallet();
    await payAs(vault, token, issue, w, 11);
    await expect(vault.connect(w).claimRefund()).to.be.reverted;
  });

  it("durations come from the constructor", async () => {
    const { vault } = await vaultWith(true);
    expect(await vault.refundPeriod()).to.equal(BigInt(SPEC[0]));
    expect(await vault.votePeriod()).to.equal(BigInt(SPEC[2]));
    expect(await vault.allowLatePayment()).to.equal(true);
  });
});
