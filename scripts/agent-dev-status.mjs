// pnpm agent:dev-status [갈래 이름] — 앱 개발의 지금 상태(하는 중 · 사용자 차례 · 시작할 수 있는 일 · 기다리는 일 · 최근 합친 것)를 찍는다 (명세 7 · 133).
// 앱이 켜져 있으면 앱에 묻고(앱 문서의 「개발 현황」과 같은 글), 아니면 스스로 모은다(dev-status-gather.mjs). 아무것도 쓰지 않는다.
// 로컬 Claude Code의 대화 시작 훅(.claude/settings.json SessionStart)이 이 출력을 대화에 넣는다. 그래서 바깥 호출을 모두 UNTIL 안에 끝낸다.
// 연구 저장소의 STATUS를 보이는 agent:status와는 다른 명령이다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readSpecDoc } from '../packages/core/src/spec-doc.mjs'
import { devStatusText, STATUS_ROWS, statusNames } from '../packages/core/src/dev-status.mjs'
import { gather, MAIN, MAX_TEXT, runner, specLinks } from './dev-status-gather.mjs'

const UNTIL = Date.now() + 13_000
const APP_MS = 4000
const name = process.argv.slice(2).filter((a) => a !== '--').join(' ').replace(/[「」]/g, '').trim()

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const gitSync = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trimEnd()
// 이 폴더: 부른 곳의 git 저장소 맨 위(worktree면 그 worktree), 저장소 밖이면 이 스크립트의 저장소
const root = (() => { try { return gitSync(process.env.INIT_CWD ?? process.cwd(), 'rev-parse', '--show-toplevel') } catch { return path.resolve(scriptDir, '..') } })()
const configDir = process.env.RW_CONFIG_DIR ?? path.join(os.homedir(), '.config/research-workspace')
const run = runner(root, UNTIL)

/** 켜진 앱의 답. 앱이 없거나, 이 화면이 없는 옛 앱이거나, 늦으면 undefined. 이 컴퓨터의 주소로만 묻는다 */
async function askApp() {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(configDir, 'server.json'), 'utf8')), url = new URL('/api/app-docs/status', info.url)
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return undefined
    if (name) url.searchParams.set('name', name)
    const r = await fetch(url, { headers: { ...(info.key && { 'x-rw-key': info.key }) }, signal: AbortSignal.timeout(APP_MS), redirect: 'error' })
    const text = r.ok ? (await r.json()).text : undefined
    return typeof text === 'string' ? text : undefined
  } catch { return undefined }
}

/** 에이전트 차례인 피드백 수: agent:feedback --peek과 같은 계산. 폴더가 없으면 null */
async function feedbackTurns() {
  const dir = path.join(configDir, 'personal', 'feedback')
  if (!fs.existsSync(dir)) return { n: null }
  const r = await run(process.execPath, [path.join(scriptDir, 'agent-feedback.mjs'), dir, '--peek'], { env: { ...process.env, INIT_CWD: root } })
  const m = r.ok && /^# 에이전트 차례 (\d+) · /m.exec(r.out)
  return m ? { n: Number(m[1]) } : { n: null, why: r.ok ? 'agent:feedback 출력을 읽지 못함' : r.why }
}

/** 이 폴더: 브랜치와, main과 다르게 고친 명세 · 목표. 상태는 main에서 읽으므로 이 폴더의 고침은 여기에만 보인다 */
async function here(links) {
  try {
    const branch = gitSync(root, 'branch', '--show-current') || '(브랜치 없음)'
    const changed = gitSync(root, 'status', '--porcelain').split('\n').filter(Boolean).length
    const trees = gitSync(root, 'worktree', 'list').split('\n').filter(Boolean).length
    const out = [`- 브랜치 \`${branch}\` · 고친 파일 ${changed}개 · worktree ${trees}개`]
    let drafts = []
    try {
      const from = gitSync(root, 'merge-base', 'HEAD', MAIN), dirs = ['--', '.agents/specs', '.agents/goals']
      drafts = [...new Set([...gitSync(root, '-c', 'core.quotepath=false', 'diff', '--name-only', '--diff-filter=d', from, ...dirs).split('\n'), ...gitSync(root, '-c', 'core.quotepath=false', 'ls-files', '--others', '--exclude-standard', ...dirs).split('\n')])].filter((f) => f.endsWith('.md') && !f.endsWith('/README.md')).sort()
    } catch { /* origin/main이 없는 저장소 */ }
    if (!drafts.length) return out
    const { linked, why } = links ?? await specLinks(run)
    out.push('', `### 이 폴더의 초안 (${drafts.length})`, ...(why ? [`열린 PR을 받지 못해 상태가 다를 수 있음: ${why}`] : []), ...drafts.slice(0, STATUS_ROWS).map((f) => {
      const file = path.join(root, f)
      const st = fs.lstatSync(file)
      if (!st.isFile() || st.size > MAX_TEXT) return `- ${f}`
      const s = readSpecDoc(fs.readFileSync(file, 'utf8'), { file: f, prs: linked })
      return `- ${s.title} (${s.state ?? '설계 참고'} · \`${f}\`)`
    }), ...(drafts.length > STATUS_ROWS ? [`외 ${drafts.length - STATUS_ROWS}개`] : []))
    return out
  } catch (e) { return [`받지 못함: ${String(e.message).split('\n')[0]}`] }
}

let text = await askApp(), links
const notes = []
if (text === undefined) {
  try {
    const fb = await feedbackTurns(), r = await gather({ run, root, chats: path.join(configDir, 'agent-worktrees'), feedback: fb.n })
    links = r
    if (!r.main) notes.push('- origin/main이 없어 이 폴더의 커밋에서 읽음')
    if (fb.why) notes.push(`- 피드백 수를 받지 못함: ${fb.why}`)
    const own = devStatusText(r.status, name || null)
    if (own === null) {
      console.error(`「${name}」 갈래가 없습니다. 있는 갈래: ${statusNames(r.status).join(' · ')}`)
      process.exit(1)
    }
    text = own
  } catch (e) { text = `# 개발 현황\n\n받지 못함: ${String(e.message).split('\n')[0]}` }
}
console.log(text)
if (!name) console.log(['', '## 이 폴더', ...notes, ...await here(links)].join('\n'))
