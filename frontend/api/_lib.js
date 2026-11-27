// 메일 인증 증명서 발급의 핵심 로직. 상태를 저장하지 않는다 (Vercel 무료 함수).
import crypto from "node:crypto";
import { ethers } from "ethers";

const BUCKET_SEC = 600; // 코드 유효 단위 10분 (현재·직전 구간 허용 → 최대 20분)
// 증명서 만료: 기본 2027-01-31, CRED_EXPIRES_AT(유닉스 초)로 바꿀 수 있다
const expiresAt = () => Number(process.env.CRED_EXPIRES_AT || Math.floor(new Date("2027-01-31T00:00:00+09:00").getTime() / 1000));
const TYPES = {
  Credential: [
    { name: "id", type: "uint256" },
    { name: "issuer", type: "address" },
    { name: "holder", type: "address" },
    { name: "studentKey", type: "bytes32" },
    { name: "isStudent", type: "bool" },
    { name: "expiresAt", type: "uint64" },
  ],
};

export const normEmail = (e) => String(e ?? "").trim().toLowerCase();

export function allowedEmail(email, domain = process.env.ALLOWED_DOMAIN || "hallym.ac.kr") {
  const e = normEmail(email);
  // 학번 메일(8자리 숫자@학교 도메인)만: 이름 메일·별칭으로 한 사람이 studentKey를 여러 개 받지 못하게
  // 교수·조교처럼 학번 메일이 아닌 사람은 운영자가 EXTRA_ALLOWED_EMAILS(쉼표 구분)에 직접 넣는다
  const extra = (process.env.EXTRA_ALLOWED_EMAILS ?? "").split(",").map(normEmail).filter(Boolean);
  if (extra.includes(e)) return true;
  const [local, host] = e.split("@");
  return /^[0-9]{8}$/.test(local ?? "") && host === domain.toLowerCase();
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/// 10자 base32(50비트) 코드. 시도 횟수 제한이 없으므로 6자리 숫자처럼 대입으로 맞힐 수 없게 길게 한다.
export function codeFor(email, address, bucket, secret) {
  const mac = crypto.createHmac("sha256", secret).update(`${normEmail(email)}|${address.toLowerCase()}|${bucket}`).digest();
  let bits = 0n;
  for (const byte of mac.subarray(0, 7)) bits = (bits << 8n) | BigInt(byte);
  let out = "";
  for (let i = 0; i < 10; i++) out += B32[Number((bits >> BigInt(5 * i)) & 31n)];
  return out;
}

export function verifyCode(email, address, code, secret, nowMs = Date.now()) {
  const b = Math.floor(nowMs / 1000 / BUCKET_SEC);
  const c = String(code ?? "").trim().toUpperCase();
  if (!/^[A-Z2-7]{10}$/.test(c)) return false; // 길이가 다르면 timingSafeEqual이 예외를 던진다
  const given = Buffer.from(c);
  return [b, b - 1].some((x) => crypto.timingSafeEqual(Buffer.from(codeFor(email, address, x, secret)), given));
}

export const currentBucket = (nowMs = Date.now()) => Math.floor(nowMs / 1000 / BUCKET_SEC);

/// studentKey는 인증된 메일에서 만든다: 같은 메일이면 지갑을 바꿔도 같은 키 → 1인 1표.
export async function issueCredential({ email, address, schoolKey, studentSecret, certAddress, chainId }) {
  const e = normEmail(email);
  const school = new ethers.Wallet(schoolKey);
  const credential = {
    // 번호는 체인에 올라가므로 비밀값을 섞어 메일을 추측하지 못하게 한다
    id: BigInt(ethers.solidityPackedKeccak256(["string", "string", "address"], [studentSecret, e, address])),
    issuer: school.address,
    holder: ethers.getAddress(address),
    studentKey: ethers.solidityPackedKeccak256(["string", "string"], [studentSecret, e]),
    isStudent: true,
    expiresAt: BigInt(expiresAt()),
  };
  const domain = { name: "StudentCertificate", version: "1", chainId: BigInt(chainId), verifyingContract: certAddress };
  const signature = await school.signTypedData(domain, TYPES, credential);
  return { credential: { ...credential, id: credential.id.toString(), expiresAt: credential.expiresAt.toString() }, signature };
}

export function env(name) {
  const v = process.env[name];
  if (!v) throw new Error(`서버 설정 누락: ${name}`);
  return v;
}

/// 공통 입력 검사. 실패하면 [상태코드, 메시지]
export function badInput(body) {
  if (!allowedEmail(body?.email)) return [400, `학번 메일(예: 20231234@${process.env.ALLOWED_DOMAIN || "hallym.ac.kr"})만 쓸 수 있습니다`];
  if (!ethers.isAddress(body?.address ?? "")) return [400, "지갑 주소가 올바르지 않습니다"];
  return null;
}
