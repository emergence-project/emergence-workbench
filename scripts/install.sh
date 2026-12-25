#!/bin/zsh
# 맥에 앱을 설치한다: 받은 앱 폴더에서 한 번 실행하면 이 컴퓨터에서 쓸 준비를 모두 마친다.
#   zsh scripts/install.sh            (또는 pnpm mac:install)
# 터미널에서 실행하면 할 일 목록을 먼저 보여 주고 [y/N]으로 묻는다. 묻지 않고 하려면 --yes (12/12 공개 준비).
# 화면 말(LANG)이 한국어가 아니면 영어로 알린다.
# 하는 일 (몇 번을 다시 실행해도 된다. 이미 된 것은 건너뛰고, 앱 폴더를 옮겼으면 새 경로로 고친다:
# 새 폴더에서 실행하면 서비스 · 앱 아이콘 · 에이전트 등록이 그 폴더를 가리킨다. 옛 폴더와 파일은 건드리지 않는다. docs/guides/mac-setup.ko.md 「앱 폴더와 작업 폴더」):
#   1. 준비물: Node 22 (로그인 셸의 PATH에서 찾고, nvm · fnm · volta · asdf · mise로 깐 것도 쓴다. 없으면 Homebrew로) · pnpm (Corepack, 안 되면 Homebrew)
#   2. 의존성 (pnpm install)
#   3. 백그라운드 서비스 (scripts/service.sh install: 로그인하면 켜지고 자동 업데이트를 받는다)
#   4. 앱 (Rust가 있으면 scripts/make-desktop.sh의 Tauri 창, 없거나 --no-desktop이면 scripts/make-app.sh의 실행기. ~/Applications · Spotlight · Launchpad · 바탕화면)
#   5. Dock에 고정 (--no-dock으로 건너뜀)
#   6. 에이전트 등록: Claude Code · Codex 설정에 이 앱의 MCP 입구 (--no-agents로 건너뜀, docs/guides/agent-mcp.md)
# 연구 파일과 ~/.config/research-workspace 설정은 건드리지 않는다. 빼기: pnpm service:uninstall, 앱은 휴지통으로.
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
APP="$HOME/Applications/Emergence Workbench.app"
DOCK=1 AGENTS=1 DESKTOP=1 YES=0 MOVED=""
source "${${(%):-%x}:A:h}/common.sh"  # 이 파일 옆의 common.sh: ko · say · msg · use_node22 · base_path
for a in "$@"; do
  case "$a" in
    --no-dock) DOCK=0 ;;
    --no-agents) AGENTS=0 ;;
    --no-desktop) DESKTOP=0 ;;
    --yes|-y) YES=1 ;;
    *) say "사용법: install.sh [--yes] [--no-dock] [--no-agents] [--no-desktop]" "Usage: install.sh [--yes] [--no-dock] [--no-agents] [--no-desktop]"; exit 1 ;;
  esac
done
[ "$(uname)" = Darwin ] || { say "맥에서만 설치합니다. 다른 컴퓨터에서는 pnpm start로 켭니다." "This installs on a Mac only. On other computers, start it with pnpm start."; exit 1; }
# 서비스(serve.sh)와 같은 순서로 찾는다: 로그인 셸의 PATH가 먼저(nvm 등), Homebrew는 그 뒤. Node 22가 있는 폴더를 맨 앞에
base_path
use_node22 || true

# 할 일을 먼저 보여 주고 묻는다: 터미널에서 실행했고 --yes가 없을 때만 (파이프 · 테스트는 묻지 않는다)
if [ $YES = 0 ] && [ -t 0 ] && [ -t 1 ]; then
  say "이 맥에 Emergence Workbench를 설치합니다. 할 일:" "This installs Emergence Workbench on this Mac. It will:"
  say "  1. Node 22 · pnpm이 없으면 깝니다 (Homebrew · Corepack)" "  1. Install Node 22 and pnpm if missing (Homebrew, Corepack)"
  say "  2. 의존성을 받습니다 (pnpm install, 이 폴더 안)" "  2. Download dependencies (pnpm install, inside this folder)"
  say "  3. 로그인하면 켜지는 백그라운드 서비스를 등록합니다 (~/Library/LaunchAgents)" "  3. Register a background service that starts at login (~/Library/LaunchAgents)"
  say "  4. 앱을 만듭니다 (~/Applications · 바탕화면 바로가기)" "  4. Make the app (~/Applications and a desktop shortcut)"
  [ $DOCK = 1 ] && say "  5. Dock에 고정하고 Dock을 다시 켭니다 (--no-dock으로 빼기)" "  5. Pin it to the Dock and restart the Dock (skip with --no-dock)"
  [ $AGENTS = 1 ] && say "  6. Claude Code · Codex 설정에 이 앱의 MCP 입구를 등록합니다 (--no-agents로 빼기)" "  6. Register this app's MCP entry in Claude Code and Codex settings (skip with --no-agents)"
  say "연구 파일과 설정은 건드리지 않습니다. 끝나면 앱을 엽니다." "Your research files and settings are not touched. The app opens at the end."
  msg "계속할까요? [y/N] " "Continue? [y/N] "
  read -r answer || answer=""
  [[ "$answer" == [yY]* ]] || { say "설치하지 않았습니다." "Nothing was installed."; exit 1; }
fi

DONE=() SKIP=() WARN=() NOW="" FINISHED=0 SERVICE=1
step() { NOW="$1"; print -P "%B$1%b" }
summary() {
  for d in $DONE; do echo "  ✓ $d"; done
  for d in $SKIP; do echo "  – $d"; done
  for d in $WARN; do echo "  ! $d"; done
}
# 어느 단계에서 멈추면(set -e) 조용히 끝나지 않고, 된 것과 멈춘 단계를 알린다
stopped() {
  local code=$?
  [ $FINISHED = 1 ] && return
  echo
  say "설치가 「$NOW」 단계에서 멈췄습니다 (끝 코드 $code). 위 출력이 까닭입니다." "Install stopped at step \"$NOW\" (exit code $code). The output above says why."
  summary
  say "  ✗ $NOW 이후 단계는 하지 않았습니다. 까닭을 고친 뒤 zsh scripts/install.sh 를 다시 실행하세요(된 것은 건너뜁니다)." "  ✗ Steps after $NOW were not done. Fix the cause, then run zsh scripts/install.sh again (finished steps are skipped)."
}
trap stopped EXIT

# 1. 준비물
step "$(msg "1. 준비물" "1. Requirements")"
node_major() { node -e 'process.stdout.write(process.versions.node.split(".")[0])' 2>/dev/null || echo 0 }
if [ "$(node_major)" != 22 ]; then
  if command -v brew >/dev/null; then brew install node@22; use_node22 || true; else
    say "Node 22가 없습니다. https://nodejs.org 에서 22를 깔거나(nvm 등도 됨) Homebrew(https://brew.sh)를 깐 뒤 다시 실행하세요." "Node 22 was not found. Install Node 22 from https://nodejs.org (nvm and similar work too) or install Homebrew (https://brew.sh), then run this again."; exit 1
  fi
fi
# pnpm: package.json의 packageManager 판을 Corepack이 맞춰 준다. Corepack이 안 되면 Homebrew. npm -g는 권한 오류가 나기 쉬워 쓰지 않는다
if ! command -v pnpm >/dev/null; then
  corepack enable pnpm 2>/dev/null || { command -v brew >/dev/null && brew install pnpm; } || {
    say "pnpm을 깔지 못했습니다. 터미널에서 corepack enable pnpm 을 한 뒤 다시 실행하세요." "Could not install pnpm. Run corepack enable pnpm in a terminal, then run this again."; exit 1; }
fi
command -v git >/dev/null || { say "git이 없습니다. 터미널에서 xcode-select --install 을 한 뒤 다시 실행하세요." "git was not found. Run xcode-select --install in a terminal, then run this again."; exit 1; }
NODE="$(command -v node)"
echo "node $(node -v) · pnpm $(pnpm -v)"

# 2. 의존성
step "$(msg "2. 의존성" "2. Dependencies")"
(cd "$REPO" && pnpm install --frozen-lockfile)

# 3. 서비스: 이미 이 폴더로 등록돼 있으면 다시 시작만. 다른 폴더로 등록돼 있으면(앱 폴더를 옮김) plist를 이 폴더 경로로 다시 쓴다
step "$(msg "3. 백그라운드 서비스" "3. Background service")"
WAS="$(zsh "$REPO/scripts/service.sh" where)"
if [ -n "$WAS" ] && [ -d "$WAS" ] && [ "$(cd "$WAS" && pwd -P)" = "$(cd "$REPO" && pwd -P)" ]; then
  DO=restart DID="$(msg "서비스 다시 시작" "Service restarted")"
elif [ -n "$WAS" ]; then
  DO=install DID="$(msg "서비스를 이 폴더로 옮김 (전: $WAS)" "Service moved to this folder (was: $WAS)")" MOVED="$WAS"
else
  DO=install DID="$(msg "서비스 등록" "Service registered")"
fi
# 서비스 단계가 실패해도 여기서 끝내지 않는다: 옛 서비스를 내린 뒤라 앱이 꺼진 채일 수 있으니 잠깐 쉬고 한 번 더 켜 보고,
# 그래도 안 되면 뒤 단계(앱 · Dock · 에이전트)를 마친 뒤 다시 켜는 명령과 함께 알린다 (12/1: 등록 실패로 앱이 꺼진 채 뒤 단계도 건너뜀)
if zsh "$REPO/scripts/service.sh" $DO; then
  DONE+=("$DID")
else
  say "서비스 단계가 실패했습니다. 5초 뒤 한 번 더 켭니다." "The service step failed. Trying to start it again in 5 seconds."
  sleep 5
  if zsh "$REPO/scripts/service.sh" start; then
    DONE+=("$DID $(msg "(다시 켜서 됨)" "(worked on retry)")")
  else
    SERVICE=0
    WARN+=("$(msg "서비스가 꺼져 있습니다: 몇 초 뒤 zsh \"$REPO/scripts/service.sh\" start 로 켜세요. 상태는 zsh \"$REPO/scripts/service.sh\" status, 로그는 ~/Library/Logs/research-workspace.log" "The service is off: in a few seconds, start it with zsh \"$REPO/scripts/service.sh\" start. Status: zsh \"$REPO/scripts/service.sh\" status, log: ~/Library/Logs/research-workspace.log")")
  fi
fi
# 앱 폴더 경로에 빈칸이 있으면 알린다 (에이전트 등록 명령 · LaTeX 경로가 빈칸에서 깨지기 쉽다)
[[ "$REPO" == *" "* ]] && WARN+=("$(msg "앱 폴더 경로에 빈칸이 있습니다: 빈칸 없는 경로(예: ~/.local/share/research-workspace/app)를 권합니다" "The app folder path has a space: a path without spaces (e.g. ~/.local/share/research-workspace/app) is safer")")

# 4. 앱: Rust가 있으면 Tauri 창, 아니면 크롬 전용 창을 여는 실행기
step "$(msg "4. 앱" "4. App")"
WINDOW=launcher
if [ $DESKTOP = 1 ] && [ -x "$HOME/.cargo/bin/cargo" -o -n "$(command -v cargo)" ]; then
  if zsh "$REPO/scripts/make-desktop.sh"; then WINDOW=tauri; DONE+=("$(msg "앱 (Tauri 창, ~/Applications · 바탕화면)" "App (Tauri window, ~/Applications and desktop)")")
  else WARN+=("$(msg "Tauri 창을 만들지 못해 실행기를 씀 (zsh scripts/make-desktop.sh로 다시)" "Could not build the Tauri window, using the launcher (retry with zsh scripts/make-desktop.sh)")"); fi
fi
if [ $WINDOW = launcher ]; then
  zsh "$REPO/scripts/make-app.sh"
  DONE+=("$(msg "앱 아이콘 (~/Applications · 바탕화면)" "App icon (~/Applications and desktop)")")
  [ $DESKTOP = 1 ] && SKIP+=("$(msg "Tauri 창 (Rust가 없음: https://rustup.rs)" "Tauri window (Rust not installed: https://rustup.rs)")")
fi

# 5. Dock: Tauri 창이면 그 앱, 아니면 크롬에서 "앱으로 설치"한 것이 있으면 그것을(실행하면 그 아이콘이 뜬다), 없으면 위 앱을
step "5. Dock"
if [ $DOCK = 1 ]; then
  target="$APP"
  [ $WINDOW = tauri ] || for p in "$HOME/Applications/Chrome Apps.localized/Emergence Workbench.app" "$HOME/Applications/Chrome Apps/Emergence Workbench.app"; do
    [ -d "$p" ] && { target="$p"; break; }
  done
  url="file://${target// /%20}/"
  dock="$(defaults read com.apple.dock persistent-apps 2>/dev/null || true)"
  if print -r -- "$dock" | grep -qF "$url"; then
    SKIP+=("Dock $(msg "(이미 있음)" "(already there)")")
  elif [ $WINDOW = tauri ] && print -r -- "$dock" | grep -qE 'Chrome%20Apps[^"]*Emergence%20Workbench\.app'; then
    # 예전 크롬 창(앱으로 설치)을 가리키는 Dock 항목을 Tauri 창으로 돌린다 (맥북 10/30: 그대로 두면 Dock이 크롬 창을 연다)
    # 크롬 창 항목만 고른다: 이름만 보면 같은 이름의 내려받은 앱(/Applications) 항목까지 소스 앱으로 돌렸다(12/14)
    tmp="$(mktemp -t dock)"
    defaults export com.apple.dock "$tmp"
    PB=/usr/libexec/PlistBuddy i=0
    # ${i}로 감싼다: zsh에서 $i:t는 :t 수식어로 읽힌다
    while "$PB" -c "Print :persistent-apps:${i}" "$tmp" >/dev/null 2>&1; do
      tile=":persistent-apps:${i}:tile-data"
      u="$("$PB" -c "Print ${tile}:file-data:_CFURLString" "$tmp" 2>/dev/null || true)"
      if [[ "$u" == *Chrome%20Apps*Emergence%20Workbench.app* ]]; then
        "$PB" -c "Set ${tile}:file-data:_CFURLString $url" "$tmp"
        # 크롬 창을 가리키는 책갈피 · 번들 ID도 지운다(남으면 Dock이 그것으로 크롬 창을 연다). Dock이 새 앱 것으로 다시 채운다
        "$PB" -c "Delete ${tile}:book" "$tmp" 2>/dev/null || true
        "$PB" -c "Delete ${tile}:bundle-identifier" "$tmp" 2>/dev/null || true
      fi
      i=$((i + 1))
    done
    defaults import com.apple.dock "$tmp" && rm -f "$tmp"
    killall Dock 2>/dev/null || true
    DONE+=("Dock $(msg "(크롬 창 → Tauri 창)" "(Chrome window → Tauri window)")")
  else
    defaults write com.apple.dock persistent-apps -array-add "<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>$url</string><key>_CFURLStringType</key><integer>15</integer></dict></dict></dict>"
    killall Dock 2>/dev/null || true
    DONE+=("Dock")
  fi
else
  SKIP+=("Dock (--no-dock)")
fi

# 6. 에이전트 등록 (사용자 범위: 연구 저장소에는 아무 파일도 더하지 않는다)
step "$(msg "6. 에이전트 등록" "6. Agent registration")"
if [ $AGENTS = 1 ]; then
  while IFS= read -r line; do
    case "$line" in ✓*) DONE+=("${line#✓ }") ;; –*) SKIP+=("${line#– }") ;; *) WARN+=("${line#! }") ;; esac
  done < <(zsh "$REPO/scripts/register-agents.sh" "$NODE")
else
  SKIP+=("$(msg "에이전트" "Agents") (--no-agents)")
fi

FINISHED=1
echo
if [ $SERVICE = 1 ]; then say "설치를 마쳤습니다: http://127.0.0.1:5174" "Install finished: http://127.0.0.1:5174"
else say "설치를 마쳤지만 서비스가 꺼져 있어 앱이 열리지 않습니다. 아래 ! 줄의 명령으로 켜세요." "Install finished, but the service is off so the app will not open. Start it with the command on the ! line below."; fi
summary
say "남은 준비(GitHub 로그인 · 커밋 이름 · 첫 프로젝트)는 앱의 계정 화면(레일의 계정 단추) › 시작 준비에 있습니다." "The rest of setup (GitHub sign-in, commit name, first project) is in the app's Account screen (the account button on the rail) › Getting started."
say "에이전트는 새로 연 세션부터 이 앱을 부릅니다." "Agents call this app from their next new session."
if [ -n "$MOVED" ]; then
  say "앱 폴더가 바뀌었습니다: $MOVED → $REPO" "The app folder changed: $MOVED → $REPO"
  say "  옛 폴더는 지우지 않았습니다. 거기서 코드를 고친다면 설정 › 앱 기본정보의 작업 폴더에 그 경로를 적으세요." "  The old folder was not deleted. If you edit code there, enter its path as the work folder in Settings › App basics."
  say "  Claude 앱(데스크톱)을 연결해 두었다면 설정 › 에이전트 › 연결에서 다시 연결하세요. 차례: docs/guides/mac-setup.ko.md 「앱 폴더와 작업 폴더」" "  If you connected the Claude desktop app, connect it again in Settings › Agents › Connections. Steps: docs/guides/mac-setup.md"
fi
[ $SERVICE = 1 ] || exit 1
open "$APP"
