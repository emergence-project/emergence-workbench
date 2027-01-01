// 시도 기록 (명세 180): 작업 옆 workbench/tasks/<id>.attempts.jsonl을 읽고 덧붙인다. 시작 · 끝은 에이전트가, 고침은 사용자가 적는다.
// - 덧붙이기만 하는 파일이다: 시작 · 끝 · 고침이 한 줄씩이고, 있는 줄은 고치지 않는다. 그래서 시작할 때의 이유와 예상이 남는다.
// - 모르는 판의 줄 · 읽지 못한 줄은 건너뛰고 수만 센다.
// - 쓰는 함수는 모두 동기다(await 없음): 함께 온 요청의 시도 id가 겹치지 않는다 (taskRuns.ts와 같다).
import fs from 'node:fs'
import path from 'node:path'
import type { z } from 'zod'
import * as C from '@rw/core/contract/taskAttempts'
import type { Attempt, TaskAttempts } from '@rw/core/contract/taskAttempts'
import { writeAtomic } from './fsutil.js'
import { t as tl } from './i18n.js'
import { outputsRoot, OUTPUT_YAML } from './outputFile.js'
import { closedError, draftFormat2, taskOfChat } from './taskReport2.js'
import { appendJsonl, plainFile, readRuns } from './taskRuns.js'
import { readTask, stamp, taskPath, TASKS_DIR } from './tasks.js'
import { ConflictError, WorkbenchError, type Workbench } from './workbench.js'

export const attemptsPath = (wb: Workbench, taskId: string) => path.join(wb.root, TASKS_DIR, `${taskId}.attempts.jsonl`)

/** 한 작업의 시도를 시작한 차례로. 파일이 없으면 빈 목록. 같은 시도의 끝이 여럿이면 마지막 줄이 지금 결과다 */
export function readAttempts(wb: Workbench, taskId: string): TaskAttempts {
  const { attempts, duplicates, skipped } = scan(wb, taskId)
  return { attempts, duplicates, skipped }
}

/** 시도의 끝에 적힌 작업물 id (작업물의 쓰임, outputUses.ts). 읽지 못하는 파일이면 빈 목록 */
export function attemptOuts(wb: Workbench, taskId: string): string[] {
  try { return scan(wb, taskId).attempts.flatMap((a) => a.end?.outputs ?? []) } catch { return [] }
}

/**
 * 적힌 번호가 가리키는 시도. 두 기기가 같은 번호로 시작했으면(A2 · A2b) 같은 대화가 시작한 것을 고른다:
 * 전에는 뒤에 적힌 시도가 목록에서 빠지고, 그 끝이 앞 시도의 결과를 덮었다
 */
function pointed(attempts: Iterable<Attempt>, id: string, chat: string | undefined): Attempt | undefined {
  const same = [...attempts].filter((a) => a.id === id || a.start.id === id)
  return (/[b-z]$/.test(id) ? undefined : same.find((a) => chat && a.start.chat === chat)) ?? same.find((a) => a.id === id)
}

type Written = C.AttemptStart | C.AttemptEnd
/** lastId = 읽지 못한 줄까지 센 가장 큰 번호(새 id가 겹치지 않게), sent = 요청 키 → 그 줄 */
function scan(wb: Workbench, taskId: string): TaskAttempts & { lastId: number; sent: Map<string, Written> } {
  const file = attemptsPath(wb, taskId)
  plainFile(file)
  let text = ''
  try { text = fs.readFileSync(file, 'utf8') } catch { /* 아직 시도 기록이 없다 */ }
  const byId = new Map<string, Attempt>(); const duplicates = new Set<string>(); const later: (C.AttemptEnd | C.AttemptFix)[] = []
  const sent = new Map<string, Written>()
  let skipped = 0, lastId = 0
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    let raw: unknown
    try { raw = JSON.parse(line) } catch { skipped++; continue }
    if (raw && typeof raw === 'object') for (const x of ['id' in raw && raw.id, 'of' in raw && raw.of]) lastId = Math.max(lastId, Number(/^A(\d{1,9})[b-z]?$/.exec(String(x))?.[1] ?? 0))
    const v = C.AttemptLine.safeParse(raw)
    if (!v.success) { skipped++; continue }
    if (v.data.kind !== 'fix' && v.data.requestId && !sent.has(v.data.requestId)) sent.set(v.data.requestId, v.data)
    if (v.data.kind !== 'start') { later.push(v.data); continue }
    const { title, method, change } = v.data
    // 두 기기가 같은 id로 시작했으면 뒤의 것에 글자를 붙여 둘 다 보인다. 글자는 파일의 차례로 정해져 어느 기기에서 읽어도 같다
    let id = v.data.id
    if (byId.has(id)) { duplicates.add(id); for (const x of 'bcdefghijklmnopqrstuvwxyz') if (!byId.has(v.data.id + x)) { id = v.data.id + x; break } }
    if (byId.has(id)) { skipped++; continue }
    const uses = v.data.uses.map((u) => pointed(byId.values(), u, v.data.chat)?.id ?? u)
    byId.set(id, { id, title, method, ...(change ? { change } : {}), uses, start: v.data, fixes: [] })
  }
  // 두 기기의 줄이 합쳐지면 끝이 시작보다 앞에 올 수 있다: 시작을 모두 읽은 뒤에 잇는다
  for (const v of later) {
    const a = pointed(byId.values(), v.of, v.chat)
    if (!a) { skipped++; continue }
    if (v.kind === 'end') { a.end = v; continue }
    const { title, method, change, uses } = v.set
    a.fixes.push(v)
    if (title) a.title = title
    if (method) a.method = method
    if (uses) a.uses = uses
    if (change) a.change = change
    else if (change === '') delete a.change
  }
  return { attempts: [...byId.values()], duplicates: [...duplicates], skipped, lastId, sent }
}

/** 같은 요청인가를 가리는 글: 에이전트가 넘긴 칸만 (서버가 채운 id · 시각 · 이름표는 빼고) */
const contentOf = (l: Written) => JSON.stringify(l.kind === 'start'
  ? [l.kind, l.title, l.method, l.change ?? null, l.why, l.expect ?? null, l.uses]
  : [l.kind, l.of, l.outcome, l.result, l.compare ?? null, l.learned ?? null, l.runs, l.outputs])

/** 근거로 쓴 시도는 그 시도보다 먼저 시작한 것이어야 한다 */
function checkUses(uses: readonly string[], before: readonly Attempt[]): void {
  const bad = uses.filter((u) => !before.some((a) => a.id === u))
  if (bad.length) throw new WorkbenchError(400, tl(`uses: 이 작업에서 먼저 시작한 시도가 아닙니다 (${bad.join(', ')})`, `uses: not an attempt started earlier on this task (${bad.join(', ')})`))
}

/** 시도의 시작이나 끝을 덧붙인다. by = 부른 에이전트. 시작은 실행 기록처럼 taskId나 지금 대화의 작업에 적고, 없으면 그때 만든다. 닫은 작업은 받지 않는다 */
export function recordAttempt(wb: Workbench, body: z.output<typeof C.AttemptBody>, by: string | undefined, now = new Date()): C.AttemptReply {
  if (!body.taskId && !body.chat) throw new WorkbenchError(400, tl('taskId가 필요합니다. 앱 밖 에이전트는 task_report로 작업을 먼저 만들고 그 taskId를 넘기세요.', 'taskId is required. An agent outside the app creates the task with task_report first and passes its taskId.'))
  const existing = body.taskId ? readTask(wb, body.taskId) : taskOfChat(wb, body.chat ?? '')
  if (existing?.readOnly) throw new WorkbenchError(422, tl('읽기 전용 작업입니다. 시도 기록을 덧붙이지 않습니다.', 'This task is read-only. No attempt is recorded.'))
  if (existing && existing.format !== 2) throw new WorkbenchError(409, tl('옛 형식 작업에는 시도 기록을 적지 않습니다.', 'Attempts are not kept on old-format tasks.'))
  if (!existing && body.kind === 'end') throw new WorkbenchError(404, tl('이 대화에는 아직 작업이 없습니다. 시도를 먼저 시작하세요.', 'This conversation has no task yet. Start the attempt first.'))
  const had = existing ? scan(wb, existing.id) : { attempts: [], lastId: 0, sent: new Map<string, Written>() }
  const head = { format: 1, at: stamp(now), agent: by?.trim() || 'agent', ...(body.chat ? { chat: body.chat } : {}), requestId: body.requestId }
  // 쓰기 전에 읽는 쪽 계약으로 본다: 읽지 못할 줄을 덧붙이지 않는다
  const { taskId: _task, chat: _chat, requestId: _key, ...sent } = body
  const own = (id: string) => pointed(had.attempts, id, body.chat)?.id ?? id
  const said = sent.kind === 'start' ? { ...sent, ...(sent.uses && { uses: sent.uses.map(own) }) } : { ...sent, of: own(sent.of) }
  const line: Written = said.kind === 'start' ? C.AttemptStart.parse({ ...head, id: `A${had.lastId + 1}`, ...said }) : C.AttemptEnd.parse({ ...head, ...said })
  const idOf = (l: Written) => (l.kind === 'start' ? l.id : l.of)

  const same = had.sent.get(body.requestId)
  if (same && existing) {
    if (contentOf(same) !== contentOf(line)) throw new WorkbenchError(409, tl(`requestId ${body.requestId}는 이미 다른 내용(${idOf(same)})에 썼습니다. 새 기록이면 새 requestId를 쓰세요.`, `requestId ${body.requestId} was already used for different content (${idOf(same)}). Use a new requestId for a new record.`))
    return { taskId: existing.id, attemptId: idOf(same), existing: true }
  }
  if (existing?.v2?.closed || existing?.v2?.frozen) throw closedError()
  if (line.kind === 'start') checkUses(line.uses, had.attempts)
  else if (existing && body.kind === 'end') checkEnd(wb, existing.id, line, had.attempts, body.correct === true)

  const draft = existing || body.kind !== 'start' ? undefined : draftFormat2(wb, { title: body.taskTitle, slug: body.slug, agent: by, chat: body.chat }, now)
  const taskId = existing?.id ?? draft!.id
  if (draft) writeAtomic(taskPath(wb, taskId), draft.content)
  appendJsonl(attemptsPath(wb, taskId), line)
  return { taskId, attemptId: idOf(line) }
}

function checkEnd(wb: Workbench, taskId: string, line: C.AttemptEnd, attempts: readonly Attempt[], correct: boolean): void {
  const a = attempts.find((x) => x.id === line.of)
  if (!a) throw new WorkbenchError(400, tl(`of: 이 작업에 없는 시도 ${line.of}`, `of: no attempt ${line.of} on this task`))
  if (a.end && !correct) throw new WorkbenchError(409, tl(`${a.id}은(는) 이미 끝을 적었습니다. 잘못 적었으면 correct: true로 다시 적고, 새로 해 본 것이면 새 시도를 시작하세요.`, `${a.id} already has an end. If that was wrong, send it again with correct: true; if you tried something new, start a new attempt.`))
  const runs = new Set(line.runs.length ? readRuns(wb, taskId).runs.map((r) => r.id) : [])
  const noRun = line.runs.filter((r) => !runs.has(r))
  if (noRun.length) throw new WorkbenchError(400, tl(`runs: 이 작업에 없는 실행 ${noRun.join(', ')}`, `runs: no run ${noRun.join(', ')} on this task`))
  const noOut = line.outputs.filter((o) => !/^[^/\\]+$/.test(o) || o.startsWith('.') || !fs.existsSync(path.join(outputsRoot(wb), o, OUTPUT_YAML)))
  if (noOut.length) throw new WorkbenchError(400, tl(`outputs: 없는 작업물 id ${noOut.join(', ')}`, `outputs: no output with id ${noOut.join(', ')}`))
}

/** 사용자가 이름 · 방법 · 바꾼 것 · 쓴 근거를 고친다. 있는 줄은 그대로 두고 고침을 덧붙인다. 바뀐 것이 없으면 줄을 더하지 않는다 */
export function fixAttempt(wb: Workbench, taskId: string, aid: string, body: z.output<typeof C.AttemptFixBody>, now = new Date()): TaskAttempts {
  const t = readTask(wb, taskId)
  if (t.readOnly || t.format !== 2) throw new WorkbenchError(409, tl('이 작업의 시도 기록은 고칠 수 없습니다.', 'The attempts of this task cannot be edited.'))
  const { attempts } = scan(wb, taskId)
  const n = attempts.findIndex((a) => a.id === aid), a = attempts[n]
  if (!a) throw new WorkbenchError(404, tl(`없는 시도입니다: ${aid}`, `No such attempt: ${aid}`))
  if (t.v2?.closed || t.v2?.frozen) throw new WorkbenchError(409, tl('닫은 작업의 시도 기록은 고치지 않습니다.', 'The attempts of a closed task are not edited.'))
  if (a.fixes.length !== body.seen) throw new ConflictError(tl('그새 이 시도를 다른 곳에서 고쳤습니다. 다시 읽은 뒤 고치세요', 'This attempt was edited elsewhere in the meantime. Read it again, then edit'), String(a.fixes.length))
  const { title, method, change, uses } = body.set
  if (uses) checkUses(uses, attempts.slice(0, n))
  const set = {
    ...(title !== undefined && title !== a.title ? { title } : {}), ...(method !== undefined && method !== a.method ? { method } : {}),
    ...(change !== undefined && change !== (a.change ?? '') ? { change } : {}), ...(uses && JSON.stringify(uses) !== JSON.stringify(a.uses) ? { uses } : {}),
  }
  if (Object.keys(set).length) appendJsonl(attemptsPath(wb, taskId), C.AttemptFix.parse({ format: 1, kind: 'fix', at: stamp(now), of: aid, by: 'user', set }))
  return readAttempts(wb, taskId)
}
