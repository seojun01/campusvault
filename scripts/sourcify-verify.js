// 배포된 컨트랙트 소스를 Sourcify(API v2)에 검증 등록한다. Etherscan에도 검증된 소스로 보인다 → "제출 코드 = 배포 코드" 증빙
// hardhat-verify 2.x는 없어진 Sourcify v1 API를 불러 실패하므로 직접 부른다.
// 실행: node scripts/sourcify-verify.js <contracts.json> [<contracts.json> ...]
//   예: node scripts/sourcify-verify.js evidence/contracts.sepolia-verify.json frontend/src/contracts.11155111.json
const fs = require("fs");
const path = require("path");

const API = "https://sourcify.dev/server";
const HEADERS = { "content-type": "application/json", "user-agent": "campusvault-course-project/1.0 (hardhat build-info upload)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/// 현재 아티팩트가 가리키는 build-info (표준 JSON 입력 + 컴파일러 버전). 예전 컴파일 결과가 남아 있어도 헷갈리지 않게 dbg 파일을 따른다
function buildInfoFor(name) {
  const dbg = path.join(__dirname, `../artifacts/contracts/${name}.sol/${name}.dbg.json`);
  const rel = JSON.parse(fs.readFileSync(dbg)).buildInfo;
  return JSON.parse(fs.readFileSync(path.resolve(path.dirname(dbg), rel)));
}

async function verify(chainId, name, address, creationTx) {
  const done = await fetch(`${API}/v2/contract/${chainId}/${address}`, { headers: HEADERS }).then((r) => (r.ok ? r.json() : null));
  if (done?.match) return `${done.match} (이미 검증됨)`;
  const b = buildInfoFor(name);
  const res = await fetch(`${API}/v2/verify/${chainId}/${address}`, {
    method: "POST", headers: HEADERS,
    body: JSON.stringify({ stdJsonInput: b.input, compilerVersion: b.solcLongVersion, contractIdentifier: `contracts/${name}.sol:${name}`, creationTransactionHash: creationTx ?? undefined }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`${name}: ${res.status} ${JSON.stringify(j)}`);
  for (let i = 0; i < 60; i++) {
    await sleep(3000);
    const s = await fetch(`${API}/v2/verify/${j.verificationId}`, { headers: HEADERS }).then((r) => r.json());
    if (s.isJobCompleted) {
      if (s.error) throw new Error(`${name}: ${JSON.stringify(s.error)}`);
      return s.contract?.match ?? JSON.stringify(s.contract);
    }
  }
  throw new Error(`${name}: 검증 대기 시간 초과`);
}

async function main() {
  const files = process.argv.slice(2);
  if (!files.length) throw new Error("contracts JSON 경로를 주세요");
  for (const f of files) {
    const cfg = JSON.parse(fs.readFileSync(f));
    console.log(`== ${f} (chain ${cfg.chainId})`);
    for (const [name, address] of Object.entries(cfg.addresses)) {
      console.log(`${name} ${address}: ${await verify(cfg.chainId, name, address, cfg.deployTxs?.[name])}`);
    }
  }
}

main().catch((e) => { console.error(e.message ?? e); process.exitCode = 1; });
