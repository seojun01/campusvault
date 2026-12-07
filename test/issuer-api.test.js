// 시연 발급 API 로직(frontend/api/_lib.js)이 만든 증명서가 실제 컨트랙트 검증을 통과하는지
// 시연을 위해 다음과 같이 진행: 실제 서비스의 학교 메일 인증 대신 주소만으로 발급하고 가스비를 준다
const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("시연 발급 API (시연을 위해 메일 인증 대체)", () => {
  let lib, cert, school, alice, bob, funder;
  before(async () => {
    lib = await import("../frontend/api/_lib.js");
    process.env.CRED_EXPIRES_AT = String(2n ** 40n); // 앞선 테스트들이 체인 시간을 몇 년 앞으로 돌려 두므로
    [funder, alice, bob] = await ethers.getSigners();
    school = ethers.Wallet.createRandom();
    cert = await ethers.deployContract("StudentCertificate");
    await cert.registerIssuer(school.address, "H");
  });
  const issue = (address) => lib.issueDemoCredential({
    address, schoolKey: school.privateKey, studentSecret: "s", certAddress: cert.target, chainId: 31337,
  });

  it("issued demo credential passes StudentCertificate.verify", async () => {
    const { credential, signature } = await issue(alice.address);
    const [valid] = await cert.verify(credential, signature, alice.address);
    expect(valid).to.equal(true);
  });

  it("same address → same studentKey and id; different address → different key", async () => {
    const a = await issue(alice.address);
    const a2 = await issue(alice.address.toLowerCase());
    const b = await issue(bob.address);
    expect(a.credential.studentKey).to.equal(a2.credential.studentKey);
    expect(a.credential.id).to.equal(a2.credential.id);
    expect(b.credential.studentKey).to.not.equal(a.credential.studentKey);
  });

  it("dripGas sends 0.01 ETH only when balance < 0.005", async () => {
    const faucet = ethers.Wallet.createRandom().connect(ethers.provider);
    await funder.sendTransaction({ to: faucet.address, value: ethers.parseEther("1") });
    const empty = ethers.Wallet.createRandom().address;
    const tx = await lib.dripGas({ address: empty, faucet });
    expect(tx).to.match(/^0x[0-9a-f]{64}$/);
    expect(await ethers.provider.getBalance(empty)).to.equal(ethers.parseEther("0.01"));
    expect(await lib.dripGas({ address: empty, faucet })).to.equal(null);
  });

  it("issue handler: 405 on GET, 400 on bad address, 200 with credential", async () => {
    const { default: handler } = await import("../frontend/api/issue.js");
    Object.assign(process.env, { SCHOOL_KEY: school.privateKey, STUDENT_SECRET: "s", CERT_ADDRESS: cert.target, CHAIN_ID: "31337" });
    delete process.env.FAUCET_KEY;
    const call = async (method, body) => {
      const out = {};
      const res = { status(c) { out.status = c; return res; }, json(j) { out.json = j; out.status ??= 200; return res; } };
      await handler({ method, body }, res);
      return out;
    };
    expect((await call("GET")).status).to.equal(405);
    expect((await call("POST", { address: "0x123" })).status).to.equal(400);
    expect((await call("POST", {})).status).to.equal(400);
    const ok = await call("POST", { address: alice.address });
    expect(ok.status).to.equal(200);
    expect(ok.json.gasTx).to.equal(null);
    expect((await cert.verify(ok.json.credential, ok.json.signature, alice.address))[0]).to.equal(true);
  });

  it("issue handler: drip failure still returns the credential and flags gasError", async () => {
    const { default: handler } = await import("../frontend/api/issue.js");
    Object.assign(process.env, { FAUCET_KEY: ethers.Wallet.createRandom().privateKey, SEPOLIA_RPC_URL: "http://127.0.0.1:9" });
    const out = {};
    const res = { status(c) { out.status = c; return res; }, json(j) { out.json = j; out.status ??= 200; return res; } };
    await handler({ method: "POST", body: { address: bob.address } }, res);
    delete process.env.FAUCET_KEY; delete process.env.SEPOLIA_RPC_URL;
    expect(out.status).to.equal(200);
    expect(out.json.gasTx).to.equal(null);
    expect(out.json.gasError).to.equal(true);
  });
});
