import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";

// 배포 전에 주소 파일이 없으면 흰 화면 대신 빌드에서 멈춘다
const chainId = process.env.VITE_CHAIN_ID ?? "31337";
if (!fs.existsSync(new URL(`./src/contracts.${chainId}.json`, import.meta.url))) {
  throw new Error(`src/contracts.${chainId}.json 없음: 먼저 setup-council.js로 배포하세요`);
}

export default defineConfig({ plugins: [react()] });
