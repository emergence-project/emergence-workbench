#!/bin/zsh
# 연구 작업대 백그라운드 서비스 관리 (macOS LaunchAgent).
# 로그인하면 자동으로 켜지고, 꺼지면 다시 켜진다. Claude 세션이나 터미널 창과 무관하다.
#   install    화면을 빌드하고 서비스를 등록·시작
#   start      등록해 둔 서비스를 켠다 (install이 등록 중 실패해 꺼진 채일 때)
#   restart    화면을 다시 빌드하고 서비스를 재시작 (코드를 고친 뒤 실사용 앱에 반영)
#   status     켜져 있는지, 어느 폴더에서 도는지
#   box        앱 고치기 대화의 OS 격리: box on | off | status (명세 58, apps/server/src/appBox.ts)
#   keeper     앱이 다시 켜져도 에이전트 대화를 살려 두기(에이전트 백그라운드 실행기): keeper on | off | status (명세 162, apps/server/src/agentKeeper.ts)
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
# 등록 때의 PATH와 Node 22 폴더를 plist에 적는다: launchd는 로그인 셸의 PATH를 모르므로 nvm 등으로 깐 Node 22를 서비스도 쓰게 한다 (12/12)
source "${${(%):-%x}:A:h}/common.sh"  # 이 파일 옆의 common.sh (source로 불려도 찾는다)
base_path
use_node22 || true

# 등록된 서비스(plist)가 실행하는 앱 폴더. 앱 폴더를 작업 폴더와 따로 둔 맥에서는 이 폴더가 아닐 수 있다 (12/1, docs/guides/mac-setup.ko.md 「앱 폴더와 작업 폴더」)
registered() { [ -f "$PLIST" ] && sed -n 's|.*<string>\(.*\)/scripts/serve\.sh</string>.*|\1|p' "$PLIST" | head -1; return 0; }
# 등록된 폴더가 이 폴더가 아닌가 (링크를 푼 경로로 견준다). 등록 전이거나 등록된 폴더가 없어졌으면 아니라고 본다: 예전처럼 진행한다
elsewhere() { local at="$(registered)"; [ -n "$at" ] && [ -d "$at" ] && [ "$(cd "$at" && pwd -P)" != "$(cd "$REPO" && pwd -P)" ]; }

# plist에 넣을 값의 &, <, > 를 바꾼다
xml() { local v="${1//&/&amp;}"; v="${v//</&lt;}"; print -rn -- "${v//>/&gt;}"; }

build() { (cd "$REPO" && pnpm --filter @rw/web build >/dev/null) && say "화면 빌드 완료" "Screen built"; }

# launchd에 서비스가 올라 있는가
loaded() { launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; }

# bootout은 옛 프로세스가 다 내려가기 전에 돌아온다. 그 사이 bootstrap하면 "Bootstrap failed: 5: Input/output error"로 실패한다 (12/1, 앱 폴더를 옮기다 겪음):
# 서비스가 launchd에서 빠질 때까지 10초까지 기다린다
unload() {
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  for i in {1..20}; do loaded || return 0; sleep 0.5; done
  say "옛 서비스가 10초 안에 내려가지 않았습니다." "The old service did not stop within 10 seconds."
  return 0
}

# plist를 launchd에 올린다. 실패하면 쉬었다 다시 한다 (모두 5번, 쉼 1 · 2 · 3 · 4초). 끝까지 안 되면 사람이 그대로 칠 명령을 알리고 실패로 끝낸다
load() {
  local n out=""
  for n in 1 2 3 4 5; do
    out="$(launchctl bootstrap "$DOMAIN" "$PLIST" 2>&1)" && return 0
    [ $n = 5 ] && break
    say "서비스 등록이 안 됐습니다 ($n/5): ${out:-까닭 없음}. ${n}초 뒤 다시 합니다." "Could not register the service ($n/5): ${out:-no reason given}. Trying again in ${n}s."
    sleep $n
  done
  say "서비스를 등록하지 못했습니다: ${out:-까닭 없음}" "Could not register the service: ${out:-no reason given}"
  say "지금 앱이 꺼져 있습니다. 몇 초 뒤 아래 명령을 그대로 쳐서 다시 등록하세요:" "The app is off now. In a few seconds, type this command to register it again:"
  echo "  launchctl bootstrap $DOMAIN \"$PLIST\""
  say "  (또는 zsh \"$REPO/scripts/service.sh\" start)" "  (or zsh \"$REPO/scripts/service.sh\" start)"
  say "로그: $LOG" "Log: $LOG"
  return 1
}

wait_up() {
  # 업데이트 바로 뒤에는 바뀐 서버 코드를 처음 읽느라 30초를 넘길 때가 있다 (10/20 점검): 90초까지 기다린다
  for i in {1..180}; do curl -s -o /dev/null --max-time 1 "$URL" && { say "켜짐: $URL" "Running: $URL"; return 0; }; sleep 0.5; done
  say "90초 안에 켜지지 않았습니다. 로그: $LOG" "Did not start within 90 seconds. Log: $LOG"; return 1
}

# 격리 스위치(box)의 파일. 앱이 켜질 때 읽는다
BOX="${RW_CONFIG_DIR:-$HOME/.config/research-workspace}/app-box"
# 서비스는 늘 기본 설정 폴더를 쓴다(plist에 RW_CONFIG_DIR이 없다). 다른 폴더의 스위치를 바꾸고 서비스를 다시 켜는 일이 없게 멈춘다
box_here() {
  local dir="$HOME/.config/research-workspace"
  [ "${BOX:h:A}" = "${dir:A}" ] && return 0
  say "설정 폴더가 등록된 서비스의 것과 다릅니다. RW_CONFIG_DIR 없이 다시 하세요" "The settings folder is not the one the registered service uses. Try again without RW_CONFIG_DIR"
  return 1
}
# 앱이 다시 켜져도 에이전트를 살려 두는 백그라운드 실행기의 스위치와 폴더 (명세 162, apps/server/src/agentKeeper.ts). 앱은 대화를 열 때마다 스위치를 읽는다.
# off = 끔을 골랐다, 그 밖의 글과 빈 파일 = 켬을 골랐다, 파일이 없음 = 고른 적 없음(처음 값 KEEPER_FIRST, agentKeeper.ts KEEPER_DEFAULT와 같게)
KEEPER="${BOX:h}/agent-keeper"
KEEPER_FIRST=off
# 고른 것을 적는다. 끌 때도 파일을 지우지 않는다: 처음 값이 켬으로 바뀌어도 고른 끔이 남게
keeper_pick() {
  (umask 077; print -r -- "$1" > "$KEEPER") 2>/dev/null && return 0
  say "스위치를 적지 못했습니다: $KEEPER" "Could not write the switch: $KEEPER"
  return 1
}
keeper_now() {
  local v
  [ -e "$KEEPER" ] || { print -r -- "$KEEPER_FIRST"; return 0; }
  v="$(cat "$KEEPER" 2>/dev/null)" || v=off
  [ "${v//[[:space:]]/}" = off ] && print off || print on
}
# 백그라운드 실행기를 모두 끈다: 백그라운드 실행기가 제 에이전트와 그 아래의 프로세스를 끄고 끝난다. 번호가 다른 프로그램에 다시 쓰였으면 건드리지 않는다
end_keepers() {
  local f p
  for f in "${BOX:h}"/keepers/*/keeper.json(N); do
    p="$(sed -n 's/.*"keeper":\([0-9][0-9]*\).*/\1/p' "$f")"
    [ -n "$p" ] && [[ "$(ps -o args= -p "$p" 2>/dev/null)" == *keeper.mjs* ]] && kill "$p" 2>/dev/null
  done
  return 0
}
# 스위치를 켠 뒤 앱을 다시 켠다. 앱이 열쇠를 요구하며(401) 켜져야 된 것이다. 안 되면 스위치를 지우고 격리 없이 켠다 (명세 134)
box_restart() {
  local i
  if ! launchctl kickstart -k "$DOMAIN/$LABEL"; then
    rm -f "$BOX"
    say "앱을 다시 시작하지 못해 격리를 켜지 않았습니다" "Could not restart the app, so isolation stays off"
    return 1
  fi
  for i in {1..180}; do
    [ "$(curl -s -o /dev/null --max-time 2 -w '%{http_code}' "${URL%/}/api/researches" || true)" = 401 ] && return 0
    sleep 0.5
  done
  rm -f "$BOX"
  say "격리를 켠 앱이 제때 켜지지 않아 격리를 끄고 다시 켭니다. 앱 열쇠가 바뀌었으면 브라우저와 폰을 다시 이어야 할 수 있습니다. 로그: $LOG" "The app did not start with isolation in time. Turning isolation off and restarting. If the app key changed, browsers and phones may need to be linked again. Log: $LOG"
  launchctl kickstart -k "$DOMAIN/$LABEL" || true
  wait_up || true
  return 1
}

# 시험(scripts/remote/service.test.mjs)은 이 파일을 source해 위 함수만 가짜 launchctl로 돌린다: 그때는 아래 명령을 하지 않는다
[[ "$ZSH_EVAL_CONTEXT" == *file* ]] && return 0

case "${1:-status}" in
  install)
    elsewhere && say "서비스를 옮깁니다: $(registered) → $REPO" "Moving the service: $(registered) → $REPO"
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
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$(xml "$PATH")</string>
    <key>RW_NODE_BIN</key><string>$(xml "$(node22_dir || true)")</string>
  </dict>
</dict>
</plist>
PLIST
    unload
    load
    wait_up ;;
  start)
    [ -f "$PLIST" ] || { say "등록된 서비스가 없습니다 (install 필요)" "No service is registered (run install)"; exit 1; }
    if loaded; then launchctl kickstart "$DOMAIN/$LABEL"; else load; fi
    wait_up ;;
  restart)
    # 서비스가 다른 폴더(따로 둔 앱 폴더)에서 돌면 이 폴더를 빌드해도 실사용 앱은 바뀌지 않는다: 헛되이 빌드하지 않고 알린다
    if elsewhere; then
      AT="$(registered)"
      say "서비스는 다른 폴더에서 돕니다: $AT" "The service runs from another folder: $AT"
      say "이 폴더($REPO)의 코드는 실사용 앱에 반영되지 않습니다. main에 합치면 앱이 스스로 받습니다." "Code in this folder ($REPO) does not reach the running app. The app fetches main by itself once merged."
      say "지금 다시 시작하려면: zsh \"$AT/scripts/service.sh\" restart" "To restart it now: zsh \"$AT/scripts/service.sh\" restart"
      exit 1
    fi
    build
    launchctl kickstart -k "$DOMAIN/$LABEL"
    wait_up ;;
  box)
    # 스위치는 설정 폴더의 파일 하나다. 앱이 켜질 때 읽으므로 바꾸면 다시 켠다 (빌드는 하지 않는다: 도는 앱이 다른 폴더일 수 있다)
    case "${2:-status}" in on|apply|off) box_here || exit 1 ;; esac
    case "${2:-status}" in
      on)
        [ -e "$BOX" ] && { say "이미 켜져 있습니다" "Already on"; exit 0; }
        loaded || { say "등록된 서비스가 없습니다 (install 필요)" "No service is registered (run install)"; exit 1; }
        (umask 077; print -r -- new > "$BOX")
        box_restart
        say "격리를 켰습니다. 앱이 열쇠를 요구합니다: 이 컴퓨터의 브라우저는 pnpm app:open(크롬 앱 창은 pnpm app:open:chrome)으로, 폰은 설정의 QR로 한 번씩 다시 이으세요. 되돌리기: pnpm app:box off" "Isolation is on and the app now requires its key: link this computer's browser again with pnpm app:open (the Chrome app window with pnpm app:open:chrome), and phones with the QR code in Settings. To undo: pnpm app:box off" ;;
      apply)
        # 앱의 「격리 켜기」가 스위치를 켠 뒤 부른다 (apps/server/src/appBox.ts startAppBox). 응답이 나간 뒤에 다시 켜고, 이 컴퓨터의 브라우저를 한 번 쓰는 주소로 잇는다
        [ -e "$BOX" ] || { say "꺼져 있습니다" "It is off"; exit 1; }
        sleep 1
        box_restart
        # 크롬이 없거나 열리지 않으면 기본 브라우저로 연다. 번호는 부를 때마다 새로 받는다
        { [ "${3:-}" = --chrome ] && zsh "$REPO/scripts/open-app.sh" --chrome; } || zsh "$REPO/scripts/open-app.sh" --browser || say "브라우저를 열지 못했습니다. 앱 아이콘이나 pnpm app:open으로 여세요" "Could not open the browser. Use the app icon or pnpm app:open" ;;
      off)
        [ -e "$BOX" ] || { say "꺼져 있습니다" "It is off"; exit 0; }
        rm -f "$BOX"
        loaded && { launchctl kickstart -k "$DOMAIN/$LABEL"; wait_up; }
        say "격리를 껐습니다" "Isolation is off" ;;
      status)
        # 도는 앱이 열쇠를 요구하는지도 묻는다: 파일만 있고 앱이 다시 켜지지 않았을 수 있다
        CODE="$(curl -s -o /dev/null --max-time 2 -w '%{http_code}' "${URL%/}/api/researches" || true)"
        if [ ! -e "$BOX" ]; then say "꺼짐" "Off"
        elif [ "$CODE" = 401 ]; then say "켜짐" "On"
        else say "스위치는 켰지만 도는 앱에는 아직 들지 않았습니다. 앱을 다시 켜세요 (service.sh restart)" "The switch is on, but the running app does not have it yet. Restart the app (service.sh restart)"; fi ;;
      *) say "사용법: service.sh box on|off|status" "Usage: service.sh box on|off|status"; exit 1 ;;
    esac ;;
  keeper)
    case "${2:-status}" in on|off) box_here || exit 1 ;; esac
    case "${2:-status}" in
      on) keeper_pick on || exit 1; say "에이전트 백그라운드 실행기를 켰습니다. 앞으로 여는 에이전트 대화는 앱이 다시 켜져도 끊기지 않습니다. 되돌리기: pnpm app:keeper off" "The agent background runner is on. Agent conversations opened from now on keep running when the app restarts. To undo: pnpm app:keeper off" ;;
      off) keeper_pick off || exit 1; say "에이전트 백그라운드 실행기를 껐습니다. 이미 도는 대화는 하던 차례와 뒤에서 도는 계산을 마친 뒤 실행기 없이 다시 엽니다" "The agent background runner is off. Conversations already running reopen without it once their turn and background runs finish" ;;
      status) if [ "$(keeper_now)" = on ]; then say "켜짐" "On"; else say "꺼짐" "Off"; fi ;;
      *) say "사용법: service.sh keeper on|off|status" "Usage: service.sh keeper on|off|status"; exit 1 ;;
    esac ;;
  where)
    registered ;;
  status)
    AT="$(registered)"
    [ -n "$AT" ] && say "앱 폴더: $AT$(elsewhere && echo " (이 폴더가 아님: $REPO)")" "App folder: $AT$(elsewhere && echo " (not this folder: $REPO)")"
    if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then say "서비스 등록됨" "Service registered"; else say "서비스 등록 안 됨 (install 필요)" "Service not registered (run install)"; fi
    curl -s -o /dev/null --max-time 1 "$URL" && say "응답함: $URL" "Responding: $URL" || say "응답 없음" "Not responding" ;;
  logs)
    tail -n 60 "$LOG" ;;
  uninstall)
    # 지운 바로 뒤에 다시 install해도 걸리지 않게 내려갈 때까지 기다린다
    unload
    end_keepers
    rm -f "$PLIST"
    say "서비스를 지웠습니다. 연구 파일과 ~/.config/research-workspace 설정은 그대로입니다." "Service removed. Research files and ~/.config/research-workspace settings are untouched." ;;
  *)
    say "사용법: service.sh install|start|restart|status|box|keeper|where|logs|uninstall" "Usage: service.sh install|start|restart|status|box|keeper|where|logs|uninstall"; exit 1 ;;
esac
