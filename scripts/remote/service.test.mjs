// node --test scripts/remote/ — 서비스 등록(scripts/service.sh)의 기다리기 · 다시 시도와 설치(scripts/install.sh)가 서비스 실패를 알리는지 본다.
// 진짜 launchctl은 부르지 않는다: service.sh를 source해 launchctl · sleep을 가짜 함수로 덮고(함수가 명령보다 먼저), install.sh는 임시 HOME의 가짜 앱 폴더에서 돌린다
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'

const here = path.dirname(new URL(import.meta.url).pathname)
const service = path.resolve(here, '../service.sh')
const install = path.resolve(here, '../install.sh')
const common = path.resolve(here, '../common.sh')
const roots = []

function tmp() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'service-sh-'))
  roots.push(root)
  return root
}

afterEach(() => { for (const r of roots.splice(0)) fs.rmSync(r, { force: true, recursive: true }) })

const noZsh = !fs.existsSync('/bin/zsh') && '/bin/zsh 없음'

/**
 * 가짜 launchctl: bootout 뒤 print가 linger번 더 "올라 있음"이고(옛 프로세스가 내려가는 중), bootstrap은 처음 fails번 실패한다.
 * 부른 차례는 calls.txt에 남는다. sleep도 가짜라 기다리지 않고 남기기만 한다
 */
function runService(fn, { linger = 0, fails = 0 } = {}) {
  const root = tmp()
  const log = path.join(root, 'calls.txt')
  const script = `
set -e
calls=${JSON.stringify(log)} state=${JSON.stringify(root)}
echo 0 > "$state/up"; echo ${fails} > "$state/fails"
# bootstrap은 $(…) 안에서 불리므로 남은 횟수를 변수가 아니라 파일에 둔다
launchctl() {
  echo "launchctl $1" >> "$calls"
  local up=$(<"$state/up") fails=$(<"$state/fails")
  case "$1" in
    bootout) echo ${linger} > "$state/up" ;;
    print) [ $up -gt 0 ] || return 1; echo $((up - 1)) > "$state/up" ;;
    bootstrap) [ $fails -gt 0 ] || return 0; echo $((fails - 1)) > "$state/fails"; echo "Bootstrap failed: 5: Input/output error" >&2; return 5 ;;
  esac
}
sleep() { echo "sleep $1" >> "$calls" }
source ${JSON.stringify(service)}
[ "$(whence -w launchctl)" = "launchctl: function" ] || { echo "가짜 launchctl이 아님"; exit 9 }
${fn}
`
  const r = spawnSync('/bin/zsh', ['-c', script], { encoding: 'utf8', env: { HOME: root, PATH: '/usr/bin:/bin', LANG: 'ko_KR.UTF-8' } })
  const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []
  return { ...r, calls, root }
}

describe('service.sh 등록', { skip: noZsh }, () => {
  it('bootout 뒤 서비스가 내려갈 때까지 기다리고, 처음 두 번 실패한 bootstrap을 다시 해 성공한다', () => {
    const r = runService('unload; load', { linger: 3, fails: 2 })
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.deepEqual(r.calls, [
      'launchctl bootout',
      'launchctl print', 'sleep 0.5', 'launchctl print', 'sleep 0.5', 'launchctl print', 'sleep 0.5', 'launchctl print',
      'launchctl bootstrap', 'sleep 1',
      'launchctl bootstrap', 'sleep 2',
      'launchctl bootstrap',
    ])
    assert.match(r.stdout, /서비스 등록이 안 됐습니다 \(1\/5\): Bootstrap failed: 5/)
    assert.doesNotMatch(r.stdout, /등록하지 못했습니다/)
  })

  it('끝까지 실패하면 그대로 칠 명령 · 로그 위치 · 앱이 꺼졌다는 것을 알리고 실패로 끝난다', () => {
    const r = runService('unload; load', { fails: 99 })
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.equal(r.calls.filter((c) => c === 'launchctl bootstrap').length, 5)
    assert.deepEqual(r.calls.filter((c) => c.startsWith('sleep')), ['sleep 1', 'sleep 2', 'sleep 3', 'sleep 4'])
    const plist = path.join(r.root, 'Library/LaunchAgents/com.research-workspace.app.plist')
    assert.match(r.stdout, /지금 앱이 꺼져 있습니다/)
    assert.ok(r.stdout.includes(`  launchctl bootstrap gui/${os.userInfo().uid} "${plist}"`), r.stdout)
    assert.ok(r.stdout.includes(`/scripts/service.sh" start`), r.stdout)
    assert.ok(r.stdout.includes(`로그: ${path.join(r.root, 'Library/Logs/research-workspace.log')}`), r.stdout)
  })

  it('서비스가 10초 안에 내려가지 않아도 기다림을 멈추고 등록을 해 본다', () => {
    const r = runService('unload; load', { linger: 999 })
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.equal(r.calls.filter((c) => c === 'sleep 0.5').length, 20)
    assert.match(r.stdout, /10초 안에 내려가지 않았습니다/)
    assert.equal(r.calls.at(-1), 'launchctl bootstrap')
  })
})

/** 격리를 켠 뒤의 다시 시작(box_restart)을 임시 설정 폴더에서 돌린다. codes = 앱이 차례로 답하는 상태(마지막 것이 되풀이됨), kick = kickstart의 끝 코드 */
function runBox({ codes, kick = 0 }) {
  const root = tmp()
  const config = path.join(root, '.config/research-workspace')
  fs.mkdirSync(config, { recursive: true })
  const log = path.join(root, 'calls.txt')
  const script = `
calls=${JSON.stringify(log)} state=${JSON.stringify(root)}
echo 0 > "$state/n"
codes=(${codes.join(' ')})
launchctl() { echo "launchctl $1 $2" >> "$calls"; return ${kick} }
sleep() { :; }
curl() {
  local n=$(( $(<"$state/n") + 1 )); echo $n > "$state/n"
  [ $n -gt $#codes ] && n=$#codes
  print -rn -- "$codes[$n]"
}
source ${JSON.stringify(service)}
print -r -- new > "$BOX"
set -e
box_restart
`
  const r = spawnSync('/bin/zsh', ['-c', script], { encoding: 'utf8', env: { HOME: root, RW_CONFIG_DIR: config, PATH: '/usr/bin:/bin', LANG: 'ko_KR.UTF-8' } })
  return { ...r, on: fs.existsSync(path.join(config, 'app-box')), kicks: fs.readFileSync(log, 'utf8').trim().split('\n') }
}

/** service.sh box <cmd>를 사본으로 돌린다. launchctl · curl · sleep · open-app.sh는 가짜다. other = 설정 폴더가 서비스의 것이 아님 */
function runBoxCommand(cmd, { arg = '--browser', other = false, chromeFails = false } = {}) {
  const root = tmp()
  const scripts = path.join(root, 'app/scripts')
  const config = path.join(root, other ? 'other' : '.config/research-workspace')
  const log = path.join(root, 'calls.txt')
  for (const d of [scripts, config]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(log, '')
  fs.copyFileSync(path.join(path.dirname(service), 'common.sh'), path.join(scripts, 'common.sh'))
  // common.sh가 PATH를 다시 짜므로 가짜는 함수로 넣는다
  const fake = `launchctl() { echo "launchctl $1" >> ${JSON.stringify(log)}; }\ncurl() { print -rn -- 401; }\nsleep() { :; }\n`
  fs.writeFileSync(path.join(scripts, 'service.sh'), fs.readFileSync(service, 'utf8').replace('#!/bin/zsh\n', `#!/bin/zsh\n${fake}`))
  fs.writeFileSync(path.join(scripts, 'open-app.sh'), `echo "open $1" >> ${JSON.stringify(log)}\n[ "$1" = --chrome ] && exit ${chromeFails ? 1 : 0}\nexit 0\n`)
  if (cmd !== 'on') fs.writeFileSync(path.join(config, 'app-box'), 'new\n')
  const r = spawnSync('/bin/zsh', [path.join(scripts, 'service.sh'), 'box', cmd, arg], { encoding: 'utf8', env: { HOME: root, RW_CONFIG_DIR: config, PATH: '/usr/bin:/bin', LANG: 'ko_KR.UTF-8' } })
  return { ...r, on: fs.existsSync(path.join(config, 'app-box')), calls: fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) }
}

describe('service.sh 격리 켜기', { skip: noZsh }, () => {
  it('앱이 열쇠를 요구하며(401) 켜질 때까지 기다린다. 옛 앱의 200은 켜진 것으로 보지 않는다', () => {
    const r = runBox({ codes: ['200', '000', '401'] })
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.deepEqual([r.on, r.kicks], [true, ['launchctl kickstart -k']])
  })
  it('제때 켜지지 않으면 스위치를 지우고 격리 없이 다시 켠 뒤 실패로 끝난다', () => {
    const r = runBox({ codes: ['000'] })
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.deepEqual([r.on, r.kicks.length], [false, 2])
    assert.match(r.stdout, /격리를 끄고 다시 켭니다/)
    assert.match(r.stdout, /다시 이어야 할 수 있습니다/)
  })
  it('다시 시작을 걸지 못하면 도는 앱을 그대로 두고 스위치만 지운다', () => {
    const r = runBox({ codes: ['200'], kick: 3 })
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.deepEqual([r.on, r.kicks.length], [false, 1])
  })
  it('서비스의 설정 폴더가 아니면 켜지도 끄지도 않고 서비스를 건드리지 않는다', () => {
    for (const cmd of ['on', 'apply', 'off']) {
      const r = runBoxCommand(cmd, { other: true })
      assert.equal(r.status, 1, r.stdout + r.stderr)
      assert.match(r.stdout, /설정 폴더가 등록된 서비스의 것과 다릅니다/)
      assert.deepEqual([r.on, r.calls], [cmd !== 'on', []])
    }
  })
  it('크롬으로 열지 못하면 기본 브라우저로 연다', () => {
    const r = runBoxCommand('apply', { arg: '--chrome', chromeFails: true })
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.deepEqual(r.calls, ['launchctl kickstart', 'open --chrome', 'open --browser'])
    assert.deepEqual(runBoxCommand('apply', { arg: '--chrome' }).calls, ['launchctl kickstart', 'open --chrome'])
  })
})

/**
 * 임시 HOME 안에 가짜 앱 폴더를 만들어 install.sh를 돌린다. service.sh · make-app.sh는 가짜 스크립트이고,
 * pnpm · node · open · sleep · uname은 가짜 함수다. serviceExit는 service.sh의 하위 명령마다 끝 코드.
 * brewRust = Homebrew의 rustup 자리에 cargo가 있을 때 가짜 make-desktop.sh의 끝 코드, null = Rust가 없음. 주지 않으면 창 단계를 뺀다(--no-desktop)
 * @param {Record<string, number>} serviceExit
 * @param {string} [lang]
 * @param {number | null} [brewRust]
 */
function runInstall(serviceExit, lang = 'ko_KR.UTF-8', brewRust) {
  const root = tmp()
  const repo = path.join(root, 'app')
  fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true })
  fs.copyFileSync(install, path.join(repo, 'scripts/install.sh'))
  fs.copyFileSync(common, path.join(repo, 'scripts/common.sh'))
  const log = path.join(root, 'calls.txt')
  const cases = Object.entries(serviceExit).map(([k, v]) => `  ${k}) exit ${v} ;;`).join('\n')
  fs.writeFileSync(path.join(repo, 'scripts/service.sh'), `echo "service $1" >> ${JSON.stringify(log)}\ncase "$1" in\n${cases}\nesac\n`)
  fs.writeFileSync(path.join(repo, 'scripts/make-app.sh'), `echo "make-app" >> ${JSON.stringify(log)}\n`)
  fs.writeFileSync(path.join(repo, 'scripts/make-desktop.sh'), `echo "make-desktop" >> ${JSON.stringify(log)}\nexit ${brewRust ?? 0}\n`)
  const keg = path.join(root, 'rustup-bin')
  if (typeof brewRust === 'number') { fs.mkdirSync(keg); fs.writeFileSync(path.join(keg, 'cargo'), '#!/bin/sh\n', { mode: 0o755 }) }
  const script = `
calls=${JSON.stringify(log)}
uname() { echo Darwin }
node() { case "$1" in -e) printf 22 ;; -v) echo v22 ;; esac }
pnpm() { echo "pnpm $*" >> "$calls"; [ "$1" = -v ] && echo 12; return 0 }
open() { echo "open" >> "$calls" }
sleep() { echo "sleep $1" >> "$calls" }
source ${JSON.stringify(path.join(repo, 'scripts/install.sh'))} --no-dock --no-agents${brewRust === undefined ? ' --no-desktop' : ''}
`
  const r = spawnSync('/bin/zsh', ['-c', script], { encoding: 'utf8', env: { HOME: root, PATH: '/usr/bin:/bin', LANG: lang, RW_RUST_FALLBACK: keg } })
  const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []
  return { ...r, calls, repo }
}

describe('install.sh 서비스 단계', { skip: noZsh }, () => {
  it('서비스 등록이 끝까지 안 되면 뒤 단계를 마치고, 켜는 명령과 함께 알리고, 앱을 열지 않고 실패로 끝난다', () => {
    const r = runInstall({ install: 1, start: 1 })
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.deepEqual(r.calls.filter((c) => !c.startsWith('pnpm')), ['service where', 'service install', 'sleep 5', 'service start', 'make-app'])
    assert.match(r.stdout, /서비스가 꺼져 있어 앱이 열리지 않습니다/)
    assert.ok(r.stdout.includes(`! 서비스가 꺼져 있습니다: 몇 초 뒤 zsh "${r.repo}/scripts/service.sh" start`), r.stdout)
    assert.match(r.stdout, /✓ 앱 아이콘/)
    assert.doesNotMatch(r.stdout, /단계에서 멈췄습니다/)
  })

  it('첫 등록이 실패해도 다시 켜서 되면 그대로 마치고 앱을 연다', () => {
    const r = runInstall({ install: 1, start: 0 })
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(r.stdout, /✓ 서비스 등록 \(다시 켜서 됨\)/)
    assert.equal(r.calls.at(-1), 'open')
  })

  it('다른 단계에서 멈추면 된 것과 멈춘 단계를 알린다', () => {
    const r = runInstall({ install: 0 })
    fs.rmSync(path.join(r.repo, 'scripts/make-app.sh'))
    const again = spawnSync('/bin/zsh', ['-c', `
uname() { echo Darwin }
node() { case "$1" in -e) printf 22 ;; -v) echo v22 ;; esac }
pnpm() { [ "$1" = -v ] && echo 12; return 0 }
open() { :; }
source ${JSON.stringify(path.join(r.repo, 'scripts/install.sh'))} --no-dock --no-agents --no-desktop
`], { encoding: 'utf8', env: { HOME: path.dirname(r.repo), PATH: '/usr/bin:/bin', LANG: 'ko_KR.UTF-8' } })
    assert.notEqual(again.status, 0, again.stdout + again.stderr)
    assert.match(again.stdout, /설치가 「4\. 앱」 단계에서 멈췄습니다/)
    assert.match(again.stdout, /✓ 서비스 등록/)
  })
})

describe('install.sh 앱 창 단계', { skip: noZsh }, () => {
  it('Homebrew의 rustup에만 cargo가 있어도 Tauri 창을 만든다', () => {
    const r = runInstall({ install: 0 }, undefined, 0)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.deepEqual(r.calls.filter((c) => c.startsWith('make-')), ['make-desktop'])
    assert.match(r.stdout, /✓ 앱 \(Tauri 창/)
  })
  it('창을 만들지 못하면 그것만 알리고, Rust가 없다고 하지 않는다', () => {
    const r = runInstall({ install: 0 }, undefined, 1)
    assert.deepEqual(r.calls.filter((c) => c.startsWith('make-')), ['make-desktop', 'make-app'])
    assert.match(r.stdout, /! Tauri 창을 만들지 못해 실행기를 씀/)
    assert.doesNotMatch(r.stdout, /Rust가 없음/)
  })
  it('Rust가 없으면 실행기를 만들고 Rust가 없다고 알린다', () => {
    const r = runInstall({ install: 0 }, undefined, null)
    assert.deepEqual(r.calls.filter((c) => c.startsWith('make-')), ['make-app'])
    assert.match(r.stdout, /– Tauri 창 \(Rust가 없음/)
  })
})

describe('install.sh 언어', { skip: noZsh }, () => {
  it('화면 말이 한국어가 아니면 영어로 알린다', () => {
    const r = runInstall({ install: 1, start: 1 }, 'en_US.UTF-8')
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout, /the service is off so the app will not open/)
    assert.ok(r.stdout.includes(`! The service is off: in a few seconds, start it with zsh "${r.repo}/scripts/service.sh" start`), r.stdout)
    assert.match(r.stdout, /✓ App icon/)
    assert.doesNotMatch(r.stdout, /[가-힣]/)
  })
})

/**
 * common.sh를 source하고 fn을 돌린다. bins는 { 폴더 이름: node 판 } : 그 폴더에 판만 찍는 가짜 node를 둔다
 * @param {string} fn
 * @param {{ bins?: Record<string, number>, path?: string[], env?: Record<string, string> }} [opts]
 */
function runCommon(fn, { bins = {}, path: pathDirs = [], env = {} } = {}) {
  const root = tmp()
  for (const [dir, major] of Object.entries(bins)) {
    fs.mkdirSync(path.join(root, dir), { recursive: true })
    const node = path.join(root, dir, 'node')
    fs.writeFileSync(node, `#!/bin/sh\nprintf ${major}\n`)
    fs.chmodSync(node, 0o755)
  }
  const PATH = [...pathDirs.map((d) => path.join(root, d)), '/usr/bin', '/bin'].join(':')
  const r = spawnSync('/bin/zsh', ['-c', `source ${JSON.stringify(common)}\n${fn}`], { encoding: 'utf8', env: { HOME: root, PATH, RW_NODE22_FALLBACK: '', ...env } })
  return { ...r, root }
}

describe('common.sh', { skip: noZsh }, () => {
  it('PATH에서 Node 22가 있는 폴더를 찾는다: 앞에 있는 다른 판(nvm의 24 등)은 건너뛴다', () => {
    const r = runCommon('node22_dir', { bins: { n24: 24, n22: 22 }, path: ['n24', 'n22'] })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout.trim(), path.join(r.root, 'n22'))
  })

  it('RW_NODE_BIN(서비스 등록 때 적어 둔 폴더)을 PATH보다 먼저 본다', () => {
    const r = runCommon('node22_dir', { bins: { a: 22, b: 22 }, path: ['a'], env: { RW_NODE_BIN: '' } })
    assert.equal(r.stdout.trim(), path.join(r.root, 'a'))
    const s = runCommon(`RW_NODE_BIN="$HOME/b" node22_dir`, { bins: { a: 22, b: 22 }, path: ['a'] })
    assert.equal(s.stdout.trim(), path.join(s.root, 'b'))
  })

  it('Node 22가 없으면 실패하고, use_node22는 PATH를 그대로 둔다', () => {
    const r = runCommon('use_node22; echo "code=$? $PATH"', { bins: { n20: 20 }, path: ['n20'] })
    assert.match(r.stdout, /^code=1 /)
    assert.ok(!r.stdout.includes('n20:' + path.join(r.root, 'n20')), r.stdout)
  })

  it('use_node22: pnpm이 PATH에 없으면 node의 실제 폴더를 뒤에 더한다 (Homebrew node@22: bin에는 node 링크만 있음)', () => {
    // keg/에 node와 pnpm, linked/에는 keg/node로 가는 링크만 둔다
    const setup = 'mkdir -p "$HOME/linked" && ln -s "$HOME/keg/node" "$HOME/linked/node" && printf "#!/bin/sh\\n" > "$HOME/keg/pnpm" && chmod +x "$HOME/keg/pnpm"'
    const r = runCommon(`${setup}; PATH="$HOME/linked:/usr/bin:/bin"; use_node22; echo "code=$? $(command -v pnpm)"; print -r -- $PATH`, { bins: { keg: 22 } })
    const [first, second] = r.stdout.trim().split('\n')
    assert.equal(first, `code=0 ${fs.realpathSync(path.join(r.root, 'keg'))}/pnpm`, r.stderr)
    assert.ok(second?.startsWith(path.join(r.root, 'linked') + ':'), second)
  })

  it('use_rust: ~/.cargo/bin이 먼저, 그다음 PATH, 둘 다 없을 때만 Homebrew의 rustup 자리를 쓴다', () => {
    const put = (...dirs) => dirs.map((d) => `mkdir -p "$HOME/${d}" && printf "#!/bin/sh\\n" > "$HOME/${d}/cargo" && chmod +x "$HOME/${d}/cargo"`).join('; ')
    const run = (...dirs) => { const r = runCommon(`${put(...dirs)}; RW_RUST_FALLBACK="$HOME/none $HOME/keg"; use_rust; echo "$? $(command -v cargo)"`, { path: ['bin'] }); return r.stdout.trim().replace(`${r.root}/`, '') }
    assert.equal(run('.cargo/bin', 'bin', 'keg'), '0 .cargo/bin/cargo')
    assert.equal(run('bin', 'keg'), '0 bin/cargo')
    assert.equal(run('keg'), '0 keg/cargo')
    assert.equal(run('other'), '1')
  })

  it('base_path는 사용자 PATH를 앞에 두고 Homebrew · 시스템 폴더를 한 번씩만 뒤에 붙인다', () => {
    const r = runCommon('base_path; print -r -- $PATH', { bins: { mine: 22 }, path: ['mine'] })
    const parts = r.stdout.trim().split(':')
    assert.equal(parts[0], path.join(r.root, 'mine'))
    assert.ok(parts.indexOf('/opt/homebrew/bin') > 0, r.stdout)
    assert.equal(parts.filter((p) => p === '/usr/bin').length, 1, r.stdout)
  })

  it('say는 LANG이 ko로 시작하면 첫째, 아니면 둘째 말을 쓴다', () => {
    assert.equal(runCommon('say 안녕 hello', { env: { LANG: 'ko_KR.UTF-8' } }).stdout, '안녕\n')
    assert.equal(runCommon('say 안녕 hello', { env: { LANG: 'en_US.UTF-8' } }).stdout, 'hello\n')
    assert.equal(runCommon('say 안녕 hello', { env: { LANG: 'en_US.UTF-8', LC_ALL: 'ko_KR.UTF-8' } }).stdout, '안녕\n')
  })
})

describe('service.sh 백그라운드 실행기 (명세 162)', { skip: noZsh }, () => {
  // service.sh를 가짜 launchctl과 함께 사본으로 돌린다 (runBoxCommand와 같은 길)
  const place = () => {
    const root = tmp(), scripts = path.join(root, 'app/scripts'), config = path.join(root, '.config/research-workspace')
    for (const d of [scripts, config]) fs.mkdirSync(d, { recursive: true })
    fs.copyFileSync(common, path.join(scripts, 'common.sh'))
    fs.writeFileSync(path.join(scripts, 'service.sh'), fs.readFileSync(service, 'utf8').replace('#!/bin/zsh\n', '#!/bin/zsh\nlaunchctl() { return 1; }\n'))
    return { root, config }
  }
  /** @param {string} root @param {string[]} args */
  const run = (root, ...args) => spawnSync('/bin/zsh', [path.join(root, 'app/scripts/service.sh'), ...args], { encoding: 'utf8', env: { HOME: root, PATH: '/usr/bin:/bin', LANG: 'ko_KR.UTF-8' } })
  it('처음에는 꺼져 있고, on · off가 고른 것을 스위치 파일에 적는다', () => {
    const { root, config } = place(), at = path.join(config, 'agent-keeper'), now = () => run(root, 'keeper', 'status').stdout.trim()
    assert.equal(now(), '꺼짐')
    assert.equal(run(root, 'keeper', 'on').status, 0)
    assert.equal(fs.readFileSync(at, 'utf8'), 'on\n')
    assert.equal(fs.statSync(at).mode & 0o077, 0)
    assert.equal(now(), '켜짐')
    assert.equal(run(root, 'keeper', 'off').status, 0)
    assert.equal(fs.readFileSync(at, 'utf8'), 'off\n') // 지우지 않는다: 「끔을 고름」과 「고른 적 없음」을 가린다
    assert.equal(now(), '꺼짐')
    fs.writeFileSync(at, '') // 처음 방식으로 켠 파일
    assert.equal(now(), '켜짐')
    assert.equal(run(root, 'keeper', 'wrong').status, 1)
    fs.rmSync(at)
    fs.mkdirSync(at) // 적을 수 없는 자리
    assert.equal(run(root, 'keeper', 'on').status, 1)
  })
  it('고른 적 없는 컴퓨터의 처음 값이 앱과 같다', () => {
    const app = /KEEPER_DEFAULT = (true|false)/.exec(fs.readFileSync(path.join(path.dirname(service), '../apps/server/src/agentKeeper.ts'), 'utf8'))?.[1]
    const sh = /^KEEPER_FIRST=(on|off)$/m.exec(fs.readFileSync(service, 'utf8'))?.[1]
    assert.ok(app && sh)
    assert.equal(sh === 'on', app === 'true')
  })
  it('uninstall은 백그라운드 실행기만 끈다. 같은 번호를 쓰는 다른 프로그램은 그대로 둔다', async () => {
    const { root, config } = place(), js = path.join(root, 'keeper.mjs')
    fs.writeFileSync(js, 'setInterval(() => {}, 1000)')
    const keeper = spawn(process.execPath, [js]), other = spawn('sleep', ['30']), kids = [keeper, other]
    const gone = new Promise((r) => { keeper.on('exit', () => r(true)); setTimeout(() => r(false), 5000).unref() })
    kids.forEach((k, i) => { const d = path.join(config, 'keepers', `k${i}`); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'keeper.json'), JSON.stringify({ keeper: k.pid, agent: 1 })) })
    try {
      const r = run(root, 'uninstall')
      assert.equal(r.status, 0, r.stdout + r.stderr)
      assert.equal(await gone, true)
      assert.equal(other.exitCode, null)
      assert.equal(other.signalCode, null)
    } finally { for (const k of kids) k.kill('SIGKILL') }
  })
})
