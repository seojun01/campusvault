// POST {email, address, code} → 코드가 맞으면 학교 키로 서명한 증명서 JSON
import { badInput, env, issueCredential, verifyCode } from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST만 받습니다" });
  const bad = badInput(req.body);
  if (bad) return res.status(bad[0]).json({ error: bad[1] });
  const { email, address, code } = req.body;
  if (!verifyCode(email, address, code, env("CODE_SECRET"))) return res.status(401).json({ error: "인증 코드가 틀렸거나 만료됐습니다" });
  try {
    res.json(await issueCredential({
      email, address, schoolKey: env("SCHOOL_KEY"), studentSecret: env("STUDENT_SECRET"),
      certAddress: env("CERT_ADDRESS"), chainId: env("CHAIN_ID"),
    }));
  } catch (e) {
    res.status(500).json({ error: `발급 실패: ${e.message}` });
  }
}
