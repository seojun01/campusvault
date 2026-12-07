// 시연 발급의 핵심 로직. 상태를 저장하지 않는다 (Vercel 무료 함수).
// 시연을 위해 다음과 같이 진행: 실제 서비스는 학교 메일 인증 뒤에 발급하지만,
// 교수님 체험을 위해 지갑 주소만으로 증명서를 발급하고 가스비(Sepolia ETH)를 보내 준다.
import { ethers } from "ethers";

// 증명서 만료: 기본 2027-03-31 (체험용 임기 2027-02-28 이후), CRED_EXPIRES_AT(유닉스 초)로 바꿀 수 있다
const expiresAt = () => Number(process.env.CRED_EXPIRES_AT || Math.floor(new Date("2027-03-31T00:00:00+09:00").getTime() / 1000));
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
const DRIP = ethers.parseEther("0.01");
const DRIP_BELOW = ethers.parseEther("0.005");

/// 주소 하나 = 학생 한 명. 같은 주소로 다시 받으면 같은 studentKey라 두 번 납부할 수 없다.
export async function issueDemoCredential({ address, schoolKey, studentSecret, certAddress, chainId }) {
  const a = ethers.getAddress(address).toLowerCase();
  const school = new ethers.Wallet(schoolKey);
  const credential = {
    id: BigInt(ethers.solidityPackedKeccak256(["string", "string", "string"], [studentSecret, "demo-id", a])),
    issuer: school.address,
    holder: ethers.getAddress(a),
    studentKey: ethers.solidityPackedKeccak256(["string", "string", "string"], [studentSecret, "demo", a]),
    isStudent: true,
    expiresAt: BigInt(expiresAt()),
  };
  const domain = { name: "StudentCertificate", version: "1", chainId: BigInt(chainId), verifyingContract: certAddress };
  const signature = await school.signTypedData(domain, TYPES, credential);
  return { credential: { ...credential, id: credential.id.toString(), expiresAt: credential.expiresAt.toString() }, signature };
}

/// 가스비가 거의 없는 주소에만 0.01 ETH를 보낸다. 보낸 tx 해시, 안 보냈으면 null.
/// shortcut: 상태 없이 잔액으로만 제한한다. 새 주소를 계속 만들면 계속 받을 수 있어 파우셋 지갑 잔액(0.03 ETH)이 피해 상한이다.
export async function dripGas({ address, faucet }) {
  if ((await faucet.provider.getBalance(address)) >= DRIP_BELOW) return null;
  const tx = await faucet.sendTransaction({ to: address, value: DRIP });
  return tx.hash;
}

export function env(name) {
  const v = process.env[name];
  if (!v) throw new Error(`서버 설정 누락: ${name}`);
  return v;
}
