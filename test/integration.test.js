const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { FEE, DAY, makeIssuer, newWallet, payAs, SPEC } = require("./helpers");

const commitOf = (choice, salt, voter) =>
  ethers.solidityPackedKeccak256(["uint256", "bytes32", "address"], [choice, salt, voter]);

async function world() {
  const s = await ethers.getSigners();
  const [, school, auditor, residual] = s;
  const cert = await ethers.deployContract("StudentCertificate");
  await cert.registerIssuer(school.address, "Hallym");
  const token = await ethers.deployContract("MockKRW", ["K", "K"]);
  const vault = await ethers.deployContract("DuesSafe", [token.target, cert.target, auditor.address, residual.address, SPEC, false]);
  const now = await time.latest();
  const e = await ethers.deployContract("Election", [cert.target, vault.target, 1, now + DAY, now + 2 * DAY, now + 3 * DAY, 365 * DAY]);
  await vault.setElection(e.target);
  return { s, cert, token, vault, e, issue: await makeIssuer(cert, school) };
}

describe("통합", () => {
  it("election → grant → pay → small spend → term end → execute fails → anyone dissolves → claim", async () => {
    const { s, token, vault, e, issue } = await world();
    const pres = { signer: s[4], ...(await issue(s[4].address, 4)) };
    const vp = { signer: s[5], ...(await issue(s[5].address, 5)) };
    const voter = { signer: s[6], ...(await issue(s[6].address, 6)) };
    await e.connect(pres.signer).registerCandidate(pres.cred, pres.sig, vp.signer.address);
    await e.connect(vp.signer).joinTeam(1, vp.cred, vp.sig);
    await time.increase(DAY);
    await e.connect(voter.signer).commitVote(commitOf(1, ethers.id("s"), voter.signer.address), voter.cred, voter.sig);
    await time.increase(DAY);
    await e.connect(voter.signer).revealVote(1, ethers.id("s"));
    await time.increase(DAY);
    await e.finalize();

    const payers = [];
    for (let i = 0; i < 20; i++) {
      const w = await newWallet();
      await payAs(vault, token, issue, w, 100 + i);
      payers.push(w);
    }
    await time.increase(14 * DAY);
    await vault.connect(pres.signer).propose(s[9].address, 10000, "간식"); // 총액 24만 원의 5% = 12,000 이하
    await vault.connect(vp.signer).approveProposal(0);
    await vault.execute(0);
    expect(await token.balanceOf(s[9].address)).to.equal(10000n);

    await vault.connect(pres.signer).propose(s[9].address, 10000, "남은 제안");
    await vault.connect(vp.signer).approveProposal(1);
    await time.increaseTo(await vault.termEnd());
    await expect(vault.execute(1)).to.be.reverted;
    await vault.connect(s[10]).dissolve();
    const share = (20n * FEE - 10000n) / 20n;
    await expect(vault.connect(payers[0]).claimDissolution()).to.emit(vault, "DissolutionClaimed").withArgs(payers[0].address, share);
  });

  it("sybil: one student with two wallets and reissued credential gets one vote", async () => {
    const { s, e, issue } = await world();
    const pres = { signer: s[4], ...(await issue(s[4].address, 4)) };
    const vp = { signer: s[5], ...(await issue(s[5].address, 5)) };
    await e.connect(pres.signer).registerCandidate(pres.cred, pres.sig, vp.signer.address);
    await e.connect(vp.signer).joinTeam(1, vp.cred, vp.sig);
    const w1 = await newWallet();
    const w2 = await newWallet();
    const c1 = await issue(w1.address, 7777);
    const c2 = await issue(w2.address, 7777); // 지갑 분실 핑계로 재발급
    await time.increase(DAY);
    await e.connect(w1).commitVote(commitOf(1, ethers.id("a"), w1.address), c1.cred, c1.sig);
    await expect(e.connect(w2).commitVote(commitOf(1, ethers.id("b"), w2.address), c2.cred, c2.sig)).to.be.reverted;
    await expect(e.connect(w2).commitVote(commitOf(1, ethers.id("b"), w2.address), c1.cred, c1.sig)).to.be.reverted; // 남의 증명서
  });
});
