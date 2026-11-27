// 운영 지갑: OPS_MNEMONIC에서 순서대로 부회장, 재정국장, 감사, 투표자 3명
const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");

const ROLES = ["vicePresident", "treasurer", "auditor", "voter1", "voter2", "voter3"];
const SEED_BASE = ROLES.length; // 그 뒤 인덱스는 시드 납부자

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

/// 시드 납부자: 16일 아침 지출 제안에 필요한 금고 잔액과 구간 기준(모금 총액)을 만든다
function seedPayers(provider, n) {
  const m = process.env.OPS_MNEMONIC;
  return [...Array(n).keys()].map((i) =>
    ethers.HDNodeWallet.fromPhrase(m, undefined, `m/44'/60'/0'/0/${SEED_BASE + i}`).connect(provider));
}

module.exports = { opsWallets, seedPayers, configPath, loadContracts };
