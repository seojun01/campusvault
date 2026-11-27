// POST {email, address, code} → 코드가 맞으면 학교 키로 서명한 증명서 JSON
import { badInput, env, issueCredential, verifyCode } from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST만 받습니다" });
  const bad = badInput(req.body);
  if (bad) return res.status(bad[0]).json({ error: bad[1] });
  const { email, address, code } = req.body;
  try {
    if (!verifyCode(email, address, code, env("CODE_SECRET"))) return res.status(401).json({ error: "인증 코드가 틀렸거나 만료됐습니다" });
    res.json(await issueCredential({
      email, address, schoolKey: env("SCHOOL_KEY"), studentSecret: env("STUDENT_SECRET"),
      certAddress: env("CERT_ADDRESS"), chainId: env("CHAIN_ID"),
    }));
  } catch (e) {
    console.error(e); // 상세 원인은 Vercel 로그에만 남기고 응답에는 넣지 않는다
    res.status(500).json({ error: "발급 서버 오류. 운영자에게 알려 주세요" });
  }
}
