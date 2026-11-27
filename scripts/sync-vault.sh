#!/usr/bin/env bash
# 저장소 코드만 볼트로 한 방향 복사한다 (볼트 사본은 읽기용).
set -euo pipefail
src="$(cd "$(dirname "$0")/.." && pwd)/"
dst="$HOME/Obsidian/Note/1. Projects/CampusVault/code/"
mkdir -p "$dst"
rsync -a --delete \
  --exclude node_modules --exclude artifacts --exclude cache --exclude typechain-types \
  --exclude coverage --exclude .git --exclude frontend/dist \
  --include .env.example --exclude '.env*' --exclude .vercel --exclude .ops \
  --exclude .superpowers --exclude '*.md' \
  "$src" "$dst"
