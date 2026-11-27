// 1차 기획서 Ⅲ장 "예상 검증 시나리오" 표를 그대로 옮긴 테스트 (대상별 정상 1건 + 위반 1건)
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { FEE, DAY, SPEC, deployVault, newWallet, payAs, makeIssuer } = require("./helpers");

const hundred = () => deployVault({ payers: 100 });
const collecting = () => deployVault({ payers: 1, toOperating: false });

describe("기획서 Ⅲ장 시나리오", () => {
  describe("DuesSafe 소액 지출", () => {
    it("정상: 납부자 100명, 회장이 2만 원 제안 → 재정국장 승인 → execute()로 송금, Executed", async () => {
      const c = await loadFixture(hundred);
      await c.vault.connect(c.president).propose(c.outsider.address, 20000, "간식");
      await c.vault.connect(c.treasurer).approveProposal(0);
      await expect(c.vault.execute(0)).to.emit(c.vault, "Executed").withArgs(0);
      expect(await c.token.balanceOf(c.outsider.address)).to.equal(20000n);
    });
    it("위반: 집행부·실무진이 아닌 주소가 propose() → revert, 제안 없음", async () => {
      const c = await loadFixture(hundred);
      await expect(c.vault.connect(c.outsider).propose(c.outsider.address, 20000, "x")).to.be.reverted;
      expect(await c.vault.proposalCount()).to.equal(0n);
    });
  });

  describe("DuesSafe 환불", () => {
    it("정상: 환불 기간(14일) 안에 claimRefund() → 12,000원 반환, 납부자 수 1 감소, Refunded", async () => {
      const c = await loadFixture(collecting);
      const w = c.wallets[0];
      await expect(c.vault.connect(w).claimRefund()).to.emit(c.vault, "Refunded").withArgs(w.address);
      expect(await c.token.balanceOf(w.address)).to.equal(FEE);
      expect(await c.vault.payerCount()).to.equal(0n);
    });
    it("위반: 같은 납부자가 claimRefund() 재호출 → revert, 잔액 그대로", async () => {
      const c = await loadFixture(collecting);
      await payAs(c.vault, c.token, c.issue, await newWallet(), 9999);
      await c.vault.connect(c.wallets[0]).claimRefund();
      await expect(c.vault.connect(c.wallets[0]).claimRefund()).to.be.reverted;
      expect(await c.token.balanceOf(c.vault.target)).to.equal(FEE);
    });
  });

  describe("DuesSafe 중액 대기", () => {
    it("정상: 모금 총액 120만 원, 10만 원 제안이 집행부 2명 승인 후 3일 경과 → execute() 송금", async () => {
      const c = await loadFixture(hundred);
      await c.vault.connect(c.president).propose(c.outsider.address, 100000, "체육대회");
      await c.vault.connect(c.treasurer).approveProposal(0);
      await time.increase(3 * DAY);
      await expect(c.vault.execute(0)).to.emit(c.vault, "Executed");
    });
    it("위반: 대기 중 execute() → revert, 제안은 승인 상태 유지", async () => {
      const c = await loadFixture(hundred);
      await c.vault.connect(c.president).propose(c.outsider.address, 100000, "체육대회");
      await c.vault.connect(c.treasurer).approveProposal(0);
      await expect(c.vault.execute(0)).to.be.reverted;
      expect((await c.vault.getProposal(0)).status).to.equal(2n); // Timelock
    });
  });

  describe("StudentCertificate", () => {
    async function certFixture() {
      const [, school, student] = await ethers.getSigners();
      const cert = await ethers.deployContract("StudentCertificate");
      await cert.registerIssuer(school.address, "Hallym");
      const { cred, sig } = await (await makeIssuer(cert, school))(student.address, 20230000);
      return { cert, school, student, cred, sig };
    }
    it("정상: 학교가 서명한 증명서를 주인이 verify() → true", async () => {
      const c = await loadFixture(certFixture);
      expect((await c.cert.verify(c.cred, c.sig, c.student.address))[0]).to.equal(true);
    });
    it("위반: 폐기된 증명서로 verify() → false, 투표·납부 거부", async () => {
      const c = await loadFixture(certFixture);
      await c.cert.connect(c.school).revoke(c.cred.id);
      expect((await c.cert.verify(c.cred, c.sig, c.student.address))[0]).to.equal(false);
    });
  });

  describe("Election", () => {
    async function electionFixture() {
      const s = await ethers.getSigners();
      const cert = await ethers.deployContract("StudentCertificate");
      await cert.registerIssuer(s[1].address, "Hallym");
      const token = await ethers.deployContract("MockKRW", ["K", "K"]);
      const vault = await ethers.deployContract("DuesSafe", [token.target, cert.target, s[2].address, s[3].address, SPEC, false]);
      const now = await time.latest();
      const e = await ethers.deployContract("Election", [cert.target, vault.target, 1, now + DAY, now + 2 * DAY, now + 3 * DAY, 365 * DAY]);
      await vault.setElection(e.target);
      const issue = await makeIssuer(cert, s[1]);
      const st = [];
      for (let i = 4; i < 11; i++) st.push({ signer: s[i], ...(await issue(s[i].address, i)) });
      return { vault, e, st, s };
    }
    const commitOf = (choice, salt, voter) =>
      ethers.solidityPackedKeccak256(["uint256", "bytes32", "address"], [choice, salt, voter]);

    it("정상: 후보 팀 2개, 학생 3명이 commit·reveal 후 finalize() → 당선된 회장·부회장이 DuesSafe 권한 획득", async () => {
      const { vault, e, st } = await loadFixture(electionFixture);
      await e.connect(st[0].signer).registerCandidate(st[0].cred, st[0].sig, st[1].signer.address);
      await e.connect(st[1].signer).joinTeam(1, st[1].cred, st[1].sig);
      await e.connect(st[2].signer).registerCandidate(st[2].cred, st[2].sig, st[3].signer.address);
      await e.connect(st[3].signer).joinTeam(2, st[3].cred, st[3].sig);
      const voters = st.slice(4);
      const choices = [1n, 1n, 2n];
      await time.increase(DAY);
      for (let i = 0; i < 3; i++) {
        await e.connect(voters[i].signer).commitVote(commitOf(choices[i], ethers.id("s" + i), voters[i].signer.address), voters[i].cred, voters[i].sig);
      }
      await time.increase(DAY);
      for (let i = 0; i < 3; i++) await e.connect(voters[i].signer).revealVote(choices[i], ethers.id("s" + i));
      await time.increase(DAY);
      await expect(e.finalize()).to.emit(e, "ElectionFinalized").withArgs(1, true);
      expect(await vault.isExecutive(st[0].signer.address)).to.equal(true);
      expect(await vault.isExecutive(st[1].signer.address)).to.equal(true);
    });
    it("위반: 증명서 없는 지갑이 commitVote() → revert, 투표 기록 없음", async () => {
      const { e, st, s } = await loadFixture(electionFixture);
      await time.increase(DAY);
      await expect(e.connect(s[15]).commitVote(ethers.id("c"), st[4].cred, st[4].sig)).to.be.reverted;
      expect(await e.hasCommitted(s[15].address)).to.equal(false);
    });
  });
});
