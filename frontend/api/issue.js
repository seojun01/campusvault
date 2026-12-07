// POST {address} → 시연용 학생 증명서 JSON + 가스비 tx 해시 (시연을 위해 메일 인증 대신 주소만으로 발급)
import { ethers } from "ethers";
import { dripGas, env, issueDemoCredential } from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST만 받습니다" });
  const address = req.body?.address ?? "";
  if (!ethers.isAddress(address)) return res.status(400).json({ error: "지갑 주소가 올바르지 않습니다" });
  try {
    const out = await issueDemoCredential({
      address, schoolKey: env("SCHOOL_KEY"), studentSecret: env("STUDENT_SECRET"),
      certAddress: env("CERT_ADDRESS"), chainId: env("CHAIN_ID"),
    });
    let gasTx = null, gasError = false;
    if (process.env.FAUCET_KEY && process.env.SEPOLIA_RPC_URL) {
      const faucet = new ethers.Wallet(process.env.FAUCET_KEY, new ethers.JsonRpcProvider(process.env.SEPOLIA_RPC_URL));
      // 가스비 전송이 실패해도 증명서는 준다 (파우셋이 비었을 때 등)
      gasTx = await dripGas({ address, faucet }).catch((e) => { console.error(e); gasError = true; return null; });
    }
    res.json({ ...out, gasTx, gasError });
  } catch (e) {
    console.error(e); // 상세 원인은 Vercel 로그에만 남기고 응답에는 넣지 않는다
    res.status(500).json({ error: "발급 서버 오류. 잠시 후 다시 시도해 주세요" });
  }
}
