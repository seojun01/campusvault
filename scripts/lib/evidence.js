// 보고서 증빙 기록기: 단계마다 {시나리오, 함수, 호출자, 입력, 조건, 예상, 결과, tx}를 JSON에 쌓는다.
// 다시 실행하면 기록된 id는 건너뛰어, Sepolia RPC 오류로 끊겨도 이어서 할 수 있다.
// 시연을 위해 다음과 같이 진행: 위반 시나리오는 실패할 거래를 일부러 체인에 보내 Etherscan에 "Fail" 기록을 남긴다.
const fs = require("fs");
const path = require("path");
const { ethers, artifacts } = require("hardhat");

const FAIL_GAS = 500_000n;
const NAMES = ["StudentCertificate", "MockKRW", "DuesSafe", "Election"];
// 다른 컨트랙트에서 난 오류(예: 금고가 부른 토큰 오류)도 이름을 찾는다
const allErrors = new ethers.Interface(
  NAMES.flatMap((n) => artifacts.readArtifactSync(n).abi.filter((x) => x.type === "error")),
);

function errorName(e) {
  if (e?.revert?.name) return e.revert.name;
  // RPC마다 오류 데이터 위치가 다르다 (문자열 또는 {data} 객체 안)
  for (const d of [e?.data, e?.info?.error?.data, e?.error?.data]) {
    const data = typeof d === "string" ? d : d?.data;
    if (typeof data === "string" && data.length >= 10) {
      try { return allErrors.parseError(data).name; } catch { /* 모르는 오류 */ }
    }
  }
  // 로컬 노드는 메시지에만 이름을 넣는다: "reverted with custom error 'NotAllowed()'"
  const m = /custom error '(\w+)\(/.exec(e?.message ?? "");
  if (m) return m[1];
  return e?.shortMessage ?? e?.message ?? String(e);
}

async function receiptOf(provider, hash) {
  for (let i = 0; i < 120; i++) {
    const r = await provider.getTransactionReceipt(hash).catch(() => null);
    if (r) return r;
    await new Promise((res) => setTimeout(res, 2000));
  }
  throw new Error(`영수증을 받지 못함: ${hash}`);
}

function openEvidence(file) {
  const records = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : [];
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(records, null, 2));
  };
  const done = (id) => records.find((r) => r.id === id);
  const push = (rec) => { records.push(rec); save(); return rec; };

  return {
    records,
    done,
    /// 성공해야 하는 거래. send는 TxResponse(또는 그 Promise)를 돌려준다
    async step(meta, send) {
      const prev = done(meta.id);
      if (prev) return prev;
      const tx = await send();
      const r = await tx.wait();
      return push({ ...meta, result: "성공", tx: r.hash, block: r.blockNumber });
    },
    /// 실패해야 하는 거래: 먼저 시험 실행으로 오류 이름을 확인하고, 맞으면 가스 한도를 직접 줘서 실제로 보낸다
    async fail(meta, contract, method, args, signer) {
      const prev = done(meta.id);
      if (prev) return prev;
      const c = contract.connect(signer);
      let name = null;
      try {
        await c[method].staticCall(...args);
      } catch (e) {
        name = errorName(e);
      }
      if (name === null) throw new Error(`[${meta.id}] 실패해야 할 ${method}가 성공해 버림`);
      if (name !== meta.error) throw new Error(`[${meta.id}] 예상 오류 ${meta.error}, 실제 ${name}`);
      const req = await c[method].populateTransaction(...args, { gasLimit: FAIL_GAS });
      const raw = await signer.signTransaction(await signer.populateTransaction(req));
      const hash = ethers.keccak256(raw);
      // 로컬 노드는 실패 거래를 블록에 넣으면서 오류를 던지므로 무시하고 영수증으로 확인한다
      await signer.provider.broadcastTransaction(raw).catch(() => null);
      const r = await receiptOf(signer.provider, hash);
      if (r.status !== 0) throw new Error(`[${meta.id}] 거래가 성공해 버림 ${hash}`);
      return push({ ...meta, result: `실패(예상대로) ${name}`, tx: hash, block: r.blockNumber });
    },
    /// 기록 없이 상태만 남기는 메모 (배포 주소 등)
    note(meta) {
      return done(meta.id) ?? push(meta);
    },
    toMarkdown() {
      const esc = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
      const rows = records.filter((r) => r.tx).map((r) =>
        `| ${[r.scenario, r.fn, r.caller, r.input, r.condition, r.expected, r.result, r.tx].map(esc).join(" | ")} |`);
      return ["| 시나리오 | 함수 | 호출자 | 입력 | 실행 조건 | 예상 결과 | 결과 | tx |", "| --- | --- | --- | --- | --- | --- | --- | --- |", ...rows].join("\n");
    },
  };
}

module.exports = { openEvidence, errorName };
