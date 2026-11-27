require("@nomicfoundation/hardhat-toolbox");
const fs = require("fs");

// 비밀값은 .env에만 둔다 (git·볼트 사본 제외). Node 22 내장 기능으로 읽는다.
if (fs.existsSync(`${__dirname}/.env`)) process.loadEnvFile(`${__dirname}/.env`);

module.exports = {
  solidity: { version: "0.8.24", settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun" } },
  networks: {
    ...(process.env.SEPOLIA_RPC_URL && process.env.DEPLOYER_KEY
      ? { sepolia: { url: process.env.SEPOLIA_RPC_URL, accounts: [process.env.DEPLOYER_KEY], chainId: 11155111 } }
      : {}),
  },
};
