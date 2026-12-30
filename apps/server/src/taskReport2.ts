// 형식 2 작업의 보고 (명세 106 PR 2, 설계는 명세 102 절 2 · 3 · 5): MCP task_report의 새 계약과 형식 2 작업 만들기.
// - 보낸 칸만 고친다. 보낸 절(2–4)은 그 절 본문을 통째로 바꾼다. 1 · 5절(사용자 구역)의 바이트는 건드리지 않는다.
// - 주장은 머리말 claims에서 주장 단위로 고친다. 하나라도 실패하면 아무것도 저장하지 않는다(새 내용을 다 만든 뒤 한 번에 쓴다).
// - 이 파일의 함수는 모두 동기다: 찾기 · 만들기 · 쓰기 사이에 다른 요청이 끼지 않아, 작업마다 쓰기가 한 줄로 서고
//   「프로젝트 + 대화」마다 작업이 하나만 생긴다. await를 넣지 않는다.
import YAML from 'yaml'
import type { z } from 'zod'
import { frontMatter } from '@rw/core'
import * as C from '@rw/core/contract/tasks'
import type { Task, UserZone } from '@rw/core/contract/tasks'
import { localDate, writeAtomic } from './fsutil.js'
import { t as tl } from './i18n.js'
import { userZoneChanges } from './taskChangeCheck.js'
import type { Held, HoldSection, OwnGuard } from './taskOwn.js'
import { newFormat2, readSections, scanSections, writesFormat2 } from './taskFormat2.js'
import { parseTask, readTask, saveTask, scanTasks, stamp, taskIdFor, taskPath, TASKS_DIR } from './tasks.js'
import { hashWithoutOpinions, hasReadOpinions, needOpinionsRead } from './taskUnsent.js'
import { ConflictError, WorkbenchError, type Workbench } from './workbench.js'
import path from 'node:path'

type Report = z.output<typeof C.Report2Body>
type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)
const one = (s: string) => s.replace(/\s+/g, ' ').trim()
const TITLE_MAX = 80

/** 닫은 작업의 보고를 거절하는 말 (명세 102 절 5 · 7) */
export const closedError = () => new WorkbenchError(409, tl('사용자가 닫음: 닫은 작업에는 보고하지 않습니다. 다시 여는 것은 사용자만 합니다. 실행 기록(task_run_add)은 받습니다.', 'Closed by the user: a closed task takes no report. Only the user reopens it. Run records (task_run_add) are still accepted.'))
const notHolder = (id: string) => new WorkbenchError(409, tl(`${id}은(는) 다른 대화가 맡은 작업입니다. 보고는 맡은 대화만 합니다. 실행 기록(task_run_add)은 이 대화에서도 남길 수 있습니다. 맡은 대화를 보관했으면 프로젝트의 주 대화가 보고하거나 하위 대화에 넘깁니다.`, `Another conversation holds ${id}, and only that one reports on it. You can still log runs with task_run_add. When the conversation that holds it is archived, the project's main conversation reports on it or hands it to a sub-conversation.`))
const oldFormatError = (id: string) => new WorkbenchError(409, tl(`${id}은(는) 옛 형식 작업입니다. 옛 형식은 task_report의 kind(proposal · result)로 보고합니다.`, `${id} is an old-format task. Report on it with kind (proposal or result) of task_report.`))
/** 앱 안 대화(chat)에는 task_add가 없다 (mcpTasks.ts): 그 대화가 할 수 있는 길만 말한다 */
const switchError = (chat?: string) => new WorkbenchError(409, `${tl('이 저장소는 작업 형식 2로 쓰기를 켜지 않았습니다. 켜는 것은 사용자가 합니다: workbench/research.yaml에 `task-format: 2` 한 줄을 더합니다.', 'This repository has not turned on writing task format 2. The user turns it on by adding the line `task-format: 2` to workbench/research.yaml.')} ${chat
  ? tl('사용자에게 이 줄을 알리고, 그때까지 결과와 근거는 대화의 답에 적고 record_add(target: project)로 남깁니다.', 'Tell the user about this line. Until then give the result and its evidence in your reply and keep them with record_add (target: project).')
  : tl('그때까지 새 작업은 task_add로 만들고 옛 형식으로 보고합니다.', 'Until then create tasks with task_add and report in the old format.')}`)

const frameError = (why = '') => new WorkbenchError(400, tl(`보낸 글이 절의 틀을 깹니다: ${why || '보낸 글이 다른 절까지 번집니다.'} 절 글 안에는 줄 맨 앞에 \`## 1.\` … \`## 5.\` 꼴을 쓰지 않습니다(소제목은 ###). 코드 울타리는 닫아야 합니다.`, `The text you sent breaks the section frame: ${why || 'it spills into another section.'} Inside a section do not start a line with \`## 1.\` … \`## 5.\` (use ### for subheadings), and close every code fence.`))

/** 쓸 형식 2 작업을 읽는다: 없으면 404, 읽기 전용 · 옛 형식이면 거절 */
export function readFormat2(wb: Workbench, id: string): Task & { v2: NonNullable<Task['v2']> } {
  const t = readTask(wb, id)
  if (t.readOnly) throw new WorkbenchError(422, [tl('읽기 전용 작업입니다. 머리말에 오류가 있어 앱이 이 파일에 쓰지 않습니다.', 'This task is read-only. Its front matter has errors, so the app does not write this file.'), ...t.readOnly.errors.map((d) => `${d.file}:${d.line} — ${d.message}`)].join('\n'))
  if (t.format !== 2 || !t.v2) throw oldFormatError(id)
  return { ...t, v2: t.v2 }
}

/** 그 대화의 형식 2 작업 (프로젝트 + 대화마다 하나) */
export function taskOfChat(wb: Workbench, chat: string): Task | undefined {
  return scanTasks(wb).tasks.find((t) => t.format === 2 && t.v2?.chat === chat)
}

/** 이 대화가 만드는 노트가 딸릴 작업 (명세 156): 맡은 작업. 닫은 작업에는 더하지 않는다 */
export const noteTaskOf = (wb: Workbench, chat: string | undefined): string | undefined => { const task = chat ? taskOfChat(wb, chat) : undefined; return task?.v2?.closed ? undefined : task?.id }

export const cleanTitle = (raw: string | undefined, empty = tl('작업을 새로 만들려면 title이 필요합니다(제목이 한국어면 slug도).', 'title is required to create the task (and slug when the title is Korean).')): string => {
  const title = (raw ?? '').replace(/\s+/g, ' ').trim()
  if (!title) throw new WorkbenchError(400, empty)
  if ([...title].length > TITLE_MAX) throw new WorkbenchError(400, tl(`제목은 ${TITLE_MAX}자까지`, `Titles are up to ${TITLE_MAX} characters`))
  return title
}

/** 새 형식 2 작업의 id와 글 (아직 쓰지 않는다). 스위치가 꺼진 저장소에서는 만들지 않는다 */
export function draftFormat2(wb: Workbench, o: { title?: string | undefined; slug?: string | undefined; agent?: string | undefined; chat?: string | undefined; topic?: string | undefined; references?: string[] | undefined; planBy?: 'none' | 'agent' | 'user'; /** 1절이 모두 에이전트의 글이다: 다시 제안하면 통째로 바뀐다 */ planFrom?: 0; plan?: string; claims?: Rec[] }, now: Date): { id: string; content: string } {
  if (!writesFormat2(wb)) throw switchError(o.chat)
  const title = cleanTitle(o.title)
  const id = taskIdFor(wb, title, localDate(now), o.slug?.trim() || undefined)
  const content = newFormat2({
    title, ...(o.topic ? { topic: o.topic } : {}), agent: o.agent?.trim() || 'claude-code', created: stamp(now), ...(o.chat ? { chat: o.chat } : {}),
    'plan-by': o.planBy ?? 'none', ...(o.planFrom === undefined ? {} : { 'plan-from': o.planFrom }), ...(o.references?.length ? { references: o.references } : {}), ...(o.claims?.length ? { claims: o.claims } : {}),
  }, o.plan)
  // 1절에 적는 글이 다른 절(사용자의 5절 포함)을 꾸미지 못하게: 읽어 낸 절이 넣은 글 그대로인지 본다
  const { sections, error } = readSections(frontMatter(content)?.body ?? '')
  if (!sections || sections.plan !== (o.plan ?? '').replace(/\r\n/g, '\n').trim() || sections.summary || sections.process || sections.issues || sections.opinion) throw frameError(error)
  return { id, content }
}

/** 다음 주장 id: 쓴 번호는 다시 쓰지 않는다 */
export const nextClaimId = (claims: readonly unknown[]): string =>
  `C-${String(Math.max(0, ...claims.map((c) => Number(/^C-(\d+)$/.exec(isRec(c) ? String(c.id) : '')?.[1] ?? 0))) + 1).padStart(2, '0')}`

/** 1절에 사용자가 적은 목표가 있는가 (앱이 만들 때 붙인 소제목). 있으면 에이전트의 제안은 완료 조건과 계획만 그 아래에 더한다 (명세 102의 25) */
const HAS_GOAL = /^### (?:목표|Goal)[ \t]*$/m
const planText = (p: NonNullable<Report['plan']>, goal: boolean) => [...(goal ? [`### ${tl('목표', 'Goal')}`, '', p.goal.trim(), ''] : []), `### ${tl('완료 조건', 'Done condition')}`, '', ...p.endCondition.map((c) => `- ${one(c)}`), '', `### ${tl('계획', 'Plan')}`, '', p.plan.trim()].join('\n')

/** 앱이 제안으로 적은 꼴(planText)이 1절의 끝에 있으면 그 자리. `plan-from`이 없는 옛 작업에서만 쓴다: 목표는 누가 썼는지 알 수 없어 남긴다 */
const OLD_PROPOSAL = /^### (?:완료 조건|Done condition)\n\n(?:- [^\n]*\n)+\n### (?:계획|Plan)\n/gm
/**
 * 1절에서 에이전트의 제안이 아닌 앞부분: 사용자가 적은 글과 인용. 다시 제안할 때 이것은 남기고 뒤만 바꾼다.
 * from = 머리말의 `plan-from`(제안이 시작하는 줄, 첫 글줄이 0). 그 줄이 소제목이 아니면 믿지 않는다. 가를 수 없으면 모두 남긴다: 사용자의 글을 지우지 않는다
 */
function beforeProposal(plan: string, from: unknown): string {
  const rows = plan.split('\n')
  if (typeof from === 'number' && Number.isInteger(from) && from >= 0 && /^### /.test(rows[from] ?? '')) return rows.slice(0, from).join('\n').trimEnd()
  const at = [...plan.matchAll(OLD_PROPOSAL)].at(-1)?.index
  return at === undefined ? plan : plan.slice(0, at).trimEnd()
}

/** 판정을 이력으로 내린다 (덧붙이기만): 재보고 · 새 주장으로 바뀜 · 사용자가 다시 판정함(taskVerdict.ts). 판정 칸과 지문은 비운다. 판정을 새로 만들지 않는다 */
export function lowerVerdict(claim: Rec, by: (typeof C.HISTORY_BY)[number], at: string): void {
  const entry: Rec = { verdict: claim.verdict }
  if (typeof claim.reason === 'string' && claim.reason.trim()) entry.reason = claim.reason
  entry.at = typeof claim['judged-at'] === 'string' && claim['judged-at'].trim() ? claim['judged-at'] : at
  if (typeof claim['sent-at'] === 'string' && claim['sent-at'].trim()) entry['sent-at'] = claim['sent-at']
  if (claim.verdict === 'discard' && claim['discard-why']) entry['discard-why'] = claim['discard-why']
  entry['ended-at'] = at
  entry.by = by
  claim.history = [...(Array.isArray(claim.history) ? claim.history : []), entry]
  for (const key of ['verdict', 'discard-why', 'reason', 'judged-at', 'sent-at', 'mark']) delete claim[key]
}

const evidenceOut = (e: z.output<typeof C.ClaimEvidence>): Rec => ({ kind: e.kind, ...(e.ref?.trim() ? { ref: e.ref.trim() } : {}), ...(e.note?.trim() ? { note: e.note.trim() } : {}), ...(e.level ? { level: e.level } : {}) })
const setText = (claim: Rec, key: string, v: string | undefined) => { if (v === undefined) return; if (v.trim()) claim[key] = v.trim(); else delete claim[key] }

/** 쓴 정리마다 조건이 여기서 성립해야 근거로 받는다 (명세 123 C13) */
const usesOut = (uses: z.output<typeof C.ReportUse>[]): Rec[] => uses.map((u) => {
  const no = u.conditions.find((c) => !c.holds)
  if (no) throw new WorkbenchError(400, tl(`조건이 맞지 않는 정리는 근거로 받지 않습니다: ${u.theorem} — ${no.condition}. 그 정리를 빼고 다시 보고하고, 이 시도는 tried에 적으세요.`, `A theorem whose conditions do not hold here is not accepted as a ground: ${u.theorem} — ${no.condition}. Report again without it, and write the attempt in tried.`))
  return { theorem: u.theorem, conditions: u.conditions.map((c) => ({ condition: c.condition, why: c.why })) }
})
/** 막힌 길을 더한다. 같은 방법과 까닭은 한 번만 */
const addTried = (claim: Rec, tried: z.output<typeof C.ReportTried>[] | undefined, at: string): void => {
  const had = Array.isArray(claim.tried) ? claim.tried.filter(isRec) : []
  const fresh = (tried ?? []).filter((x) => !had.some((h) => h.method === x.method && h.why === x.why && (h.evidence ?? '') === (x.evidence ?? '')))
  if (fresh.length) claim.tried = [...had, ...fresh.map((x) => ({ at, method: x.method, why: x.why, ...(x.evidence ? { evidence: x.evidence } : {}) }))]
}

/**
 * 보고를 글에 입힌다 (순수 함수: 파일을 쓰지 않는다). 돌려주는 글은 다시 읽어 형식 2 검사를 통과한 것이다.
 * 거절(예외)이면 아무것도 바뀌지 않는다.
 */
export function applyReport(t: Task, content: string, body: Report, now: Date, hold?: HoldSection): { content: string; claimIds: string[]; questionIds: string[]; held: Held[] } {
  const v2 = t.v2
  if (!v2) throw oldFormatError(t.id)
  const at = stamp(now)
  const m = frontMatter(content)
  if (!m) throw new WorkbenchError(409, tl('머리말이 없는 파일입니다.', 'The file has no front matter.'))
  const { yaml, eol } = m
  let text = m.body
  const scan = scanSections(text)
  if (!scan.ok) throw new WorkbenchError(409, tl(`본문의 절이 맞지 않아 쓰지 않았습니다: ${scan.error} 다섯 절(## 1. … ## 5.)이 한 번씩 차례로 있어야 합니다. 사용자에게 알리세요.`, `Not written: the body sections do not fit: ${scan.error} The five sections (## 1. … ## 5.) must each appear once, in order. Tell the user.`))
  const doc = YAML.parseDocument(yaml)

  // 1절 제안: 사용자가 확인하기 전까지 다시 낼 수 있다 (12/28). 사용자가 적은 글(인용한 질문 원문 등)은 그대로 두고 그 아래의 제안만 바꾼다
  if (body.plan && v2.planBy === 'user') {
    throw new WorkbenchError(409, tl('1절은 사용자가 확인해 잠겼습니다. 에이전트는 1절을 쓰지 못합니다. 계획을 바꾸려면 사용자에게 말하세요.', 'Section 1 is locked: the user confirmed it. An agent cannot write section 1. To change the plan, tell the user.'))
  }

  // 절: 뒤에서부터 바꿔 앞 절의 자리가 밀리지 않게 한다
  const sectionText = (n: number) => { const s = scan.spans[n - 1]!; return text.slice(s.textStart, s.end) }
  const lines = (md: string) => md.trim().split(/\r?\n/).join(eol)
  /** 다 쓴 뒤에 절마다 있어야 할 글. 보내지 않은 절은 지금 바이트 그대로다 */
  const want = [1, 2, 3, 4, 5].map(sectionText)
  const putSection = (n: number, next: string) => {
    const s = scan.spans[n - 1]!
    want[n - 1] = next
    text = `${text.slice(0, s.textStart)}${next}${text.slice(s.end)}`
  }
  // 사용자가 쓴 문단을 바꾸는 곳은 쓰지 않고 제안으로 (명세 156 C13)
  const held: Held[] = []
  const guard = (n: number, md: string) => {
    if (!hold) return md
    const s = scan.spans[n - 1]!, r = hold(text.slice(s.start, s.textStart), sectionText(n), md)
    held.unshift(...r.held)
    return r.text
  }
  const setSection = (n: number, sent: string | undefined) => { if (sent === undefined) return; const md = guard(n, sent); putSection(n, md.trim() ? `${eol}${lines(md)}${eol}${eol}` : eol) }
  setSection(4, body.issues)
  setSection(3, body.process)
  setSection(2, body.summary)
  if (body.plan) {
    const raw = sectionText(1).replace(/\s+$/, ''), lead = /^(?:[ \t]*\r?\n)*/.exec(raw)?.[0] ?? ''
    const plan = raw.slice(lead.length).replace(/\r\n/g, '\n')
    const own = v2.planBy === 'agent' ? beforeProposal(plan, doc.get('plan-from')) : plan
    const kept = own ? `${lead}${own.split('\n').join(eol)}` : ''
    // 앞의 제안에서 사용자가 고친 문단도 지킨다. 남기는 글(own)은 그대로라 제안에 들지 않는다
    const next = guard(1, `${own}${own ? '\n\n' : ''}${planText(body.plan, !HAS_GOAL.test(own))}`)
    putSection(1, `${kept}${kept ? `${eol}${eol}` : eol}${lines(next.slice(own.length))}${eol}${eol}`)
    doc.set('plan-by', 'agent')
    doc.set('plan-from', own ? own.split('\n').length + 1 : 0)
  }
  const after = scanSections(text)
  if (!after.ok) throw frameError(after.error)
  // 절이 다섯인 것만으로는 모자란다: 꾸민 절 머리 뒤에 울타리를 열어 두면 진짜 절이 그 안에 가려진다. 절마다 있어야 할 글과 바이트로 견준다
  if (after.spans.some((s, i) => text.slice(s.textStart, s.end) !== want[i])) throw frameError()

  // 주장: 머리말의 원래 값(줄표 칸)을 주장 단위로 고친다. 앱이 모르는 하위 칸은 그대로 남는다
  const rawFront: unknown = doc.toJS()
  const claims: Rec[] = isRec(rawFront) && Array.isArray(rawFront.claims) ? rawFront.claims.filter(isRec) : []
  const byId = (id: string) => claims.find((c) => c.id === id)
  const updates = body.claims?.update ?? []
  const adds = body.claims?.add ?? []
  const seen = new Set<string>()
  for (const u of updates) {
    const claim = byId(u.id)
    if (!claim) throw new WorkbenchError(400, tl(`없는 주장: ${u.id}`, `No such claim: ${u.id}`))
    if (seen.has(u.id)) throw new WorkbenchError(400, tl(`claims.update에 ${u.id}가 두 번 있습니다.`, `${u.id} appears twice in claims.update.`))
    seen.add(u.id)
    // 사용자가 고친 문장은 바꾸지 않는다. 다른 문장은 새 주장으로 올려 사용자가 판정한다 (명세 156 C14)
    if (u.statement !== undefined && claim['statement-by'] === 'user' && u.statement.trim() !== claim.statement) throw new WorkbenchError(409, tl(`${u.id}의 문장은 사용자가 고친 것이라 바꾸지 않았습니다. 근거만 고치려면 statement를 빼고, 다른 문장이면 claims.add에 replaces: ${u.id}로 새 주장을 올리세요.`, `The user edited the statement of ${u.id}, so it was not changed. To update only the evidence, leave out statement. For a different statement, send a new claim with claims.add and replaces: ${u.id}.`))
    if (u.statement !== undefined) claim.statement = u.statement
    if (u.evidence !== undefined) claim.evidence = u.evidence.map(evidenceOut)
    setText(claim, 'condition', u.condition)
    setText(claim, 'question', u.question)
    if (u.negative === true) claim.negative = true; else if (u.negative === false) delete claim.negative
    if (u.uses) { if (u.uses.length) claim.uses = usesOut(u.uses); else delete claim.uses }
    addTried(claim, u.tried, at)
    // 막힌 길만 적은 것은 주장을 고친 것이 아니다: 판정과 상태가 그대로다
    if (Object.keys(u).every((k) => k === 'id' || k === 'tried')) continue
    // 에이전트가 사용자가 고친 문장을 읽고 다시 보고했다
    delete claim['edited-at']
    // 재보고: 「의견 보내기」를 받은 주장을 고치면 판정이 이력으로 내려가고 판정 대기가 된다. 다른 판정(승인 · 멈춤 · 폐기)과 지문은 그대로 둔다
    // 여기 온 의견은 에이전트가 읽은 것이다(reportTask2의 needOpinionsRead). 대화로 넣은 적이 없으면 읽고 답한 지금이 전달된 때다
    if (claim.verdict === 'send-back') { claim['sent-at'] ??= at; lowerVerdict(claim, 'rereport', at) }
  }
  const claimIds: string[] = []
  for (const a of adds) {
    const id = nextClaimId(claims)
    let block: unknown
    if (a.replaces) {
      const old = claims.find((c) => c.id === a.replaces && !claimIds.includes(String(c.id)))
      if (!old) throw new WorkbenchError(400, tl(`replaces: 없는 주장 ${a.replaces}`, `replaces: no such claim ${a.replaces}`))
      if (typeof old['replaced-by'] === 'string' && old['replaced-by']) throw new WorkbenchError(409, tl(`${a.replaces}는 이미 ${old['replaced-by']}로 바뀌었습니다.`, `${a.replaces} was already replaced by ${old['replaced-by']}.`))
      old['replaced-by'] = id
      block = old.block
      if (old.verdict === 'send-back') { old['sent-at'] ??= at; lowerVerdict(old, 'replaced', at) }
    }
    const claim: Rec = { id, statement: a.statement, evidence: a.evidence.map(evidenceOut) }
    setText(claim, 'condition', a.condition)
    setText(claim, 'question', a.question)
    if (a.negative === true) claim.negative = true
    if (a.uses?.length) claim.uses = usesOut(a.uses)
    addTried(claim, a.tried, at)
    // 블록을 확인하던 주장을 새 주장으로 바꾸면 블록도 새 주장을 따라간다 (명세 123)
    if (typeof block === 'string') claim.block = block
    claims.push(claim)
    claimIds.push(id)
  }
  if (updates.length || adds.length) doc.set('claims', doc.createNode(claims))

  // 다음 일: 사용자가 이미 시작하거나 뺀 것(started · dropped)은 남기고, 에이전트의 제안은 보낸 목록으로 바꾼다
  if (body.next !== undefined) {
    const known = new Set(claims.map((c) => String(c.id)))
    for (const n of body.next) for (const r of n.rests ?? []) if (!known.has(r)) throw new WorkbenchError(400, tl(`next.rests: 없는 주장 ${r}`, `next.rests: no such claim ${r}`))
    const old: unknown[] = isRec(rawFront) && Array.isArray(rawFront.next) ? rawFront.next : []
    const kept = old.filter((n) => isRec(n) && (n.started || n.dropped === true))
    const items = [...kept, ...body.next.map((n): Rec => ({
      task: one(n.task), ...(n.endCondition?.trim() ? { 'end-condition': one(n.endCondition) } : {}), ...(n.near?.trim() ? { near: n.near.trim() } : {}), ...(n.gap?.trim() ? { gap: n.gap.trim() } : {}),
      ...(n.rests?.length ? { rests: n.rests } : {}), ...(n.first?.trim() ? { first: n.first.trim() } : {}),
    }))]
    if (items.length) doc.set('next', doc.createNode(items)); else doc.delete('next')
  }
  if (body.outputs !== undefined) {
    const outputs = body.outputs.map((o) => o.trim()).filter(Boolean)
    if (outputs.length) doc.set('outputs', doc.createNode(outputs, { flow: true })); else doc.delete('outputs')
  }

  // 유형의 제안과 물음 (명세 180). 보고로 치지 않는다: result-at을 바꾸지 않는다
  if (body.types && JSON.stringify(body.types) !== JSON.stringify(v2.types ?? [])) {
    if (v2.typesBy === 'user') throw new WorkbenchError(409, tl(`유형은 사용자가 정했습니다(${(v2.types ?? []).join(', ')}). types를 빼고 보고하고, 바꿀 까닭이 있으면 사용자에게 말하세요.`, `The user set the types of this task (${(v2.types ?? []).join(', ')}). Report without types, and tell the user if there is a reason to change them.`))
    doc.set('types', doc.createNode(body.types, { flow: true }))
  }
  const questionIds: string[] = []
  if (body.questions) {
    const asked = isRec(rawFront) && Array.isArray(rawFront.questions) ? rawFront.questions.filter(isRec) : []
    let n = Math.max(0, ...asked.map((q) => Number(/^Q(\d+)$/.exec(String(q.id))?.[1] ?? 0)))
    for (const q of body.questions.add) {
      if (asked.some((x) => x.text === q.text && !x.state)) throw new WorkbenchError(409, tl(`같은 물음이 이미 답을 기다립니다: ${q.text}`, `The same question is already waiting for an answer: ${q.text}`))
      const id = `Q${++n}`
      asked.push({ id, text: q.text, at, ...(q.options?.length ? { options: q.options } : {}) })
      questionIds.push(id)
    }
    doc.set('questions', doc.createNode(asked))
  }

  const build = () => `---${eol}${doc.toString({ lineWidth: 0 }).replace(/\n$/, '').split('\n').join(eol)}${eol}---${eol}${text}`
  const check = (next: string) => {
    const parsed = parseTask(t.id, t.file, next)
    if (parsed.readOnly || !parsed.v2) throw new WorkbenchError(400, [tl('보고를 입힌 글이 형식 2 검사를 통과하지 못해 쓰지 않았습니다.', 'Not written: the task with this report applied does not pass the format 2 check.'), ...(parsed.readOnly?.errors.map((d) => d.message) ?? [])].join('\n'))
    return parsed.v2
  }
  // result-at: 에이전트 구역(2–4절 · 주장의 에이전트 칸 · next · outputs)을 하나라도 바꿔 저장한 마지막 때. plan만 보낸 보고는 건드리지 않는다
  const agentPart = (hash: string) => hash.split('.')[0]
  if (agentPart(check(build()).reportHash) !== agentPart(v2.reportHash)) doc.set('result-at', at)
  const next = build()
  check(next)
  // 마지막 확인: 어느 칸으로 왔든 보고가 사용자 구역(1 · 5절 · 판정 칸 · 닫음 · 확인 시각)을 바꾸지 않는다. 규칙은 바뀐 것 검사와 같다
  const touched = userZoneChanges(content, next)
  if (touched.length) throw new WorkbenchError(400, tl(`보고가 사용자 구역을 바꾸게 되어 쓰지 않았습니다: ${touched.join(', ')}.`, `Not written: the report would change what only the user writes: ${touched.join(', ')}.`))
  return { content: next, claimIds, questionIds, held }
}

/**
 * baseHash 규칙 (명세 102 절 5). 충돌은 에이전트 구역만 본다.
 * baseHash 없이 되는 것: 빈 절 채우기 · 빈 next · outputs 채우기 · claims.add · 첫 plan. 글이 있는 절이나 목록, 앞의 제안을 바꾸거나 claims.update를 보내려면 baseHash가 필요하다.
 */
function checkBase(t: Task & { v2: NonNullable<Task['v2']> }, body: Report): UserZone[] | undefined {
  const [agent, plan, opinion, verdicts] = t.v2.reportHash.split('.')
  const zones = (base: string): UserZone[] => {
    const [, p, o, v] = base.split('.')
    return [...(p !== plan ? ['plan' as const] : []), ...(o !== opinion ? ['opinion' as const] : []), ...(v !== verdicts ? ['verdicts' as const] : [])]
  }
  const s = t.v2.sections
  const filled: string[] = []
  if (body.plan && t.v2.planBy === 'agent') filled.push('plan')
  if (body.summary !== undefined && s?.summary) filled.push('summary')
  if (body.process !== undefined && s?.process) filled.push('process')
  if (body.issues !== undefined && s?.issues) filled.push('issues')
  if (body.next !== undefined && t.next.some((n) => !n.started && !n.dropped)) filled.push('next')
  if (body.outputs !== undefined && t.outputs.length) filled.push('outputs')
  if (body.claims?.update?.length) filled.push('claims.update')
  const changed = (base: string | undefined) => { const z = base ? zones(base) : []; return z.length ? tl(` 그사이 사용자가 바꾼 것(userChanged): ${z.join(', ')}.`, ` The user changed meanwhile (userChanged): ${z.join(', ')}.`) : '' }
  if (body.baseHash === undefined) {
    if (filled.length) throw new ConflictError(tl(`baseHash가 필요합니다: 이미 글이 있는 칸(${filled.join(', ')})을 바꾸려 합니다. task_read로 다시 읽고 reportHash를 baseHash로 보내세요.`, `baseHash is required: this would change fields that already have content (${filled.join(', ')}). Read again with task_read and send reportHash as baseHash.`), hashWithoutOpinions(t, body.baseHash))
    return undefined
  }
  if (body.baseHash.split('.')[0] !== agent) throw new ConflictError(tl('그새 에이전트 구역(2–4절 · 주장 · next · outputs)이 바뀌었습니다. task_read로 다시 읽은 뒤 보고하세요.', 'The agent zone (sections 2–4, claims, next, outputs) changed in the meantime. Read again with task_read, then report.') + changed(body.baseHash), hashWithoutOpinions(t, body.baseHash))
  const z = zones(body.baseHash)
  return z.length ? z : undefined
}

/** 주장을 더하기만 하는 보고인가 */
const onlyAddsClaims = (b: Report) => !!b.claims?.add?.length && !b.claims.update?.length && [b.plan, b.summary, b.process, b.issues, b.next, b.outputs].every((x) => x === undefined)

/**
 * 형식 2 작업의 보고. by = 부른 에이전트 이름 (MCP 입구의 x-rw-agent).
 * converting = 여러 작업을 옮기는 대화의 보고 (taskConvert.ts convertsMany): 멈춘 채로 옮긴 작업에 주장을 더하는 것만 받는다. 멈춤은 그대로다.
 * standIn = 맡은 대화가 보관 · 삭제된 작업에 주 대화가 대신 보고한다 (12/26). 주 대화를 맡은 대화로 적지는 않는다: 주 대화는 여러 작업에 보고하고, 어느 작업인지는 늘 taskId가 정한다
 */
export function reportTask2(wb: Workbench, body: Report, by: string | undefined, now = new Date(), converting = false, standIn = false, own?: { guard?: OwnGuard | undefined; /** 쓴 바로 뒤: 제안과 에이전트의 문단을 적는다 */ done(was: string, now: Task, held: Held[]): void }): C.Report2Reply {
  const reply = (id: string, claimIds: string[], userChanged?: UserZone[], read = true, held = 0, questionIds: string[] = []) => {
    return { taskId: id, hash: hashWithoutOpinions(readFormat2(wb, id), body.baseHash, read), claimIds, ...(userChanged ? { userChanged } : {}), ...(held ? { suggested: held } : {}), ...(questionIds.length ? { questionIds } : {}) }
  }
  const existing = body.taskId ? readFormat2(wb, body.taskId) : body.chat ? taskOfChat(wb, body.chat) : undefined
  if (existing) {
    const t = readFormat2(wb, existing.id)
    if (t.v2.closed && !(converting && t.v2.closed.kind === 'pause' && onlyAddsClaims(body))) throw closedError()
    // 담당만 쓰기 (명세 102 절 7): 다른 대화가 맡은 작업에는 보고하지 못한다. 실행 기록(task_run_add)은 막지 않는다
    if (body.chat && t.v2.chat && t.v2.chat !== body.chat && !standIn) throw notHolder(t.id)
    const userChanged = checkBase(t, body)
    needOpinionsRead(t, body.baseHash, [...(body.claims?.update ?? []).map((u) => u.id), ...(body.claims?.add ?? []).flatMap((a) => a.replaces ?? [])])
    if (own?.guard && own.guard.hash !== t.hash) throw new ConflictError(tl('그새 파일이 바뀌었습니다. 다시 읽은 뒤 고치세요', 'The file changed in the meantime. Read it again, then edit'), t.hash)
    let claimIds: string[] = [], questionIds: string[] = [], held: Held[] = []
    const saved = saveTask(wb, t, (content) => { const r = applyReport(t, content, body, now, own?.guard?.hold); claimIds = r.claimIds; questionIds = r.questionIds; held = r.held; return r.content })
    own?.done(t.body, saved, held)
    return reply(t.id, claimIds, userChanged, hasReadOpinions(t, body.baseHash), held.length, questionIds)
  }
  // 새 작업: 앱 안 대화의 첫 보고(chat을 적는다)이거나 앱 밖 에이전트(chat 없음). 글을 다 만든 뒤 한 번에 쓴다: 보고가 거절되면 빈 작업도 남지 않는다
  const draft = draftFormat2(wb, { title: body.title, slug: body.slug, agent: by, chat: body.chat }, now)
  const file = path.posix.join(path.basename(wb.root), TASKS_DIR, `${draft.id}.md`)
  const fresh = parseTask(draft.id, file, draft.content)
  const { content, claimIds, questionIds } = applyReport(fresh, draft.content, body, now)
  writeAtomic(taskPath(wb, draft.id), content)
  own?.done('', readTask(wb, draft.id), [])
  return reply(draft.id, claimIds, undefined, true, 0, questionIds)
}

/** 보고 해시도 받는 「지금」 줄의 baseHash: 형식 2는 파일 해시나 reportHash 가운데 하나와 같으면 된다 */
export const sameBase = (t: Task, baseHash: string): boolean => baseHash === t.hash || (t.format === 2 && baseHash === t.v2?.reportHash)
