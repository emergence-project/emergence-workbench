#!/bin/zsh
# 실사용 서버: 빌드한 화면과 API를 127.0.0.1:5174 하나로 내보낸다.
# 백그라운드 서비스(scripts/service.sh)가 이 파일을 실행한다. 손으로 켤 때는 `pnpm start`.
set -e
cd "$(dirname "$0")/.."
# PATH는 통째로 바꾸지 않는다: 손으로 켠 사람의 PATH(nvm · fnm · volta · asdf · mise로 깐 Node 22 포함)를 앞에 두고 Homebrew · TeX · 시스템 폴더를 뒤에 더한다.
# 서비스로 켤 때는 service.sh가 등록 때의 PATH와 Node 22 폴더(RW_NODE_BIN)를 plist에 적어 둔다 (12/12 공개 준비 4번)
source scripts/common.sh
base_path
use_node22 || say "Node 22를 찾지 못했습니다: PATH의 node($(node -v 2>/dev/null || echo 없음))로 켭니다. 맞지 않으면 Node 22를 깔고 다시 켜세요." \
  "Node 22 not found: starting with the node on PATH ($(node -v 2>/dev/null || echo none)). If it fails, install Node 22 and start again."
# TinyTeX(MacTeX 대신 ~/Library/TinyTeX에 까는 작은 TeX)도 찾는다 (11/20 맥 스튜디오: 깔려 있는데 시작 준비가 latexmk 없음으로 봄)
for d in "$HOME"/Library/TinyTeX/bin/*(N/); do PATH="$PATH:$d"; done
# 포트는 RW_PORT로 바꿀 수 있다(5174가 이미 쓰일 때: RW_PORT=5180 pnpm start). 서비스는 늘 5174
export RW_STATIC=1 RW_PORT="${RW_PORT:-5174}"
exec ./apps/server/node_modules/.bin/tsx apps/server/src/server.ts
