import fs from 'node:fs'
import path from 'node:path'
import { appPath } from './agentPaths.js'
import { RESEARCH_TARGET, frontMatter, stamp as coreStamp } from '@rw/core'
import YAML from 'yaml'
import { hashOf, isBackupCopy, localDate, localTime, writeAtomic } from './fsutil.js'
import { ConflictError, WorkbenchError, type Workbench } from './workbench.js'
import { headFixHint } from './taskHeadFix.js'
import { inspectTask, TASK_ID as ID, type TaskDiagnostic, type TaskInspection } from './taskValidation.js'
import { t as tl } from './i18n.js'
import { langFileCache } from './readCache.js'
import { format2Error, KNOWN_KEYS, KNOWN_KEYS2, taskFromFormat2, writesFormat2 } from './taskFormat2.js'
import { taskIdFor } from './taskId.js'
import { closedError, sameBase } from './taskReport2.js'
import { createTask2, type CreateWith } from './taskNew2.js'
import type { z } from 'zod'
import * as C from '@rw/core/contract/tasks'
import type { Task, TaskAnswer, TaskAsk, TaskIssue, TaskJudgment, TaskNext, TaskState, Verdict } from '@rw/core/contract/tasks'

/**
 * 맡긴 일 (작업 탭, 10/7 사용자 결정): 에이전트에게 맡긴 일 하나에 파일 하나, workbench/tasks/<날짜>-<이름>.md.
 * 이 파일이 곧 보고서다. 앱은 맡길 때 머리말을 쓰고, 에이전트는 같은 파일에 결과를 채우고, 사용자의 판단·답은 앱이 머리말에 적는다.
 * 실행은 앱 밖(맥의 Claude Code · Codex)이다. 형식과 규칙의 정본: docs/agent-delegated-work.md
 *
 *   ---
 *   title: V 상 유한온도 순서          # 작업 이름 = 보고서 제목
 *   topic: v-phase                     # 주제 id (선택)
 *   priority: 1                        # 우선순위 (선택, 10/13): 1 먼저 · 2 보통 · 3 나중. 없으면 보통
 *   agent: claude-code                 # claude-code · codex (다른 이름도 그대로 보인다)
 *   created: 2026-10-05 09:10
 *   state: result                      # working 진행 · proposed 완료 조건 제안 · result 판단 대기 · done 해결 · paused 멈춤 · stopped 폐기
 *   task: 5색 정리의 반례 후보 지도 검사
 *   end-condition: L=16·24·32에서 η·helicity로 판정, 시작 배치 3개 일치   # 비면 에이전트가 proposal부터
 *   references: [workbench/notes/v-phase/note.md]
 *   avoid: 연구노트 본문은 고치지 않는다
 *   checkpoint: L=24 끝남, η 0.23 · 다음 L=32   # 지금 상태 한 줄 (10/30): 에이전트가 고비마다 덮어쓴다. 결과를 보고하면 지운다
 *   checkpoint-at: 2026-10-06 10:20
 *   # ↓ 에이전트가 결과와 함께 채운다
 *   result-at: 2026-10-06 12:59
 *   conclusion: J_Γ/J_PD가 0.01을 넘으면 V 상의 대수 구간이 닫힌다.
 *   end-check: pass                    # pass 통과 · fail 미달 · unknown 확인 못 함
 *   ask:                               # 사용자 확인 요청 (질문, 3개까지). options가 없으면 예/아니요
 *     - 이 결론을 연구노트 "V 상"에 반영할까요?
 *     - { q: 반영한다면 어디에 넣을까요?, options: [결론 절, 새 절, 부록] }
 *   issues:                            # 남은 문제 (결론을 바꿀 수 있는 것부터)
 *     - { text: L=48을 계산하지 않아 0.01의 오차가 크다, impact: 결론의 숫자를 바꿀 수 있음, next: 1 }
 *   next:                              # 다음 지시 제안 (번호는 1부터)
 *     - { task: L=48 한 점만 더 계산한다, end-condition: 닫히는 값의 오차 ±0.001 이하 }
 *   outputs: [data-space/verification/261005-v-clock/results.csv]
 *   check: { machine: 수치 대조 통과 (test_v_clock.py) · 2026-10-05 }
 *   proposal: { end-condition: [..], reason: .. }   # state: proposed일 때
 *   # ↓ 앱이 쓴다
 *   answers: [{ n: 1, answer: 예, note: .., at: 2026-10-07 10:00 }]
 *   judged: [{ at: 2026-10-07 10:05, verdict: send-back, note: .., seconds: 240 }]
 *   ---
 *   (옛 형식은 format 칸이 없다. format: 2는 형식 2다(taskFormat2.ts). 그 밖의 값은 모르는 형식이라 읽기 전용이다, 명세 105)
 *   ## 요약과 결론
 *   (쉬운 말 풀이)
 *   ## 근거
 *   (방법, 그림, 산출물)
 */

export type { TaskDiagnostic } from './taskValidation.js'
export type { Task, TaskAnswer, TaskAsk, TaskIssue, TaskJudgment, TaskNext, TaskState, Verdict } from '@rw/core/contract/tasks'

export const TASKS_DIR = 'tasks'
export { TASK_STATES } from './taskValidation.js'
export const VERDICTS = C.VERDICTS
export const AGENTS = ['claude-code', 'codex'] as const

export const TITLE_MAX = 80

const text = (v: unknown): string | undefined => {
  if (typeof v === 'string') return v.trim() || undefined
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v instanceof Date) return stamp(v)
  return undefined
}
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v])
const strings = (v: unknown) => list(v).map(text).filter((s): s is string => !!s)
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : undefined)
/** 로컬 시각 "YYYY-MM-DD HH:MM" */
export const stamp = (d = new Date()) => coreStamp('space', d)

function parseAsk(v: unknown): TaskAsk | null {
  if (typeof v === 'string') return v.trim() ? { q: v.trim(), options: [] } : null
  const r = rec(v)
  const q = text(r.q ?? r.question)
  return q ? { q, options: strings(r.options) } : null
}

function parseIssue(v: unknown): TaskIssue | null {
  if (typeof v === 'string') return v.trim() ? { text: v.trim() } : null
  const r = rec(v)
  const t = text(r.text)
  if (!t) return null
  const impact = text(r.impact)
  const next = int(r.next)
  return { text: t, ...(impact ? { impact } : {}), ...(next ? { next } : {}) }
}

function parseNext(v: unknown): TaskNext | null {
  if (typeof v === 'string') return v.trim() ? { task: v.trim() } : null
  const r = rec(v)
  const t = text(r.task)
  if (!t) return null
  const endCondition = text(r['end-condition'])
  const started = text(r.started)
  return { task: t, ...(endCondition ? { endCondition } : {}), ...(started ? { started } : {}), ...(r.dropped === true ? { dropped: true } : {}) }
}

function parseAnswer(v: unknown): TaskAnswer | null {
  const r = rec(v)
  const n = int(r.n)
  const answer = text(r.answer)
  if (!n || !answer) return null
  const note = text(r.note)
  return { n, answer, ...(note ? { note } : {}), at: text(r.at) ?? '' }
}

function parseJudgment(v: unknown): TaskJudgment | null {
  const r = rec(v)
  const verdict = text(r.verdict)
  if (!verdict || !(VERDICTS as readonly string[]).includes(verdict)) return null
  const note = text(r.note)
  const seconds = int(r.seconds)
  return { at: text(r.at) ?? '', verdict: verdict as Verdict, ...(note ? { note } : {}), ...(seconds ? { seconds } : {}) }
}

const nonNull = <T>(x: T | null): x is T => x !== null

/** 작업 하나를 읽는다. 모르는 형식이거나 머리말에 오류가 있으면 읽기 전용 작업(readOnly)을 돌려주고, 원문은 그대로 둔다 (명세 105). */
export function parseTask(id: string, file: string, content: string, mtime = 0): Task {
  return taskFromInspection(id, file, content, mtime, inspectTask(file, content))
}

/**
 * 읽기 전용 작업 (명세 105): 진단이 있는 파일을 버리지 않고 목록에 남긴다. 내용은 풀지 않는다.
 * 제목만(글로 읽힐 때) 파일에서 가져오고, 나머지 칸은 비운다. state는 자리만 채운 값이라 읽는 쪽은 readOnly를 먼저 본다.
 */
function readOnlyTask(id: string, file: string, content: string, mtime: number, inspection: TaskInspection): Task {
  return {
    id, file, title: text(inspection.front?.title) ?? id, agent: '', created: '', state: 'stopped', task: '',
    references: [], asks: [], issues: [], next: [], outputs: [], check: {}, answers: [], judged: [], body: '',
    hash: hashOf(content), mtime,
    readOnly: { reason: inspection.diagnostics.some((d) => d.code === 'format') ? 'format' : 'invalid', errors: inspection.diagnostics },
  }
}

function taskFromInspection(id: string, file: string, content: string, mtime: number, inspection: TaskInspection): Task {
  if (inspection.diagnostics.length || !inspection.front) return readOnlyTask(id, file, content, mtime, inspection)
  const fm = inspection.front
  if (fm.format === 2) return taskFromFormat2({ id, file, hash: hashOf(content), mtime }, fm, content.slice(inspection.bodyStart))
  const title = text(fm.title)!
  const state = fm.state as TaskState
  const ec = text(fm['end-check'])
  const check = rec(fm.check)
  const proposal = rec(fm.proposal)
  const proposed = strings(proposal['end-condition'])
  const optional = <K extends string>(k: K, v: string | undefined) => (v ? { [k]: v } as Record<K, string> : {})
  return {
    id, file, title,
    ...optional('topic', text(fm.topic)),
    ...(fm.priority === 1 || fm.priority === 2 || fm.priority === 3 ? { priority: fm.priority } : {}),
    agent: text(fm.agent) ?? '',
    created: text(fm.created) ?? '',
    state,
    task: text(fm.task) ?? '',
    ...optional('endCondition', text(fm['end-condition'])),
    references: strings(fm.references),
    ...optional('avoid', text(fm.avoid)),
    ...optional('resultAt', text(fm['result-at'])),
    ...optional('conclusion', text(fm.conclusion)),
    ...optional('checkpoint', text(fm.checkpoint)),
    ...optional('checkpointAt', text(fm['checkpoint-at'])),
    ...(ec === 'pass' || ec === 'fail' || ec === 'unknown' ? { endCheck: ec } : {}),
    asks: list(fm.ask).map(parseAsk).filter(nonNull),
    issues: list(fm.issues).map(parseIssue).filter(nonNull),
    next: list(fm.next).map(parseNext).filter(nonNull),
    outputs: strings(fm.outputs),
    check: { ...optional('machine', text(check.machine)), ...optional('repro', text(check.repro)), ...optional('human', text(check.human)) },
    ...(proposed.length ? { proposal: { endCondition: proposed, ...optional('reason', text(proposal.reason)) } } : {}),
    answers: list(fm.answers).map(parseAnswer).filter(nonNull),
    judged: list(fm.judged).map(parseJudgment).filter(nonNull),
    body: content.slice(inspection.bodyStart),
    hash: hashOf(content),
    mtime,
  }
}

const tasksDir = (wb: Workbench) => path.join(wb.root, TASKS_DIR)
const repoRel = (wb: Workbench, id: string) => path.posix.join(path.basename(wb.root), TASKS_DIR, `${id}.md`)

/** 맡긴 일 파일의 절대 경로 (id가 꼴에 맞지 않으면 400) */
export function taskPath(wb: Workbench, id: string): string {
  if (!ID.test(id)) throw new WorkbenchError(400, tl(`작업 id가 아님: ${id}`, `Not a task id: ${id}`))
  return path.join(tasksDir(wb), `${id}.md`)
}

/** 그 id의 작업 파일이 있나 (노트의 task 칸이 가리키는 것, noteList.ts). 꼴이 틀린 id는 없는 것이다 */
export const taskExists = (wb: Workbench, id: string): boolean => ID.test(id) && fs.existsSync(path.join(tasksDir(wb), `${id}.md`))

export interface TaskScan { tasks: Task[]; diagnostics: TaskDiagnostic[] }

const scanned = langFileCache((text, p, stat) => parseTask(path.basename(p, '.md'), path.posix.join(path.basename(path.dirname(path.dirname(p))), TASKS_DIR, path.basename(p)), text, stat.mtimeMs), { settle: true, max: 5000 }) // per file, read again only when its stamp changes

/** 잘못되거나 읽지 못한 파일도 파일·줄·이유로 남긴다. 하나의 읽기 실패가 다른 작업을 숨기지 않는다. */
export function scanTasks(wb: Workbench): TaskScan {
  const dir = tasksDir(wb)
  const out: TaskScan = { tasks: [], diagnostics: [] }
  let names: string[]
  try { names = fs.readdirSync(dir) } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') out.diagnostics.push({ file: path.posix.join(path.basename(wb.root), TASKS_DIR), code: 'read', line: 1, message: tl(`폴더를 읽지 못했습니다: ${(e as Error).message}`, `Could not read the folder: ${(e as Error).message}`) })
    return out
  }
  for (const n of names.sort()) {
    if (!n.endsWith('.md') || n.startsWith('.')) continue
    const id = n.slice(0, -3)
    const file = repoRel(wb, id)
    if (isBackupCopy(n)) { out.diagnostics.push({ file, code: 'filename', line: 1, message: tl('백업 동기화가 남긴 GitHub 쪽 사본입니다. 원본과 견주어 합친 뒤 이 파일을 지우세요.', 'A GitHub-side copy left by backup sync. Compare it with the original, merge, then delete this file.') }); continue }
    if (!ID.test(id)) { out.diagnostics.push({ file, code: 'filename', line: 1, message: tl('파일 이름은 YYYY-MM-DD-영문이름.md로 적으세요.', 'Name the file YYYY-MM-DD-name.md (name in English letters).') }); continue }
    const p = path.join(dir, n)
    try {
      const st = fs.lstatSync(p)
      if (!st.isFile()) { out.diagnostics.push({ file, code: 'read', line: 1, message: tl('일반 작업 파일이 아닙니다. 링크·폴더는 읽지 않습니다.', 'Not a regular task file. Links and folders are not read.') }); continue }
      const task = structuredClone(scanned(p)) // a copy: every caller shares the remembered task
      out.diagnostics.push(...(task.readOnly?.errors ?? [])); out.tasks.push(task) // a read-only task carries its diagnostics (readOnlyTask)
    } catch (e) { out.diagnostics.push({ file, code: 'read', line: 1, message: tl(`파일을 읽지 못했습니다: ${(e as Error).message}`, `Could not read the file: ${(e as Error).message}`) }) }
  }
  const live = new Set(names); scanned.forget((f) => path.dirname(f) !== dir || live.has(path.basename(f))) // deleted files leave the cache
  out.tasks.sort((a, b) => (b.created || b.id).localeCompare(a.created || a.id) || b.id.localeCompare(a.id))
  return out
}

/** 읽고 쓸 수 있는 맡긴 일 전부. 최근에 맡긴 것부터. 읽기 전용 작업과 진단이 필요한 목록은 scanTasks를 쓴다. */
export function listTasks(wb: Workbench): Task[] { return scanTasks(wb).tasks.filter((t) => !t.readOnly) }

export function readTask(wb: Workbench, id: string): Task {
  const p = taskPath(wb, id)
  if (!fs.existsSync(p) || !fs.lstatSync(p).isFile()) throw new WorkbenchError(404, tl(`작업이 없음: ${id}`, `No such task: ${id}`))
  const file = repoRel(wb, id)
  const content = fs.readFileSync(p, 'utf8')
  return taskFromInspection(id, file, content, fs.statSync(p).mtimeMs, inspectTask(file, content))
}

const readOnlyError = (errors: readonly TaskDiagnostic[]) => new WorkbenchError(422, [
  tl('읽기 전용 작업입니다. 모르는 형식이거나 머리말에 오류가 있어 앱이 이 파일에 쓰지 않습니다.', 'This task is read-only. Its format is unknown or its front matter has errors, so the app does not write this file.'),
  ...errors.map((d) => `${d.file}:${d.line} — ${d.message}`),
  ...headFixHint(errors),
].join('\n'))

/** 모든 쓰기 길의 첫 검사 (명세 105): 읽기 전용 작업이면 해시를 보기 전에 거절한다. 형식 2 작업도 옛 쓰기 길로는 거절한다 */
function readWritable(wb: Workbench, id: string): Task {
  const t = readTask(wb, id)
  if (t.readOnly) throw readOnlyError(t.readOnly.errors)
  if (t.format === 2) throw format2Error()
  return t
}

export { taskIdFor } from './taskId.js'

/** 맡기기 요청 (모양은 라우트가 계약으로 검사한 뒤) */
export type NewTask = z.output<typeof C.NewTaskBody>
type Judge = z.output<typeof C.JudgeBody>
type Answer = z.output<typeof C.AnswerBody>
type Next = z.output<typeof C.NextBody>

export const BODY_HINT = '<!-- 결과는 머리말(result-at · conclusion · end-check · ask · issues · next · outputs · check)과 아래 두 절에 적는다. 규칙: research-workspace/docs/agent-delegated-work.md -->\n\n## 요약과 결론\n\n## 근거\n' // taskConvert.ts leaves out exactly this text

/** 맡기기: 파일을 새로 만든다. 완료 조건이 비면 에이전트가 먼저 제안한다(state는 working, end-condition 없음) */
export function createTask(wb: Workbench, input: NewTask, now = new Date(), byAgent = false, extra: CreateWith = {}): Task {
  const title = input.title.replace(/\s+/g, ' ').trim()
  if (!title) throw new WorkbenchError(400, tl('제목이 필요함', 'A title is required'))
  if ([...title].length > TITLE_MAX) throw new WorkbenchError(400, tl(`제목은 ${TITLE_MAX}자까지`, `Titles are up to ${TITLE_MAX} characters`))
  const task = input.task.trim()
  if (!task) throw new WorkbenchError(400, tl('작업 내용이 필요함', 'The task description is required'))
  const one = (v: string | null | undefined) => v?.trim() || undefined
  const agent = one(input.agent) ?? 'claude-code'
  const topic = one(input.topic)
  if (topic && !/^[a-z0-9][a-z0-9-]*$/.test(topic)) throw new WorkbenchError(400, tl(`주제 id가 아님: ${topic}`, `Not a topic id: ${topic}`))
  const references = (input.references ?? []).map((r) => r.trim()).filter(Boolean)
  if (writesFormat2(wb)) return createTask2(wb, { title, task, agent: input.start?.agent ?? agent, topic, references, slug: one(input.slug), end: one(input.endCondition), avoid: one(input.avoid) }, now, byAgent, extra)
  const fm: Record<string, unknown> = {
    title,
    ...(topic ? { topic } : {}),
    agent,
    created: stamp(now),
    state: 'working',
    task,
  }
  const end = one(input.endCondition)
  if (end) fm['end-condition'] = end
  if (references.length) fm.references = references
  const avoid = one(input.avoid)
  if (avoid) fm.avoid = avoid
  const id = taskIdFor(wb, title, localDate(now), one(input.slug))
  const content = `---\n${YAML.stringify(fm, { lineWidth: 0 })}---\n\n${BODY_HINT}`
  writeAtomic(taskPath(wb, id), content)
  return readTask(wb, id)
}

/** 읽은 뒤 바뀐 파일은 고치지 않는다 (에이전트가 쓰는 중일 수 있다) */
function checkHash(t: Task, baseHash: string) {
  if (baseHash !== t.hash) {
    throw new ConflictError(tl('그새 파일이 바뀌었습니다. 다시 읽은 뒤 고치세요', 'The file changed in the meantime. Read it again, then edit'), t.hash)
  }
}

const frontData = (content: string): Record<string, unknown> => {
  const m = frontMatter(content)
  return m ? rec(YAML.parseDocument(m.yaml).toJSON()) : {}
}

/** 파일이 읽을 때(t.hash)와 같은 바이트이고 여전히 아는 형식인지 본다. 형식이 바뀌었으면 읽기 전용으로, 내용만 바뀌었으면 충돌로 거절한다 */
function checkUnchanged(t: Task, p: string): string {
  let content: string
  try { content = fs.readFileSync(p, 'utf8') } catch { throw new ConflictError(tl('그새 파일이 사라졌습니다. 다시 읽은 뒤 고치세요', 'The file disappeared in the meantime. Read it again, then edit'), '') }
  const inspection = inspectTask(t.file, content)
  if (inspection.diagnostics.length) throw readOnlyError(inspection.diagnostics)
  // 검사한 뒤 다른 앱이 형식을 바꾼 파일을 앞 형식의 쓰기로 덮지 않는다
  if ((inspection.front?.format === 2) !== (t.format === 2)) throw format2Error()
  const hash = hashOf(content)
  if (hash !== t.hash) throw new ConflictError(tl('그새 파일이 바뀌었습니다. 다시 읽은 뒤 고치세요', 'The file changed in the meantime. Read it again, then edit'), hash)
  return content
}

/**
 * 작업 파일을 쓰는 한 길 (명세 105). 읽은 작업 t를 바탕으로 build가 새 내용을 만들고,
 * - 만들기 전과 저장 직전에 형식과 해시를 다시 검사한다: 검사한 뒤 저장하기 전에 파일이 바뀌면(다른 앱이 형식 2로 바꿈 · 에이전트가 고침) 쓰지 않는다.
 * - 옛 형식 파일의 모르는 선택 칸이 새 내용에 그대로 남지 않으면 쓰지 않는다.
 * - w (conversion only): `moved` = fields build moved into the body on purpose; `beforeWrite` runs after every check passed.
 */
export function saveTask(wb: Workbench, t: Task, build: (c: string) => string, w: { moved?: readonly string[]; beforeWrite?: (c: string) => void } = {}): Task {
  if (t.readOnly) throw readOnlyError(t.readOnly.errors)
  const known = t.format === 2 ? KNOWN_KEYS2 : KNOWN_KEYS
  const p = taskPath(wb, t.id)
  const content = checkUnchanged(t, p)
  const next = build(content)
  const before = frontData(content)
  const after = frontData(next)
  for (const key of Object.keys(before)) {
    if (!known.has(key) && !w.moved?.includes(key) && JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      throw new WorkbenchError(409, tl(`머리말의 모르는 칸 ${key}을(를) 그대로 둘 수 없어 쓰지 않았습니다.`, `Did not write: the unknown front matter field ${key} could not be kept as it is.`))
    }
  }
  w.beforeWrite?.(content)
  checkUnchanged(t, p)
  writeAtomic(p, next)
  return readTask(wb, t.id)
}

/** 머리말만 고친다: 본문과 머리말의 다른 칸·주석은 그대로 */
function editFront(wb: Workbench, t: Task, edit: (doc: YAML.Document) => void): Task {
  return saveTask(wb, t, (content) => {
    const { yaml, body, eol } = frontMatter(content)!
    const doc = YAML.parseDocument(yaml)
    edit(doc)
    const front = doc.toString({ lineWidth: 0 }).replace(/\n$/, '').split('\n').join(eol)
    return `---${eol}${front}${eol}---${eol}${body}`
  })
}

const appendTo = (doc: YAML.Document, key: string, item: Record<string, unknown>) => {
  const seq = doc.get(key)
  if (YAML.isSeq(seq)) seq.add(doc.createNode(item, { flow: true }))
  else doc.set(key, doc.createNode([item], { flow: false }))
}

const VERDICT_LABEL: Record<Verdict, string> = { approve: '승인', 'send-back': '수정 요청', pause: '멈춤', discard: '폐기' }

const minutes = (s?: number) => (s === undefined ? '' : s < 60 ? ` · ${s}초` : ` · ${Math.round(s / 60)}분`)

/**
 * 판단 (승인 · 수정 요청 · 멈춤 · 폐기). 판단 결과는 노트 상태 이름을 그대로 쓴다(10/7):
 * - 결과(result)를 승인 → done(해결), check.human에 "승인 · 날짜"
 * - 완료 조건 제안(proposed)을 승인 → 제안을 end-condition으로 옮기고 working(진행): 에이전트가 시작한다
 * - 수정 요청 → working, 고칠 것 한 줄(note)이 필요하다
 * - 멈춤 → paused, 폐기 → stopped
 * 판단에 쓴 시간(seconds, 화면이 잰다)과 함께 그날 일지에 상태 한 줄을 남긴다.
 */
export function judgeTask(wb: Workbench, id: string, body: Judge, now = new Date()): Task {
  const t = readWritable(wb, id)
  checkHash(t, body.baseHash)
  const verdict = body.verdict
  const note = body.note?.replace(/\s+/g, ' ').trim() ?? ''
  if (verdict === 'send-back' && !note) throw new WorkbenchError(400, tl('무엇을 고칠지 한 줄이 필요함', 'Write one line on what to change'))
  if (verdict === 'approve' && t.state !== 'result' && t.state !== 'proposed') throw new WorkbenchError(409, tl('판정 대기나 완료 조건 제안만 승인할 수 있음', 'Only tasks awaiting verdict or a proposed done condition can be approved'))
  const seconds = body.seconds === undefined ? undefined : Math.round(body.seconds)
  const at = stamp(now)
  const after = editFront(wb, t, (doc) => {
    if (verdict === 'approve' && t.state === 'proposed') {
      // 고쳐서 승인: 사용자가 고친 완료 조건이 오면 제안 대신 그것을 쓴다
      const edited = body.endCondition?.trim() ?? ''
      const conds = t.proposal!.endCondition
      doc.set('end-condition', edited || (conds.length === 1 ? conds[0] : conds.map((c, i) => `${i + 1}) ${c}`).join(' ')))
      doc.delete('proposal')
      doc.set('state', 'working')
    } else if (verdict === 'approve') {
      doc.set('state', 'done')
      doc.setIn(['check', 'human'], `승인 · ${at}`)
    } else {
      doc.set('state', verdict === 'send-back' ? 'working' : verdict === 'pause' ? 'paused' : 'stopped')
    }
    appendTo(doc, 'judged', { at, verdict, ...(note ? { note } : {}), ...(seconds !== undefined ? { seconds } : {}) })
  })
  const what = t.state === 'proposed' && verdict === 'approve' ? '완료 조건 승인' : VERDICT_LABEL[verdict]
  wb.appendJournal({ date: localDate(now), time: localTime(now), kind: 'status', target: RESEARCH_TARGET, text: `판단 · ${t.title} · ${what}${minutes(seconds)}${note ? ` · ${note}` : ''}` })
  return after
}

/** 사용자 확인 요청에 답하기: n번(1부터) 요청에 고른 답과 덧붙일 말. 같은 번호에 다시 답하면 새 답이 앞의 답을 대신한다 */
export function answerTask(wb: Workbench, id: string, body: Answer, now = new Date()): Task {
  const t = readWritable(wb, id)
  checkHash(t, body.baseHash)
  const n = body.n
  if (n > t.asks.length) throw new WorkbenchError(400, tl(`없는 확인 요청: ${String(body.n)}`, `No such review request: ${String(body.n)}`))
  const answer = body.answer.trim()
  if (!answer) throw new WorkbenchError(400, tl('답이 필요함', 'An answer is required'))
  const note = body.note?.replace(/\s+/g, ' ').trim() ?? ''
  return editFront(wb, t, (doc) => {
    const seq = doc.get('answers')
    if (YAML.isSeq(seq)) seq.items = seq.items.filter((it) => !(YAML.isMap(it) && Number(it.get('n')) === n))
    appendTo(doc, 'answers', { n, answer, ...(note ? { note } : {}), at: stamp(now) })
  })
}

/**
 * 다음 지시 (보고서 4절): i번(1부터) 제안을
 * - start: 새 작업 파일로 맡긴다(edit가 있으면 고친 칸으로). 이 보고서가 참고 자료로 붙고, 제안 줄에 started: <새 id>
 * - drop: 목록에서 뺀다(dropped: true), restore: 되살린다
 */
export function nextTask(wb: Workbench, id: string, body: Next, now = new Date(), make: (input: NewTask) => Task = (input) => createTask(wb, input, now)): { task: Task; started?: Task } {
  // 형식 2의 다음 일도 같은 길이다 (명세 108 C5): started · dropped는 사용자가 쓰는 칸이다
  const t = readTask(wb, id)
  if (t.readOnly) throw readOnlyError(t.readOnly.errors)
  if (t.format === 2 && !writesFormat2(wb)) throw format2Error()
  checkHash(t, body.baseHash)
  const i = body.i
  const item = t.next[i - 1]
  if (!item) throw new WorkbenchError(400, tl(`없는 남은 일: ${String(body.i)}`, `No such remaining work: ${String(body.i)}`))
  const setItem = (doc: YAML.Document, key: string, value: unknown) => {
    const seq = doc.get('next')
    const node = YAML.isSeq(seq) ? seq.items[i - 1] : undefined
    if (YAML.isMap(node)) { if (value === undefined) node.delete(key); else node.set(key, value) }
    else if (YAML.isSeq(seq)) {
      seq.items[i - 1] = doc.createNode({ task: item.task, ...(value === undefined ? {} : { [key]: value }) }, { flow: true }) as never
    }
  }
  if (body.action === 'drop' || body.action === 'restore') {
    if (item.started) throw new WorkbenchError(409, tl('이미 맡긴 제안', 'This proposal is already delegated'))
    return { task: editFront(wb, t, (doc) => setItem(doc, 'dropped', body.action === 'drop' ? true : undefined)) }
  }
  if (item.started) throw new WorkbenchError(409, tl('이미 맡긴 제안', 'This proposal is already delegated'))
  const edit = body.edit ?? {}
  const started = make({
    title: edit.title ?? (t.format === 2 ? [...item.task].slice(0, TITLE_MAX).join('') : item.task),
    ...(edit.start ? { start: edit.start } : {}),
    topic: edit.topic ?? t.topic,
    agent: edit.agent ?? (t.agent || undefined),
    task: edit.task ?? item.task,
    endCondition: edit.endCondition ?? item.endCondition,
    references: edit.references ?? [t.file],
    avoid: edit.avoid ?? t.avoid,
  })
  const task = editFront(wb, t, (doc) => { setItem(doc, 'dropped', undefined); setItem(doc, 'started', started.id) })
  return { task, started }
}

type Report = z.output<typeof C.ReportBody>

/** 본문의 `## 절`에 글을 넣는다: 비어 있으면(주석만 있어도) 채우고, 이미 글이 있으면 지우지 않고 `### 시각` 아래 덧붙인다(규칙 3.4) */
export function fillSection(body: string, heading: string, text: string, at: string): string {
  const lines = body.split('\n')
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`)
  if (start < 0) return `${body.replace(/\n*$/, '')}\n\n## ${heading}\n\n${text}\n`
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l))
  if (end < 0) end = lines.length
  const old = lines.slice(start + 1, end).join('\n')
  const empty = !old.replace(/<!--[\s\S]*?-->/g, '').trim()
  const kept = empty ? '' : `${old.replace(/\n*$/, '')}\n\n### ${at}\n`
  const rest = lines.slice(end).join('\n')
  return `${lines.slice(0, start + 1).join('\n')}\n${kept}\n${text.trim()}\n${rest ? `\n${rest}` : ''}`
}

/**
 * 에이전트의 보고 (10/21, MCP task_report): 진행(working) 중인 일에만.
 * - proposal: 완료 조건 제안 → proposed (규칙 3.1 · 3.2)
 * - result: 결과 칸과 본문 두 절 → result (규칙 3.3). done은 쓰지 않는다(승인은 사용자만)
 * 머리말은 YAML 문서로 고쳐 쉼표 · 콜론에 깨지지 않는다.
 */
export function reportTask(wb: Workbench, id: string, body: Report, now = new Date()): Task {
  const t = readWritable(wb, id)
  checkHash(t, body.baseHash)
  if (t.state !== 'working') throw new WorkbenchError(409, tl(`진행 중인 일에만 보고할 수 있음 (지금: ${t.state})`, `Only tasks in progress (working) take a report (now: ${t.state})`))
  const at = stamp(now)
  const one = (s: string) => s.replace(/\s+/g, ' ').trim()
  if (body.kind === 'proposal') {
    const conds = body.endCondition.map(one).filter(Boolean)
    if (!conds.length) throw new WorkbenchError(400, tl('완료 조건 제안이 비었음', 'The proposed done condition is empty'))
    return editFront(wb, t, (doc) => {
      doc.set('proposal', doc.createNode({ 'end-condition': conds, ...(body.reason?.trim() ? { reason: one(body.reason) } : {}) }))
      doc.set('state', 'proposed')
    })
  }
  const conclusion = one(body.conclusion)
  if (!conclusion) throw new WorkbenchError(400, tl('결론 한 문장이 필요함', 'A one-sentence conclusion is required'))
  if (!body.summary.trim() || !body.evidence.trim()) throw new WorkbenchError(400, tl('요약과 결론 · 근거 두 절이 필요함', 'Both sections are required: summary and evidence'))
  return saveTask(wb, t, (content) => {
    const { yaml, body: text, eol } = frontMatter(content)!
    const doc = YAML.parseDocument(yaml)
    const flowList = (key: string, items: Record<string, unknown>[]) => {
      if (items.length) doc.set(key, doc.createNode(items.map((it) => doc.createNode(it, { flow: true }))))
      else doc.delete(key)
    }
    doc.set('result-at', at)
    doc.set('conclusion', conclusion)
    doc.set('end-check', body.endCheck)
    const asks = (body.ask ?? []).map((a) => (typeof a === 'string' ? one(a) : { q: one(a.q), options: a.options.map(one) }))
    if (asks.length) doc.set('ask', doc.createNode(asks.map((a) => (typeof a === 'string' ? a : doc.createNode(a, { flow: true })))))
    else doc.delete('ask')
    flowList('issues', (body.issues ?? []).map((i) => ({ text: one(i.text), ...(i.impact ? { impact: one(i.impact) } : {}), ...(i.next ? { next: i.next } : {}) })))
    // 사용자가 이미 맡기거나 뺀 다음 지시(started · dropped)는 남기고, 새 제안을 뒤에 붙인다
    const keptNext = t.next.filter((n) => n.started || n.dropped).map((n) => ({ task: n.task, ...(n.endCondition ? { 'end-condition': n.endCondition } : {}), ...(n.started ? { started: n.started } : {}), ...(n.dropped ? { dropped: true } : {}) }))
    flowList('next', [...keptNext, ...(body.next ?? []).map((n) => ({ task: one(n.task), ...(n.endCondition ? { 'end-condition': one(n.endCondition) } : {}) }))])
    const outputs = (body.outputs ?? []).map((o) => o.trim()).filter(Boolean)
    if (outputs.length) doc.set('outputs', doc.createNode(outputs, { flow: true }))
    if (body.checkMachine?.trim()) doc.setIn(['check', 'machine'], one(body.checkMachine))
    doc.set('state', 'result')
    // 일하는 도중의 한 줄은 결과가 대신한다
    doc.delete('checkpoint')
    doc.delete('checkpoint-at')
    const front = doc.toString({ lineWidth: 0 }).replace(/\n$/, '').split('\n').join(eol)
    const filled = fillSection(fillSection(text.split(eol).join('\n'), '요약과 결론', body.summary, at), '근거', body.evidence, at)
    return `---${eol}${front}${eol}---${eol}${filled.split('\n').join(eol)}`
  })
}

/**
 * 지금 상태 한 줄 (10/30, 오르카의 worktree 체크포인트): 에이전트가 일하는 도중 고비마다(가설 확인 · 반증, 막힘, 단계 전환) 덮어쓴다.
 * 끝 보고(task_report)와 일지 대신 작업 탭 줄 · 카드와 STATUS에 보인다. 진행 · 멈춤인 일에만. 한 줄로 줄인다
 */
export function checkpointTask(wb: Workbench, id: string, body: C.CheckpointBody, now = new Date()): Task {
  const t = readTask(wb, id)
  if (t.readOnly) throw readOnlyError(t.readOnly.errors)
  // 형식 2도 「지금」 줄은 머리말 칸이다. 닫은 작업에는 적지 않고, baseHash는 파일 해시나 보고 해시를 받는다
  if (t.format === 2 && t.v2?.closed) throw closedError()
  if (!sameBase(t, body.baseHash)) checkHash(t, body.baseHash)
  if (t.format !== 2 && t.state !== 'working' && t.state !== 'paused') throw new WorkbenchError(409, tl(`진행 · 멈춤인 일에만 지금 상태를 적을 수 있음 (지금: ${t.state})`, `Only tasks in progress or blocked take a checkpoint (now: ${t.state})`))
  const line = body.text.replace(/\s+/g, ' ').trim()
  return editFront(wb, t, (doc) => {
    doc.set('checkpoint', line)
    doc.set('checkpoint-at', stamp(now))
  })
}

/** 규칙 문서: 이 앱 저장소의 docs/agent-delegated-work.md (STATUS.md 맨 위 한 줄이 가리킨다). 집 폴더는 ~로 줄인다 */
export const RULES_DOC = appPath('docs/agent-delegated-work.md')

/** STATUS.md의 "맡긴 일" 절: 끝나지 않은 일과 에이전트가 할 것 */
export function statusSection(wb: Workbench): string[] {
  const scan = scanTasks(wb)
  const out = scan.diagnostics.length ? [`## 작업 파일 오류 ${scan.diagnostics.length}`, '', '> 이 파일들은 작업 상태를 읽지 못했습니다. 앱 안 대화는 Edit 한 번으로 머리말만 고칩니다(마지막 커밋 그대로인 파일만, 본문과 사용자가 정한 값은 그대로). 고친 파일은 이 절에서 사라집니다: project_status의 section 「작업 파일 오류」로 다시 보세요. 모르는 형식과 형식 2 파일은 고치지 말고 사용자에게 알리세요. 앱 밖에서는 agent:check-tasks로 검사합니다.', ...scan.diagnostics.map((d) => `- \`${d.file}:${d.line}${d.column ? `:${d.column}` : ''}\` — ${d.message}`), ''] : []
  const open = scan.tasks.filter((t) => !t.readOnly && t.state !== 'done' && t.state !== 'stopped')
  if (!open.length) return out
  out.push(`## 맡긴 일 ${open.length}`, '',
    '> 사용자가 앱 작업 탭에서 맡긴 일. 파일 하나가 일 하나이자 보고서다. 결과는 같은 파일 머리말과 본문에 채운다(형식은 맨 위 규칙 문서).',
    '> state: working = 할 차례(end-condition이 비었으면 proposal부터 적고 state: proposed), result = 사용자 판단 대기, paused = 멈춤. judged의 마지막 note가 수정 요청이면 그것부터 고친다.', '')
  const label: Record<TaskState, string> = { working: '진행', proposed: '완료 조건 승인 대기', result: '판단 대기', done: '해결', paused: '멈춤', stopped: '폐기' }
  // 우선순위가 앞인 것부터 (없으면 보통 2), 같으면 최근에 맡긴 것부터 (10/13 W1: TASK-QUEUE의 순서를 대신한다)
  const rank = (t: Task) => t.priority ?? 2
  for (const t of [...open].sort((a, b) => rank(a) - rank(b))) {
    const last = t.judged[t.judged.length - 1]
      const todo = t.format === 2 ? '' : t.state === 'working' && !t.endCondition ? '완료 조건부터 제안' : t.state === 'working' && last?.verdict === 'send-back' ? `수정 요청: ${last.note ?? ''}` : ''
    out.push(`- \`${t.file}\` · ${label[t.state]}${t.priority ? ` · 우선 ${t.priority}` : ''} · ${t.title}${t.agent ? ` · ${t.agent}` : ''}${todo ? ` — ${todo}` : ''}`)
    const answered = t.answers.length ? t.answers.map((a) => `${a.n}번 ${a.answer}${a.note ? ` (${a.note})` : ''}`).join(', ') : ''
    if (answered) out.push(`  - 사용자 답: ${answered}`)
    if (t.checkpoint && (t.state === 'working' || t.state === 'paused')) out.push(`  - 지금: ${t.checkpoint}${t.checkpointAt ? ` (${t.checkpointAt})` : ''}`)
  }
  out.push('')
  return out
}
