/**
 * 독립 검산 (명세 110, 규칙의 정본은 명세 102 절 10): 원래 대화를 보지 않은 새 대화가 계산 실행 하나를 다시 돌린다.
 * - 다시 돌릴 자리: 원래 실행의 커밋을 시스템 임시 폴더에 꺼낸다. 프로젝트의 파일 · 색인 · 브랜치를 바꾸지 않는다(색인은 임시 파일을 쓴다). 앱은 그 폴더를 지우지 않는다.
 * - 첫 말과 검산 대화의 task_read는 같은 자료(material)다: 원래 대화 · 작성자 · 판정 · 앞선 검산 · 3절이 없다.
 * - 비교 기준은 열 때 정한 것을 앱이 적는다. 검산 대화가 적은 기준은 쓰지 않는다.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PROPOSALS_DIR } from './projectProposals.js'
import { runCheckBlock, type RunCheckBlock } from '@rw/core'
import type { RunRecord, TaskStart } from '@rw/core/contract/tasks'
import type { AskedRun } from './agentAsked.js'
import type { AgentChats } from './agentChats.js'
import { ownTemp, sharedTemp, wallsHere } from './envFolders.js'
import { fullPrint } from './filePrint.js'
import { isInside } from './fsutil.js'
import { git, GIT_TIMEOUT } from './git.js'
import { t as tl } from './i18n.js'
import { readFormat2 } from './taskReport2.js'
import { readRuns } from './taskRuns.js'
import { TASKS_DIR } from './tasks.js'
import { WorkbenchError, type Workbench } from './workbench.js'

const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/

/** 실행이 적은 커밋 가운데 이 컴퓨터에 없는 것 (다른 기기에서 돌리고 올리지 않음 · 지워짐) */
export async function lostCommits(repo: string, runs: readonly RunRecord[]): Promise<string[]> {
  const all = [...new Set(runs.flatMap((r) => (r.commit ? [r.commit] : [])))]
  const known = all.filter((c) => SHA.test(c)), bad = all.filter((c) => !SHA.test(c))
  if (!known.length) return bad
  try {
    const out = (await git(repo, ['cat-file', '--batch-check'], { input: `${known.join('\n')}\n`, timeout: GIT_TIMEOUT.read })).split('\n')
    return [...bad, ...known.filter((_, i) => !/ commit \d+$/.test(out[i] ?? ''))]
  } catch { return all }
}

const WHY: Record<RunCheckBlock, () => string> = {
  kind: () => tl('계산 실행만 검산합니다', 'Only a computation can be checked'),
  check: () => tl('이미 다시 돌린 실행입니다', 'This run is itself a check'),
  same: () => tl('같은 번호의 실행이 둘 이상이라 어느 것인지 모릅니다', 'More than one run has this number'),
  'no-commit': () => tl('커밋이 적혀 있지 않은 실행입니다', 'The run has no commit'),
  dirty: () => tl('커밋하지 않은 코드로 돌린 실행입니다', 'It ran with uncommitted code'),
  lost: () => tl('그 커밋이 이 컴퓨터에 없습니다', 'Its commit is not on this computer'),
}

/**
 * 사본을 두는 자리: 검산 대화가 읽고 쓸 수 있고 명령 판정도 임시 폴더로 보는 곳.
 * - 벽이 서는 맥 (envFolders.ts wallFor): 대화들이 함께 쓰는 임시 폴더. 벽은 /private/tmp를 닫고 이 폴더만 열어, /tmp/claude에 두면 쓰기만 되고 읽지 못한다 (12/26).
 * - 그 맥의 Codex 대화: 그 대화의 임시 폴더. 격리된 Codex에는 함께 쓰는 임시 폴더도 열지 않는다. 폴더의 이름은 codexBox.ts codexBoxFor가 wallForRun에 넘기는 것과 같아야 한다 (runCheck.test.ts가 견준다). 이미 열린 자리라 격리를 넓히지 않는다.
 * - 그 밖의 맥 · 리눅스: /tmp/claude. 격리(agentSandbox.ts)가 작업 폴더 밖에서 쓰기를 여는 곳이다. 사용자 임시 폴더(os.tmpdir(), 맥의 /var/folders/…)는 격리가 쓰기를 막는다 (12/23 시험).
 */
function tempBase(codexChat?: string): string {
  if (process.platform === 'win32') return os.tmpdir()
  const walled = wallsHere(), own = walled && codexChat ? ownTemp(`codex-${codexChat}`) : undefined
  const dir = walled ? (own ?? sharedTemp()).replace(/^\/private/, '') : '/tmp/claude' // 명령 판정은 /tmp/… 꼴만 임시 폴더로 본다
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const st = fs.lstatSync(dir)
    if (st.isDirectory() && st.uid === process.getuid?.()) return dir
  } catch { /* 아래로 */ }
  return os.tmpdir()
}

/** 커밋의 파일을 임시 폴더에 꺼낸다. 작업 문서와 기록과 제안은 빼고: 원래 대화의 결론과 판정이 들어 있다. codexChat = Codex로 열 대화의 id */
export async function checkout(wb: Workbench, commit: string, codexChat?: string): Promise<string> {
  const base = fs.mkdtempSync(path.join(tempBase(codexChat), 'rw-check-'))
  const top = await git(wb.repo, ['rev-parse', '--show-toplevel'], { timeout: GIT_TIMEOUT.read }), prefix = await git(wb.repo, ['rev-parse', '--show-prefix'], { timeout: GIT_TIMEOUT.read })
  const copy = path.join(base, path.basename(wb.repo)), env = { GIT_INDEX_FILE: path.join(base, 'index') }
  await git(top, ['read-tree', commit], { env, timeout: GIT_TIMEOUT.clone })
  const own = `${prefix}${path.relative(wb.repo, wb.root).split(path.sep).join('/')}/`
  const files = (await git(top, ['ls-files', '-z'], { env, timeout: GIT_TIMEOUT.clone })).split('\0').filter((f) => f && !f.startsWith(`${own}${TASKS_DIR}/`) && !f.startsWith(`${own}comments/`) && !f.startsWith(`${own}${PROPOSALS_DIR}/`))
  fs.mkdirSync(path.join(copy, prefix), { recursive: true })
  if (files.length) await git(top, ['checkout-index', '-q', '-z', '--stdin', `--prefix=${copy}/`], { env, input: `${files.join('\0')}\0`, timeout: GIT_TIMEOUT.clone })
  return path.join(copy, prefix)
}

/** 검산 대화가 받는 것 전부. 여기에 없는 것은 첫 말에도 task_read에도 없다 */
export function material(wb: Workbench, taskId: string, runId: string, criterion: string | undefined) {
  const t = readFormat2(wb, taskId), r = readRuns(wb, taskId).runs.find((x) => x.id === runId)
  if (!r) throw new WorkbenchError(404, tl(`없는 실행: ${runId}`, `No such run: ${runId}`))
  return {
    taskId, title: t.title,
    claims: t.v2.claims.filter((c) => c.evidence.some((e) => e.kind === 'run' && e.ref === runId)).map((c) => ({ id: c.id, statement: c.statement, ...(c.condition ? { condition: c.condition } : {}) })),
    run: {
      id: r.id, cmd: r.cmd, ...(r.commit ? { commit: r.commit } : {}), env: r.env, ...(r.in ? { in: r.in } : {}), ...(r.ext ? { ext: r.ext } : {}),
      ...(r.result !== undefined ? { result: r.result } : {}), ...(r.resultFile ? { resultFile: r.resultFile } : {}), ...(r.out ? { out: r.out } : {}),
    },
    criterion: criterion ?? null,
  }
}
type Material = ReturnType<typeof material>

/** 입력 파일이 어디에 있는가: 사본에 있음 · 프로젝트 폴더에만 있음(git 밖) · 그때와 다르거나 없음 */
async function inputLines(wb: Workbench, dir: string, m: Material): Promise<string[]> {
  const out: string[] = []
  for (const raw of m.run.in ?? []) {
    const at = /^(.*?)(?:#([0-9a-f]{7,64}))?$/i.exec(raw), rel = at?.[1] ?? raw, want = at?.[2]?.toLowerCase()
    const here = path.resolve(wb.repo, rel)
    if (path.isAbsolute(rel) || !isInside(wb.repo, here)) { out.push(`- ${raw}: outside the repository; the app did not look at it.`); continue }
    const same = async (abs: string) => { const h = (await fullPrint(abs)).hash; return h === undefined ? undefined : !want || h.startsWith(want) }
    const inCopy = await same(path.join(dir, rel))
    if (inCopy) { out.push(`- ${rel}: in the copy, unchanged.`); continue }
    const inRepo = await same(here)
    out.push(inRepo ? `- ${rel}: not in git at that commit. The file the run read is at ${here}: copy it to the same path in the copy.`
      : `- ${rel}: ${inRepo === undefined && inCopy === undefined ? 'missing on this computer' : `changed since the run (expected sha256 ${want ?? 'unknown'})`}. If the command needs it, report unable.`)
  }
  return out
}

function firstPrompt(wb: Workbench, dir: string, m: Material, inputs: string[]): string {
  const head = { taskId: m.taskId, runId: m.run.id }
  return [
    'You re-run one computation that another conversation ran, and compare the results. You did not see that conversation, and you must not look for it: do not open task documents (workbench/tasks), records or other conversations. Skip project_status and the other general starting steps of your instructions: this message has everything for the job.',
    `# The run\nTask ${m.taskId} ("${m.title}"), run ${m.run.id}\nCommand: ${m.run.cmd}\nCommit: ${m.run.commit ?? ''}\nEnvironment then: ${[m.run.env.host, ...m.run.env.locks].join(', ')}${m.run.ext?.length ? `\nOutside code: ${m.run.ext.join(', ')}` : ''}`,
    ...(m.claims.length ? [`# What it is evidence for\n${m.claims.map((c) => `${c.id}: ${c.statement}${c.condition ? `\nCondition: ${c.condition}` : ''}`).join('\n')}`] : []),
    `# Where to run\nThe app put the files of that commit in ${dir}\nRun the command there: start every shell command with cd to that folder. Change nothing in the project folder ${wb.repo}: no files, no git commands that write. You may read it, and use an environment that already exists there (for example its .venv). The copy has no task documents.`,
    ...(inputs.length ? [`# Input files\n${inputs.join('\n')}`] : []),
    `# What to compare\nRe-run first and write down your own result before you compare.\nResult then: ${m.run.result ?? (m.run.resultFile ? `the file ${path.join(wb.repo, m.run.resultFile.path)}` : 'not recorded')}${m.run.out?.length ? `\nFiles then: ${m.run.out.map((o) => `${o.path ?? o.output ?? ''}${o.sha ? ` (sha256 ${o.sha})` : ''}`).join(', ')}. The originals are in the project folder; check the hash before you compare with one.` : ''}`,
    m.criterion ? `Criterion, set by the user before the run: ${m.criterion}\nYou cannot change it. Report match when the difference is within it, mismatch when it is not.` : 'The user set no criterion. Report no-criterion with the difference you see in diff; do not call it a match or a mismatch.',
    `# Report\nCall task_run_add once: taskId "${m.taskId}", requestId, cmd (what you ran), result (your own result in one line), checks { taskId: "${head.taskId}", runId: "${head.runId}", result, diff }. diff is the actual difference. The app fills the criterion and the commit. Leave out in, out, compare and finding.\nReport unable, with the reason in result, when the environment or an input keeps you from running it; that is not a mismatch. Do not change the code to make it run.\nIf the run takes longer than about 20 minutes, use wake_later instead of waiting.\nThen tell the user the outcome in two or three lines.`,
  ].join('\n\n')
}

/** 일 하나만 시킬 대화를 열 수 있는가 (증명 검토도 쓴다) */
export function opener<T extends AgentChats>(chats: T | undefined, start: TaskStart): T {
  if (!chats) throw new WorkbenchError(409, tl('이 앱에서는 대화를 열 수 없습니다', 'Conversations are not available in this app'))
  if (!chats.hasAccount(start.agent ?? 'claude-code', start.account)) throw new WorkbenchError(404, tl('고른 계정이 이 컴퓨터에 없습니다. 계정을 다시 고르세요.', 'The picked account is not on this computer. Pick one again.'))
  return chats
}

/** 사용자가 연다 (라우트가 에이전트의 요청을 거절한다): 자리를 만들고 새 대화를 연다 */
export async function startRunCheck(wb: Workbench, rid: string, taskId: string, runId: string, o: { criterion?: string | undefined; start: TaskStart }, chats: AgentChats | undefined): Promise<string> {
  const to = opener(chats, o.start)
  const { runs, duplicates } = readRuns(wb, taskId), r = runs.find((x) => x.id === runId)
  if (!r) throw new WorkbenchError(404, tl(`없는 실행: ${runId}`, `No such run: ${runId}`))
  const why = runCheckBlock(r, duplicates, await lostCommits(wb.repo, [r]))
  if (why || !r.commit) throw new WorkbenchError(409, WHY[why ?? 'no-commit']())
  const criterion = o.criterion?.trim() || undefined
  const id = to.newChatId(), dir = await checkout(wb, r.commit, o.start.agent === 'codex' ? id : undefined), m = material(wb, taskId, runId, criterion), inputs = await inputLines(wb, dir, m)
  const title = tl(`독립 검산: ${m.title} ${runId}`, `Independent check: ${m.title} ${runId}`)
  const shown = tl(`작업 「${m.title}」의 실행 ${runId}을 다시 돌려 결과를 견주어 주세요.\n비교 기준: ${criterion ?? '없음 (차이만 보고)'}`, `Re-run ${runId} of the task "${m.title}" and compare the results.\nCriterion: ${criterion ?? 'none (report the difference only)'}`)
  const asked: AskedRun = { kind: 'run-check', task: taskId, run: runId, commit: r.commit, dir, ...(criterion ? { criterion } : {}) }
  return to.create({ ...o.start, rid, text: shown, title }, { asked, id }, firstPrompt(wb, dir, m, inputs)).id
}

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const SENDS = new Set(['taskId', 'chat', 'requestId', 'cmd', 'result', 'checks', 'supersedes', 'kind'])
/** 검산 대화의 task_run_add: 시킨 실행의 검산만 받고, 비교 기준은 열 때 정한 것으로 적는다 */
export function checkedBody(wb: Workbench, asked: AskedRun, raw: unknown): unknown {
  if (!isRec(raw)) return raw
  const { checks } = raw
  if (raw.taskId !== asked.task || !isRec(checks) || checks.taskId !== asked.task || checks.runId !== asked.run) {
    throw new WorkbenchError(403, tl(`이 대화는 작업 ${asked.task}의 실행 ${asked.run} 검산만 적습니다.`, `This conversation records only its check of run ${asked.run} on task ${asked.task}: pass that taskId and checks.`))
  }
  const extra = Object.keys(raw).filter((k) => !SENDS.has(k))
  if (extra.length || (raw.kind !== undefined && raw.kind !== 'calc')) throw new WorkbenchError(400, tl(`검산에는 적지 않는 칸입니다: ${extra.join(', ') || 'kind'}`, `Leave these out of a check: ${extra.join(', ') || 'kind'}`))
  if (asked.criterion ? checks.result === 'no-criterion' : checks.result === 'match' || checks.result === 'mismatch') {
    throw new WorkbenchError(400, asked.criterion ? tl(`사용자가 비교 기준을 정했습니다(${asked.criterion}). match · mismatch · unable로 적으세요.`, `The user set a criterion (${asked.criterion}): report match, mismatch or unable.`)
      : tl('사용자가 비교 기준을 정하지 않았습니다. no-criterion과 diff로 적으세요.', 'The user set no criterion: report no-criterion with diff.'))
  }
  if (raw.supersedes !== undefined && !readRuns(wb, asked.task).runs.some((r) => r.id === raw.supersedes && r.chat === raw.chat)) throw new WorkbenchError(403, tl('자기가 적은 검산만 정정합니다.', 'A check can correct only a run this conversation recorded.'))
  const { criterion: _said, ...rest } = checks
  return { ...raw, checks: { ...rest, ...(asked.criterion ? { criterion: asked.criterion } : {}) } }
}
