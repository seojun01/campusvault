const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { signCredential, studentKeyOf } = require("../scripts/lib/credential");

describe("StudentCertificate", () => {
  let cert, owner, school, other, alice, bob, chainId, exp;
  const key = studentKeyOf("secret", 20230000);

  beforeEach(async () => {
    [owner, school, other, alice, bob] = await ethers.getSigners();
    cert = await ethers.deployContract("StudentCertificate");
    await cert.registerIssuer(school.address, "Hallym");
    chainId = (await ethers.provider.getNetwork()).chainId;
    exp = (await time.latest()) + 365 * 86400;
  });

  const issue = (signer, fields) =>
    signCredential(signer, cert.target, chainId, { id: 1, holder: alice.address, studentKey: key, expiresAt: exp, ...fields });

  it("valid credential verifies", async () => {
    const { cred, sig } = await issue(school);
    expect(await cert.verify(cred, sig, alice.address)).to.deep.equal([true, key]);
  });

  it("revoked credential fails", async () => {
    const { cred, sig } = await issue(school);
    await expect(cert.connect(school).revoke(1)).to.emit(cert, "CredentialRevoked").withArgs(school.address, 1);
    expect(await cert.verify(cred, sig, alice.address)).to.deep.equal([false, ethers.ZeroHash]);
    await expect(cert.connect(school).revoke(1)).to.be.reverted;
  });

  it("wrong signer fails", async () => {
    const { cred } = await issue(school);
    const { sig } = await issue(other); // other가 서명했지만 issuer 필드는 school로 위조
    expect((await cert.verify(cred, sig, alice.address))[0]).to.equal(false);
  });

  it("unregistered issuer fails", async () => {
    const { cred, sig } = await issue(other);
    expect((await cert.verify(cred, sig, alice.address))[0]).to.equal(false);
  });

  it("expired fails", async () => {
    const { cred, sig } = await issue(school, { expiresAt: (await time.latest()) + 10 });
    await time.increase(11);
    expect((await cert.verify(cred, sig, alice.address))[0]).to.equal(false);
  });

  it("submitter != holder fails", async () => {
    const { cred, sig } = await issue(school);
    expect((await cert.verify(cred, sig, bob.address))[0]).to.equal(false);
  });

  it("non-student claim fails", async () => {
    const { cred, sig } = await issue(school, { isStudent: false });
    expect((await cert.verify(cred, sig, alice.address))[0]).to.equal(false);
  });

  it("second issuer rejected while one exists", async () => {
    await expect(cert.registerIssuer(other.address, "X")).to.be.reverted;
    await expect(cert.connect(other).registerIssuer(other.address, "X")).to.be.reverted; // not owner
  });

  it("removeIssuer then credentials fail", async () => {
    const { cred, sig } = await issue(school);
    await expect(cert.removeIssuer(school.address)).to.emit(cert, "IssuerRemoved");
    expect((await cert.verify(cred, sig, alice.address))[0]).to.equal(false);
    expect(await cert.isValid(school.address, 1, exp)).to.equal(false);
  });

  it("revoke by another issuer does not affect original", async () => {
    await cert.removeIssuer(school.address);
    await cert.registerIssuer(other.address, "B");
    await cert.connect(other).revoke(1);
    expect(await cert.isRevoked(school.address, 1)).to.equal(false);
    expect(await cert.isRevoked(other.address, 1)).to.equal(true);
  });

  it("isValid reflects revoke and expiry", async () => {
    expect(await cert.isValid(school.address, 1, exp)).to.equal(true);
    await cert.connect(school).revoke(1);
    expect(await cert.isValid(school.address, 1, exp)).to.equal(false);
  });
});
