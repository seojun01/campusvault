// 운영 지갑(부회장·재정국장·감사)과 학교 지갑의 주소·개인키를 보여 준다. MetaMask "계정 가져오기"용.
// 키가 화면에 찍히므로 Claude 대화창(!)이 아니라 별도 터미널 앱에서 실행한다:
//   node scripts/export-ops-keys.js            (.env 기준 = Sepolia 시연용)
//   node scripts/export-ops-keys.js 다른.env   (예: 로컬 테스트용 env 파일)
// 모두 시연 전용 키다. 실제 자산을 이 계정들에 넣지 않는다.
const path = require("path");
const { ethers } = require("ethers");

process.loadEnvFile(process.argv[2] ?? path.join(__dirname, "../.env"));
const m = process.env.OPS_MNEMONIC;
if (!m || !process.env.SCHOOL_KEY) throw new Error("env 파일에 OPS_MNEMONIC, SCHOOL_KEY가 필요합니다");

const ops = ["부회장", "재정국장", "감사"].map((role, i) => [role, ethers.HDNodeWallet.fromPhrase(m, undefined, `m/44'/60'/0'/0/${i}`)]);
const rows = [...ops, ["학교(발급자)", new ethers.Wallet(process.env.SCHOOL_KEY)]];

console.log("\nMetaMask → 계정 이름 ▾ → \"계정 또는 하드웨어 지갑 추가\" → \"계정 가져오기\" → 개인 키 붙여 넣기\n");
for (const [role, w] of rows) console.log(`${role}\n  주소   ${w.address}\n  개인키 ${w.privateKey}\n`);
console.log("가져온 뒤 MetaMask에서 계정 이름을 역할 이름으로 바꿔 두면 구분하기 쉽습니다. 이 창은 닫아 주세요.");
