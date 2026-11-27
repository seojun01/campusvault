// 발급 API 로직(frontend/api/_lib.js)이 만든 증명서가 실제 컨트랙트 검증을 통과하는지
const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("메일 인증 발급 API 로직", () => {
  let lib, cert, school, alice, bob;
  const secret = "code-secret";
  before(async () => {
    lib = await import("../frontend/api/_lib.js");
    process.env.CRED_EXPIRES_AT = String(2n ** 40n); // 앞선 테스트들이 체인 시간을 몇 년 앞으로 돌려 두므로
    [, alice, bob] = await ethers.getSigners();
    school = ethers.Wallet.createRandom();
    cert = await ethers.deployContract("StudentCertificate");
    await cert.registerIssuer(school.address, "H");
  });
  const issue = (email, address) => lib.issueCredential({
    email, address, schoolKey: school.privateKey, studentSecret: "s", certAddress: cert.target, chainId: 31337,
  });

  it("issued credential passes StudentCertificate.verify", async () => {
    const { credential, signature } = await issue("20230000@hallym.ac.kr", alice.address);
    const [valid] = await cert.verify(credential, signature, alice.address);
    expect(valid).to.equal(true);
  });

  it("same email → same studentKey even with another wallet; different email → different key", async () => {
    const a = await issue(" 20230001@Hallym.ac.kr ", alice.address);
    const b = await issue("20230001@hallym.ac.kr", bob.address);
    const c = await issue("20230002@hallym.ac.kr", bob.address);
    expect(a.credential.studentKey).to.equal(b.credential.studentKey);
    expect(a.credential.id).to.not.equal(b.credential.id);
    expect(c.credential.studentKey).to.not.equal(b.credential.studentKey);
  });

  it("code matches only for same email+address and expires after two buckets", async () => {
    const now = Date.now();
    const code = lib.codeFor("20230001@hallym.ac.kr", alice.address, lib.currentBucket(now), secret);
    expect(lib.verifyCode("20230001@HALLYM.ac.kr", alice.address, code, secret, now)).to.equal(true);
    expect(lib.verifyCode("20230001@hallym.ac.kr", alice.address, code, secret, now + 600_000)).to.equal(true);
    expect(lib.verifyCode("20230001@hallym.ac.kr", alice.address, code, secret, now + 1_200_000)).to.equal(false);
    expect(lib.verifyCode("20230001@hallym.ac.kr", bob.address, code, secret, now)).to.equal(false);
    expect(lib.verifyCode("20230001@hallym.ac.kr", alice.address, "000000", "other", now)).to.equal(code === "000000");
  });

  it("only student-ID school emails are allowed", async () => {
    expect(lib.allowedEmail("20230000@hallym.ac.kr")).to.equal(true);
    expect(lib.allowedEmail("a@hallym.ac.kr")).to.equal(false); // 이름 메일·별칭 불가
    expect(lib.allowedEmail("2023516@hallym.ac.kr")).to.equal(false);
    expect(lib.allowedEmail("202300007@hallym.ac.kr")).to.equal(false);
    expect(lib.allowedEmail("a@gmail.com")).to.equal(false);
    expect(lib.allowedEmail("a@evilhallym.ac.kr")).to.equal(false);
    expect(lib.badInput({ email: "20230000@hallym.ac.kr", address: "0x123" })[0]).to.equal(400);
  });

  it("issue handler: 401 on wrong code, credential on right code; malformed code is rejected", async () => {
    const { default: handler } = await import("../frontend/api/issue.js");
    Object.assign(process.env, { CODE_SECRET: secret, SCHOOL_KEY: school.privateKey, STUDENT_SECRET: "s", CERT_ADDRESS: cert.target, CHAIN_ID: "31337" });
    const call = async (body) => {
      const out = {};
      const res = { status(c) { out.status = c; return res; }, json(j) { out.json = j; out.status ??= 200; return res; } };
      await handler({ method: "POST", body }, res);
      return out;
    };
    const email = "20230001@hallym.ac.kr";
    expect((await call({ email, address: alice.address, code: "12" })).status).to.equal(401);
    expect((await call({ email, address: alice.address, code: "123456" })).status).to.equal(401);
    expect((await call({ email, address: alice.address, code: "１２３４５６" })).status).to.equal(401);
    const ok = await call({ email, address: alice.address, code: lib.codeFor(email, alice.address, lib.currentBucket(), secret) });
    expect(ok.status).to.equal(200);
    expect((await cert.verify(ok.json.credential, ok.json.signature, alice.address))[0]).to.equal(true);
    expect((await call({ email: "x@gmail.com", address: alice.address, code: "123456" })).status).to.equal(400);
  });

  it("operator allowlist admits listed staff emails only", async () => {
    process.env.EXTRA_ALLOWED_EMAILS = " Prof.Kim@hallym.ac.kr, ta01@hallym.ac.kr ";
    expect(lib.allowedEmail("prof.kim@hallym.ac.kr")).to.equal(true);
    expect(lib.allowedEmail("TA01@hallym.ac.kr")).to.equal(true);
    expect(lib.allowedEmail("prof.lee@hallym.ac.kr")).to.equal(false);
    delete process.env.EXTRA_ALLOWED_EMAILS;
    expect(lib.allowedEmail("prof.kim@hallym.ac.kr")).to.equal(false);
  });

  it("plus-addressing is rejected (one mailbox must not yield many studentKeys)", async () => {
    expect(lib.allowedEmail("20230000+1@hallym.ac.kr")).to.equal(false);
  });

  it("code is 10 base32 chars (not brute-forceable like 6 digits)", async () => {
    const code = lib.codeFor("20230001@hallym.ac.kr", alice.address, 1, secret);
    expect(code).to.match(/^[A-Z2-7]{10}$/);
    expect(lib.verifyCode("20230001@hallym.ac.kr", alice.address, ` ${code.toLowerCase()} `, secret, 1 * 600_000)).to.equal(true);
  });
});
