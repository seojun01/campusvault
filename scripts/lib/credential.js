const { ethers } = require("ethers");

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

// 학번은 학교만 아는 비밀값과 함께 해시해 체인에 학번이 드러나지 않게 한다.
const studentKeyOf = (secret, studentNo) =>
  ethers.solidityPackedKeccak256(["string", "string"], [secret, String(studentNo)]);

async function signCredential(issuerSigner, certAddress, chainId, { id, holder, studentKey, expiresAt, isStudent = true }) {
  const domain = { name: "StudentCertificate", version: "1", chainId, verifyingContract: certAddress };
  const cred = { id, issuer: await issuerSigner.getAddress(), holder, studentKey, isStudent, expiresAt };
  return { cred, sig: await issuerSigner.signTypedData(domain, TYPES, cred) };
}

module.exports = { TYPES, studentKeyOf, signCredential };
