require("@nomicfoundation/hardhat-toolbox");
const fs = require("fs");

// 비밀값은 .env에만 둔다 (git·볼트 사본 제외). Node 22 내장 기능으로 읽는다.
if (fs.existsSync(`${__dirname}/.env`)) process.loadEnvFile(`${__dirname}/.env`);

module.exports = {
  // 배포 코드 = 제출 코드 증명: Sourcify에 소스를 올리면 Etherscan에도 검증된 소스로 보인다 (API 키 불필요)
  sourcify: { enabled: true },
  etherscan: { enabled: false },
  solidity: { version: "0.8.24", settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun" } },
  networks: {
    // 시연용 로컬 노드(npm run demo:node)만 3초마다 블록을 만든다: MetaMask가 새 블록을 봐야 잔액·nonce·가스 추정 캐시를 갱신한다
    // 테스트는 시간 제어가 필요해 그대로(automine만) 둔다
    ...(process.env.DEMO_NODE ? { hardhat: { mining: { auto: true, interval: 3000 } } } : {}),
    ...(process.env.SEPOLIA_RPC_URL && process.env.DEPLOYER_KEY
      ? { sepolia: { url: process.env.SEPOLIA_RPC_URL, accounts: [process.env.DEPLOYER_KEY], chainId: 11155111 } }
      : {}),
  },
};
