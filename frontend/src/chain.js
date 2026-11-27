import { ethers } from "ethers";
import cfg from "./contracts.json";

export const RPC = "http://127.0.0.1:8545";
export const PHASES = ["Pending", "Collecting(납부·환불)", "Operating(운영)", "Dissolved(해산)"];
export const TIERS = ["소액", "중액", "고액"];
export const STATUSES = ["승인 대기", "승인됨", "공개 대기", "납부자 투표", "동결", "가결", "집행됨", "부결·취소"];

export function contractsFor(runner) {
  return Object.fromEntries(
    Object.entries(cfg.addresses).map(([n, a]) => [n, new ethers.Contract(a, cfg.abis[n], runner)]),
  );
}

/// MetaMask가 있으면 연결하고 로컬 체인으로 전환, 없으면 읽기 전용.
export async function connect() {
  if (!window.ethereum) {
    const provider = new ethers.JsonRpcProvider(RPC);
    return { provider, signer: null, account: null };
  }
  const chainHex = "0x" + cfg.chainId.toString(16);
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainHex }] });
  } catch {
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

/// 실패 이유를 커스텀 에러 이름으로 보여 준다.
export const reason = (e) => e?.revert?.name ?? e?.shortMessage ?? e?.message ?? String(e);

// 학생 증명서는 주소별로 브라우저에 보관한다.
export const loadCred = (addr) => JSON.parse(localStorage.getItem(`cred:${addr?.toLowerCase()}`) ?? "null");
export const saveCred = (addr, c) => localStorage.setItem(`cred:${addr.toLowerCase()}`, JSON.stringify(c));
export const credArgs = (c) => [c.credential, c.signature];

export async function demoCred(addr) {
  const all = await fetch("/demo-credentials.json").then((r) => (r.ok ? r.json() : {}));
  const key = Object.keys(all).find((k) => k.toLowerCase() === addr.toLowerCase());
  return key ? all[key] : null;
}

/// 로컬 하드햇 체인 전용: 어떤 계정이든 테스트 ETH 100개를 채운다 (가스비용). 실제 네트워크에서는 동작하지 않는다.
export const faucet = (addr) =>
  new ethers.JsonRpcProvider(RPC).send("hardhat_setBalance", [addr, "0x" + ethers.parseEther("100").toString(16)]);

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
