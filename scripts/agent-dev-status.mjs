// pnpm agent:dev-status — 이 저장소의 지금 개발 상태(열린 PR · CI · 최근 합친 PR · 진행 중인 명세 · 피드백 차례 · 이 폴더)를 찍는다 (명세 7).
// 앱 서버 없이 돌고 아무것도 쓰지 않는다. 로컬 Claude Code의 대화 시작 훅(.claude/settings.json SessionStart)이 이 출력을 대화에 넣는다.
// 바깥 호출(gh 둘 · 피드백 계산)은 함께 돌리고 각각 5초에서 끊는다. 하나가 실패하면 그 절에 「받지 못함: 까닭」을 적고 나머지를 찍는다.
// gh pr list는 GraphQL을 쓴다. GraphQL을 막은 곳(클라우드 Claude Code 세션)에서는 같은 것을 REST(gh api)로 다시 받는다.
// 연구 저장소의 STATUS를 보이는 agent:status와는 다른 명령이다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
// 앱 문서 화면과 같은 함수로 읽는다 (명세 133). 아무것도 import하지 않는 .mjs라 설치 없이 돈다
import { linkSpecPrs, specApproval, specPrs } from '../packages/core/src/spec-doc.mjs'

const LIMIT_MS = 5000
const MAX_LINES = 60
const MAX_PRS = 20
const TITLE = 80

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const gitSync = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
// 이 폴더: 부른 곳의 git 저장소 맨 위(worktree면 그 worktree), 저장소 밖이면 이 스크립트의 저장소
const root = (() => { try { return gitSync(process.env.INIT_CWD ?? process.cwd(), 'rev-parse', '--show-toplevel') } catch { return path.resolve(scriptDir, '..') } })()

const run = (cmd, args, opts = {}) => new Promise((resolve) => {
  execFile(cmd, args, { cwd: root, encoding: 'utf8', timeout: LIMIT_MS, maxBuffer: 8 << 20, ...opts }, (err, stdout, stderr) => {
    if (!err) return resolve({ ok: true, out: stdout })
    // 까닭은 오류를 말하는 줄을 고른다 (node가 죽으면 마지막 줄은 「Node.js v22…」라 까닭이 보이지 않는다)
    const lines = String(stderr).split('\n').map((l) => l.trim()).filter((l) => l && !/^Node\.js v\d/.test(l))
    const why = err.killed ? `${LIMIT_MS / 1000}초 안에 끝나지 않음` : err.code === 'ENOENT' ? `${cmd} 없음` : ([...lines].reverse().find((l) => /error/i.test(l)) ?? lines.at(-1) ?? err.message).slice(0, 120)
    resolve({ ok: false, why, timedOut: Boolean(err.killed) })
  })
})

const clip = (s, n = TITLE) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

// CI: 하나라도 실패면 실패, 도는 것이 있으면 도는 중, 취소만 남았으면 취소됨, 검사가 없으면 검사 없음, 나머지는 통과(건너뜀 포함)
const FAIL = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])
// 같은 이름의 검사가 여럿이면 마지막에 시작한 것만 본다 (끝나지 않은 것은 시작한 때가 비어 있어도 가장 새것): 새 실행이 앞 실행을 취소하면(concurrency) 취소된 것이 목록에 남는다
const latest = (checks) => {
  const byName = new Map()
  const at = (c) => (c.status && c.status !== 'COMPLETED' ? '9' : String(c.startedAt ?? ''))
  for (const c of checks) {
    const name = c.__typename === 'StatusContext' ? `s:${c.context}` : c.name ? `c:${c.workflowName ?? ''}/${c.name}` : Symbol('이름 없음')
    const was = byName.get(name)
    if (!was || at(c) >= at(was)) byName.set(name, c)
  }
  return [...byName.values()]
}
const ciOf = (all) => {
  if (!all?.length) return '검사 없음'
  const checks = latest(all)
  const states = checks.map((c) => (c.__typename === 'StatusContext' ? (c.state === 'PENDING' || c.state === 'EXPECTED' ? 'run' : FAIL.has(c.state) ? 'fail' : 'ok')
    : c.status !== 'COMPLETED' ? 'run' : FAIL.has(c.conclusion) ? 'fail' : c.conclusion === 'CANCELLED' ? 'cancel' : 'ok'))
  return states.includes('fail') ? '실패' : states.includes('run') ? '도는 중' : states.includes('cancel') ? '취소됨' : '통과'
}

// REST로 받기: gh가 이 폴더의 원격에서 {owner}/{repo}를 채운다
const rest = async (url) => {
  const r = await run('gh', ['api', url])
  if (!r.ok) return r
  try { return { ok: true, data: JSON.parse(r.out) } } catch { return { ok: false, why: 'gh api 출력을 읽지 못함' } }
}
const REPO = 'repos/{owner}/{repo}'
// REST check-runs를 ciOf가 읽는 꼴(GraphQL의 CheckRun)로 바꾼다. 받지 못하면 null
const restChecks = (r) => (r.ok ? (r.data.check_runs ?? []).map((c) => ({ __typename: 'CheckRun', name: c.name, startedAt: c.started_at, status: String(c.status).toUpperCase(), conclusion: String(c.conclusion ?? '').toUpperCase() })) : null)

const openPrsRest = async () => {
  const r = await rest(`${REPO}/pulls?state=open&per_page=100`)
  if (!r.ok) return r
  const prs = r.data.sort((a, b) => b.number - a.number)
  const shown = await Promise.all(prs.slice(0, MAX_PRS).map(async (p) => ({
    number: p.number, title: p.title, headRefName: p.head?.ref ?? '?', autoMergeRequest: p.auto_merge, body: p.body, isCrossRepository: p.head?.repo?.full_name !== p.base?.repo?.full_name,
    statusCheckRollup: restChecks(await rest(`${REPO}/commits/${p.head?.sha}/check-runs?per_page=100`)),
  })))
  return { ok: true, prs: [...shown, ...prs.slice(MAX_PRS).map((p) => ({ number: p.number, title: p.title, headRefName: p.head?.ref ?? '?', body: p.body, isCrossRepository: p.head?.repo?.full_name !== p.base?.repo?.full_name }))] }
}

// 열린 PR 목록 (「열린 PR」과 「진행 중인 명세」가 함께 쓴다). 받지 못하면 까닭
const readOpen = async () => {
  const r = await run('gh', ['pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,title,headRefName,statusCheckRollup,autoMergeRequest,body,isCrossRepository,files'])
  if (r.ok) return { ok: true, prs: JSON.parse(r.out) }
  const alt = r.timedOut ? r : await openPrsRest()
  return alt.ok ? alt : { ok: false, why: r.why }
}
const openLines = (r) => {
  if (!r.ok) return [`받지 못함: ${r.why}`]
  const prs = [...r.prs].sort((a, b) => b.number - a.number)
  if (!prs.length) return ['없음']
  const lines = prs.slice(0, MAX_PRS).map((p) => `- #${p.number} ${clip(p.title)} · \`${p.headRefName}\` · CI ${p.statusCheckRollup === null ? '받지 못함' : ciOf(p.statusCheckRollup)}${p.autoMergeRequest ? ' · 자동 합치기' : ''}`)
  if (prs.length > MAX_PRS) lines.push(`- 그 밖에 ${prs.length - MAX_PRS}개`)
  return lines
}

const mergedPrs = async () => {
  const r = await run('gh', ['pr', 'list', '--state', 'merged', '--limit', '20', '--json', 'number,title,mergedAt'])
  if (r.ok) {
    const prs = JSON.parse(r.out).sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt)).slice(0, 5)
    return prs.length ? prs.map((p) => `- #${p.number} ${clip(p.title)} · ${p.mergedAt.slice(0, 10)}`) : ['없음']
  }
  if (!r.timedOut) {
    const alt = await rest(`${REPO}/pulls?state=closed&sort=updated&direction=desc&per_page=50`)
    if (alt.ok) {
      const prs = alt.data.filter((p) => p.merged_at).sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at)).slice(0, 5)
      return prs.length ? prs.map((p) => `- #${p.number} ${clip(p.title)} · ${p.merged_at.slice(0, 10)}`) : ['없음']
    }
  }
  // gh가 안 되면 로컬에 받아 둔 origin/main 기록으로 대신한다 (받은 때까지만 맞다)
  const local = await run('git', ['log', '--first-parent', '-5', '--format=%h%x09%cs%x09%s', 'origin/main'])
  if (!local.ok) return [`받지 못함: ${r.why}`]
  return [`받지 못함: ${r.why} — 로컬 기록(origin/main)`, ...local.out.trim().split('\n').filter(Boolean).map((l) => { const [h, d, s] = l.split('\t'); return `- ${h} ${clip(s)} · ${d}` })]
}

// 진행 중인 명세: .agents/specs/에서 README.md와 archive/를 뺀 파일
// 열린 PR이 맡은 명세는 앱 문서 화면과 같은 함수로 「진행 중」이라 적는다. fork의 PR은 세지 않는다 (저장소가 공개라 누구나 연다)
const specLines = (dir, open) => {
  let files
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort() } catch { return ['없음'] }
  if (!files.length) return ['없음']
  const prs = linkSpecPrs((open.ok ? open.prs : []).map((p) => ({ number: p.number, title: p.title, branch: p.headRefName, state: 'open', body: p.body, trusted: !p.isCrossRepository, files: (p.files ?? []).map((x) => x.path) })), files.map((f) => `.agents/specs/${f}`))
  return files.map((f) => {
    const text = fs.readFileSync(path.join(dir, f), 'utf8')
    const title = /^# (.+)$/m.exec(text)?.[1] ?? f
    const { approved } = specApproval(text), held = specPrs(`.agents/specs/${f}`, prs).map((p) => `#${p.number}`).join(' ')
    return `- \`${f}\` ${clip(title)} · ${!approved ? '승인 전' : held ? '진행 중' : '승인함'}${held && ` · ${held}`}`
  })
}

// 에이전트 차례인 피드백 수: agent:feedback --peek과 같은 계산. 폴더가 없으면 이 절을 뺀다
const feedback = async () => {
  const configDir = process.env.RW_CONFIG_DIR ?? path.join(os.homedir(), '.config/research-workspace')
  const dir = path.join(configDir, 'personal', 'feedback')
  if (!fs.existsSync(dir)) return null
  const r = await run(process.execPath, [path.join(scriptDir, 'agent-feedback.mjs'), dir, '--peek'], { env: { ...process.env, INIT_CWD: root } })
  if (!r.ok) return [`받지 못함: ${r.why}`]
  const m = /^# 에이전트 차례 (\d+) · 사용자 차례 (\d+) · 전체 (\d+)/m.exec(r.out)
  if (!m) return ['받지 못함: agent:feedback 출력을 읽지 못함']
  return [`- 에이전트 차례 ${m[1]} · 사용자 차례 ${m[2]} · 전체 ${m[3]} (처리하려면 \`pnpm agent:feedback ${dir.replace(os.homedir(), '~')}\`)`]
}

const here = () => {
  try {
    const branch = gitSync(root, 'branch', '--show-current') || '(브랜치 없음)'
    const changed = gitSync(root, 'status', '--porcelain').split('\n').filter(Boolean).length
    const trees = gitSync(root, 'worktree', 'list').split('\n').filter(Boolean).map((l) => `  - ${l.replace(/\s+/g, ' ')}`)
    return [`- 브랜치 \`${branch}\` · 고친 파일 ${changed}개`, `- worktree ${trees.length}개`, ...trees]
  } catch (e) { return [`받지 못함: ${String(e.message).split('\n')[0]}`] }
}

const [open, merged, fb] = await Promise.all([readOpen().catch((e) => ({ ok: false, why: e.message })), mergedPrs().catch((e) => [`받지 못함: ${e.message}`]), feedback().catch((e) => [`받지 못함: ${e.message}`])])
const sections = [
  ['열린 PR', openLines(open)],
  ['최근 합친 PR', merged],
  ['진행 중인 명세 (.agents/specs/)', specLines(path.join(root, '.agents/specs'), open)],
  ...(fb ? [['피드백', fb]] : []),
  ['이 폴더', here()],
]
const stamp = new Date().toLocaleString('sv-SE', { hour12: false }).slice(0, 16)
const lines = [`# 개발 상태 (${stamp}에 뽑음 · 다시 보기: \`pnpm agent:dev-status\`)`]
for (const [name, body] of sections) lines.push('', `## ${name}`, ...body)
if (lines.length > MAX_LINES) lines.splice(MAX_LINES - 1, Infinity, `… ${lines.length - MAX_LINES + 1}줄 줄임 (\`pnpm agent:dev-status\`로 다시 보기)`)
console.log(lines.join('\n'))
