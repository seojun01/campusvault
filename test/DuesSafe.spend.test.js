const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { deployVault } = require("./helpers");

const hundred = () => deployVault({ payers: 100 });
const Status = { Proposed: 0n, Approved: 1n, Timelock: 2n, Voting: 3n, Frozen: 4n, Passed: 5n, Executed: 6n, Rejected: 7n };

describe("DuesSafe: proposals, approvals, small spend", () => {
  it("small spend: president proposes 20000, treasurer approves, execute sends 20000", async () => {
    const { vault, token, president, treasurer, outsider } = await loadFixture(hundred);
    await expect(vault.connect(president).propose(outsider.address, 20000, "MT 간식"))
      .to.emit(vault, "Proposed").withArgs(0, president.address, outsider.address, 20000, 0);
    await expect(vault.connect(treasurer).approveProposal(0)).to.emit(vault, "Approved").withArgs(0, treasurer.address);
    expect((await vault.getProposal(0)).status).to.equal(Status.Approved);
    await expect(vault.execute(0)).to.emit(vault, "Executed").withArgs(0);
    expect(await token.balanceOf(outsider.address)).to.equal(20000n);
    expect(await token.balanceOf(vault.target)).to.equal(1_200_000n - 20000n);
  });

  it("non-executive non-staff propose reverts, no proposal created", async () => {
    const { vault, outsider } = await loadFixture(hundred);
    await expect(vault.connect(outsider).propose(outsider.address, 20000, "x")).to.be.reverted;
    expect(await vault.proposalCount()).to.equal(0n);
  });

  it("staff can propose but cannot approve; staff proposal needs 2 executives", async () => {
    const { vault, staff, president, treasurer, outsider } = await loadFixture(hundred);
    await vault.connect(staff).propose(outsider.address, 20000, "현수막");
    await expect(vault.connect(staff).approveProposal(0)).to.be.reverted;
    await vault.connect(president).approveProposal(0);
    await expect(vault.execute(0)).to.be.reverted;
    await vault.connect(treasurer).approveProposal(0);
    await expect(vault.execute(0)).to.emit(vault, "Executed");
  });

  it("duplicate approval and self approval revert", async () => {
    const { vault, president, treasurer, outsider } = await loadFixture(hundred);
    await vault.connect(president).propose(outsider.address, 20000, "x");
    await expect(vault.connect(president).approveProposal(0)).to.be.reverted;
    await vault.connect(treasurer).approveProposal(0);
    await expect(vault.connect(treasurer).approveProposal(0)).to.be.reverted;
  });

  it("approval from executive whose VC is revoked after approving is not counted at execute", async () => {
    const { vault, school, president, treasurer, outsider, creds } = await loadFixture(hundred);
    await vault.connect(president).propose(outsider.address, 20000, "x");
    await vault.connect(treasurer).approveProposal(0);
    const cert = await ethers.getContractAt("StudentCertificate", await vault.cert());
    await cert.connect(school).revoke(creds.t.cred.id);
    await expect(vault.execute(0)).to.be.reverted;
  });

  it("only one valid executive left → nothing can execute", async () => {
    const { vault, school, staff, treasurer, outsider, creds } = await loadFixture(hundred);
    const cert = await ethers.getContractAt("StudentCertificate", await vault.cert());
    await cert.connect(school).revoke(creds.p.cred.id);
    await cert.connect(school).revoke(creds.v.cred.id);
    await vault.connect(staff).propose(outsider.address, 20000, "x");
    await vault.connect(treasurer).approveProposal(0);
    await expect(vault.execute(0)).to.be.reverted;
  });

  it("propose in Collecting reverts; amount 0 or > balance reverts", async () => {
    const c = await deployVault({ payers: 2, toOperating: false });
    await expect(c.vault.connect(c.president).propose(c.outsider.address, 1000, "x")).to.be.reverted;
    const { vault, president, outsider } = await loadFixture(hundred);
    await expect(vault.connect(president).propose(outsider.address, 0, "x")).to.be.reverted;
    await expect(vault.connect(president).propose(outsider.address, 1_200_001, "x")).to.be.reverted;
  });

  it("executed proposal cannot execute twice", async () => {
    const { vault, president, treasurer, outsider } = await loadFixture(hundred);
    await vault.connect(president).propose(outsider.address, 20000, "x");
    await vault.connect(treasurer).approveProposal(0);
    await vault.execute(0);
    await expect(vault.execute(0)).to.be.reverted;
  });
});
