const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { FEE, DAY, deployVault, newWallet, payAs } = require("./helpers");

const hundred = () => deployVault({ payers: 100 });
const Status = { Approved: 1n, Timelock: 2n, Voting: 3n, Frozen: 4n, Executed: 6n, Rejected: 7n };

async function spend(c, amount, to = c.outsider.address) {
  const id = await c.vault.proposalCount();
  await c.vault.connect(c.president).propose(to, amount, "x");
  await c.vault.connect(c.treasurer).approveProposal(id);
  return id;
}
const statusOf = async (c, id) => (await c.vault.getProposal(id)).status;
async function votes(c, id, nFor, nAgainst) {
  for (let i = 0; i < nFor + nAgainst; i++) await c.vault.connect(c.wallets[i]).vote(id, i < nFor);
}

describe("DuesSafe: freeze, receipts, dissolution", () => {
  it("auditor freezes timelocked medium; payer vote passes → resumes remaining timelock", async () => {
    const c = await loadFixture(hundred);
    const id = await spend(c, 100000);
    await time.increase(1 * DAY);
    await expect(c.vault.connect(c.auditor).freeze(id)).to.emit(c.vault, "Frozen").withArgs(id);
    expect(await statusOf(c, id)).to.equal(Status.Frozen);
    await expect(c.vault.execute(id)).to.be.reverted;
    await votes(c, id, 20, 0);
    await time.increase(3 * DAY);
    await expect(c.vault.resolve(id)).to.emit(c.vault, "Unfrozen").withArgs(id);
    expect(await statusOf(c, id)).to.equal(Status.Timelock);
    await expect(c.vault.execute(id)).to.be.reverted; // 남은 2일이 다시 흐른다
    await time.increase(2 * DAY);
    await expect(c.vault.execute(id)).to.emit(c.vault, "Executed");
  });

  it("freeze vote fails → Rejected; executives cannot unfreeze", async () => {
    const c = await loadFixture(hundred);
    const id = await c.vault.proposalCount();
    await c.vault.connect(c.staff).propose(c.outsider.address, 20000, "x");
    await c.vault.connect(c.auditor).freeze(id); // 승인 대기(Proposed) 중에도 동결 가능
    await expect(c.vault.connect(c.president).approveProposal(id)).to.be.reverted;
    await time.increase(3 * DAY);
    await c.vault.resolve(id);
    expect(await statusOf(c, id)).to.equal(Status.Rejected);
  });

  it("non-auditor freeze reverts; cannot freeze a Voting or Executed proposal", async () => {
    const c = await loadFixture(hundred);
    const big = await spend(c, 240000);
    const small = await spend(c, 20000);
    await expect(c.vault.connect(c.president).freeze(small)).to.be.reverted;
    await expect(c.vault.connect(c.auditor).freeze(big)).to.be.reverted;
    await c.vault.execute(small);
    await expect(c.vault.connect(c.auditor).freeze(small)).to.be.reverted;
  });

  it("attachReceipt once on executed; not on unexecuted", async () => {
    const c = await loadFixture(hundred);
    const id = await spend(c, 20000);
    const h = ethers.id("receipt.pdf");
    await expect(c.vault.connect(c.president).attachReceipt(id, h)).to.be.reverted;
    await c.vault.execute(id);
    await expect(c.vault.connect(c.outsider).attachReceipt(id, h)).to.be.reverted;
    await expect(c.vault.connect(c.president).attachReceipt(id, h)).to.emit(c.vault, "ReceiptAttached").withArgs(id, h);
    expect((await c.vault.getProposal(id)).receipt).to.equal(h);
    await expect(c.vault.connect(c.president).attachReceipt(id, h)).to.be.reverted;
  });

  it("dissolve needs 2 executives before termEnd; claim equal share once", async () => {
    const c = await loadFixture(hundred);
    await c.vault.connect(c.president).dissolve();
    expect(await c.vault.dissolved()).to.equal(false);
    await expect(c.vault.connect(c.outsider).dissolve()).to.be.reverted;
    await expect(c.vault.connect(c.treasurer).dissolve()).to.emit(c.vault, "Dissolved").withArgs(1_200_000, FEE);
    const w = c.wallets[0];
    await expect(c.vault.connect(w).claimDissolution()).to.emit(c.vault, "DissolutionClaimed").withArgs(w.address, FEE);
    expect(await c.token.balanceOf(w.address)).to.equal(FEE);
    await expect(c.vault.connect(w).claimDissolution()).to.be.reverted;
    await expect(c.vault.connect(c.outsider).claimDissolution()).to.be.reverted;
  });

  it("anyone can dissolve after termEnd; pending proposal cannot execute", async () => {
    const c = await loadFixture(hundred);
    const id = await spend(c, 20000);
    await time.increaseTo(c.termEnd);
    await expect(c.vault.execute(id)).to.be.reverted;
    await expect(c.vault.connect(c.outsider).dissolve()).to.emit(c.vault, "Dissolved");
    await expect(c.vault.execute(id)).to.be.reverted;
  });

  it("dissolve in Collecting reverts", async () => {
    const c = await deployVault({ payers: 2, toOperating: false });
    await expect(c.vault.connect(c.president).dissolve()).to.be.reverted;
  });

  it("sweep only after 90 days, sends remainder to residualRecipient", async () => {
    const c = await loadFixture(hundred);
    await c.vault.connect(c.president).dissolve();
    await c.vault.connect(c.treasurer).dissolve();
    await c.vault.connect(c.wallets[0]).claimDissolution();
    await expect(c.vault.sweep()).to.be.reverted;
    await time.increase(90 * DAY);
    await expect(c.vault.connect(c.wallets[1]).claimDissolution()).to.be.reverted; // 기한 지남
    await expect(c.vault.sweep()).to.emit(c.vault, "Swept").withArgs(1_200_000n - FEE);
    expect(await c.token.balanceOf(c.residual.address)).to.equal(1_200_000n - FEE);
  });

  it("dissolve with 0 payers then sweep works", async () => {
    const c = await deployVault({ payers: 0 });
    await c.vault.connect(c.president).dissolve();
    await expect(c.vault.connect(c.treasurer).dissolve()).to.emit(c.vault, "Dissolved").withArgs(0, 0);
    await time.increase(90 * DAY);
    await expect(c.vault.sweep()).to.emit(c.vault, "Swept").withArgs(0);
  });

  it("reentrant execute and claimDissolution via ReentrantToken fail", async () => {
    const c = await deployVault({ tokenName: "ReentrantToken", payers: 100, toOperating: false });
    const attacker = await ethers.deployContract("Attacker");
    const { cred, sig } = await c.issue(attacker.target, 777);
    await c.token.mint(attacker.target, FEE);
    await attacker.exec(c.token.target, c.token.interface.encodeFunctionData("approve", [c.vault.target, FEE]));
    await attacker.exec(c.vault.target, c.vault.interface.encodeFunctionData("pay", [cred, sig]));
    await time.increase(14 * DAY);

    const id = await spend(c, 20000, attacker.target);
    await attacker.arm(c.vault.target, c.vault.interface.encodeFunctionData("execute", [id]));
    await expect(c.vault.execute(id)).to.be.revertedWithCustomError(c.vault, "ReentrancyGuardReentrantCall");

    await c.vault.connect(c.president).dissolve();
    await c.vault.connect(c.treasurer).dissolve();
    const claim = c.vault.interface.encodeFunctionData("claimDissolution");
    await attacker.arm(c.vault.target, claim);
    await expect(attacker.exec(c.vault.target, claim)).to.be.revertedWithCustomError(c.vault, "ReentrancyGuardReentrantCall");
  });
});
