const { expect } = require("chai");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { DAY, deployVault } = require("./helpers");

const hundred = () => deployVault({ payers: 100 });
const three = () => deployVault({ payers: 3 });
const Tier = { Small: 0n, Medium: 1n, Large: 2n };
const Status = { Timelock: 2n, Voting: 3n, Passed: 5n, Executed: 6n, Rejected: 7n };

// 회장이 제안하고 재정국장이 승인 (집행부 2명)
async function spend(c, amount) {
  const id = await c.vault.proposalCount();
  await c.vault.connect(c.president).propose(c.outsider.address, amount, "x");
  await c.vault.connect(c.treasurer).approveProposal(id);
  return id;
}
const tierOf = async (c, id) => (await c.vault.getProposal(id)).tier;
const statusOf = async (c, id) => (await c.vault.getProposal(id)).status;
async function votes(c, id, nFor, nAgainst) {
  for (let i = 0; i < nFor + nAgainst; i++) await c.vault.connect(c.wallets[i]).vote(id, i < nFor);
}

describe("DuesSafe: tiers, challenges, votes, cumulative caps", () => {
  it("medium 100000: approve, wait 3 days, execute", async () => {
    const c = await loadFixture(hundred);
    const id = await spend(c, 100000);
    expect(await tierOf(c, id)).to.equal(Tier.Medium);
    expect(await statusOf(c, id)).to.equal(Status.Timelock);
    await time.increase(3 * DAY);
    await expect(c.vault.execute(id)).to.emit(c.vault, "Executed");
  });

  it("medium execute during timelock reverts, status stays Timelock", async () => {
    const c = await loadFixture(hundred);
    const id = await spend(c, 100000);
    await expect(c.vault.execute(id)).to.be.reverted;
    expect(await statusOf(c, id)).to.equal(Status.Timelock);
  });

  it("10 challenges escalate medium to Voting", async () => {
    const c = await loadFixture(hundred);
    const id = await spend(c, 100000);
    for (let i = 0; i < 9; i++) await c.vault.connect(c.wallets[i]).challenge(id);
    expect(await statusOf(c, id)).to.equal(Status.Timelock);
    await expect(c.vault.connect(c.wallets[9]).challenge(id)).to.emit(c.vault, "Challenged");
    expect(await statusOf(c, id)).to.equal(Status.Voting);
  });

  it("double challenge, non-payer challenge, challenge after timelock revert", async () => {
    const c = await loadFixture(hundred);
    const id = await spend(c, 100000);
    await c.vault.connect(c.wallets[0]).challenge(id);
    await expect(c.vault.connect(c.wallets[0]).challenge(id)).to.be.reverted;
    await expect(c.vault.connect(c.outsider).challenge(id)).to.be.reverted;
    await time.increase(3 * DAY);
    await expect(c.vault.connect(c.wallets[1]).challenge(id)).to.be.reverted;
  });

  it("large 240000 needs payer vote: quorum 20, for > against → execute", async () => {
    const c = await loadFixture(hundred);
    const id = await spend(c, 240000);
    expect(await tierOf(c, id)).to.equal(Tier.Large);
    expect(await statusOf(c, id)).to.equal(Status.Voting);
    await votes(c, id, 11, 9);
    await expect(c.vault.execute(id)).to.be.reverted; // 투표 중
    await time.increase(3 * DAY);
    await expect(c.vault.execute(id)).to.emit(c.vault, "Executed");
  });

  it("vote below quorum → Rejected; tie → Rejected", async () => {
    const c = await loadFixture(hundred);
    const a = await spend(c, 240000);
    const b = await spend(c, 240000);
    await votes(c, a, 19, 0);
    await votes(c, b, 10, 10);
    await time.increase(3 * DAY);
    await c.vault.resolve(a);
    await c.vault.resolve(b);
    expect(await statusOf(c, a)).to.equal(Status.Rejected);
    expect(await statusOf(c, b)).to.equal(Status.Rejected);
    await expect(c.vault.execute(a)).to.be.reverted;
  });

  it("double vote and non-payer vote revert", async () => {
    const c = await loadFixture(hundred);
    const id = await spend(c, 240000);
    await c.vault.connect(c.wallets[0]).vote(id, true);
    await expect(c.vault.connect(c.wallets[0]).vote(id, false)).to.be.reverted;
    await expect(c.vault.connect(c.outsider).vote(id, true)).to.be.reverted;
  });

  it("7-day small window: third 25000 small within 7 days becomes Medium", async () => {
    const c = await loadFixture(hundred);
    expect(await tierOf(c, await spend(c, 25000))).to.equal(Tier.Small);
    expect(await tierOf(c, await spend(c, 25000))).to.equal(Tier.Small);
    expect(await tierOf(c, await spend(c, 25000))).to.equal(Tier.Medium);
  });

  it("small+medium 7-day sum over 240000 escalates to Large", async () => {
    const c = await loadFixture(hundred);
    expect(await tierOf(c, await spend(c, 150000))).to.equal(Tier.Medium);
    expect(await tierOf(c, await spend(c, 100000))).to.equal(Tier.Large);
  });

  it("term small cap: small total over 120000 (10%) escalates to Medium", async () => {
    const c = await loadFixture(hundred);
    for (let week = 0; week < 2; week++) {
      for (let k = 0; k < 2; k++) await c.vault.execute(await spend(c, 30000));
      await time.increase(8 * DAY);
    }
    expect(await tierOf(c, await spend(c, 30000))).to.equal(Tier.Medium);
  });

  it("term no-vote cap over 480000 (40%) escalates to Large", async () => {
    const c = await loadFixture(hundred);
    for (let i = 0; i < 2; i++) {
      const id = await spend(c, 200000);
      expect(await tierOf(c, id)).to.equal(Tier.Medium);
      await time.increase(3 * DAY);
      await c.vault.execute(id);
      await time.increase(8 * DAY);
    }
    expect(await tierOf(c, await spend(c, 200000))).to.equal(Tier.Large);
  });

  it("rejected proposal releases its amount from window", async () => {
    const c = await loadFixture(hundred);
    const id = await spend(c, 150000);
    for (let i = 0; i < 10; i++) await c.vault.connect(c.wallets[i]).challenge(id);
    await time.increase(3 * DAY);
    await c.vault.resolve(id); // 투표 0표 → 정족수 미달 → 부결
    expect(await statusOf(c, id)).to.equal(Status.Rejected);
    expect(await tierOf(c, await spend(c, 100000))).to.equal(Tier.Medium);
  });

  it("3 payers: challenge threshold 1, quorum 1 (ceil)", async () => {
    const c = await loadFixture(three);
    const id = await spend(c, 5000); // total 36000: 5000은 중액
    expect(await tierOf(c, id)).to.equal(Tier.Medium);
    await c.vault.connect(c.wallets[0]).challenge(id);
    expect(await statusOf(c, id)).to.equal(Status.Voting);
    await c.vault.connect(c.wallets[1]).vote(id, true);
    await time.increase(3 * DAY);
    await expect(c.vault.execute(id)).to.emit(c.vault, "Executed");
  });
});
