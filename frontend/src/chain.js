import { ethers } from "ethers";
// 체인별 주소 파일(contracts.<chainId>.json) 중 빌드 때 VITE_CHAIN_ID로 고른다. 기본은 로컬.
const configs = import.meta.glob("./contracts.*.json", { eager: true, import: "default" });
export const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID ?? 31337);
export const cfg = configs[`./contracts.${CHAIN_ID}.json`];
if (!cfg) throw new Error(`contracts.${CHAIN_ID}.json이 없습니다. 배포 스크립트를 먼저 실행하세요`);
export const isLocal = CHAIN_ID === 31337;
export const RPC = import.meta.env.VITE_RPC_URL ?? (isLocal ? "http://127.0.0.1:8545" : "https://ethereum-sepolia-rpc.publicnode.com");
export const PHASES = ["Pending", "Collecting(납부·환불)", "Operating(운영)", "Dissolved(해산)"];
export const TIERS = ["소액", "중액", "고액"];
export const STATUSES = ["승인 대기", "승인됨", "공개 대기", "납부자 투표", "동결", "가결", "집행됨", "부결·취소"];

export function contractsFor(runner) {
  return Object.fromEntries(
    Object.entries(cfg.addresses).map(([n, a]) => [n, new ethers.Contract(a, cfg.abis[n], runner)]),
  );
}

/// MetaMask가 있으면 연결하고 로컬 체인으로 전환, 없으면 읽기 전용.
const readOnly = (error) => ({ provider: new ethers.JsonRpcProvider(RPC), signer: null, account: null, error });

/// 지갑 연결에 실패해도(거절·네트워크 전환 실패) 읽기 전용으로 화면은 보여 준다.
export async function connect() {
  if (!window.ethereum) return readOnly(null);
  try {
    return await connectWallet();
  } catch (e) {
    return readOnly(e.message ?? String(e));
  }
}

async function connectWallet() {
  const chainHex = "0x" + CHAIN_ID.toString(16);
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainHex }] });
  } catch (e) {
    if (!isLocal) throw new Error("MetaMask에서 Sepolia 네트워크로 바꿔 주세요 (설정 → 테스트 네트워크 보기)");
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: chainHex, chainName: "Hardhat Local", rpcUrls: [RPC], nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 } }],
    });
  }
  const provider = new ethers.BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  return { provider, signer, account: await signer.getAddress() };
}

export const short = (a) => (a && a !== ethers.ZeroAddress ? `${a.slice(0, 6)}…${a.slice(-4)}` : "-");
export const date = (t) => (Number(t) ? new Date(Number(t) * 1000).toLocaleString("ko-KR") : "-");
export const won = (n) => `${Number(n).toLocaleString("ko-KR")}원`;

const allErrors = new ethers.Interface(Object.values(cfg.abis).flat().filter((x) => x.type === "error"));

/// 실패 이유를 커스텀 에러 이름으로 보여 준다. 토큰·증명서 컨트랙트에서 난 오류도 이름을 찾는다
export function reason(e) {
  if (e?.revert?.name) return e.revert.name;
  const data = e?.data ?? e?.info?.error?.data ?? e?.error?.data;
  if (typeof data === "string" && data.startsWith("0x") && data.length >= 10) {
    try { return allErrors.parseError(data).name; } catch { /* 모르는 오류면 아래 메시지 */ }
  }
  return e?.shortMessage ?? e?.message ?? String(e);
}

// 학생 증명서는 주소별로 브라우저에 보관한다.
export const loadCred = (addr) => JSON.parse(localStorage.getItem(`cred:${addr?.toLowerCase()}`) ?? "null");
export const saveCred = (addr, c) => localStorage.setItem(`cred:${addr.toLowerCase()}`, JSON.stringify(c));
export const credArgs = (c) => [c.credential, c.signature];

/// 메일 인증 발급 API (Vercel 함수)
export async function api(path, body) {
  const r = await fetch(`/api/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `서버 응답 오류 (${r.status})` }));
  if (!r.ok) throw new Error(j.error ?? `실패 (${r.status})`);
  return j;
}

export async function demoCred(addr) {
  const all = await fetch("/demo-credentials.json").then((r) => (r.ok ? r.json() : {}));
  const key = Object.keys(all).find((k) => k.toLowerCase() === addr.toLowerCase());
  return key ? all[key] : null;
}

/// 로컬 하드햇 체인 전용: 어떤 계정이든 테스트 ETH 100개를 채운다 (가스비용). 실제 네트워크에서는 동작하지 않는다.
export async function faucet(addr) {
  const p = new ethers.JsonRpcProvider(RPC);
  await p.send("hardhat_setBalance", [addr, "0x" + ethers.parseEther("100").toString(16)]);
  await p.send("evm_mine", []); // 새 블록이 있어야 MetaMask가 캐시한 잔액을 버린다
}

/// 가스비 잔액은 체인에서 직접 읽는다. MetaMask는 같은 블록 안에서는 예전 잔액을 돌려준다
export const ethBalance = (addr) => new ethers.JsonRpcProvider(RPC).getBalance(addr);

export const commitOf = (choice, salt, voter) =>
  ethers.solidityPackedKeccak256(["uint256", "bytes32", "address"], [choice, salt, voter]);

export const CRED_TYPES = {
  Credential: [
    { name: "id", type: "uint256" },
    { name: "issuer", type: "address" },
    { name: "holder", type: "address" },
    { name: "studentKey", type: "bytes32" },
    { name: "isStudent", type: "bool" },
    { name: "expiresAt", type: "uint64" },
  ],
};
export const studentKeyOf = (secret, no) => ethers.solidityPackedKeccak256(["string", "string"], [secret, String(no)]);
