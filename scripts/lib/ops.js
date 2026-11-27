// 운영 지갑: OPS_MNEMONIC에서 순서대로 부회장, 재정국장, 감사, 투표자 3명
const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");

const ROLES = ["vicePresident", "treasurer", "auditor", "voter1", "voter2", "voter3"];

function opsWallets(provider) {
  const m = process.env.OPS_MNEMONIC;
  if (!m) throw new Error(".env에 OPS_MNEMONIC 필요");
  return Object.fromEntries(
    ROLES.map((r, i) => [r, ethers.HDNodeWallet.fromPhrase(m, undefined, `m/44'/60'/0'/0/${i}`).connect(provider)]),
  );
}

const configPath = (chainId) => path.join(__dirname, `../../frontend/src/contracts.${chainId}.json`);

async function loadContracts(chainId, runner) {
  const cfg = JSON.parse(fs.readFileSync(configPath(chainId)));
  return Object.fromEntries(Object.entries(cfg.addresses).map(([n, a]) => [n, new ethers.Contract(a, cfg.abis[n], runner)]));
}

module.exports = { opsWallets, configPath, loadContracts };
