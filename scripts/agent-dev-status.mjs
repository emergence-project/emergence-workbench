// pnpm agent:dev-status — 이 저장소의 지금 개발 상태(열린 PR · CI · 최근 합친 PR · 진행 중인 명세 · 피드백 차례 · 이 폴더)를 찍는다 (명세 7).
// 앱 서버 없이 돌고 아무것도 쓰지 않는다. 로컬 Claude Code의 대화 시작 훅(.claude/settings.json SessionStart)이 이 출력을 대화에 넣는다.
// 바깥 호출(gh 둘 · 피드백 계산)은 함께 돌리고 각각 5초에서 끊는다. 하나가 실패하면 그 절에 「받지 못함: 까닭」을 적고 나머지를 찍는다.
// 연구 저장소의 STATUS를 보이는 agent:status와는 다른 명령이다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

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
    const why = err.killed ? `${LIMIT_MS / 1000}초 안에 끝나지 않음` : err.code === 'ENOENT' ? `${cmd} 없음` : (String(stderr).trim().split('\n').pop() || err.message).slice(0, 120)
    resolve({ ok: false, why })
  })
})

const clip = (s, n = TITLE) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

// CI: 하나라도 실패면 실패, 도는 것이 있으면 도는 중, 검사가 없으면 검사 없음, 나머지는 통과(건너뜀 포함)
const FAIL = new Set(['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])
const ciOf = (checks) => {
  if (!checks?.length) return '검사 없음'
  const states = checks.map((c) => (c.__typename === 'StatusContext' ? (c.state === 'PENDING' || c.state === 'EXPECTED' ? 'run' : FAIL.has(c.state) ? 'fail' : 'ok')
    : c.status !== 'COMPLETED' ? 'run' : FAIL.has(c.conclusion) ? 'fail' : 'ok'))
  return states.includes('fail') ? '실패' : states.includes('run') ? '도는 중' : '통과'
}

const openPrs = async () => {
  const r = await run('gh', ['pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,title,headRefName,statusCheckRollup,autoMergeRequest'])
  if (!r.ok) return [`받지 못함: ${r.why}`]
  const prs = JSON.parse(r.out).sort((a, b) => b.number - a.number)
  if (!prs.length) return ['없음']
  const lines = prs.slice(0, MAX_PRS).map((p) => `- #${p.number} ${clip(p.title)} · \`${p.headRefName}\` · CI ${ciOf(p.statusCheckRollup)}${p.autoMergeRequest ? ' · 자동 합치기' : ''}`)
  if (prs.length > MAX_PRS) lines.push(`- 그 밖에 ${prs.length - MAX_PRS}개`)
  return lines
}

const mergedPrs = async () => {
  const r = await run('gh', ['pr', 'list', '--state', 'merged', '--limit', '20', '--json', 'number,title,mergedAt'])
  if (r.ok) {
    const prs = JSON.parse(r.out).sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt)).slice(0, 5)
    return prs.length ? prs.map((p) => `- #${p.number} ${clip(p.title)} · ${p.mergedAt.slice(0, 10)}`) : ['없음']
  }
  // gh가 안 되면 로컬에 받아 둔 origin/main 기록으로 대신한다 (받은 때까지만 맞다)
  const local = await run('git', ['log', '--first-parent', '-5', '--format=%h%x09%cs%x09%s', 'origin/main'])
  if (!local.ok) return [`받지 못함: ${r.why}`]
  return [`받지 못함: ${r.why} — 로컬 기록(origin/main)`, ...local.out.trim().split('\n').filter(Boolean).map((l) => { const [h, d, s] = l.split('\t'); return `- ${h} ${clip(s)} · ${d}` })]
}

// 진행 중인 명세: .agents/specs/에서 README.md와 archive/를 뺀 파일. **승인.** 뒤에 글이 있으면 승인한 것
const specLines = (dir) => {
  let files
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort() } catch { return ['없음'] }
  if (!files.length) return ['없음']
  return files.map((f) => {
    const text = fs.readFileSync(path.join(dir, f), 'utf8')
    const title = /^# (.+)$/m.exec(text)?.[1] ?? f
    const approved = /^\*\*승인\.\*\*[ \t]*\S/m.test(text)
    return `- \`${f}\` ${clip(title)} · ${approved ? '승인함' : '승인 전'}`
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

const [open, merged, fb] = await Promise.all([openPrs().catch((e) => [`받지 못함: ${e.message}`]), mergedPrs().catch((e) => [`받지 못함: ${e.message}`]), feedback().catch((e) => [`받지 못함: ${e.message}`])])
const sections = [
  ['열린 PR', open],
  ['최근 합친 PR', merged],
  ['진행 중인 명세 (.agents/specs/)', specLines(path.join(root, '.agents/specs'))],
  ...(fb ? [['피드백', fb]] : []),
  ['이 폴더', here()],
]
const stamp = new Date().toLocaleString('sv-SE', { hour12: false }).slice(0, 16)
const lines = [`# 개발 상태 (${stamp}에 뽑음 · 다시 보기: \`pnpm agent:dev-status\`)`]
for (const [name, body] of sections) lines.push('', `## ${name}`, ...body)
if (lines.length > MAX_LINES) lines.splice(MAX_LINES - 1, Infinity, `… ${lines.length - MAX_LINES + 1}줄 줄임 (\`pnpm agent:dev-status\`로 다시 보기)`)
console.log(lines.join('\n'))
