#!/bin/sh
# 앱 CSS를 넣은 index.html을 만든다: sh build.sh <저장소>
cd "$(dirname "$0")"; D=$PWD; cp head.html index.html; cd "$1" && node scripts/agent-mockup-css.mjs "$D/index.html" styles/library.css styles/frame.css styles/dialogs.css styles/memo.css styles/note-suggestions.css
