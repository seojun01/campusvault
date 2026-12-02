const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { DAY, makeIssuer, SPEC } = require("./helpers");

const commitOf = (choice, salt, voter) =>
  ethers.solidityPackedKeccak256(["uint256", "bytes32", "address"], [choice, salt, voter]);

async function deployElection(minVotes = 1) {
  const s = await ethers.getSigners();
  const [owner, school, auditor, residual] = s;
  const cert = await ethers.deployContract("StudentCertificate");
  await cert.registerIssuer(school.address, "Hallym");
  const token = await ethers.deployContract("MockKRW", ["K", "K"]);
  const vault = await ethers.deployContract("DuesSafe", [token.target, cert.target, auditor.address, residual.address, SPEC, false]);
  const issue = await makeIssuer(cert, school);
  const newElection = async (min = minVotes) => {
    const now = await time.latest();
    const e = await ethers.deployContract("Election", [cert.target, vault.target, min, now + DAY, now + 2 * DAY, now + 3 * DAY, 365 * DAY]);
    await vault.setElection(e.target);
    return e;
  };
  const election = await newElection();
  // 학생 지갑: s[4..] 사용. 학번 = 인덱스
  const student = async (i) => ({ signer: s[i], ...(await issue(s[i].address, i)) });
  return { cert, vault, election, issue, newElection, student, s, school };
}

async function register(e, pres, vp) {
  const id = (await e.teamCount()) + 1n;
  await e.connect(pres.signer).registerCandidate(pres.cred, pres.sig, vp.signer.address);
  await e.connect(vp.signer).joinTeam(id, vp.cred, vp.sig);
  return id;
}

async function castVotes(e, voters, choices) {
  const salts = choices.map((_, i) => ethers.id("salt" + i));
  await time.increase(DAY);
  for (let i = 0; i < voters.length; i++) {
    await e.connect(voters[i].signer).commitVote(commitOf(choices[i], salts[i], voters[i].signer.address), voters[i].cred, voters[i].sig);
  }
  await time.increase(DAY);
  for (let i = 0; i < voters.length; i++) await e.connect(voters[i].signer).revealVote(choices[i], salts[i]);
  await time.increase(DAY);
}

describe("Election", () => {
  it("auditor cannot register or join a team (finalize would be stuck otherwise)", async () => {
    const c = await loadFixture(deployElection);
    const [pres, aud] = await Promise.all([4, 2].map(c.student)); // s[2] = 감사
    await expect(c.election.connect(aud.signer).registerCandidate(aud.cred, aud.sig, pres.signer.address))
      .to.be.revertedWithCustomError(c.election, "NotAllowed");
    await c.election.connect(pres.signer).registerCandidate(pres.cred, pres.sig, aud.signer.address);
    await expect(c.election.connect(aud.signer).joinTeam(1, aud.cred, aud.sig))
      .to.be.revertedWithCustomError(c.election, "NotAllowed");
  });

  it("two teams, three voters commit and reveal, finalize grants executives", async () => {
    const c = await loadFixture(deployElection);
    const st = await Promise.all([4, 5, 6, 7, 8, 9, 10].map(c.student));
    const t1 = await register(c.election, st[0], st[1]);
    await register(c.election, st[2], st[3]);
    await castVotes(c.election, st.slice(4), [t1, t1, 2n]);
    await expect(c.election.finalize()).to.emit(c.election, "ElectionFinalized").withArgs(t1, true);
    expect(await c.election.tally(t1)).to.equal(2n);
    expect(await c.vault.isExecutive(st[0].signer.address)).to.equal(true);
    expect(await c.vault.isExecutive(st[1].signer.address)).to.equal(true);
  });

  it("commitVote without credential reverts, no record", async () => {
    const c = await loadFixture(deployElection);
    const st = await c.student(4);
    const bad = await c.student(5); // 남의 증명서
    await time.increase(DAY);
    await expect(c.election.connect(st.signer).commitVote(ethers.ZeroHash, bad.cred, bad.sig)).to.be.reverted;
    expect(await c.election.hasCommitted(st.signer.address)).to.equal(false);
  });

  it("copied commitment cannot be revealed by another voter; wrong salt and double reveal revert", async () => {
    const c = await loadFixture(deployElection);
    const [a, b, p, v] = await Promise.all([4, 5, 6, 7].map(c.student));
    await register(c.election, p, v);
    const salt = ethers.id("s");
    const ca = commitOf(1, salt, a.signer.address);
    await time.increase(DAY);
    await c.election.connect(a.signer).commitVote(ca, a.cred, a.sig);
    await c.election.connect(b.signer).commitVote(ca, b.cred, b.sig); // 복사
    await time.increase(DAY);
    await c.election.connect(a.signer).revealVote(1, salt);
    await expect(c.election.connect(b.signer).revealVote(1, salt)).to.be.reverted;
    await expect(c.election.connect(b.signer).revealVote(1, ethers.id("x"))).to.be.reverted;
    await expect(c.election.connect(a.signer).revealVote(1, salt)).to.be.reverted;
  });

  it("reissued credential (same studentKey) cannot vote twice", async () => {
    const c = await loadFixture(deployElection);
    const a = await c.student(4);
    const again = await c.issue(c.s[11].address, 4); // 같은 학번, 다른 지갑
    await time.increase(DAY);
    await c.election.connect(a.signer).commitVote(ethers.id("c"), a.cred, a.sig);
    await expect(c.election.connect(c.s[11]).commitVote(ethers.id("c"), again.cred, again.sig)).to.be.reverted;
  });

  it("unrevealed votes not counted; tie → false; below minVotes → false", async () => {
    const c = await loadFixture(deployElection);
    const st = await Promise.all([4, 5, 6, 7, 8, 9, 10].map(c.student));
    const t1 = await register(c.election, st[0], st[1]);
    const t2 = await register(c.election, st[2], st[3]);
    await time.increase(DAY);
    await c.election.connect(st[6].signer).commitVote(ethers.id("never"), st[6].cred, st[6].sig);
    // 나머지 둘은 1:1
    const salts = [ethers.id("a"), ethers.id("b")];
    await c.election.connect(st[4].signer).commitVote(commitOf(t1, salts[0], st[4].signer.address), st[4].cred, st[4].sig);
    await c.election.connect(st[5].signer).commitVote(commitOf(t2, salts[1], st[5].signer.address), st[5].cred, st[5].sig);
    await time.increase(DAY);
    await c.election.connect(st[4].signer).revealVote(t1, salts[0]);
    await c.election.connect(st[5].signer).revealVote(t2, salts[1]);
    await time.increase(DAY);
    expect(await c.election.validVotes()).to.equal(2n);
    await expect(c.election.finalize()).to.emit(c.election, "ElectionFinalized").withArgs(0, false);
    expect(await c.vault.isExecutive(st[0].signer.address)).to.equal(false);

    const c2 = await deployElection(5);
    const s2 = await Promise.all([4, 5, 6].map(c2.student));
    const t = await register(c2.election, s2[0], s2[1]);
    await castVotes(c2.election, [s2[2]], [t]);
    await expect(c2.election.finalize()).to.emit(c2.election, "ElectionFinalized").withArgs(0, false);
  });

  it("single team needs for > against", async () => {
    const c = await loadFixture(deployElection);
    const st = await Promise.all([4, 5, 6, 7].map(c.student));
    const t = await register(c.election, st[0], st[1]);
    await castVotes(c.election, st.slice(2), [t, 0n]);
    await expect(c.election.finalize()).to.emit(c.election, "ElectionFinalized").withArgs(0, false);
  });

  it("no complete team → false; finalize only after reveal and once", async () => {
    const c = await loadFixture(deployElection);
    const [a, v] = await Promise.all([4, 6].map(c.student));
    await c.election.connect(a.signer).registerCandidate(a.cred, a.sig, c.s[12].address); // 부회장 없음
    await expect(c.election.finalize()).to.be.reverted;
    await castVotes(c.election, [v], [1n]);
    await expect(c.election.finalize()).to.emit(c.election, "ElectionFinalized").withArgs(0, false);
    await expect(c.election.finalize()).to.be.reverted;
  });

  it("joinTeam with someone else's credential reverts; third member reverts; same student in two teams reverts", async () => {
    const c = await loadFixture(deployElection);
    const [a, b, d, e] = await Promise.all([4, 5, 6, 7].map(c.student));
    await c.election.connect(a.signer).registerCandidate(a.cred, a.sig, b.signer.address);
    await expect(c.election.connect(d.signer).joinTeam(1, b.cred, b.sig)).to.be.reverted;
    await c.election.connect(b.signer).joinTeam(1, b.cred, b.sig);
    await expect(c.election.connect(d.signer).joinTeam(1, d.cred, d.sig)).to.be.reverted;
    await expect(c.election.connect(b.signer).registerCandidate(b.cred, b.sig, c.s[12].address)).to.be.reverted;
    await time.increase(DAY);
    await expect(c.election.connect(e.signer).registerCandidate(e.cred, e.sig, c.s[12].address)).to.be.reverted; // 등록 기간 끝
  });

  it("re-election: new Election via setElection while Pending grants", async () => {
    const c = await loadFixture(deployElection);
    const st = await Promise.all([4, 5, 6].map(c.student));
    await register(c.election, st[0], st[1]);
    await time.increase(3 * DAY);
    await c.election.finalize(); // 표 0 → 무효
    const e2 = await c.newElection();
    const t = await register(e2, st[0], st[1]);
    await castVotes(e2, [st[2]], [t]);
    await expect(e2.finalize()).to.emit(e2, "ElectionFinalized").withArgs(t, true);
    expect(await c.vault.isExecutive(st[0].signer.address)).to.equal(true);
  });
});
