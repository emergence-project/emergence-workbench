// node --test scripts/ci/ — pnpm agent:dev-status가 갈래마다 다섯 줄을 찍고, gh · 피드백 계산이 실패해도 나머지를 찍는지, 앱이 켜져 있으면 앱의 글을 그대로 찍는지 (명세 7 · 133)
// gh는 PATH 앞에 둔 가짜로 흉내 내고, git은 임시 저장소를 쓴다. 네트워크를 쓰지 않는다. 앱의 글과 같은지는 apps/server/src/devStatus.test.ts가 본다.
import assert from 'node:assert/strict'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test, before, after } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ciOf } from '../../packages/core/src/dev-status.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const script = path.join(root, 'scripts/agent-dev-status.mjs')
let tmp, repo, bin

const now = new Date().toISOString()
const check = (state) => ({ __typename: 'CheckRun', status: state === 'run' ? 'IN_PROGRESS' : 'COMPLETED', conclusion: state === 'run' ? '' : state })
const pr = (number, o) => ({ number, title: `PR ${number}`, headRefName: `b${number}`, headRefOid: '', author: { login: 'me' }, isCrossRepository: false, files: [], updatedAt: now, url: `https://github.com/o/r/pull/${number}`, body: '', isDraft: false, autoMergeRequest: null, statusCheckRollup: [], ...o })
const OPEN = [
  pr(11, { title: '실패한 PR', statusCheckRollup: [check('SUCCESS'), check('FAILURE'), check('run')] }),
  pr(12, { title: '도는 PR', autoMergeRequest: { mergeMethod: 'SQUASH' }, statusCheckRollup: [check('SUCCESS'), check('run')] }),
  pr(13, { title: '남이 연 PR', author: { login: 'other' } }),
  pr(14, { title: '맡은 PR', body: '명세: .agents/specs/2-yes.md · PR 1' }),
  pr(15, { title: '이 폴더에서 고친 명세의 PR', body: '명세: .agents/specs/3-no.md · PR 1' }),
]

before(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-dev-status-'))
  repo = path.join(tmp, 'repo')
  bin = path.join(tmp, 'bin')
  fs.mkdirSync(path.join(repo, '.agents/specs/archive'), { recursive: true })
  fs.mkdirSync(bin)
  const spec = (f, text) => fs.writeFileSync(path.join(repo, '.agents/specs', f), text)
  spec('README.md', '# 규칙\n')
  spec('archive/1-old.md', '# 1 옛것\n\n**승인.** 예전\n')
  spec('2-yes.md', '# 2 승인한 명세\n\n**승인.** 2026-12-11 「좋아」\n')
  spec('3-no.md', '# 3 승인 전 명세\n\n**승인.**\n')
  spec('4-heading.md', '# 4 절로 승인한 명세\n\n## 승인\n\n사용자 승인(12/13): 「승인」\n')
  spec('5-notyet.md', '# 5 아직인 명세\n\n**승인.**\n승인 전. 조각마다 받는다.\n')
  // 날짜가 없으면 어떤 말이든 승인으로 보지 않는다
  spec('6-waiting.md', '# 6 기다리는 명세\n\n**승인.** (사용자 승인을 기다린다)\n')
  spec('7-bullet.md', '# 7 줄로 적은 명세\n\n## 승인\n\n- 승인 전 (12/20에 보임)\n')
  fs.writeFileSync(path.join(repo, '.agents/todo.md'), `# 할 일\n\n## 다음\n\n${[1, 2, 3, 4, 5, 6, 7].map((n) => `- **8${n} 할 일 ${n}.**`).join('\n')}\n`)
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' })
  git('init', '-q', '-b', 'work')
  git('add', '-A')
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', '합친 것 (#1)')
  git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  fs.writeFileSync(path.join(repo, 'changed.txt'), 'x')
  // 이 폴더에서만 고친 글: 상태는 main에서 읽고, 고침은 「이 폴더의 초안」에 보인다
  spec('3-no.md', '# 3 여기서 승인으로 고친 명세\n\n**승인.** 2026-12-11 「좋아」\n')
  // 가짜 gh: FAKE_GH=fail이면 실패, graphql이면 pr list만 실패, nouser면 계정만 실패
  fs.writeFileSync(path.join(tmp, 'open.json'), JSON.stringify(OPEN))
  const mine = { full_name: 'o/r' }
  fs.writeFileSync(path.join(tmp, 'rest-open.json'), JSON.stringify([
    { number: 21, title: 'REST 실패한 PR', user: { login: 'me' }, head: { ref: 'e', sha: 'bad1', repo: mine }, base: { repo: mine }, html_url: 'https://github.com/o/r/pull/21', updated_at: now, auto_merge: { merge_method: 'squash' } },
    { number: 22, title: 'REST 검사 못 받은 PR', user: { login: 'me' }, head: { ref: 'f', sha: 'gone', repo: mine }, base: { repo: mine }, html_url: 'https://github.com/o/r/pull/22', updated_at: now, auto_merge: null },
    { number: 24, title: 'REST 파일 못 받은 PR', user: { login: 'me' }, head: { ref: 'g', sha: 'bad1', repo: mine }, base: { repo: mine }, html_url: 'https://github.com/o/r/pull/24', updated_at: now, auto_merge: null },
    { number: 23, title: 'REST fork의 PR', user: { login: 'me' }, head: { ref: 'f', sha: 'x', repo: { full_name: 'z/r' } }, base: { repo: mine }, html_url: 'https://github.com/o/r/pull/23', updated_at: now, auto_merge: null },
  ]))
  fs.writeFileSync(path.join(tmp, 'checks.json'), JSON.stringify({ check_runs: [{ status: 'completed', conclusion: 'success' }, { status: 'completed', conclusion: 'failure' }] }))
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh
if [ "$FAKE_GH" = fail ]; then echo "error connecting to api.github.com" >&2; exit 1; fi
case "$*" in
  "pr "*) if [ "$FAKE_GH" = graphql ]; then echo "HTTP 403: GitHub GraphQL is not available" >&2; exit 1; fi; cat "${tmp}/open.json";;
  "api user"*) if [ "$FAKE_GH" = nouser ]; then exit 1; fi; echo me;;
  *"/pulls/24/files"*) echo "HTTP 502" >&2; exit 1;;
  *"/commits/gone/"*) echo "HTTP 404: Not Found" >&2; exit 1;;
  *"/check-runs"*) cat "${tmp}/checks.json";;
  *"/files"*) echo '[{"filename":"apps/x.ts"}]';;
  *"state=open"*) cat "${tmp}/rest-open.json";;
  *) exit 1;;
esac
`, { mode: 0o755 })
})
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

const env = ({ gh = 'ok', config = path.join(tmp, 'no-config') } = {}) => ({ ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_GH: gh, RW_CONFIG_DIR: config, INIT_CWD: repo })
const run = (o = {}, args = []) => {
  const r = spawnSync(process.execPath, [script, ...args], { cwd: repo, encoding: 'utf8', env: env(o) })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout
}
const group = (out, name) => out.split(/\n(?=##+ )/).find((s) => s.startsWith(`### ${name} (`)) ?? ''
const section = (out, name) => out.split(/\n(?=## )/).find((s) => s.startsWith(`## ${name}`)) ?? ''

test('CI: 하나라도 실패면 실패, 다시 돌린 검사는 마지막 것만 본다', () => {
  const at = (h) => `2026-12-20T0${h}:00:00Z`
  assert.equal(ciOf([check('SUCCESS'), check('FAILURE'), check('run')]), 'fail')
  assert.equal(ciOf([check('SUCCESS'), check('run')]), 'run')
  assert.equal(ciOf([check('SUCCESS'), check('SKIPPED'), { __typename: 'StatusContext', state: 'SUCCESS' }]), 'ok')
  assert.equal(ciOf([]), 'none')
  assert.equal(ciOf(null), null)
  // 새 실행이 앞 실행을 취소하고 통과했다. 취소된 것도 목록에 남는다 (12/22)
  assert.equal(ciOf([{ ...check('SUCCESS'), name: 'protected', startedAt: at(2) }, { ...check('CANCELLED'), name: 'protected', startedAt: at(1) }]), 'ok')
  assert.equal(ciOf([{ ...check('CANCELLED'), name: 'check', startedAt: at(1) }]), 'cancel')
  assert.equal(ciOf([{ ...check('SUCCESS'), name: 'check', startedAt: at(1) }, { ...check('FAILURE'), name: 'check', startedAt: at(2) }]), 'fail')
  // 새 실행이 줄에 서 있어 시작한 때가 없다
  assert.equal(ciOf([{ ...check('run'), name: 'check', startedAt: '0001-01-01T00:00:00Z' }, { ...check('SUCCESS'), name: 'check', startedAt: at(1) }]), 'run')
})

test('앱 없이 갈래마다 모으고, 상태는 이 폴더가 아니라 origin/main에서 읽는다', () => {
  const out = run()
  assert.match(out, /^# 개발 현황\n/)
  assert.match(out, /앱 없이 모음: 대화와 그 물음은 빠짐/)
  assert.match(group(out, '만드는 명세'), /- 2 승인한 명세 \(.*PR #14/)
  const loose = group(out, '명세 없이 열린 PR')
  assert.match(loose, /- 실패한 PR \(PR #11 · CI 실패/)
  assert.match(loose, /- 도는 PR \(PR #12 · CI 도는 중 · 자동 합치기/)
  assert.match(loose, /다른 계정이 연 PR 1개/)
  assert.doesNotMatch(out, /남이 연 PR/)
  assert.match(group(out, '승인한 명세'), /4 절로 승인한 명세/)
  for (const n of [3, 5, 6, 7]) assert.match(group(out, '쓰는 명세'), new RegExp(`^- ${n} `, 'm'))
  assert.doesNotMatch(out, /옛것/)
  assert.match(section(out, '최근 합친 것'), /- 합친 것 \(PR #1 · /)
  assert.equal(group(out, '피드백'), '', '피드백 폴더가 없으면 뺀다')
  assert.match(section(out, '이 폴더'), /브랜치 `work` · 고친 파일 2개/)
  assert.match(group(out, '이 폴더의 초안'), /- 3 여기서 승인으로 고친 명세 \(진행 중/)
})

test('갈래마다 다섯 줄을 넘지 않고, 갈래 이름을 주면 모두 준다', () => {
  const todo = group(run(), '할 일')
  assert.equal(todo.match(/^- /gm)?.length, 5)
  assert.match(todo, /외 2개: `pnpm agent:dev-status "할 일"`/)
  assert.equal(run({}, ['할', '일']).match(/^- /gm)?.length, 7)
  const bad = spawnSync(process.execPath, [script, '없는 갈래'], { cwd: repo, encoding: 'utf8', env: env() })
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /있는 갈래: .*정할 것/)
})

test('gh가 안 되면 까닭을 적고 저장소의 글로 나머지를 찍는다', () => {
  const out = run({ gh: 'fail' })
  assert.match(out, /열린 PR을 받지 못함: error connecting.* — 열린 PR은 빠짐/)
  assert.match(section(out, '최근 합친 것'), /합친 것/)
  assert.match(group(out, '이 폴더의 초안'), /상태가 다를 수 있음: error connecting/)
})

test('열린 PR이나 계정을 모르면 맡은 명세를 시작할 수 있는 일로 보이지 않고 까닭을 적는다', () => {
  for (const gh of ['fail', 'nouser']) {
    const out = run({ gh }), approved = group(out, '승인한 명세')
    assert.match(approved, /^### 승인한 명세 \(모름\)\n열린 PR을 받지 못해 이 명세 2개를 누가 맡았는지 모릅니다/, gh)
    assert.doesNotMatch(section(out, '시작할 수 있는 일'), /2 승인한 명세/, gh)
  }
  assert.match(run({ gh: 'nouser' }), /이 컴퓨터의 GitHub 계정을 알 수 없음/)
  assert.doesNotMatch(run(), /모름/)
})

test('GraphQL을 막은 곳에서는 REST로 열린 PR과 CI를 받는다', () => {
  const out = run({ gh: 'graphql' }), loose = group(out, '명세 없이 열린 PR')
  assert.match(loose, /- REST 파일 못 받은 PR \(PR #24 · .*고치는 파일: 받지 못함\)/)
  assert.match(group(out, '승인한 명세'), /열린 PR 1개의 바뀐 파일을 받지 못해/)
  assert.match(loose, /- REST 실패한 PR \(PR #21 · CI 실패 · 자동 합치기 · 고치는 파일: x\.ts\)/)
  assert.match(loose, /- REST 검사 못 받은 PR \(PR #22 · CI 받지 못함/)
  assert.match(loose, /다른 계정이 연 PR 1개/)
})

test('피드백 수를 agent:feedback --peek에서 읽고, 계산이 실패해도 나머지를 찍는다', () => {
  const good = path.join(tmp, 'config-good')
  fs.cpSync(path.join(root, 'fixtures/sandbox-feedback'), path.join(good, 'personal/feedback'), { recursive: true })
  assert.match(group(run({ config: good }), '피드백'), /에이전트 차례인 피드백 \d+개/)
  const bad = path.join(tmp, 'config-bad')
  fs.mkdirSync(path.join(bad, 'personal/feedback'), { recursive: true })
  const out = run({ config: bad })
  assert.match(section(out, '이 폴더'), /피드백 수를 받지 못함: /)
  assert.match(group(out, '명세 없이 열린 PR'), /#11/)
})

test('앱이 켜져 있으면 열쇠를 들고 앱에 물어 그 글을 그대로 찍고, 옛 앱이면 스스로 모은다', async () => {
  const seen = []
  let status = 200
  const server = http.createServer((req, res) => { seen.push([req.url, req.headers['x-rw-key']]); res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ text: '# 개발 현황\n\n앱이 준 글' })) })
  await new Promise((r) => { server.listen(0, '127.0.0.1', () => r(undefined)) })
  const at = server.address(), port = typeof at === 'object' ? at?.port : 0
  const config = path.join(tmp, 'config-app')
  fs.mkdirSync(config)
  const info = (url) => fs.writeFileSync(path.join(config, 'server.json'), JSON.stringify({ url, key: 'k', pid: 1 }))
  const ask = (args = []) => new Promise((resolve) => { let out = ''; const p = spawn(process.execPath, [script, ...args], { cwd: repo, env: env({ config }) }); p.stdout.on('data', (d) => { out += d }); p.on('close', () => resolve(out)) })
  try {
    info(`http://127.0.0.1:${port}`)
    const given = await ask()
    assert.match(given, /^# 개발 현황\n\n앱이 준 글\n\n## 이 폴더/)
    // 앱이 글을 줘도 이 폴더의 초안은 같은 PR로 상태를 읽는다
    assert.match(group(given, '이 폴더의 초안'), /- 3 여기서 승인으로 고친 명세 \(진행 중/)
    assert.equal(await ask(['정할 것']), '# 개발 현황\n\n앱이 준 글\n')
    assert.deepEqual(seen, [['/api/app-docs/status', 'k'], [`/api/app-docs/status?name=${encodeURIComponent('정할 것').replace('%20', '+')}`, 'k']])
    status = 404
    assert.match(await ask(), /앱 없이 모음/)
    // 이 컴퓨터가 아닌 주소에는 열쇠를 보내지 않는다
    info('http://example.invalid:1')
    assert.match(await ask(), /앱 없이 모음/)
  } finally { server.close() }
})
