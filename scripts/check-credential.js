// 발급된 증명서 JSON이 체인의 StudentCertificate에서 유효한지 확인한다.
// 실행: CERT_ADDRESS=0x.. CRED_FILE=cred.json npx hardhat run scripts/check-credential.js --network localhost
const fs = require("fs");
const { ethers } = require("hardhat");

async function main() {
  const { credential, signature } = JSON.parse(fs.readFileSync(process.env.CRED_FILE, "utf8"));
  const cert = await ethers.getContractAt("StudentCertificate", process.env.CERT_ADDRESS);
  const [valid, studentKey] = await cert.verify(credential, signature, credential.holder);
  console.log(JSON.stringify({ valid, studentKey }));
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
