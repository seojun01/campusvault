// 최종 리뷰에서 나온 문제를 재현하는 테스트
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { DAY, deployVault, makeIssuer, SPEC } = require("./helpers");

const hundred = () => deployVault({ payers: 100 });

describe("리뷰 수정", () => {
  it("revoked approver can be replaced by the remaining executive after the threshold was reached", async () => {
    const c = await loadFixture(hundred);
    await c.vault.connect(c.president).propose(c.outsider.address, 20000, "x");
    await c.vault.connect(c.treasurer).approveProposal(0);
    await c.cert.connect(c.school).revoke(c.creds.t.cred.id);
    await expect(c.vault.execute(0)).to.be.reverted;
    await c.vault.connect(c.vp).approveProposal(0);
    await expect(c.vault.execute(0)).to.emit(c.vault, "Executed");
  });

  it("cancel releases cap: staff spam no longer forces payer votes", async () => {
    const c = await loadFixture(hundred);
    await c.vault.connect(c.staff).propose(c.outsider.address, 120000, "spam1");
    await c.vault.connect(c.staff).propose(c.outsider.address, 120000, "spam2");
    await c.vault.connect(c.president).propose(c.outsider.address, 1000, "probe");
    expect((await c.vault.getProposal(2)).tier).to.equal(2n); // 막혀서 고액
    await expect(c.vault.connect(c.outsider).cancel(0)).to.be.reverted;
    await expect(c.vault.connect(c.president).cancel(0)).to.emit(c.vault, "Cancelled").withArgs(0);
    await c.vault.connect(c.staff).cancel(1); // 제안자 본인
    await expect(c.vault.connect(c.president).cancel(1)).to.be.reverted; // 이미 취소됨
    await c.vault.connect(c.president).cancel(2);
    await c.vault.connect(c.president).propose(c.outsider.address, 1000, "ok");
    expect((await c.vault.getProposal(3)).tier).to.equal(0n);
  });

  it("executed proposal cannot be cancelled", async () => {
    const c = await loadFixture(hundred);
    await c.vault.connect(c.president).propose(c.outsider.address, 20000, "x");
    await c.vault.connect(c.treasurer).approveProposal(0);
    await c.vault.execute(0);
    await expect(c.vault.connect(c.president).cancel(0)).to.be.reverted;
  });

  it("only the invited running mate can join a team", async () => {
    const s = await ethers.getSigners();
    const cert = await ethers.deployContract("StudentCertificate");
    await cert.registerIssuer(s[1].address, "H");
    const token = await ethers.deployContract("MockKRW", ["K", "K"]);
    const vault = await ethers.deployContract("DuesSafe", [token.target, cert.target, s[2].address, s[3].address, SPEC, false]);
    const now = await time.latest();
    const e = await ethers.deployContract("Election", [cert.target, vault.target, 1, now + DAY, now + 2 * DAY, now + 3 * DAY, 365 * DAY]);
    const issue = await makeIssuer(cert, s[1]);
    const [p, mate, rival] = await Promise.all([4, 5, 6].map((i) => issue(s[i].address, i)));
    await e.connect(s[4]).registerCandidate(p.cred, p.sig, s[5].address);
    await expect(e.connect(s[6]).joinTeam(1, rival.cred, rival.sig)).to.be.reverted;
    await e.connect(s[5]).joinTeam(1, mate.cred, mate.sig);
    expect((await e.candidates(1)).vicePresident).to.equal(s[5].address);
  });

  it("auditor cannot be an executive", async () => {
    const c = await loadFixture(hundred);
    const a = await c.issue(c.auditor.address, 8888);
    await expect(c.vault.connect(c.president).appointTreasurer(c.auditor.address, a.cred, a.sig)).to.be.reverted;
    const [owner, , p, , , , auditor, residual] = await ethers.getSigners();
    const v2 = await ethers.deployContract("DuesSafe", [owner.address, owner.address, auditor.address, residual.address, SPEC, false]);
    const ref = { issuer: owner.address, id: 1, expiresAt: 2n ** 60n };
    await expect(v2.grantExecutive(auditor.address, p.address, ref, ref, (await time.latest()) + 365 * DAY)).to.be.reverted;
  });

  it("constructor rejects zero addresses; term must outlast the refund period", async () => {
    const [owner, , p, v, , , auditor, residual] = await ethers.getSigners();
    const Z = ethers.ZeroAddress;
    for (const args of [[Z, owner.address, auditor.address, residual.address], [owner.address, Z, auditor.address, residual.address],
      [owner.address, owner.address, Z, residual.address], [owner.address, owner.address, auditor.address, Z]]) {
      await expect(ethers.deployContract("DuesSafe", [...args, SPEC, false])).to.be.reverted;
    }
    const vault = await ethers.deployContract("DuesSafe", [owner.address, owner.address, auditor.address, residual.address, SPEC, false]);
    const ref = { issuer: owner.address, id: 1, expiresAt: 2n ** 60n };
    await expect(vault.grantExecutive(p.address, v.address, ref, ref, (await time.latest()) + 14 * DAY)).to.be.reverted;
    const now = await time.latest();
    await expect(ethers.deployContract("Election", [owner.address, vault.target, 1, now + DAY, now + 2 * DAY, now + 3 * DAY, 14 * DAY])).to.be.reverted;
  });
});
