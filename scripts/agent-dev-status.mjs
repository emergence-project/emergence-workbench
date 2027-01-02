// pnpm agent:dev-status [갈래 이름 | 명세 번호 | 파일…] — 앱 개발의 지금 상태(하는 중 · 사용자 차례 · 시작할 수 있는 일 · 기다리는 일 · 최근 합친 것)를 찍는다 (명세 7 · 133).
// 앱이 켜져 있으면 앱에 묻고(앱 문서의 「개발 현황」과 같은 글), 아니면 스스로 모은다(dev-status-gather.mjs). 아무것도 쓰지 않는다.
// 명세 번호를 주면 그 명세의 「건드릴 영역」이 하는 일과 겹치는지 알린다 (명세 135). 알리기만 하고 막지 않는다: 종료 값은 0이다.
// 저장소 경로를 주면 그 파일을 고치는 다른 일만 알린다 (12/27).
// 로컬 Claude Code의 대화 시작 훅(.claude/settings.json SessionStart)이 이 출력을 대화에 넣는다. 그래서 바깥 호출을 모두 UNTIL 안에 끝낸다.
// 훅은 격리 밖에서 돌아, 작업 폴더의 이 파일이 아니라 origin/main의 것을 임시 폴더에 풀어 돌린다(12/25). 불러오는 파일의 폴더를 늘리면 훅의 폴더 목록도 늘린다.
// 연구 저장소의 STATUS를 보이는 agent:status와는 다른 명령이다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readSpecDoc } from '../packages/core/src/spec-doc.mjs'
import { devStatusText, fileWorks, fileWorksText, specOverlaps, specOverlapText, STATUS_ROWS, statusLine, statusNames, workUncompared } from '../packages/core/src/dev-status.mjs'
import { sectionsSum } from '../apps/server/src/approvedText.mjs'
import { gather, MAIN, MAX_TEXT, runner, specLinks } from './dev-status-gather.mjs'

const args = process.argv.slice(2).filter((a) => a !== '--'), name = args.join(' ').replace(/[「」]/g, '').trim()
/** 저장소 경로만 주었으면 그 파일들. 갈래 이름에는 「/」와 「.」이 없다 */
const paths = args.length && args.every((a) => /^[^\s「」]*[/.][^\s「」]*$/.test(a)) ? args : null
const specNumber = /^(?:명세\s*)?#?(\d+)$/.exec(name)?.[1]
/** 대화 시작 훅은 짧게. 명세나 파일을 물은 것은 훅이 아니니 끝까지 견줄 때를 준다 (12/27) */
const UNTIL = Date.now() + (paths || specNumber ? 60_000 : 13_000)
const APP_MS = 4000
/** 하는 일을 합쳐 보기는 이때까지: 나머지를 찍을 때를 남긴다 */
const WORK_UNTIL = UNTIL - 2500
// 도중에 끝내도 임시 폴더를 지운다 (devWork.mjs가 exit에서 지운다)
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(s, () => process.exit(1))

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const gitSync = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }).trimEnd()
// 이 폴더: 부른 곳의 git 저장소 맨 위(worktree면 그 worktree), 저장소 밖이면 이 스크립트의 저장소
const root = (() => { try { return gitSync(process.env.INIT_CWD ?? process.cwd(), 'rev-parse', '--show-toplevel') } catch { return path.resolve(scriptDir, '..') } })()
const configDir = process.env.RW_CONFIG_DIR ?? path.join(os.homedir(), '.config/research-workspace')
const run = runner(root, UNTIL)
/** 파일을 물을 때 자기 일은 뺀다. main에서 물으면 뺄 것이 없다 */
const branchNow = paths && (() => { try { const b = gitSync(root, 'branch', '--show-current'); return b === 'main' ? '' : b } catch { return '' } })()

/** 켜진 앱의 답. 앱이 없거나, 이 화면이 없는 옛 앱이거나, 늦으면 undefined. 이 컴퓨터의 주소로만 묻는다 */
async function askApp() {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(configDir, 'server.json'), 'utf8')), url = new URL(paths ? '/api/app-docs/works' : '/api/app-docs/status', info.url)
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return undefined
    if (paths) { url.searchParams.set('files', paths.join('\n')); if (branchNow) url.searchParams.set('branch', branchNow) } else if (name) url.searchParams.set('name', name)
    const r = await fetch(url, { headers: { ...(info.key && { 'x-rw-key': info.key }) }, signal: AbortSignal.timeout(APP_MS), redirect: 'error' })
    const got = r.ok ? await r.json() : undefined
    return typeof got?.text === 'string' ? got : undefined
  } catch { return undefined }
}

/** 승인 줄에 적을 것 (.agents/specs/README.md): 지금 글의 커밋과 다섯 칸의 해시. 아직 커밋하지 않은 초안이면 해시만 */
const approvalText = ({ spec, text, commit }) => ['## 승인', ...(spec.changedSections.length ? [`승인한 뒤 바뀐 칸: ${spec.changedSections.join(' · ')}`] : []),
  `대화의 말로 이 글을 승인받으면 승인 줄 끝에 적습니다: ${commit ? `글 \`${commit.slice(0, 12)}\` · ` : ''}칸 \`${sectionsSum(text).slice(0, 12)}\``].join('\n')

/** 에이전트 차례인 피드백 수: agent:feedback --peek과 같은 계산. 폴더가 없으면 null */
async function feedbackTurns() {
  const dir = path.join(configDir, 'personal', 'feedback')
  if (!fs.existsSync(dir)) return { n: null }
  const r = await run(process.execPath, [path.join(scriptDir, 'agent-feedback.mjs'), dir, '--peek'], { env: { ...process.env, INIT_CWD: root } })
  const m = r.ok && /^# 에이전트 차례 (\d+) · /m.exec(r.out)
  return m ? { n: Number(m[1]) } : { n: null, why: r.ok ? 'agent:feedback 출력을 읽지 못함' : r.why }
}

/** 이 폴더: 브랜치와, main과 다르게 고친 명세 · 목표. 상태는 main에서 읽으므로 이 폴더의 고침은 여기에만 보인다 */
async function here(links, status) {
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
    // 나중에 시작한 쪽이 맞춘다: PR을 올리기 전에 이 폴더의 일부터 본다
    const clash = (status?.sections ?? []).flatMap((x) => x.groups).find((g) => g.id === 'clash')?.rows.filter((r) => r.sub.ko.split(/ · |, |: /).includes(`브랜치 ${branch}`)) ?? []
    if (clash.length) out.push('', `### 이 폴더가 부딪히는 파일 (${clash.length})`, ...clash.slice(0, STATUS_ROWS).map((r) => statusLine(r)), ...(clash.length > STATUS_ROWS ? [`외 ${clash.length - STATUS_ROWS}개`] : []))
    if (!drafts.length) return out
    const { linked, pressed, why } = links ?? await specLinks(run)
    out.push('', `### 이 폴더의 초안 (${drafts.length})`, ...(why ? [`열린 PR을 받지 못해 상태가 다를 수 있음: ${why}`] : []), ...drafts.slice(0, STATUS_ROWS).map((f) => {
      const file = path.join(root, f)
      const st = fs.lstatSync(file)
      if (!st.isFile() || st.size > MAX_TEXT) return `- ${f}`
      const s = readSpecDoc(fs.readFileSync(file, 'utf8'), { file: f, prs: linked, pressed: pressed(f) })
      return `- ${s.title} (${s.state ?? '설계 참고'} · \`${f}\`)`
    }), ...(drafts.length > STATUS_ROWS ? [`외 ${drafts.length - STATUS_ROWS}개`] : []))
    return out
  } catch (e) { return [`받지 못함: ${String(e.message).split('\n')[0]}`] }
}

/**
 * 이력이 얕은 복제(클라우드 컨테이너 · CI의 기본값)인가. 근거가 진짜인지는 이 폴더의 git 기록에 그 PR이 있는지로 보므로(dev-status-gather.mjs),
 * 얕으면 합친 PR을 다 보지 못해 완료 조건이 0으로 나온다. 수를 그대로 믿고 끝난 일을 다시 잡지 않게 머리에 알린다
 */
const isShallow = () => { try { return gitSync(root, 'rev-parse', '--is-shallow-repository') === 'true' } catch { return false } }
const SHALLOW_NOTE = '이력이 얕은 복제에서 모음: 합친 PR을 다 보지 못해 완료 조건이 0으로 보이고 「확인할 것」 · 「승인한 명세」 · 「이어받을 명세」의 수가 실제와 다름. `git fetch --unshallow`로 이력을 다 받으면 맞음'
/** 머리 글(첫 갈래 앞)의 끝에 한 줄을 더한다. 갈래가 없는 글이면 맨 끝에 */
const withNote = (text, note) => { const at = text.search(/\n\n#{2,3} /); return at < 0 ? `${text}\n${note}` : `${text.slice(0, at)}\n${note}${text.slice(at)}` }

const given = specNumber ? undefined : await askApp()
let text = given?.text, status = given?.status, links
const notes = []
if (text === undefined) {
  try {
    const fb = await feedbackTurns(), r = await gather({ run, root, chats: path.join(configDir, 'agent-worktrees'), feedback: fb.n, until: WORK_UNTIL })
    links = r
    status = r.status
    if (!r.main) notes.push('- origin/main이 없어 이 폴더의 커밋에서 읽음')
    if (fb.why) notes.push(`- 피드백 수를 받지 못함: ${fb.why}`)
    if (specNumber) {
      const found = r.specs.filter((s) => s.spec.kind === 'spec' && s.spec.number === Number(specNumber))
      if (!found.length) {
        console.error(`명세 ${specNumber}: 찾지 못했습니다. main과 이 컴퓨터의 작업 폴더, 열린 PR에서 찾습니다.`)
        process.exit(1)
      }
      const live = found.filter((s) => !s.spec.archived), missing = [r.why && `GitHub의 열린 PR을 받지 못함: ${r.why}. 열린 PR과는 견주지 못했습니다.`, !r.work && workUncompared(r.workWhy).ko].filter(Boolean)
      console.log([...(live.length ? live : found).map((s) => `${specOverlapText(s.spec, specOverlaps(s.spec, r))}\n\n${approvalText(s)}`), ...missing].join('\n\n'))
      process.exit(0)
    }
    if (paths) {
      console.log(fileWorksText(paths, fileWorks(paths, { ...r, prsAt: r.why ? null : r.at, not: branchNow || undefined })))
      process.exit(0)
    }
    const own = devStatusText(r.status, name || null)
    if (own === null) {
      console.error(`「${name}」 갈래가 없습니다. 있는 갈래: ${statusNames(r.status).join(' · ')}`)
      process.exit(1)
    }
    text = isShallow() ? withNote(own, SHALLOW_NOTE) : own
  } catch (e) { text = `# 개발 현황\n\n받지 못함: ${String(e.message).split('\n')[0]}` }
}
console.log(text)
if (!name) console.log(['', '## 이 폴더', ...notes, ...await here(links, status)].join('\n'))
