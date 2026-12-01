// node --test scripts/remote/ — 서비스 등록(scripts/service.sh)의 기다리기 · 다시 시도와 설치(scripts/install.sh)가 서비스 실패를 알리는지 본다.
// 진짜 launchctl은 부르지 않는다: service.sh를 source해 launchctl · sleep을 가짜 함수로 덮고(함수가 명령보다 먼저), install.sh는 임시 HOME의 가짜 앱 폴더에서 돌린다
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'

const here = path.dirname(new URL(import.meta.url).pathname)
const service = path.resolve(here, '../service.sh')
const install = path.resolve(here, '../install.sh')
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
  const r = spawnSync('/bin/zsh', ['-c', script], { encoding: 'utf8', env: { HOME: root, PATH: '/usr/bin:/bin' } })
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

/**
 * 임시 HOME 안에 가짜 앱 폴더를 만들어 install.sh를 돌린다. service.sh · make-app.sh는 가짜 스크립트이고,
 * pnpm · node · open · sleep · uname은 가짜 함수다. serviceExit는 service.sh의 하위 명령마다 끝 코드
 */
function runInstall(serviceExit) {
  const root = tmp()
  const repo = path.join(root, 'app')
  fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true })
  fs.copyFileSync(install, path.join(repo, 'scripts/install.sh'))
  const log = path.join(root, 'calls.txt')
  const cases = Object.entries(serviceExit).map(([k, v]) => `  ${k}) exit ${v} ;;`).join('\n')
  fs.writeFileSync(path.join(repo, 'scripts/service.sh'), `echo "service $1" >> ${JSON.stringify(log)}\ncase "$1" in\n${cases}\nesac\n`)
  fs.writeFileSync(path.join(repo, 'scripts/make-app.sh'), `echo "make-app" >> ${JSON.stringify(log)}\n`)
  const script = `
calls=${JSON.stringify(log)}
uname() { echo Darwin }
node() { case "$1" in -e) printf 22 ;; -v) echo v22 ;; esac }
pnpm() { echo "pnpm $*" >> "$calls"; [ "$1" = -v ] && echo 12; return 0 }
open() { echo "open" >> "$calls" }
sleep() { echo "sleep $1" >> "$calls" }
source ${JSON.stringify(path.join(repo, 'scripts/install.sh'))} --no-dock --no-agents --no-desktop
`
  const r = spawnSync('/bin/zsh', ['-c', script], { encoding: 'utf8', env: { HOME: root, PATH: '/usr/bin:/bin' } })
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
`], { encoding: 'utf8', env: { HOME: path.dirname(r.repo), PATH: '/usr/bin:/bin' } })
    assert.notEqual(again.status, 0, again.stdout + again.stderr)
    assert.match(again.stdout, /설치가 「4\. 앱」 단계에서 멈췄습니다/)
    assert.match(again.stdout, /✓ 서비스 등록/)
  })
})
