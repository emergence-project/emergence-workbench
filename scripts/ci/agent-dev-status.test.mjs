// node --test scripts/ci/ — pnpm agent:dev-status가 다섯 절을 찍고, gh · 피드백 계산이 실패해도 나머지를 찍는지 (명세 7)
// gh는 PATH 앞에 둔 가짜로 흉내 내고, git은 임시 저장소를 쓴다. 네트워크를 쓰지 않는다.
import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, before, after } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const script = path.join(root, 'scripts/agent-dev-status.mjs')
let tmp, repo, bin

const check = (state) => ({ __typename: 'CheckRun', status: state === 'run' ? 'IN_PROGRESS' : 'COMPLETED', conclusion: state === 'run' ? '' : state })
const OPEN = [
  { number: 11, title: '실패한 PR', headRefName: 'a', autoMergeRequest: null, statusCheckRollup: [check('SUCCESS'), check('FAILURE'), check('run')] },
  { number: 12, title: '도는 PR', headRefName: 'b', autoMergeRequest: { mergeMethod: 'SQUASH' }, statusCheckRollup: [check('SUCCESS'), check('run')] },
  { number: 13, title: '통과한 PR', headRefName: 'c', autoMergeRequest: null, statusCheckRollup: [check('SUCCESS'), check('SKIPPED'), { __typename: 'StatusContext', state: 'SUCCESS' }] },
  { number: 14, title: '가'.repeat(100), headRefName: 'd', autoMergeRequest: null, statusCheckRollup: [] },
  // 새 실행이 앞 실행을 취소하고 통과했다. 취소된 것도 목록에 남는다 (12/22)
  { number: 15, title: '취소 뒤 통과한 PR', headRefName: 'e', autoMergeRequest: null, statusCheckRollup: [
    { ...check('SUCCESS'), name: 'protected', startedAt: '2026-12-20T02:00:00Z' }, { ...check('CANCELLED'), name: 'protected', startedAt: '2026-12-20T01:00:00Z' }] },
  { number: 16, title: '취소만 된 PR', headRefName: 'f', autoMergeRequest: null, statusCheckRollup: [{ ...check('CANCELLED'), name: 'check', startedAt: '2026-12-20T01:00:00Z' }] },
  { number: 17, title: '다시 돌려 실패한 PR', headRefName: 'g', autoMergeRequest: null, statusCheckRollup: [
    { ...check('SUCCESS'), name: 'check', startedAt: '2026-12-20T01:00:00Z' }, { ...check('FAILURE'), name: 'check', startedAt: '2026-12-20T02:00:00Z' }] },
  // 새 실행이 줄에 서 있어 시작한 때가 없다
  { number: 18, title: '다시 기다리는 PR', headRefName: 'h', autoMergeRequest: null, statusCheckRollup: [
    { ...check('run'), name: 'check', startedAt: '0001-01-01T00:00:00Z' }, { ...check('SUCCESS'), name: 'check', startedAt: '2026-12-20T01:00:00Z' }] },
]
const MERGED = [1, 2, 3, 4, 5, 6].map((n) => ({ number: 100 + n, title: `합친 것 ${n}`, mergedAt: `2026-12-0${n}T00:00:00Z` }))

before(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-dev-status-'))
  repo = path.join(tmp, 'repo')
  bin = path.join(tmp, 'bin')
  fs.mkdirSync(path.join(repo, '.agents/specs/archive'), { recursive: true })
  fs.mkdirSync(bin)
  fs.writeFileSync(path.join(repo, '.agents/specs/README.md'), '# 규칙\n')
  fs.writeFileSync(path.join(repo, '.agents/specs/archive/1-old.md'), '# 1 옛것\n\n**승인.** 예전\n')
  fs.writeFileSync(path.join(repo, '.agents/specs/2-yes.md'), '# 2 승인한 명세\n\n**승인.** 2026-12-11 「좋아」\n')
  fs.writeFileSync(path.join(repo, '.agents/specs/3-no.md'), '# 3 승인 전 명세\n\n**승인.**\n')
  fs.writeFileSync(path.join(repo, '.agents/specs/4-heading.md'), '# 4 절로 승인한 명세\n\n## 승인\n\n사용자 승인(12/13): 「승인」\n')
  fs.writeFileSync(path.join(repo, '.agents/specs/5-notyet.md'), '# 5 아직인 명세\n\n**승인.**\n승인 전. 조각마다 받는다.\n')
  // 날짜가 없으면 어떤 말이든 승인으로 보지 않는다
  fs.writeFileSync(path.join(repo, '.agents/specs/6-waiting.md'), '# 6 기다리는 명세\n\n**승인.** (사용자 승인을 기다린다)\n')
  fs.writeFileSync(path.join(repo, '.agents/specs/7-bullet.md'), '# 7 줄로 적은 명세\n\n## 승인\n\n- 승인 전 (12/20에 보임)\n')
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' })
  git('init', '-q', '-b', 'work')
  git('add', '-A')
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', '로컬에 받아 둔 커밋')
  git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  fs.writeFileSync(path.join(repo, 'changed.txt'), 'x')
  // 가짜 gh: FAKE_GH=fail이면 실패, 아니면 --state에 맞는 JSON
  fs.writeFileSync(path.join(tmp, 'open.json'), JSON.stringify(OPEN))
  fs.writeFileSync(path.join(tmp, 'merged.json'), JSON.stringify(MERGED))
  // GraphQL을 막은 곳(FAKE_GH=graphql)에서 REST로 받는 것
  fs.writeFileSync(path.join(tmp, 'rest-open.json'), JSON.stringify([
    { number: 21, title: 'REST 실패한 PR', head: { ref: 'e', sha: 'bad1' }, auto_merge: { merge_method: 'squash' } },
    { number: 22, title: 'REST 검사 못 받은 PR', head: { ref: 'f', sha: 'gone' }, auto_merge: null },
  ]))
  fs.writeFileSync(path.join(tmp, 'checks.json'), JSON.stringify({ check_runs: [{ status: 'completed', conclusion: 'success' }, { status: 'completed', conclusion: 'failure' }] }))
  fs.writeFileSync(path.join(tmp, 'rest-closed.json'), JSON.stringify([
    { number: 31, title: '닫기만 한 것', merged_at: null },
    { number: 32, title: 'REST 합친 것', merged_at: '2026-12-10T00:00:00Z' },
  ]))
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh
if [ "$FAKE_GH" = fail ]; then echo "error connecting to api.github.com" >&2; exit 1; fi
if [ "$FAKE_GH" = graphql ]; then
  case "$*" in
    "pr "*) echo "HTTP 403: GitHub GraphQL is not available" >&2; exit 1;;
    *"/commits/gone/"*) echo "HTTP 404: Not Found" >&2; exit 1;;
    *"/check-runs"*) cat "${tmp}/checks.json";;
    *"state=open"*) cat "${tmp}/rest-open.json";;
    *) cat "${tmp}/rest-closed.json";;
  esac
  exit 0
fi
case "$*" in *"--state open"*) cat "${tmp}/open.json";; *) cat "${tmp}/merged.json";; esac
`, { mode: 0o755 })
})
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

const run = ({ gh = 'ok', config = path.join(tmp, 'no-config') } = {}) => {
  const r = spawnSync(process.execPath, [script], { cwd: repo, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_GH: gh, RW_CONFIG_DIR: config, INIT_CWD: repo } })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout
}
const section = (out, name) => out.split(/\n(?=## )/).find((s) => s.startsWith(`## ${name}`)) ?? ''

test('절마다 나오고 CI 네 경우 · 자동 합치기 · 제목 자르기를 맞게 보인다', () => {
  const out = run()
  assert.match(out, /^# 개발 상태 \(.*다시 보기: `pnpm agent:dev-status`\)/)
  const open = section(out, '열린 PR')
  assert.match(open, /#11 실패한 PR · `a` · CI 실패\n/)
  assert.match(open, /#12 도는 PR · `b` · CI 도는 중 · 자동 합치기/)
  assert.match(open, /#13 통과한 PR · `c` · CI 통과\n/)
  assert.match(open, new RegExp(`#14 ${'가'.repeat(79)}… · \`d\` · CI 검사 없음`))
  const merged = section(out, '최근 합친 PR')
  assert.equal(merged.match(/^- #/gm).length, 5)
  assert.match(merged, /^- #106 합친 것 6 · 2026-12-06/m)
  assert.doesNotMatch(merged, /#101/)
  const specs = section(out, '진행 중인 명세')
  assert.match(specs, /`2-yes.md` 2 승인한 명세 · 승인함/)
  assert.match(specs, /`3-no.md` 3 승인 전 명세 · 승인 전/)
  assert.match(specs, /`4-heading.md` 4 절로 승인한 명세 · 승인함/)
  assert.match(specs, /`5-notyet.md` 5 아직인 명세 · 승인 전/)
  assert.match(open, /#15 취소 뒤 통과한 PR · `e` · CI 통과\n/)
  assert.match(open, /#16 취소만 된 PR · `f` · CI 취소됨\n/)
  assert.match(open, /#17 다시 돌려 실패한 PR · `g` · CI 실패\n/)
  assert.match(open, /#18 다시 기다리는 PR · `h` · CI 도는 중/)
  assert.match(specs, /`6-waiting.md` 6 기다리는 명세 · 승인 전/)
  assert.match(specs, /`7-bullet.md` 7 줄로 적은 명세 · 승인 전/)
  assert.doesNotMatch(specs, /README|옛것/)
  assert.equal(section(out, '피드백'), '', '피드백 폴더가 없으면 절을 뺀다')
  assert.match(section(out, '이 폴더'), /브랜치 `work` · 고친 파일 1개/)
})

test('gh가 안 되면 「받지 못함」과 로컬 기록을 찍고 나머지 절도 찍는다', () => {
  const out = run({ gh: 'fail' })
  assert.match(section(out, '열린 PR'), /받지 못함: error connecting/)
  const merged = section(out, '최근 합친 PR')
  assert.match(merged, /로컬 기록/)
  assert.match(merged, /로컬에 받아 둔 커밋/)
  assert.match(section(out, '진행 중인 명세'), /2-yes.md/)
  assert.match(section(out, '이 폴더'), /브랜치 `work`/)
})

test('피드백 수를 agent:feedback --peek에서 읽고, 계산이 실패해도 나머지를 찍는다', () => {
  const good = path.join(tmp, 'config-good')
  fs.cpSync(path.join(root, 'fixtures/sandbox-feedback'), path.join(good, 'personal/feedback'), { recursive: true })
  assert.match(section(run({ config: good }), '피드백'), /^## 피드백\n- 에이전트 차례 \d+ · 사용자 차례 \d+ · 전체 \d+/)
  const bad = path.join(tmp, 'config-bad')
  fs.mkdirSync(path.join(bad, 'personal/feedback'), { recursive: true })
  const out = run({ config: bad })
  assert.match(section(out, '피드백'), /받지 못함: /)
  assert.match(section(out, '열린 PR'), /#11/)
})

test('출력은 60줄을 넘지 않는다', () => {
  const many = Array.from({ length: 70 }, (_, i) => path.join(repo, `.agents/specs/${10 + i}-many.md`))
  for (const f of many) fs.writeFileSync(f, '# 많은 명세\n')
  try {
    const lines = run().trimEnd().split('\n')
    assert.equal(lines.length, 60)
    assert.match(String(lines.at(-1)), /줄 줄임/)
  } finally { for (const f of many) fs.rmSync(f) }
})

test('GraphQL을 막은 곳에서는 REST로 열린 PR · CI · 합친 PR을 받는다', () => {
  const out = run({ gh: 'graphql' })
  const open = section(out, '열린 PR')
  assert.match(open, /#21 REST 실패한 PR · `e` · CI 실패 · 자동 합치기/)
  assert.match(open, /#22 REST 검사 못 받은 PR · `f` · CI 받지 못함\n/)
  const merged = section(out, '최근 합친 PR')
  assert.match(merged, /^- #32 REST 합친 것 · 2026-12-10/m)
  assert.doesNotMatch(merged, /#31|로컬 기록/)
})
