# serve.sh · service.sh · install.sh · register-agents.sh · make-app.sh가 source하는 공용 함수 (12/12 공개 준비 4번 「설치 스크립트」).
#   ko          화면에 낼 말을 한국어로 고를지: LC_ALL · LC_MESSAGES · LANG이 ko로 시작하면 1, 아니면 0(영어)
#   say 한 영   한 줄을 그 말로 낸다.  msg 한 영  그 말을 돌려준다(목록에 담을 때)
#   node22_dir  Node 22가 든 폴더를 찾는다: RW_NODE_BIN(서비스 등록 때 적어 둔 폴더) → 지금 PATH 차례 → Homebrew node@22.
#               사용자의 nvm · fnm · volta · asdf · mise도 PATH에 있으면 잡힌다. 못 찾으면 1
#   use_node22  찾은 폴더를 PATH 맨 앞에 둔다. 못 찾으면 PATH를 그대로 두고 1
#               그래도 pnpm이 PATH에 없으면 그 node의 실제 폴더를 뒤에 더한다: Homebrew node@22는 /opt/homebrew/bin에 node 링크만 있고
#               Corepack의 pnpm은 node@22/bin에만 있을 수 있다 (12/13, 서비스의 업데이트가 spawn pnpm ENOENT로 실패)
#   use_rust    cargo를 PATH에서 찾게 한다: ~/.cargo/bin → 지금 PATH → Homebrew의 rustup. Homebrew는 rustup의 cargo를 /opt/homebrew/bin에 두지 않는다 (12/27). 없으면 1
#   base_path   PATH를 사용자 폴더 → Homebrew · TeX → 시스템 폴더 차례로 고친다(겹친 것은 처음 하나만). launchd처럼 짧은 PATH에서도 Homebrew가 시스템 git 등보다 먼저

ko() {
  local l="${LC_ALL:-${LC_MESSAGES:-$LANG}}"
  [[ "$l" == ko* ]]
}
say() { if ko; then print -r -- "$1"; else print -r -- "$2"; fi }
msg() { if ko; then print -rn -- "$1"; else print -rn -- "$2"; fi }

node22_dir() {
  local d v
  # RW_NODE22_FALLBACK: PATH 뒤에 볼 Homebrew 자리. 시험이 이 맥의 실제 node@22를 보지 않게 비운다
  for d in ${RW_NODE_BIN:+$RW_NODE_BIN} ${(s.:.)PATH} ${=RW_NODE22_FALLBACK-/opt/homebrew/opt/node@22/bin /usr/local/opt/node@22/bin}; do
    [ -n "$d" ] && [ -x "$d/node" ] || continue
    v="$("$d/node" -e 'process.stdout.write(process.versions.node.split(".")[0])' 2>/dev/null)"
    [ "$v" = 22 ] && { print -r -- "$d"; return 0 }
  done
  return 1
}

use_node22() {
  local d real
  d="$(node22_dir)" || return 1
  export PATH="$d:$PATH"
  # pnpm이 PATH에 없으면 그 node의 실제 폴더(링크를 푼 자리)를 뒤에 더한다: Corepack은 pnpm을 거기에 둔다
  real="${${:-$d/node}:A:h}"
  command -v pnpm >/dev/null || { [ -x "$real/pnpm" ] && export PATH="$PATH:$real"; }
  return 0
}

use_rust() {
  local d
  # RW_RUST_FALLBACK: PATH 뒤에 볼 Homebrew 자리. 시험이 이 맥의 실제 rustup을 보지 않게 비운다
  [ -x "$HOME/.cargo/bin/cargo" ] && export PATH="$HOME/.cargo/bin:$PATH"
  command -v cargo >/dev/null && return 0
  for d in ${=RW_RUST_FALLBACK-/opt/homebrew/opt/rustup/bin /usr/local/opt/rustup/bin}; do
    [ -x "$d/cargo" ] && { export PATH="$d:$PATH"; return 0 }
  done
  return 1
}

base_path() { local -a mine sys=(/usr/bin /bin /usr/sbin /sbin); local d
  for d in ${(s.:.)PATH}; do [ -n "$d" ] && (( ! ${sys[(Ie)$d]} )) && mine+=("$d"); done
  path=($mine /opt/homebrew/bin /usr/local/bin /Library/TeX/texbin $sys); typeset -gU path; export PATH }
