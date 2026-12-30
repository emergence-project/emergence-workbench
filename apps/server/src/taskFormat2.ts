// 작업 형식 2를 읽는다 (명세 106 PR 1, 설계는 명세 102 절 1 · 2). 파일은 읽기만 한다. 쓰기는 PR 2가 더한다.
//   ---
//   format: 2
//   title: 임계 지수 대조
//   agent: claude-code
//   created: 2026-12-18 09:10
//   chat: c-ab12                     # 담당 대화 (앱 밖 에이전트 · 인계로 생긴 작업은 없음)
//   plan-by: agent                   # none · agent · user (1절을 누가 채웠나)
//   result-at: 2026-12-18 12:00
//   claims:
//     - id: C-01
//       statement: L=32에서 지수가 0.23이다
//       evidence: [{ kind: run, ref: R1 }]
//   next: [{ task: L=48 한 점 더 }]
//   ---
//   ## 1. 목표 · 완료 조건 · 계획      (사용자 구역)
//   ## 2. 결론                        (요약. 주장은 머리말 claims)
//   ## 3. 과정
//   ## 4. 미확인 · 남은 일             (남은 일은 머리말 next)
//   ## 5. 사용자 의견                  (사용자 구역)
import { legacyStateOf, taskStatus } from '@rw/core'
import * as C from '@rw/core/contract/tasks'
import { CLAIM_ID, CLOSED_KINDS, EVIDENCE_KINDS, EVIDENCE_LEVELS, HISTORY_BY, PLAN_BY, CLAIM_VERDICTS, DISCARD_WHYS, FOLLOW_WHYS, GOAL_RESULTS, QUESTION_STATES, TASK_TYPES } from '@rw/core/contract/tasks'
import type { Claim, Task, TaskSections } from '@rw/core/contract/tasks'

const ClosedSchema = C.TaskV2.shape.closed.unwrap()
import { hashOf } from './fsutil.js'
import { t as tl } from './i18n.js'
import { researchText } from './researchYaml.js'
import YAML from 'yaml'
import type { Workbench } from './workbench.js'
import { WorkbenchError } from './workbench.js'

type Rec = Record<string, unknown>

/** 옛 쓰기 길(판단 · 답 · 다음 지시 · 옛 보고)은 형식 2 작업에 쓰지 않는다. 형식 2의 보고는 새 계약(taskReport2.ts), 판정은 명세 107의 길이다 */
export const format2Error = () => new WorkbenchError(409, tl('형식 2 작업입니다. 이 쓰기 길은 옛 형식 작업만 받습니다. 에이전트의 보고는 task_report의 새 칸(kind 없이 summary · process · issues · claims · next · outputs)으로 합니다.', 'This is a format 2 task. This write path takes old-format tasks only. An agent reports with the new fields of task_report (no kind: summary, process, issues, claims, next, outputs).'))
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string' && !!v.trim()
const optText = (r: Rec, key: string) => r[key] === undefined || r[key] === null || typeof r[key] === 'string'
const oneOf = (v: unknown, values: readonly string[]): v is string => typeof v === 'string' && values.includes(v)
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v.trim() || undefined : typeof v === 'number' || typeof v === 'boolean' ? String(v) : undefined)

/** 서버가 새 작업에 적는 절 머리. 읽을 때는 번호(`## 1.`)만 보고 뒤의 글은 보지 않는다 */
export const SECTION_HEADS = ['## 1. 목표 · 완료 조건 · 계획', '## 2. 결론', '## 3. 과정', '## 4. 미확인 · 남은 일', '## 5. 사용자 의견'] as const

export interface SectionSpan { n: number; /** 머리 줄의 시작 */ start: number; /** 머리 줄 다음(절 글의 시작) */ textStart: number; /** 절의 끝(다음 절 머리 줄의 시작이나 본문 끝) */ end: number }
export type SectionScan = { ok: true; spans: SectionSpan[] } | { ok: false; error: string }

/**
 * 본문에서 다섯 절의 자리를 찾는다. 절 머리는 줄 맨 앞의 `## <1–5>.`이고, 코드 울타리(``` · ~~~) 안의 줄은 머리로 세지 않는다.
 * 다섯 절이 한 번씩 1 → 5 차례로 있어야 한다. 없거나 겹치거나 차례가 다르면 까닭을 돌려주고, 그 작업은 본문을 쓰지 못한다 (명세 102 절 2).
 * 자리는 글자 위치라, 쓰는 쪽이 사용자 구역(1 · 5절)의 바이트를 건드리지 않고 한 절만 바꿀 수 있다.
 */
export function scanSections(body: string): SectionScan {
  const heads: { n: number; start: number; textStart: number }[] = []
  let fence: string | null = null
  let pos = 0
  while (pos <= body.length) {
    const nl = body.indexOf('\n', pos)
    const lineEnd = nl < 0 ? body.length : nl
    const line = body.slice(pos, lineEnd).replace(/\r$/, '')
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (fence) { if (f && f[1]![0] === fence[0] && f[1]!.length >= fence.length && !line.slice(f[0].length).trim()) fence = null }
    else if (f) fence = f[1]!
    else {
      const m = /^## ([1-5])\.(?:\s|$)/.exec(line)
      if (m) heads.push({ n: Number(m[1]), start: pos, textStart: nl < 0 ? body.length : nl + 1 })
    }
    if (nl < 0) break
    pos = nl + 1
  }
  const seen = heads.map((h) => h.n)
  for (let n = 1; n <= 5; n++) {
    const count = seen.filter((x) => x === n).length
    if (count === 0) return { ok: false, error: tl(`${n}절(\`## ${n}.\`)이 없습니다.`, `Section ${n} (\`## ${n}.\`) is missing.`) }
    if (count > 1) return { ok: false, error: tl(`${n}절(\`## ${n}.\`)이 ${count}번 나옵니다.`, `Section ${n} (\`## ${n}.\`) appears ${count} times.`) }
  }
  if (seen.join('') !== '12345') return { ok: false, error: tl(`절의 차례가 1 → 5가 아닙니다 (지금: ${seen.join(' · ')}).`, `The sections are not in order 1 → 5 (now: ${seen.join(' · ')}).`) }
  return { ok: true, spans: heads.map((h, i) => ({ ...h, end: heads[i + 1]?.start ?? body.length })) }
}

/** 다섯 절의 글 (머리 줄을 빼고 앞뒤 빈 줄을 다듬음) */
export function readSections(body: string): { sections?: TaskSections; error?: string } {
  const scan = scanSections(body)
  if (!scan.ok) return { error: scan.error }
  const text = (n: number) => { const s = scan.spans[n - 1]!; return body.slice(s.textStart, s.end).replace(/\r\n/g, '\n').trim() }
  return { sections: { plan: text(1), summary: text(2), process: text(3), issues: text(4), opinion: text(5) } }
}

/** level(확인 수준)은 문헌 근거에만, 아는 값만. 모르는 값을 버리고 읽으면 뒤 판이 더한 수준을 「수준 없음」으로 보이게 된다 */
const evidenceOk = (v: unknown) => isRec(v) && oneOf(v.kind, EVIDENCE_KINDS) && optText(v, 'ref') && optText(v, 'note') && (v.level === undefined || (v.kind === 'lit' && oneOf(v.level, EVIDENCE_LEVELS)))
const historyOk = (v: unknown) => isRec(v) && oneOf(v.verdict, CLAIM_VERDICTS) && optText(v, 'reason') && isText(v.at) && optText(v, 'sent-at') && isText(v['ended-at']) && oneOf(v.by, HISTORY_BY)
const markOk = (v: unknown) => isRec(v) && typeof v.version === 'number' && optText(v, 'at') && Array.isArray(v.items) && v.items.every(isRec) && (v.more === undefined || (Array.isArray(v.more) && v.more.every(isRec)))
const fromOk = (v: unknown) => isRec(v) && isText(v.chat) && (v.turn === undefined || (Number.isInteger(v.turn) && Number(v.turn) >= 0))

const useOk = (v: unknown) => isRec(v) && isText(v.theorem) && Array.isArray(v.conditions) && v.conditions.every((c) => isRec(c) && isText(c.condition) && isText(c.why))
const triedOk = (v: unknown) => isRec(v) && isText(v.method) && isText(v.why) && optText(v, 'at') && optText(v, 'evidence')
/** 주장 하나의 모양이 틀린 까닭 (맞으면 null) */
function claimProblem(v: unknown): string | null {
  if (!isRec(v)) return tl('주장은 { id, statement, evidence } 꼴로 적어야 합니다.', 'A claim must be written as { id, statement, evidence }.')
  if (typeof v.id !== 'string' || !CLAIM_ID.test(v.id)) return tl('id는 C-01 꼴이어야 합니다.', 'id must look like C-01.')
  const where = v.id
  if (!isText(v.statement)) return tl(`${where}: statement(주장 문장)가 필요합니다.`, `${where}: statement is required.`)
  if (!Array.isArray(v.evidence)) return tl(`${where}: evidence는 목록이어야 합니다(비어도 됩니다).`, `${where}: evidence must be a list (it may be empty).`)
  if (!v.evidence.every(evidenceOk)) return tl(`${where}: 근거는 { kind, ref, note, level }이고 kind는 ${EVIDENCE_KINDS.join(' · ')} 중 하나입니다. level은 kind가 lit일 때만 적고 ${EVIDENCE_LEVELS.join(' · ')} 중 하나입니다.`, `${where}: evidence is { kind, ref, note, level } and kind is one of ${EVIDENCE_KINDS.join(' · ')}. level goes only with kind lit and is one of ${EVIDENCE_LEVELS.join(' · ')}.`)
  for (const key of ['condition', 'question', 'reason', 'judged-at', 'sent-at', 'replaced-by']) if (!optText(v, key)) return tl(`${where}: ${key}는 글로 적어야 합니다.`, `${where}: ${key} must be text.`)
  if (v.block !== undefined && (typeof v.block !== 'string' || !/^[a-z0-9]{5}$/.test(v.block))) return tl(`${where}: block은 블록의 이름표(소문자와 숫자 다섯 글자)입니다.`, `${where}: block is a block label (five lowercase letters or digits).`)
  if (v.negative !== undefined && typeof v.negative !== 'boolean') return tl(`${where}: negative는 true · false입니다.`, `${where}: negative is true or false.`)
  if (v.verdict !== undefined && v.verdict !== null && !oneOf(v.verdict, CLAIM_VERDICTS)) return tl(`${where}: verdict는 ${CLAIM_VERDICTS.join(' · ')} 중 하나입니다.`, `${where}: verdict is one of ${CLAIM_VERDICTS.join(' · ')}.`)
  if (v['discard-why'] !== undefined && !oneOf(v['discard-why'], DISCARD_WHYS)) return tl(`${where}: discard-why는 ${DISCARD_WHYS.join(' · ')} 중 하나입니다.`, `${where}: discard-why is one of ${DISCARD_WHYS.join(' · ')}.`)
  if (v.uses !== undefined && (!Array.isArray(v.uses) || !v.uses.every(useOk))) return tl(`${where}: uses는 { theorem, conditions: [{ condition, why }] } 목록입니다.`, `${where}: uses is a list of { theorem, conditions: [{ condition, why }] }.`)
  if (v.tried !== undefined && (!Array.isArray(v.tried) || !v.tried.every(triedOk))) return tl(`${where}: tried는 { method, why, evidence, at } 목록입니다.`, `${where}: tried is a list of { method, why, evidence, at }.`)
  if (v.from !== undefined && !fromOk(v.from)) return tl(`${where}: from은 { chat, turn }입니다.`, `${where}: from is { chat, turn }.`)
  if (v.mark !== undefined && !markOk(v.mark)) return tl(`${where}: mark는 { version, at, items[], more[] }입니다.`, `${where}: mark is { version, at, items[], more[] }.`)
  if (v.history !== undefined && (!Array.isArray(v.history) || !v.history.every(historyOk))) return tl(`${where}: history는 { verdict, reason, at, sent-at, ended-at, by } 목록입니다.`, `${where}: history is a list of { verdict, reason, at, sent-at, ended-at, by }.`)
  return null
}

const nextOk = (v: unknown) => isText(v) || (isRec(v) && isText(v.task) && ['end-condition', 'started', 'near', 'gap', 'first'].every((k) => optText(v, k))
  && (v.dropped === undefined || typeof v.dropped === 'boolean') && (v.rests === undefined || (Array.isArray(v.rests) && v.rests.every(isText))))

/** 물음 · 동결 · 연결 (명세 180). 모르는 하위 칸은 오류가 아니다: 같은 형식 안에서 뒤 판이 칸을 더할 수 있다 */
const questionOk = (v: unknown) => isRec(v) && isText(v.id) && isText(v.text) && optText(v, 'at') && optText(v, 'answer') && optText(v, 'answered-at')
  && (v.options === undefined || (Array.isArray(v.options) && v.options.every(isText))) && (v.state === undefined || oneOf(v.state, QUESTION_STATES))
const frozenOk = (v: unknown) => isRec(v) && isText(v.at) && isText(v.conclusion) && isText(v.why) && optText(v, 'limits') && (v.claims === undefined || (Array.isArray(v.claims) && v.claims.every(isText)))
/** 명세 180이 더한 선택 칸의 모양. 칸이 없거나 비었으면 옛 작업이라 보지 않는다 */
function inspectAdded(data: Rec, issue: (key: string, message: string) => void): void {
  const check = (key: string, ok: (v: unknown) => boolean, shape: string) => {
    const v = data[key]
    if (v !== undefined && v !== null && !ok(v)) issue(key, tl(`${key}: ${shape} 꼴로 적으세요.`, `${key}: write ${shape}.`))
  }
  check('types', (v) => Array.isArray(v) && v.every((x) => oneOf(x, TASK_TYPES)), `[${TASK_TYPES.join(' | ')}]`)
  check('types-by', (v) => v === 'user', 'user')
  check('checked-at', isText, 'text')
  check('goal-result', (v) => oneOf(v, GOAL_RESULTS), GOAL_RESULTS.join(' | '))
  check('questions', (v) => Array.isArray(v) && v.every(questionOk) && new Set(recs(v).map((q) => q.id)).size === v.length, `[{ id, text, at, options[], state: ${QUESTION_STATES.join(' | ')}, answer, answered-at }]`)
  check('frozen', frozenOk, '{ at, conclusion, why, limits, claims[] }')
  check('follows', (v) => isRec(v) && isText(v.task) && oneOf(v.why, FOLLOW_WHYS), `{ task, why: ${FOLLOW_WHYS.join(' | ')} }`)
}

/**
 * 형식 2 머리말의 모양 검사. 오류는 (칸 이름, 글)로 알린다: 오류가 있으면 그 작업은 읽기 전용이다 (명세 105와 같은 길).
 * 형식 2에서 없앤 칸(state · check · end-check · ask · answers · proposal)과 본문 · 주장으로 옮긴 칸(task · end-condition · avoid · conclusion · issues · judged)은
 * 파일에 있어도 읽지 않는다. 오류로 보지 않는다(모르는 선택 칸과 같이 그대로 둔다).
 */
export function inspectFormat2(data: Rec, issue: (key: string, message: string) => void): void {
  if (!isText(data.title)) issue('title', tl('title: 비어 있지 않은 글이 필요합니다.', 'title: non-empty text is required.'))
  for (const key of ['topic', 'agent', 'created', 'chat', 'checkpoint', 'checkpoint-at', 'plan-confirmed-at', 'result-at', 'end-confirmed-at']) {
    if (!optText(data, key)) issue(key, tl(`${key}: 글로 적어야 합니다.`, `${key}: must be text.`))
  }
  if (data.priority !== undefined && data.priority !== null && data.priority !== 1 && data.priority !== 2 && data.priority !== 3) issue('priority', tl('priority: 1(먼저) · 2(보통) · 3(나중) 중 하나로 적으세요.', 'priority: use 1 (first) · 2 (normal) · 3 (later).'))
  const textList = (v: unknown) => Array.isArray(v) && v.every(isText)
  for (const key of ['references', 'outputs']) if (data[key] !== undefined && data[key] !== null && !textList(data[key])) issue(key, tl(`${key}: 글 목록으로 적어야 합니다.`, `${key}: must be a list of text.`))
  if (data['plan-by'] !== undefined && !oneOf(data['plan-by'], PLAN_BY)) issue('plan-by', tl(`plan-by: ${PLAN_BY.join(' · ')} 중 하나로 적으세요.`, `plan-by: use one of ${PLAN_BY.join(' · ')}.`))
  const closed = data.closed
  if (closed !== undefined && closed !== null && !(isRec(closed) && oneOf(closed.kind, CLOSED_KINDS) && isText(closed.at) && optText(closed, 'note'))) {
    issue('closed', tl(`closed: { kind: ${CLOSED_KINDS.join('|')}, at, note }로 적으세요.`, `closed: write { kind: ${CLOSED_KINDS.join('|')}, at, note }.`))
  }
  if (data.next !== undefined && data.next !== null && !(Array.isArray(data.next) && data.next.every(nextOk))) {
    issue('next', tl('next: 지시 글 또는 { task, end-condition, near, gap, rests[], first } 목록으로 적으세요.', 'next: give a list of instruction text or { task, end-condition, near, gap, rests[], first }.'))
  }
  inspectAdded(data, issue)
  const claims = data.claims
  if (claims === undefined || claims === null) return
  if (!Array.isArray(claims)) { issue('claims', tl('claims: 주장 목록으로 적어야 합니다.', 'claims: must be a list of claims.')); return }
  const ids = new Set<string>()
  for (const c of claims) {
    const problem = claimProblem(c)
    if (problem) { issue('claims', `claims: ${problem}`); return }
    const id = isRec(c) ? String(c.id) : ''
    if (ids.has(id)) { issue('claims', tl(`claims: 주장 id ${id}가 겹칩니다.`, `claims: claim id ${id} appears twice.`)); return }
    ids.add(id)
  }
}

/**
 * 보고의 baseHash (명세 102 절 5): 에이전트 구역과 사용자 구역 셋(1절 · 5절 · 판정과 유형 · 물음)을 따로 해시해 점으로 이은 글.
 * 충돌 검사는 첫 마디(에이전트 구역)만 본다: 사용자가 1 · 5절이나 판정을 고친 직후의 보고가 거절되지 않는다.
 * 막힌 길(tried)은 더하기만 하고 주장의 상태를 바꾸지 않으므로 넣지 않는다: 막힌 길만 적은 보고는 사용자 차례를 만들지 않는다.
 * 사용자가 누른 다음 일의 시작 · 버림(started · dropped)은 에이전트 구역에 넣지 않는다.
 */
export function reportHashOf(t: { sections?: TaskSections | undefined; claims: readonly Claim[]; next: Task['next']; outputs: readonly string[]; planBy: string; planConfirmedAt?: string | undefined; closed?: unknown; types?: unknown; questions?: unknown }): string {
  const h = (v: unknown) => hashOf(JSON.stringify(v)).slice(0, 10)
  const agent = h([t.sections?.summary ?? '', t.sections?.process ?? '', t.sections?.issues ?? '',
    t.claims.map((c) => [c.id, c.statement, c.evidence, c.condition ?? '', c.negative === true, c.question ?? '', ...(c.uses?.length ? [c.uses] : [])]),
    t.next.filter((n) => !n.started && !n.dropped).map((n) => [n.task, n.endCondition ?? '', n.near ?? '', n.gap ?? '', n.rests ?? [], n.first ?? '']), t.outputs])
  const plan = h([t.sections?.plan ?? '', t.planBy, t.planConfirmedAt ?? ''])
  const opinion = h(t.sections?.opinion ?? '')
  const verdicts = h([t.claims.map((c) => [c.id, c.verdict ?? '', c.reason ?? '', c.judgedAt ?? '', c.sentAt ?? '', ...(c.discardWhy ? [c.discardWhy] : [])]), t.closed ?? null,
    ...(t.types || t.questions ? [t.types ?? null, t.questions ?? null] : [])])
  return [agent, plan, opinion, verdicts].join('.')
}

/** 앱이 뜻을 아는 머리말 칸. 그 밖의 칸은 「모르는 선택 칸」이라 쓰기 뒤에도 그대로 남아야 한다. 형식 2는 없앤 · 옮긴 옛 칸도 모르는 칸처럼 그대로 둔다 */
export const KNOWN_KEYS = new Set(['format', 'title', 'topic', 'priority', 'agent', 'created', 'state', 'task', 'end-condition', 'references', 'avoid', 'checkpoint', 'checkpoint-at',
  'result-at', 'conclusion', 'end-check', 'ask', 'issues', 'next', 'outputs', 'check', 'proposal', 'answers', 'judged'])
export const KNOWN_KEYS2 = new Set(['format', 'title', 'topic', 'priority', 'agent', 'created', 'chat', 'references', 'outputs', 'checkpoint', 'checkpoint-at',
  'plan-by', 'plan-from', 'plan-confirmed-at', 'result-at', 'end-confirmed-at', 'closed', 'next', 'claims', 'types', 'types-by', 'checked-at', 'goal-result', 'questions', 'frozen', 'follows'])

/** 저장소의 스위치 (명세 102 절 11 ②): workbench/research.yaml에 `task-format: 2`가 있으면 새 작업을 형식 2로 만든다. 읽지 못하면 옛 형식 */
export function writesFormat2(wb: Workbench): boolean {
  if (wb.more.concepts) return true // 라이브러리에는 research.yaml이 없다
  try { const v: unknown = YAML.parse(researchText(wb)); return isRec(v) && v['task-format'] === 2 } catch { return false }
}

/** 새 형식 2 작업의 글: 머리말과 빈 다섯 절. plan = 1절에 처음 적을 글 */
export function newFormat2(front: Rec, plan = ''): string {
  const body = SECTION_HEADS.map((h, i) => (i === 0 && plan.trim() ? `${h}\n\n${plan.trim()}\n` : `${h}\n`)).join('\n')
  return `---\n${YAML.stringify({ format: 2, ...front }, { lineWidth: 0 })}---\n\n${body}`
}

/** 값이 undefined인 칸을 뺀다 (YAML에서 온 값이라 JSON으로 옮겨도 같다) */
const prune = (v: unknown): unknown => JSON.parse(JSON.stringify(v))
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : [])
const texts = (v: unknown) => (Array.isArray(v) ? v.map(str).filter((s) => s !== undefined) : [])

/** 파일의 주장(줄표 칸)을 계약의 주장(낙타 칸)으로. 모양은 inspectFormat2가 먼저 봤고, 계약이 한 번 더 본다 */
const claimOf = (v: Rec): Claim => C.Claim.parse(prune({
  id: v.id,
  statement: str(v.statement),
  block: v.block,
  evidence: recs(v.evidence).map((e) => prune({ kind: e.kind, ref: str(e.ref), note: str(e.note), level: str(e.level) })),
  uses: recs(v.uses).length ? recs(v.uses).map((u) => ({ theorem: str(u.theorem), conditions: recs(u.conditions).map((c) => ({ condition: str(c.condition), why: str(c.why) })) })) : undefined,
  tried: recs(v.tried).length ? recs(v.tried).map((x) => ({ at: str(x.at), method: str(x.method), why: str(x.why), evidence: str(x.evidence) })) : undefined,
  condition: str(v.condition),
  negative: v.negative === true ? true : undefined,
  question: str(v.question),
  from: isRec(v.from) ? { chat: str(v.from.chat), turn: v.from.turn } : undefined,
  verdict: v.verdict ?? undefined,
  discardWhy: v.verdict === 'discard' ? v['discard-why'] : undefined,
  reason: str(v.reason),
  judgedAt: str(v['judged-at']),
  sentAt: str(v['sent-at']),
  mark: isRec(v.mark) ? { version: v.mark.version, at: str(v.mark.at), items: v.mark.items, more: v.mark.more } : undefined,
  history: recs(v.history).map((h) => ({ verdict: h.verdict, reason: str(h.reason), at: str(h.at), sentAt: str(h['sent-at']), endedAt: str(h['ended-at']), by: h.by, edited: h.edited === true ? true : undefined, discardWhy: h.verdict === 'discard' ? h['discard-why'] : undefined })),
  replacedBy: str(v['replaced-by']),
  editedAt: str(v['edited-at']),
}))

/** 명세 180이 더한 칸. 없으면 칸을 만들지 않는다 */
const addedOf = (fm: Rec) => ({
  types: texts(fm.types).length ? texts(fm.types) : undefined,
  typesBy: fm['types-by'] ?? undefined,
  checkedAt: str(fm['checked-at']),
  goalResult: fm['goal-result'] ?? undefined,
  questions: Array.isArray(fm.questions) ? recs(fm.questions).map((q) => ({
    id: str(q.id), text: str(q.text), at: str(q.at), options: texts(q.options).length ? texts(q.options) : undefined,
    state: q.state, answer: str(q.answer), answeredAt: str(q['answered-at']),
  })) : undefined,
  frozen: isRec(fm.frozen) ? { at: str(fm.frozen.at), conclusion: str(fm.frozen.conclusion), why: str(fm.frozen.why), limits: str(fm.frozen.limits), claims: texts(fm.frozen.claims) } : undefined,
  follows: isRec(fm.follows) ? { task: str(fm.follows.task), why: fm.follows.why } : undefined,
})

const nextOf = (v: unknown): unknown => {
  if (typeof v === 'string') return v.trim() ? { task: v.trim() } : undefined
  if (!isRec(v)) return undefined
  const rests = texts(v.rests)
  return {
    task: str(v.task), endCondition: str(v['end-condition']), started: str(v.started), dropped: v.dropped === true ? true : undefined,
    near: str(v.near), gap: str(v.gap), rests: rests.length ? rests : undefined, first: str(v.first),
  }
}

/**
 * 검사를 통과한 형식 2 머리말과 본문에서 작업을 만든다. 상태는 여기서 계산하고 파일에 없다.
 * plan-by 칸이 없는 형식 2 파일은 user로 읽는다: 모를 때는 에이전트가 1절을 쓰지 못하는 쪽이 안전하다.
 */
export function taskFromFormat2(base: Pick<Task, 'id' | 'file' | 'hash' | 'mtime'>, fm: Rec, body: string): Task {
  const claims = recs(fm.claims).map(claimOf)
  const closed = isRec(fm.closed) ? ClosedSchema.parse(prune({ kind: fm.closed.kind, at: str(fm.closed.at), note: str(fm.closed.note) })) : undefined
  const planBy = PLAN_BY.find((p) => p === fm['plan-by']) ?? 'user'
  const resultAt = str(fm['result-at'])
  const endConfirmedAt = str(fm['end-confirmed-at'])
  const { sections, error } = readSections(body)
  const status = taskStatus({ closed, planBy, resultAt, endConfirmedAt, claims })
  const next = C.Task.shape.next.parse(prune((Array.isArray(fm.next) ? fm.next : []).map(nextOf).filter((n) => n !== undefined)))
  const outputs = texts(fm.outputs)
  const planConfirmedAt = str(fm['plan-confirmed-at'])
  const added = addedOf(fm)
  return C.Task.parse(prune({
    ...base,
    title: str(fm.title),
    topic: str(fm.topic),
    priority: fm.priority ?? undefined,
    agent: str(fm.agent) ?? '',
    created: str(fm.created) ?? '',
    state: legacyStateOf(status),
    task: sections?.plan ?? '',
    references: texts(fm.references),
    resultAt,
    checkpoint: str(fm.checkpoint),
    checkpointAt: str(fm['checkpoint-at']),
    asks: [], issues: [],
    next,
    outputs,
    check: {}, answers: [], judged: [],
    body,
    format: 2,
    v2: {
      planBy, planConfirmedAt, endConfirmedAt, closed, ...added, chat: str(fm.chat),
      sections, sectionsError: error, claims, status,
      reportHash: reportHashOf({ sections, claims, next, outputs, planBy, planConfirmedAt, closed, types: added.types, questions: added.questions }),
    },
  }))
}
