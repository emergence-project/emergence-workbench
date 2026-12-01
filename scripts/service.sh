#!/bin/zsh
# 연구 작업대 백그라운드 서비스 관리 (macOS LaunchAgent).
# 로그인하면 자동으로 켜지고, 꺼지면 다시 켜진다. Claude 세션이나 터미널 창과 무관하다.
#   install    화면을 빌드하고 서비스를 등록·시작
#   start      등록해 둔 서비스를 켠다 (install이 등록 중 실패해 꺼진 채일 때)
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

# launchd에 서비스가 올라 있는가
loaded() { launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; }

# bootout은 옛 프로세스가 다 내려가기 전에 돌아온다. 그 사이 bootstrap하면 "Bootstrap failed: 5: Input/output error"로 실패한다 (12/1, 앱 폴더를 옮기다 겪음):
# 서비스가 launchd에서 빠질 때까지 10초까지 기다린다
unload() {
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  for i in {1..20}; do loaded || return 0; sleep 0.5; done
  echo "옛 서비스가 10초 안에 내려가지 않았습니다."
  return 0
}

# plist를 launchd에 올린다. 실패하면 쉬었다 다시 한다 (모두 5번, 쉼 1 · 2 · 3 · 4초). 끝까지 안 되면 사람이 그대로 칠 명령을 알리고 실패로 끝낸다
load() {
  local n out=""
  for n in 1 2 3 4 5; do
    out="$(launchctl bootstrap "$DOMAIN" "$PLIST" 2>&1)" && return 0
    [ $n = 5 ] && break
    echo "서비스 등록이 안 됐습니다 ($n/5): ${out:-까닭 없음}. ${n}초 뒤 다시 합니다."
    sleep $n
  done
  echo "서비스를 등록하지 못했습니다: ${out:-까닭 없음}"
  echo "지금 앱이 꺼져 있습니다. 몇 초 뒤 아래 명령을 그대로 쳐서 다시 등록하세요:"
  echo "  launchctl bootstrap $DOMAIN \"$PLIST\""
  echo "  (또는 zsh \"$REPO/scripts/service.sh\" start)"
  echo "로그: $LOG"
  return 1
}

wait_up() {
  # 업데이트 바로 뒤에는 바뀐 서버 코드를 처음 읽느라 30초를 넘길 때가 있다 (10/20 점검): 90초까지 기다린다
  for i in {1..180}; do curl -s -o /dev/null --max-time 1 "$URL" && { echo "켜짐: $URL"; return 0; }; sleep 0.5; done
  echo "90초 안에 켜지지 않았습니다. 로그: $LOG"; return 1
}

# 시험(scripts/remote/service.test.mjs)은 이 파일을 source해 위 함수만 가짜 launchctl로 돌린다: 그때는 아래 명령을 하지 않는다
[[ "$ZSH_EVAL_CONTEXT" == *file* ]] && return 0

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
    unload
    load
    wait_up ;;
  start)
    [ -f "$PLIST" ] || { echo "등록된 서비스가 없습니다 (install 필요)"; exit 1; }
    if loaded; then launchctl kickstart "$DOMAIN/$LABEL"; else load; fi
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
    # 지운 바로 뒤에 다시 install해도 걸리지 않게 내려갈 때까지 기다린다
    unload
    rm -f "$PLIST"
    echo "서비스를 지웠습니다. 연구 파일과 ~/.config/research-workspace 설정은 그대로입니다." ;;
  *)
    echo "사용법: service.sh install|start|restart|status|where|logs|uninstall"; exit 1 ;;
esac
