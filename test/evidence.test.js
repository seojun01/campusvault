// 증빙 기록기: 성공·실패 트랜잭션을 기록하고, 다시 실행하면 끝난 단계를 건너뛴다
const { expect } = require("chai");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ethers } = require("hardhat");
const { openEvidence, errorName } = require("../scripts/lib/evidence");

describe("증빙 기록기 (scripts/lib/evidence.js)", () => {
  let token, cert, file, alice;
  beforeEach(async () => {
    // 실패 거래를 직접 서명해 보내므로 개인키가 있는 지갑을 쓴다 (Sepolia 스크립트도 같은 방식)
    const [funder] = await ethers.getSigners();
    alice = ethers.Wallet.createRandom().connect(ethers.provider);
    await funder.sendTransaction({ to: alice.address, value: ethers.parseEther("1") });
    token = await ethers.deployContract("MockKRW", ["Mock KRW", "mKRW"]);
    cert = await ethers.deployContract("StudentCertificate");
    file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ev-")), "e.json");
  });
  const meta = (id) => ({ id, scenario: "s", fn: "f", caller: "c", input: "i", condition: "k", expected: "e" });

  it("step records tx hash and skips on rerun", async () => {
    const ev = openEvidence(file);
    const rec = await ev.step(meta("mint"), () => token.mint(alice.address, 5));
    expect(rec.tx).to.match(/^0x[0-9a-f]{64}$/);
    expect(rec.result).to.equal("성공");
    let called = false;
    const again = await openEvidence(file).step(meta("mint"), () => { called = true; });
    expect(called).to.equal(false);
    expect(again.tx).to.equal(rec.tx);
    expect(JSON.parse(fs.readFileSync(file))).to.have.length(1);
  });

  it("fail records a mined failed tx with expected error", async () => {
    const ev = openEvidence(file);
    // owner가 아닌 계정의 발급자 등록 → OwnableUnauthorizedAccount
    const rec = await ev.fail({ ...meta("bad"), error: "OwnableUnauthorizedAccount" }, cert, "registerIssuer", [alice.address, "x"], alice);
    expect(rec.result).to.equal("실패(예상대로) OwnableUnauthorizedAccount");
    const receipt = await ethers.provider.getTransactionReceipt(rec.tx);
    expect(receipt.status).to.equal(0);
  });

  it("fail throws when error name differs", async () => {
    const ev = openEvidence(file);
    let err;
    try { await ev.fail({ ...meta("bad"), error: "NotAllowed" }, cert, "registerIssuer", [alice.address, "x"], alice); } catch (e) { err = e; }
    expect(err?.message).to.match(/예상 오류 NotAllowed/);
    expect(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : []).to.have.length(0);
  });

  it("fail throws when call succeeds", async () => {
    const ev = openEvidence(file);
    let err;
    try { await ev.fail({ ...meta("ok"), error: "X" }, token, "mint", [alice.address, 1], alice); } catch (e) { err = e; }
    expect(err?.message).to.match(/성공해 버림/);
  });

  it("toMarkdown renders a row per record", async () => {
    const ev = openEvidence(file);
    await ev.step(meta("mint"), () => token.mint(alice.address, 5));
    const md = ev.toMarkdown();
    expect(md.split("\n").filter((l) => l.startsWith("| s |"))).to.have.length(1);
  });

  it("errorName reads custom error from JSON-RPC message or nested data", () => {
    expect(errorName({ message: "VM Exception while processing transaction: reverted with custom error 'NotAllowed()'" })).to.equal("NotAllowed");
    const data = new ethers.Interface(["error WrongPhase()"]).encodeErrorResult("WrongPhase", []);
    expect(errorName({ info: { error: { data: { data } } } })).to.equal("WrongPhase");
  });
});
