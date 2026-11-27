const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { FEE, DAY, deployVault, makeIssuer, newWallet, payAs, SPEC } = require("./helpers");

const collecting = () => deployVault({ toOperating: false });

describe("DuesSafe: roles, phases, pay, refund", () => {
  it("pay before grant reverts (Pending)", async () => {
    const [, school, , , , , auditor, residual] = await ethers.getSigners();
    const cert = await ethers.deployContract("StudentCertificate");
    await cert.registerIssuer(school.address, "H");
    const token = await ethers.deployContract("MockKRW", ["K", "K"]);
    const vault = await ethers.deployContract("DuesSafe", [token.target, cert.target, auditor.address, residual.address, SPEC, false]);
    expect(await vault.phase()).to.equal(0n);
    const w = await newWallet();
    await expect(payAs(vault, token, await makeIssuer(cert, school), w, 9)).to.be.reverted;
  });

  it("grantExecutive twice reverts", async () => {
    const { vault, president, vp, creds, termEnd } = await loadFixture(collecting);
    const ref = ({ cred }) => ({ issuer: cred.issuer, id: cred.id, expiresAt: cred.expiresAt });
    await expect(vault.grantExecutive(president.address, vp.address, ref(creds.p), ref(creds.v), termEnd)).to.be.reverted;
  });

  it("owner path closed after setElection; setElection only in Pending", async () => {
    const [owner, , p, v, , , auditor, residual, other] = await ethers.getSigners();
    const vault = await ethers.deployContract("DuesSafe", [owner.address, owner.address, auditor.address, residual.address, SPEC, false]);
    await vault.setElection(other.address);
    await vault.setElection(other.address); // 재선거 교체 허용 (Pending)
    const ref = { issuer: owner.address, id: 1, expiresAt: 2n ** 60n };
    const end = (await time.latest()) + 365 * DAY;
    await expect(vault.grantExecutive(p.address, v.address, ref, ref, end)).to.be.reverted;
    await expect(vault.connect(other).grantExecutive(p.address, v.address, ref, ref, end))
      .to.emit(vault, "ExecutiveGranted");
    await expect(vault.setElection(owner.address)).to.be.reverted;
  });

  it("grant rejects zero address and past termEnd", async () => {
    const [owner, , p, , , , auditor, residual] = await ethers.getSigners();
    const vault = await ethers.deployContract("DuesSafe", [owner.address, owner.address, auditor.address, residual.address, SPEC, false]);
    const ref = { issuer: owner.address, id: 1, expiresAt: 2n ** 60n };
    await expect(vault.grantExecutive(p.address, ethers.ZeroAddress, ref, ref, (await time.latest()) + DAY)).to.be.reverted;
    await expect(vault.grantExecutive(p.address, owner.address, ref, ref, (await time.latest()) - 1)).to.be.reverted;
  });

  it("pay records payer", async () => {
    const { vault, token, issue } = await loadFixture(collecting);
    const w = await newWallet();
    await expect(payAs(vault, token, issue, w, 77)).to.emit(vault, "Paid").withArgs(w.address);
    expect(await vault.paid(w.address)).to.equal(true);
    expect(await vault.payerCount()).to.equal(1n);
    expect(await token.balanceOf(vault.target)).to.equal(FEE);
  });

  it("same studentKey with reissued credential cannot pay twice", async () => {
    const { vault, token, issue } = await loadFixture(collecting);
    await payAs(vault, token, issue, await newWallet(), 77);
    await expect(payAs(vault, token, issue, await newWallet(), 77)).to.be.reverted;
  });

  it("claimRefund returns 12000 and decrements payerCount", async () => {
    const { vault, token, issue } = await loadFixture(collecting);
    const w = await newWallet();
    await payAs(vault, token, issue, w, 77);
    await expect(vault.connect(w).claimRefund()).to.emit(vault, "Refunded").withArgs(w.address);
    expect(await token.balanceOf(w.address)).to.equal(FEE);
    expect(await vault.payerCount()).to.equal(0n);
  });

  it("second claimRefund reverts, balance unchanged", async () => {
    const { vault, token, issue } = await loadFixture(collecting);
    const w = await newWallet();
    await payAs(vault, token, issue, w, 77);
    await payAs(vault, token, issue, await newWallet(), 78);
    await vault.connect(w).claimRefund();
    await expect(vault.connect(w).claimRefund()).to.be.reverted;
    expect(await token.balanceOf(vault.target)).to.equal(FEE);
  });

  it("refund then re-pay within Collecting succeeds", async () => {
    const { vault, token, issue } = await loadFixture(collecting);
    const w = await newWallet();
    await payAs(vault, token, issue, w, 77);
    await vault.connect(w).claimRefund();
    await payAs(vault, token, issue, w, 77);
    expect(await vault.payerCount()).to.equal(1n);
  });

  it("pay and refund after Collecting revert", async () => {
    const { vault, token, issue } = await loadFixture(collecting);
    const w = await newWallet();
    await payAs(vault, token, issue, w, 77);
    await time.increase(14 * DAY);
    expect(await vault.phase()).to.equal(2n);
    await expect(payAs(vault, token, issue, await newWallet(), 78)).to.be.reverted;
    await expect(vault.connect(w).claimRefund()).to.be.reverted;
  });

  it("reentrant refund via ReentrantToken fails", async () => {
    const { vault, token, issue } = await deployVault({ tokenName: "ReentrantToken", toOperating: false });
    const attacker = await ethers.deployContract("Attacker");
    const { cred, sig } = await issue(attacker.target, 500);
    await token.mint(attacker.target, FEE);
    await attacker.exec(token.target, token.interface.encodeFunctionData("approve", [vault.target, FEE]));
    await attacker.exec(vault.target, vault.interface.encodeFunctionData("pay", [cred, sig]));
    await payAs(vault, token, issue, await newWallet(), 501); // 금고에 남의 돈이 있어야 공격이 의미 있다
    const refund = vault.interface.encodeFunctionData("claimRefund");
    await attacker.arm(vault.target, refund);
    await expect(attacker.exec(vault.target, refund)).to.be.revertedWithCustomError(vault, "ReentrancyGuardReentrantCall");
    expect(await token.balanceOf(vault.target)).to.equal(2n * FEE);
  });

  it("treasurer needs vp confirm; staff limit 20", async () => {
    const { vault, issue, president, vp } = await loadFixture(collecting);
    const t2 = await newWallet();
    const c = await issue(t2.address, 900);
    await vault.connect(president).appointTreasurer(t2.address, c.cred, c.sig);
    expect(await vault.isExecutive(t2.address)).to.equal(false);
    await expect(vault.connect(president).confirmTreasurer()).to.be.reverted; // 부회장만
    await expect(vault.connect(vp).confirmTreasurer()).to.emit(vault, "TreasurerAppointed").withArgs(t2.address);
    expect(await vault.isExecutive(t2.address)).to.equal(true);
    for (let i = 0; i < 19; i++) { // 픽스처에서 1명 등록됨
      const w = await newWallet();
      const s = await issue(w.address, 2000 + i);
      await vault.connect(president).addStaff(w.address, s.cred, s.sig);
    }
    const w = await newWallet();
    const s = await issue(w.address, 3000);
    await expect(vault.connect(president).addStaff(w.address, s.cred, s.sig)).to.be.reverted;
  });

  it("non-president cannot appoint or add staff; removeStaff works", async () => {
    const { vault, issue, vp, president, staff } = await loadFixture(collecting);
    const w = await newWallet();
    const c = await issue(w.address, 901);
    await expect(vault.connect(vp).appointTreasurer(w.address, c.cred, c.sig)).to.be.reverted;
    await expect(vault.connect(vp).addStaff(w.address, c.cred, c.sig)).to.be.reverted;
    await expect(vault.connect(president).removeStaff(staff.address)).to.emit(vault, "StaffRemoved");
    expect(await vault.isStaff(staff.address)).to.equal(false);
  });
});
