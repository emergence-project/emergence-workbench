#!/bin/zsh
# 앱 아이콘이 실행한다: 서버가 꺼져 있으면 서비스를 깨우고, 주소창 없는 전용 창으로 연다.
# 크롬에서 "앱으로 설치"를 했으면 그 앱을 연다(Dock에 크롬이 아니라 연구 작업대로 뜬다).
URL="http://127.0.0.1:5174/"
KEY_FILE="${RW_CONFIG_DIR:-$HOME/.config/research-workspace}/app-key"
if ! curl -s -o /dev/null --max-time 1 "$URL"; then
  launchctl kickstart "gui/$(id -u)/com.research-workspace.app" 2>/dev/null || true
  for i in {1..30}; do curl -s -o /dev/null --max-time 1 "$URL" && break; sleep 0.5; done
fi
# 열쇠를 쓰는 서버면 한 번만 쓰는 주소로 연다 (apps/server/src/appKey.ts): 이 브라우저가 쿠키를 받는다. 열쇠는 명령 인자에 적지 않는다(ps에 보인다)
if [ -r "$KEY_FILE" ]; then
  open_path=$(print -r -- "x-rw-key: $(<"$KEY_FILE")" | curl -s --max-time 3 -X POST -H @- "${URL}api/app-key/ticket" | sed -nE 's/^\{"open":"\/(__open\?t=[A-Za-z0-9_-]+)"\}$/\1/p')
  URL="$URL$open_path"
fi
# --browser: 기본 브라우저를 앱과 잇는다 (pnpm app:open)
[ "$1" = "--browser" ] && exec open "$URL"
# --chrome: 크롬을 앱과 잇는다. 크롬에서 「앱으로 설치」한 창은 주소를 받지 않고 크롬의 저장소를 쓴다
[ "$1" = "--chrome" ] && exec open -a "Google Chrome" "$URL"
for PWA in "$HOME/Applications/Chrome Apps.localized/Emergence Workbench.app" "$HOME/Applications/Chrome Apps/Emergence Workbench.app" "$HOME/Applications/Chrome Apps.localized/연구 작업대.app" "$HOME/Applications/Chrome Apps/연구 작업대.app"; do
  [ -d "$PWA" ] && exec open "$PWA"
done
if [ -d "/Applications/Google Chrome.app" ]; then
  open -na "Google Chrome" --args --app="$URL"
else
  open "$URL"
fi
