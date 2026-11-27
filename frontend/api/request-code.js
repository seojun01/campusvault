// POST {email, address} → 학교 메일로 6자리 인증 코드 발송
import nodemailer from "nodemailer";
import { badInput, codeFor, currentBucket, env, normEmail } from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST만 받습니다" });
  const bad = badInput(req.body);
  if (bad) return res.status(bad[0]).json({ error: bad[1] });
  try {
    const { email, address } = req.body;
    const code = codeFor(email, address, currentBucket(), env("CODE_SECRET"));
    const mail = nodemailer.createTransport({ service: "gmail", auth: { user: env("GMAIL_USER"), pass: env("GMAIL_APP_PASSWORD") } });
    await mail.sendMail({
      from: `CampusVault 시연 <${env("GMAIL_USER")}>`,
      to: normEmail(email),
      subject: "[CampusVault] 학생 증명서 인증 코드",
      text: `CampusVault 학생 증명서 인증 코드 (복사해서 붙여 넣으세요): ${code}\n\n지갑 ${address}\n코드는 약 10~20분 동안 유효합니다.\n이 시연은 Sepolia 테스트넷과 모의 원화만 쓰며 실제 돈과 무관합니다.`,
    });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "메일 발송 실패. 잠시 후 다시 시도하거나 운영자에게 알려 주세요" });
  }
}
