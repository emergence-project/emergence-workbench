#!/bin/zsh
# 연구 작업대 백그라운드 서비스 관리 (macOS LaunchAgent).
# 로그인하면 자동으로 켜지고, 꺼지면 다시 켜진다. Claude 세션이나 터미널 창과 무관하다.
#   install    화면을 빌드하고 서비스를 등록·시작
#   restart    화면을 다시 빌드하고 서비스를 재시작 (코드를 고친 뒤 실사용 앱에 반영)
#   status     켜져 있는지, 어느 폴더에서 도는지
#   where      등록된 서비스가 도는 앱 폴더 (등록 전이면 빈 줄)
#   logs       최근 로그
#   uninstall  서비스를 멈추고 등록을 지운다 (연구 파일·설정은 그대로)
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="com.research-workspace.app"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/research-workspace.log"
DOMAIN="gui/$(id -u)"
URL="http://127.0.0.1:5174/"
export PATH="/opt/homebrew/opt/node@22/bin:/usr/local/opt/node@22/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

# 등록된 서비스(plist)가 실행하는 앱 폴더. 앱 폴더를 작업 폴더와 따로 둔 맥에서는 이 폴더가 아닐 수 있다 (12/1, docs/mac-setup.ko.md 「앱 폴더와 작업 폴더」)
registered() { [ -f "$PLIST" ] && sed -n 's|.*<string>\(.*\)/scripts/serve\.sh</string>.*|\1|p' "$PLIST" | head -1; return 0; }
# 등록된 폴더가 이 폴더가 아닌가 (링크를 푼 경로로 견준다). 등록 전이거나 등록된 폴더가 없어졌으면 아니라고 본다: 예전처럼 진행한다
elsewhere() { local at="$(registered)"; [ -n "$at" ] && [ -d "$at" ] && [ "$(cd "$at" && pwd -P)" != "$(cd "$REPO" && pwd -P)" ]; }

build() { (cd "$REPO" && pnpm --filter @rw/web build >/dev/null) && echo "화면 빌드 완료"; }

wait_up() {
  # 업데이트 바로 뒤에는 바뀐 서버 코드를 처음 읽느라 30초를 넘길 때가 있다 (10/20 점검): 90초까지 기다린다
  for i in {1..180}; do curl -s -o /dev/null --max-time 1 "$URL" && { echo "켜짐: $URL"; return 0; }; sleep 0.5; done
  echo "90초 안에 켜지지 않았습니다. 로그: $LOG"; return 1
}

case "${1:-status}" in
  install)
    elsewhere && echo "서비스를 옮깁니다: $(registered) → $REPO"
    build
    mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
    cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/zsh</string><string>$REPO/scripts/serve.sh</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    launchctl bootstrap "$DOMAIN" "$PLIST"
    wait_up ;;
  restart)
    # 서비스가 다른 폴더(따로 둔 앱 폴더)에서 돌면 이 폴더를 빌드해도 실사용 앱은 바뀌지 않는다: 헛되이 빌드하지 않고 알린다
    if elsewhere; then
      AT="$(registered)"
      echo "서비스는 다른 폴더에서 돕니다: $AT"
      echo "이 폴더($REPO)의 코드는 실사용 앱에 반영되지 않습니다. main에 합치면 앱이 스스로 받습니다."
      echo "지금 다시 시작하려면: zsh \"$AT/scripts/service.sh\" restart"
      exit 1
    fi
    build
    launchctl kickstart -k "$DOMAIN/$LABEL"
    wait_up ;;
  where)
    registered ;;
  status)
    AT="$(registered)"
    [ -n "$AT" ] && echo "앱 폴더: $AT$(elsewhere && echo " (이 폴더가 아님: $REPO)")"
    if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then echo "서비스 등록됨"; else echo "서비스 등록 안 됨 (install 필요)"; fi
    curl -s -o /dev/null --max-time 1 "$URL" && echo "응답함: $URL" || echo "응답 없음" ;;
  logs)
    tail -n 60 "$LOG" ;;
  uninstall)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "서비스를 지웠습니다. 연구 파일과 ~/.config/research-workspace 설정은 그대로입니다." ;;
  *)
    echo "사용법: service.sh install|restart|status|where|logs|uninstall"; exit 1 ;;
esac
