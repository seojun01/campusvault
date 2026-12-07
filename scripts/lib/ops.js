// 운영 지갑: OPS_MNEMONIC에서 순서대로 부회장, 재정국장, 감사, 투표자 3명
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isLocalNet = () => network.name === "localhost" || network.name === "hardhat";

/// 체인 시각이 t가 될 때까지 기다린다. 로컬은 시간을 건너뛰고, Sepolia는 실제로 기다린다 (RPC 오류는 재시도)
async function untilTime(t) {
  if (isLocalNet()) {
    const now = (await ethers.provider.getBlock("latest")).timestamp;
    if (now < t) await network.provider.send("evm_increaseTime", [t - now]);
    return network.provider.send("evm_mine");
  }
  for (;;) {
    try {
      const now = (await ethers.provider.getBlock("latest")).timestamp;
      if (now >= t) return;
      process.stdout.write(`\r  다음 단계까지 ${t - now}초…   `);
      await sleep(Math.min(15, t - now) * 1000);
    } catch (e) {
      console.log(`\n  RPC 오류, 15초 뒤 다시 시도: ${e.shortMessage ?? e.message}`);
      await sleep(15000);
    }
  }
}

/// 검증용 배포 지갑: 체험용(m/44'/60'/0'/0/i)과 겹치지 않는 경로.
/// 0 회장, 1 부회장, 2 재정국장, 3 감사, 4–6 선거 투표자, 7–19 학생 13명, 20 미납 외부인, 21 같은 학생의 두 번째 지갑
function verifyWallets(provider) {
  const m = process.env.OPS_MNEMONIC;
  if (!m) throw new Error(".env에 OPS_MNEMONIC 필요");
  const w = (i) => ethers.HDNodeWallet.fromPhrase(m, undefined, `m/44'/60'/1'/0/${i}`).connect(provider);
  return {
    president: w(0), vicePresident: w(1), treasurer: w(2), auditor: w(3),
    voters: [4, 5, 6].map(w), students: [...Array(13).keys()].map((i) => w(7 + i)), outsider: w(20), duplicate: w(21),
  };
}

/// 시연 발급 가스비 지갑 (Vercel FAUCET_KEY). 시연을 위해 다음과 같이 진행: 체험하는 분 지갑에 가스비를 보내 준다
const faucetWallet = (provider) =>
  ethers.HDNodeWallet.fromPhrase(process.env.OPS_MNEMONIC, undefined, "m/44'/60'/2'/0/0").connect(provider);

module.exports = { opsWallets, seedPayers, configPath, loadContracts, untilTime, verifyWallets, faucetWallet, isLocalNet };

