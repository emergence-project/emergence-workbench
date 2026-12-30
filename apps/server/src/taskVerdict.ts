// 사용자가 형식 2 작업에 쓰는 것 (명세 107 PR 1, 설계는 명세 102 절 2 · 3 · 6 · 7): 판정 · 1절 · 5절 · 완료 조건 확인 · 닫기 · 다시 열기.
// 에이전트의 요청은 라우트가 403으로 거절한다(routes/tasks.ts). 이 파일은 대화를 부르지 않는다: 저장은 대화를 깨우지 않는다.
// 판정만 비동기다(근거 파일의 해시). 해시를 다 낸 뒤의 확인과 쓰기는 동기로 한 번에 끝난다.
import fs from 'node:fs'
import YAML from 'yaml'
import { frontMatter, taskStatus } from '@rw/core'
import type { z } from 'zod'
import * as C from '@rw/core/contract/tasks'
import type * as R from '@rw/core/contract/taskReview'
import type { Task, TaskMarks } from '@rw/core/contract/tasks'
import { t as tl } from './i18n.js'
import { readSections, scanSections, writesFormat2 } from './taskFormat2.js'
import { asSeen, compareMark, filePaths, markOf, planClaims, planKey, type Prints, seenOf, takePrints, trackedPaths, unmoved } from './taskMarks.js'
import { cleanTitle, lowerVerdict, readFormat2 } from './taskReport2.js'
import { readAttempts } from './taskAttempts.js'
import { suspectsOf } from './taskSuspects.js'
import { readTask, saveTask, stamp, taskPath } from './tasks.js'
import { ConflictError, WorkbenchError, type Workbench } from './workbench.js'

type Rec = Record<string, unknown>
type Task2 = ReturnType<typeof readFormat2>
type SectionNo = 1 | 2 | 3 | 4 | 5
const SECTION_KEYS = { 1: 'plan', 2: 'summary', 3: 'process', 4: 'issues', 5: 'opinion' } as const
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)

/** 사용자가 쓸 작업: 형식 2이고 저장소가 형식 2 쓰기를 켰을 때만 */
function mine(wb: Workbench, id: string): Task2 {
  const t = readTask(wb, id)
  if (!t.readOnly && t.format !== 2) throw new WorkbenchError(409, tl('옛 형식 작업입니다. 주장별 판정은 형식 2 작업에만 합니다.', 'This is an old-format task. Claims are judged only on format 2 tasks.'))
  const t2 = readFormat2(wb, id)
  if (!writesFormat2(wb)) throw new WorkbenchError(409, tl('이 저장소는 작업 형식 2로 쓰기를 켜지 않았습니다(workbench/research.yaml의 task-format: 2).', 'This repository has not turned on writing task format 2 (task-format: 2 in workbench/research.yaml).'))
  return t2
}

/** 머리말을 고치고, text가 있으면 그 절의 글을 바꾼다. 다른 절의 바이트는 그대로다 */
const edit = (wb: Workbench, t: Task2, change: (doc: YAML.Document) => void, section?: { n: SectionNo; text: string }): Task => saveTask(wb, t, (content) => editedText(content, change, section))

/** edit가 쓸 글. 하위 대화에 넘기기는 대화를 열기 전에 이것으로 먼저 검사한다 (taskStart.ts) */
export function editedText(content: string, change: (doc: YAML.Document) => void, section?: { n: SectionNo; text: string }): string {
  const m = frontMatter(content)
  if (!m) throw new WorkbenchError(409, tl('머리말이 없는 파일입니다.', 'The file has no front matter.'))
  const { yaml, eol } = m
  let body = m.body
  if (section) {
    const scan = scanSections(body)
    const s = scan.ok ? scan.spans[section.n - 1] : undefined
    if (!scan.ok || !s) throw new WorkbenchError(409, tl(`본문의 절이 맞지 않아 쓰지 않았습니다: ${scan.ok ? '' : scan.error}`, `Not written: the body sections do not fit: ${scan.ok ? '' : scan.error}`))
    const text = section.text.replace(/\r\n/g, '\n').replace(/^(?:[ \t]*\n)+|\s+$/g, '').split('\n').join(eol)
    const before = readSections(body).sections
    body = `${body.slice(0, s.textStart)}${text ? `${eol}${text}${eol}` : ''}${section.n === 5 ? '' : eol}${body.slice(s.end)}`
    const after = readSections(body)
    const others = (x: typeof before) => JSON.stringify(x && { ...x, [SECTION_KEYS[section.n]]: '' })
    if (!after.sections || others(after.sections) !== others(before)) {
      throw new WorkbenchError(400, tl(`적은 글이 문서의 절을 깹니다. 줄 맨 앞에 \`## 1.\` … \`## 5.\` 꼴을 쓰지 말고(소제목은 ###), 코드 울타리를 닫아 주세요. ${after.error ?? ''}`, `The text breaks the sections of the document. Do not start a line with \`## 1.\` … \`## 5.\` (use ### for subheadings), and close code fences. ${after.error ?? ''}`))
    }
  }
  const doc = YAML.parseDocument(yaml)
  change(doc)
  return `---${eol}${doc.toString({ lineWidth: 0 }).replace(/\n$/, '').split('\n').join(eol)}${eol}---${eol}${body}`
}

/** 머리말의 한 칸 */
const frontOf = (wb: Workbench, t: Task2, key: string): unknown => { const m = frontMatter(fs.readFileSync(taskPath(wb, t.id), 'utf8')); return m ? YAML.parseDocument(m.yaml).get(key) : undefined }

/** 읽은 뒤 바뀌었는지: reportHash의 네 마디(에이전트 · 1절 · 5절 · 판정) 가운데 이 저장이 기대는 것만 본다. 에이전트의 보고가 사용자의 1 · 5절 저장을 막지 않는다 */
export function sameZones(t: Task2, baseHash: string, zones: readonly number[]): void {
  const now = t.v2.reportHash.split('.'); const base = baseHash.split('.')
  if (zones.some((z) => base[z] !== now[z])) throw new ConflictError(tl('읽은 뒤 이 부분이 바뀌었습니다. 다시 읽고 저장해 주세요.', 'This part changed after you read it. Read it again, then save.'), t.v2.reportHash)
}

/** 1절. 「저장」은 글만 쓰고 승인 상태를 그대로 둔다 (명세 156 Q6). 「저장하고 승인」(approve) · 「계획 승인」(text 없음)은 plan-by: user로 잠그고 승인한 때를 적는다 */
export function savePlan(wb: Workbench, id: string, body: z.output<typeof C.PlanBody>, now = new Date()): Task {
  const t = mine(wb, id)
  sameZones(t, body.baseHash, [1])
  if (body.text !== undefined && !body.approve && !body.start) {
    // 에이전트의 제안이 시작하는 줄(plan-from)은 그 앞의 글이 그대로일 때만 맞다
    const from = Number(t.v2.sections ? frontOf(wb, t, 'plan-from') : NaN), top = (x: string) => x.split('\n').slice(0, from + 1).join('\n'), text = body.text.replace(/\r\n/g, '\n').trim()
    return edit(wb, t, (doc) => { if (!(from >= 0) || top(text) !== top(t.v2.sections?.plan ?? '')) doc.delete('plan-from') }, { n: 1, text: body.text })
  }
  return edit(wb, t, (doc) => { doc.set('plan-by', 'user'); doc.set('plan-confirmed-at', stamp(now)); doc.delete('plan-from') }, body.text === undefined ? undefined : { n: 1, text: body.text })
}

const changedSince = (hash: string) => new ConflictError(tl('읽은 뒤 이 부분이 바뀌었습니다. 다시 읽고 저장해 주세요.', 'This part changed after you read it. Read it again, then save.'), hash)

/** 2–4절 저장 (명세 156 PR 5). 그 절의 글만 견준다: 에이전트가 다른 절이나 주장을 고친 것은 막지 않는다 */
export function saveSection(wb: Workbench, id: string, body: z.output<typeof C.SectionBody>): Task {
  const t = mine(wb, id)
  if ((t.v2.sections?.[SECTION_KEYS[body.n]] ?? '') !== body.was) throw changedSince(t.v2.reportHash)
  return edit(wb, t, () => undefined, { n: body.n, text: body.text })
}

/** 주장의 문장을 고친다 (C14). 판정한 주장이면 판정이 이력으로 내려가고 판정 대기가 된다. edited-at은 에이전트가 읽고 다시 보고할 때까지 남는다 */
export function saveStatement(wb: Workbench, id: string, cid: string, body: z.output<typeof C.StatementBody>, now = new Date()): Task {
  const t = mine(wb, id), claim = claimOf(t, cid), text = body.text.trim()
  if (t.v2.closed) throw closed()
  if (claim.replacedBy) throw new WorkbenchError(409, tl('새 주장으로 바뀐 주장입니다. 새 주장을 고쳐 주세요.', 'A newer claim replaced this one. Edit the newer claim.'))
  if (claim.statement !== body.was) throw changedSince(t.v2.reportHash)
  if (text === claim.statement) return t
  const at = stamp(now)
  return edit(wb, t, (doc) => editClaim(doc, cid, (c) => {
    if (c.verdict) { lowerVerdict(c, 'rejudge', at); const last: unknown = Array.isArray(c.history) ? c.history.at(-1) : undefined; if (isRec(last)) last.edited = true }
    c.statement = text
    c['edited-at'] = at
    // 이 뒤로 에이전트의 보고는 이 문장을 바꾸지 못한다 (taskReport2.ts)
    c['statement-by'] = 'user'
  }))
}

/** 5절 저장 */
export function saveOpinion(wb: Workbench, id: string, body: z.output<typeof C.OpinionBody>): Task {
  const t = mine(wb, id)
  sameZones(t, body.baseHash, [2])
  return edit(wb, t, () => undefined, { n: 5, text: body.text })
}

/** 완료 조건 확인: 주장이 없고 보고가 있는 작업만. 본 보고와 1절이 그대로일 때만 */
export function confirmEnd(wb: Workbench, id: string, body: z.output<typeof C.EndConfirmBody>, now = new Date()): Task {
  const t = mine(wb, id)
  if (t.v2.closed) throw closed()
  if (t.v2.claims.length) throw new WorkbenchError(409, tl('주장이 있는 작업은 주장마다 판정합니다.', 'A task with claims is judged claim by claim.'))
  if (!t.resultAt) throw new WorkbenchError(409, tl('아직 보고가 없는 작업입니다.', 'This task has no report yet.'))
  sameZones(t, body.baseHash, [0, 1])
  return edit(wb, t, (doc) => doc.set('end-confirmed-at', stamp(now)))
}

/** 완료 조건 확인을 취소한다 (12/28): 확인한 때만 지운다. 보고와 1절은 그대로고, 상태는 다시 계산한다 */
export function cancelEnd(wb: Workbench, id: string): Task {
  const t = mine(wb, id)
  if (t.v2.closed) throw closed()
  if (!t.v2.endConfirmedAt) throw new WorkbenchError(409, tl('완료 조건을 확인하지 않은 작업입니다.', 'The done condition of this task is not confirmed.'))
  return edit(wb, t, (doc) => { doc.delete('end-confirmed-at') })
}

/** 제목 고치기 (12/28): 머리말의 title만 바꾼다. 파일 이름 · id · 주소는 그대로다 */
export function saveTitle(wb: Workbench, id: string, body: z.output<typeof C.TitleBody>): Task {
  const t = mine(wb, id)
  const title = cleanTitle(body.title, tl('제목을 적어 주세요.', 'Write a title.'))
  if (t.title !== body.was) throw new ConflictError(tl('적는 사이 제목이 바뀌어 저장하지 않았습니다.', 'The title changed while you were writing, so it was not saved.'), t.hash)
  return edit(wb, t, (doc) => doc.set('title', title))
}

const closed = () => new WorkbenchError(409, tl('닫은 작업입니다. 먼저 다시 열어 주세요.', 'This task is closed. Reopen it first.'))

/** 작업 멈추기 · 폐기 · 이대로 끝냄. 닫은 작업도 다른 상태로 바꿀 수 있다 (12/28 상태 메뉴). 주장의 판정과 전달 못 한 의견은 건드리지 않는다 */
export function closeTask(wb: Workbench, id: string, body: z.output<typeof C.CloseBody>, now = new Date()): Task {
  const t = mine(wb, id)
  if (t.v2.closed?.kind === body.kind) throw new WorkbenchError(409, tl('이미 닫은 작업입니다.', 'This task is already closed.'))
  const note = body.note?.trim()
  return edit(wb, t, (doc) => doc.set('closed', doc.createNode({ kind: body.kind, at: stamp(now), ...(note ? { note } : {}) }, { flow: true })))
}

export function reopenTask(wb: Workbench, id: string): Task {
  const t = mine(wb, id)
  if (!t.v2.closed) throw new WorkbenchError(409, tl('닫지 않은 작업입니다.', 'This task is not closed.'))
  return edit(wb, t, (doc) => { doc.delete('closed') })
}

/** 유형을 정한다 (명세 180). 이 뒤로 에이전트의 보고는 유형을 바꾸지 못한다 */
export function saveTypes(wb: Workbench, id: string, body: z.output<typeof R.TypesBody>): Task {
  const t = mine(wb, id)
  if (t.v2.closed) throw closed()
  if (JSON.stringify(t.v2.types ?? []) !== JSON.stringify(body.was)) throw changedSince(t.v2.reportHash)
  return edit(wb, t, (doc) => { doc.set('types', doc.createNode(body.types, { flow: true })); doc.set('types-by', 'user') })
}

/** 물음 하나에 답하거나, 나중에 정하기 · 근거 요청 · 정하지 않아도 됨으로 둔다 (명세 180). 다른 물음과 판정은 그대로다 */
export function answerQuestion(wb: Workbench, id: string, qid: string, body: z.output<typeof R.AnswerQuestionBody>, now = new Date()): Task {
  const t = mine(wb, id)
  if (t.v2.closed) throw closed()
  const i = t.v2.questions?.findIndex((q) => q.id === qid) ?? -1, q = t.v2.questions?.[i]
  if (!q) throw new WorkbenchError(404, tl(`없는 물음: ${qid}`, `No such question: ${qid}`))
  if (q.state !== body.was.state || (q.answer ?? '') !== (body.was.answer ?? '')) throw changedSince(t.v2.reportHash)
  return edit(wb, t, (doc) => {
    const put = (key: string, v: string | undefined) => { if (v) doc.setIn(['questions', i, key], v); else doc.deleteIn(['questions', i, key]) }
    const open = body.state === 'open'
    put('state', open ? undefined : body.state)
    put('answer', open ? undefined : body.answer)
    put('answered-at', open ? undefined : stamp(now))
  })
}

/** 점검한 때만 적는다 (명세 180 C3). 판정 · 물음 · 상태는 건드리지 않는다: 답하지 않은 물음은 그대로 남는다 */
export function checkTask(wb: Workbench, id: string, now = new Date()): Task {
  const t = mine(wb, id)
  if (t.v2.closed) throw closed()
  return edit(wb, t, (doc) => doc.set('checked-at', stamp(now)))
}

/** 주장 하나의 머리말 칸을 고친다. 다른 주장과 모르는 하위 칸은 그대로 */
function editClaim(doc: YAML.Document, id: string, change: (claim: Rec) => void): void {
  const front: unknown = doc.toJS()
  const list: unknown[] = isRec(front) && Array.isArray(front.claims) ? front.claims : []
  const i = list.findIndex((c) => isRec(c) && c.id === id)
  const claim = list[i]
  if (!isRec(claim)) throw new WorkbenchError(404, tl(`없는 주장: ${id}`, `No such claim: ${id}`))
  change(claim)
  const node = doc.createNode(claim)
  // 지문 항목은 한 줄에 하나
  for (const key of ['items', 'more']) {
    const items = YAML.isMap(node) ? node.getIn(['mark', key], true) : undefined
    if (YAML.isSeq(items)) for (const it of items.items) if (YAML.isMap(it)) it.flow = true
  }
  doc.setIn(['claims', i], node)
}

const claimOf = (t: Task2, cid: string) => {
  const claim = t.v2.claims.find((c) => c.id === cid)
  if (!claim) throw new WorkbenchError(404, tl(`없는 주장: ${cid}`, `No such claim: ${cid}`))
  return claim
}

/**
 * 주장 하나의 판정. 화면이 본 지문(seen)과 지금 지문이 다르면(그 주장의 판정이 바뀐 것도) 409이고 아무것도 쓰지 않는다.
 * 해시하는 동안(큰 파일은 오래 걸린다) 그 주장 · 근거가 바뀌어도 409다. 다른 주장이나 절의 보고는 판정을 막지 않는다.
 */
export async function judgeClaim(wb: Workbench, library: string | undefined, id: string, cid: string, body: z.output<typeof C.VerdictBody>, clock = () => new Date()): Promise<Task> {
  const plan = () => {
    const t = mine(wb, id)
    if (t.v2.closed) throw closed()
    return { t, plans: planClaims(wb, id, [claimOf(t, cid)], library, true) }
  }
  const reason = body.reason?.trim()
  if (body.verdict === 'send-back' && !reason) throw new WorkbenchError(400, tl('의견을 적어 주세요.', 'Write your comment.'))
  const first = plan()
  const [print] = await takePrints(first.plans, true)
  if (!print) throw new WorkbenchError(404, tl(`없는 주장: ${cid}`, `No such claim: ${cid}`))
  const moved = () => new ConflictError(tl('읽은 뒤 주장이나 근거가 바뀌었습니다. 다시 읽고 판정해 주세요.', 'The claim or its evidence changed after you read it. Read it again, then judge.'), print.seen)
  const judged = () => new ConflictError(tl('다른 화면에서 이 주장의 판정이 바뀌었습니다. 다시 읽고 판정해 주세요.', 'The verdict on this claim changed on another screen. Read it again, then judge.'), print.seen)
  // 다른 주장의 판정은 막지 않는다: 화면이 보지 못한 폐기는 mark에 적지 않아 저장한 뒤 바로 재확인으로 보인다
  const now = seenOf(print.seen), was = seenOf(body.seen)
  if (now.evidence !== was.evidence) throw moved()
  if (now.judged !== was.judged) throw judged()
  const tracked = await trackedPaths(wb.codeRepo, filePaths(print))
  // 여기부터 동기: 해시하는 동안 바뀐 것이 없는지 보고 바로 쓴다
  const last = plan()
  if (last.plans[0]?.judged !== print.judged) throw judged()
  if (planKey(last.plans[0]) !== planKey(first.plans[0]) || !unmoved(print)) throw moved()
  const at = stamp(clock())
  return edit(wb, last.t, (doc) => editClaim(doc, cid, (claim) => {
    if (claim.verdict) lowerVerdict(claim, 'rejudge', at)
    claim.verdict = body.verdict
    if (reason) claim.reason = reason; else delete claim.reason
    if (body.discardWhy) claim['discard-why'] = body.discardWhy; else delete claim['discard-why']
    claim['judged-at'] = at
    delete claim['sent-at']
    claim.mark = markOf(asSeen(print, was.dropped), tracked, at)
  }))
}

/** 열 때의 비교: 주장마다 지금 지문(판정 요청에 싣는다)과, 승인한 주장은 판정 때와 견준 결과. 파일은 쓰지 않는다. done = the files this request already hashed (taskMarks.ts Prints) */
export async function readMarks(wb: Workbench, library: string | undefined, id: string, done?: Prints): Promise<Omit<TaskMarks, 'delivery'>> {
  const t = readFormat2(wb, id)
  const prints = await takePrints(planClaims(wb, id, t.v2.claims, library), false, done)
  const claims = t.v2.claims.flatMap((c, i) => { const p = prints[i]; return p ? [compareMark(wb, c, p)] : [] })
  const results = Object.fromEntries(claims.flatMap((c) => (c.result ? [[c.id, c.result]] : [])))
  const attempts = [...suspectsOf(t.v2.claims, readAttempts(wb, id).attempts).attempts].map(([a, causes]) => ({ id: a, claims: causes.map((c) => c.claim) }))
  return { hash: t.hash, status: taskStatus({ ...t.v2, resultAt: t.resultAt }, results), claims, ...(attempts.length ? { suspectAttempts: attempts } : {}) }
}

/** 담당 대화에 넣은 의견에 sent-at을 적는다 (넣는 데 성공한 뒤에만 부른다). 부르는 쪽이 읽은 때와 사이에 await가 없어야 한다 */
export function markSent(wb: Workbench, id: string, claimIds: readonly string[], now = new Date()): Task {
  return edit(wb, mine(wb, id), (doc) => { for (const cid of claimIds) editClaim(doc, cid, (claim) => { claim['sent-at'] = stamp(now) }) })
}
