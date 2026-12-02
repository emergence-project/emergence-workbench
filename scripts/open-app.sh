#!/bin/zsh
# 앱 아이콘이 실행한다 (pnpm open도): 서버가 꺼져 있으면 서비스를 깨우고, 주소창 없는 전용 창으로 연다.
# 크롬에서 "앱으로 설치"를 했으면 열쇠 파일이 없는 옛 서버일 때만 그 앱을 연다(크롬 앱은 주소를 받지 못한다).
# 앱 서버는 열쇠를 가진 브라우저만 받는다 (apps/server/src/appKey.ts, 12/2): 설정 폴더에 한 번 쓰는 표 파일을 만들고 그 표가 든 주소로 연다.
# 서버가 표를 지우며 브라우저에 열쇠 쿠키를 주고(오래 둠), 그 뒤로는 http://127.0.0.1:5174 그대로 열린다. 열쇠 자체는 명령줄에 싣지 않는다(다른 사용자도 ps로 본다)
URL="http://127.0.0.1:5174/"
CONFIG="${RW_CONFIG_DIR:-$HOME/.config/research-workspace}"
if ! curl -s -o /dev/null --max-time 1 "$URL"; then
  launchctl kickstart "gui/$(id -u)/com.research-workspace.app" 2>/dev/null || true
  for i in {1..30}; do curl -s -o /dev/null --max-time 1 "$URL" && break; sleep 0.5; done
fi
OPEN="$URL"
if [ -f "$CONFIG/app-key" ]; then
  T="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
  if [ ${#T} = 32 ] && (umask 077; mkdir -p "$CONFIG/open-once" && : > "$CONFIG/open-once/$T"); then OPEN="${URL}__open?t=$T"; fi
fi
for PWA in "$HOME/Applications/Chrome Apps.localized/Emergence Workbench.app" "$HOME/Applications/Chrome Apps/Emergence Workbench.app" "$HOME/Applications/Chrome Apps.localized/연구 작업대.app" "$HOME/Applications/Chrome Apps/연구 작업대.app"; do
  # 표가 든 주소는 크롬 전용 창으로 연다(쿠키를 받은 뒤로는 크롬 앱도 열린다). 표가 없을 때(열쇠 없는 옛 서버)만 크롬 앱을 연다
  [ -d "$PWA" ] && [ "$OPEN" = "$URL" ] && exec open "$PWA"
done
if [ -d "/Applications/Google Chrome.app" ]; then
  open -na "Google Chrome" --args --app="$OPEN"
else
  open "$OPEN"
fi
