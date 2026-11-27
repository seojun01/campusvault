// 학교가 학생 증명서(EIP-712)를 서명해 JSON으로 발급한다. 학생은 이 파일을 보관했다가 제출한다.
// 환경변수: SCHOOL_PRIVATE_KEY, STUDENT_SECRET(studentKey용 학교 비밀값), CERT_ADDRESS, CHAIN_ID(기본 31337)
// 실행: node scripts/issue-credential.js --holder 0x.. --studentNo 20230000 --id 1 [--days 365]
const { ethers } = require("ethers");
const { signCredential, studentKeyOf } = require("./lib/credential");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i > 0 && process.argv[i + 1]) return process.argv[i + 1];
  if (fallback === undefined) throw new Error(`--${name} 필요`);
  return fallback;
}
function env(name, fallback) {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`환경변수 ${name} 필요`);
  return v;
}

async function main() {
  const school = new ethers.Wallet(env("SCHOOL_PRIVATE_KEY"));
  const holder = ethers.getAddress(arg("holder"));
  const days = Number(arg("days", "365"));
  const { cred, sig } = await signCredential(school, env("CERT_ADDRESS"), BigInt(env("CHAIN_ID", "31337")), {
    id: BigInt(arg("id")),
    holder,
    studentKey: studentKeyOf(env("STUDENT_SECRET"), arg("studentNo")),
    expiresAt: BigInt(Math.floor(Date.now() / 1000) + days * 86400),
  });
  const out = { ...cred, id: cred.id.toString(), expiresAt: cred.expiresAt.toString() };
  console.log(JSON.stringify({ credential: out, signature: sig }, null, 2));
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
