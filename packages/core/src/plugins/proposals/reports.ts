/**
 * 에이전트 제안 (12/2 사용자 결정, docs/feedback/README.md 9절): 보고 · 검수 · 사용자 답 파일을 읽고 지금 상태를 계산하는 한 곳.
 * 서버(plugins/proposals/store.ts)와 서버 없이 도는 pnpm agent:reports가 같은 계산을 쓴다.
 *
 * 세 폴더 모두 날짜 md이고 항목을 덧붙이기만 한다. 그래서 두 컴퓨터가 따로 써도 피드백 날짜 파일과 같은 「## 」 항목 단위 합치기
 * (feedbackMerge.ts → mergeJournalText)를 받는다 (합치기 코드를 고치지 않는다). 항목 머리 줄마다 id · 덧붙인 글자가 있어 겹치지 않는다.
 *  - reports/YYYY-MM-DD.md  보고 원문 (앱 서버만: 에이전트의 feedback_report를 받아 쓴다)
 *  - screening/YYYY-MM-DD.md 검수 판정 (검수 대화만: feedback_screen을 앱이 받아 쓴다)
 *  - report-answers/YYYY-MM-DD.md 사용자의 받기 · 거절 · 되살리기 · 의견 (앱만)
 * 값은 모두 한 줄이라(적을 때 줄바꿈을 공백으로) 글 속 줄이 새 항목 머리로 읽히지 않는다.
 */
import { EVIDENCE_KINDS, REPORT_ANSWERS, REPORT_KINDS, REPORT_LEVELS, REPORT_TYPES, REPORT_URGENCIES, SCREEN_VERDICTS, type Answered, type Evidence, type Report, type ReportAnswer, type ReportBody, type ReportLevel, type ReportType, type ReportUrgency, type ScreenItem, type ScreenVerdict, type Screened } from '../../contract/proposals.js'
import { foldText } from '../../find-text.js'

export const REPORT_DIR = 'reports'
export const SCREEN_DIR = 'screening'
export const ANSWER_DIR = 'report-answers'
/** 검수 한 번에 올릴 수 있는 수 */
export const RAISE_MAX = 5
/** 정기 검수 시각, 그리고 기다리지 않고 검수하는 대기 수 */
export const SCREEN_AT = '22:00'
export const SCREEN_WAITING = 8
/**
 * 제안 기준의 정본 (12/25 사용자 결정 「한도만 풀고, 단 제안하는 기준만 명확하게 알려주자」). 보내는 쪽(도구 feedback_report의 설명)과
 * 거르는 쪽(검수 대화의 첫 지시 · feedback_reports)이 이 글을 그대로 읽는다. 다른 글은 이곳을 가리키기만 한다.
 * short = 번호의 뜻만 (도구 feedback_screen의 번호 칸)
 */
export const PROPOSAL_CRITERIA: readonly { n: number; short: string; ko: string; en: string }[] = [
  { n: 1, short: 'in the app', ko: '앱의 문제이거나 앱에 필요한 기능이다. 맡은 일 자체의 문제가 아니다.', en: 'It is a problem in the app or a feature that the app needs. It is not a problem of the task itself.' },
  { n: 2, short: 'evidence', ko: '직접 겪은 근거가 있다: 재현 차례 · 측정값 · 그림 · 도구 기록 가운데 하나.', en: 'It has evidence from your own work: steps that reproduce it, a measured value, a picture, or a tool record.' },
  { n: 3, short: 'no overlap', ko: '이미 있는 보고 · 피드백 · 열린 PR과 겹치지 않는다.', en: 'It does not overlap an existing report, feedback item or open pull request.' },
  { n: 4, short: 'fits what the user decided', ko: '사용자가 정한 것과 어긋나지 않는다. 바꾸자는 제안이면 무엇이 달라졌는지 적는다.', en: 'It does not go against what the user decided. If it proposes to change a decision, it says what is different now.' },
  { n: 5, short: 'clear improvement', ko: '고치는 크기에 견주어 나아지는 것이 분명하다.', en: 'The improvement is clear for the size of the change.' },
]
/** 12/25 전 판정의 기준 번호(파일의 `- 기준:`) → 지금 번호(`- 제안 기준:`). 옛 1 재현 · 2 겹침 · 3 사용자가 정한 것 · 4 근거 없는 기능 · 5 효과 */
const OLD_CRITERION: Readonly<Record<number, number>> = { 1: 2, 2: 3, 3: 4, 4: 2, 5: 5 }

const HEAD = /^## (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) · ([^·]+?) · (r-[a-z0-9-]+)(?: · [a-z0-9]+)?$/
const FIELD = /^- ([^:]+): (.*)$/
const EVIDENCE_LINE = /^\s+\d+\. \[([^\]]+)\] (.*)$/
/** 번호 목록 한 줄 (근거는 위의 [종류]가 붙고, 검수 까닭은 붙지 않는다) */
const LIST_LINE = /^\s+\d+\. (.*)$/
export const REPORT_ID = /^r-\d{8}-\d{6}-[a-z0-9]+$/

/** 한 줄 값: 줄바꿈 · 연속 공백을 공백 하나로 */
export const oneLine = (s: string, max = 600) => s.replace(/\s+/g, ' ').trim().slice(0, max)

interface Entry { date: string; time: string; action: string; id: string; fields: Map<string, string>; evidence: Evidence[]; reasons: string[]; order: number }

/** 파일 하나를 항목으로 (머리 줄이 이 꼴이 아닌 항목은 건너뛴다) */
export function parseReportFile(text: string, start = 0): Entry[] {
  const out: Entry[] = []
  let cur: Entry | null = null
  /** 지금 읽는 번호 목록의 칸 (`- 근거:` · `- 까닭:` 다음 줄들) */
  let list: string | undefined
  for (const l of text.replace(/\r\n/g, '\n').split('\n')) {
    if (l.startsWith('## ')) {
      if (cur) out.push(cur)
      const m = HEAD.exec(l)
      cur = m ? { date: m[1]!, time: m[2]!, action: m[3]!.trim(), id: m[4]!, fields: new Map(), evidence: [], reasons: [], order: start + out.length } : null
      list = undefined
      continue
    }
    if (!cur) continue
    const e = EVIDENCE_LINE.exec(l)
    if (e && list === '근거') {
      const kind = EVIDENCE_KINDS.find((k) => k === e[1])
      if (kind) cur.evidence.push({ kind, text: e[2]!.trim() })
      continue
    }
    const n = LIST_LINE.exec(l)
    if (n && list === '까닭') { cur.reasons.push(n[1]!.trim()); continue }
    const f = FIELD.exec(l) ?? /^- ([^:]+):$/.exec(l)
    if (f) { const label = f[1]!.trim(), value = (f[2] ?? '').trim(); list = value ? undefined : label; if (value) cur.fields.set(label, value) }
  }
  if (cur) out.push(cur)
  return out
}

const pick = <T extends string>(list: readonly T[], v: string | undefined): T | undefined => list.find((x) => x === v)
const at = (e: Pick<Entry, 'date' | 'time'>) => `${e.date}T${e.time}`

/** 보고 항목 글 (머리 줄 포함). model = 보고한 대화의 모델 (앱이 붙인다) */
export function reportBlock(id: string, when: { date: string; time: string }, b: ReportBody & { model?: string }): string {
  const lines = [
    `## ${when.date} ${when.time} · 보고 · ${id}`,
    `- 분야: ${b.kind}`,
    `- 유형: ${b.type}`,
    `- 무엇: ${oneLine(b.what, 300)}`,
    `- 중요도: ${b.importance}`,
    `- 긴급: ${b.urgency}`,
    b.impact && `- 영향: ${oneLine(b.impact)}`,
    b.proposal && `- 제안: ${oneLine(b.proposal)}`,
    b.files?.length && `- 관련 파일: ${b.files.map((f) => oneLine(f, 300)).join(' · ')}`,
    b.target && `- 부위: ${oneLine(b.target, 200)}`,
    b.pictures?.length && `- 그림: ${b.pictures.map((x) => oneLine(x, 300)).join(' · ')}`,
    `- 대화: ${oneLine(b.chat, 80)}`,
    b.by && `- 보낸 이: ${oneLine(b.by, 40)}`,
    b.model && `- 모델: ${oneLine(b.model, 80)}`,
    '- 근거:',
    ...b.evidence.map((e, i) => `  ${i + 1}. [${e.kind}] ${oneLine(e.text)}`),
  ]
  return lines.filter(Boolean).join('\n')
}

/**
 * 판정을 남긴 검수 대화들: 그 대화의 첫 판정 시각과, 사용자가 「지금 검수」로 열었는지 (12/27). 판정 파일은 컴퓨터끼리 함께 쓰므로 다른 컴퓨터의 검수도 보인다.
 * 표시가 없는 판정은 앱이 저절로 연 검수의 것으로 본다
 */
export function screeningsOf(screens: Entry[]): { chat: string; at: string; byUser: boolean }[] {
  const out = new Map<string, { chat: string; at: string; byUser: boolean }>()
  for (const e of screens) {
    const chat = e.fields.get('검수 대화')
    if (!chat || !pick(SCREEN_VERDICTS, e.action)) continue
    const had = out.get(chat)
    out.set(chat, { chat, at: had && had.at < at(e) ? had.at : at(e), byUser: !!had?.byUser || e.fields.get('연 이') === '사용자' })
  }
  return [...out.values()]
}

/** 검수 판정 항목 글. before = 다시 판정이면 그 전 판정, byUser = 「지금 검수」로 연 검수 */
export function screenBlock(when: { date: string; time: string }, nonce: string, chat: string, s: ScreenItem, before?: ScreenVerdict, byUser?: boolean): string {
  return [
    `## ${when.date} ${when.time} · ${s.verdict} · ${s.id} · ${nonce}`,
    '- 까닭:',
    ...s.reasons.map((x, i) => `  ${i + 1}. ${oneLine(x, 300)}`),
    s.type && `- 유형: ${s.type}`,
    s.criterion && `- 제안 기준: ${s.criterion}`,
    s.into && `- 합칠 곳: ${oneLine(s.into, 200)}`,
    s.importance && `- 중요도: ${s.importance}`,
    s.urgency && `- 긴급: ${s.urgency}`,
    before && `- 다시 판정: ${before}`,
    `- 검수 대화: ${oneLine(chat, 80)}`,
    byUser && '- 연 이: 사용자',
  ].filter(Boolean).join('\n')
}

/** 사용자 답 항목 글 */
export function answerBlock(when: { date: string; time: string }, nonce: string, id: string, answer: ReportAnswer, o: { note?: string; key?: string } = {}): string {
  return [
    `## ${when.date} ${when.time} · ${answer} · ${id} · ${nonce}`,
    o.key && `- 피드백: ${oneLine(o.key, 300)}`,
    o.note && `- 말: ${oneLine(o.note, 2000)}`,
  ].filter(Boolean).join('\n')
}

/**
 * 세 폴더의 항목들을 보고 목록으로 (새것부터). 상태는 시각 차례로 따라간다:
 * 검수 전 대기 → 올림 · 거름(합침 · 거름) · 대기(보류) → 사용자 받음 · 거절(거름) · 되살림(올림). 의견은 상태를 바꾸지 않는다
 */
export function replayReports(reports: Entry[], screens: Entry[], answers: Entry[]): Report[] {
  const out: Report[] = []
  const byId = (list: Entry[]) => {
    const m = new Map<string, Entry[]>()
    for (const e of list) m.set(e.id, [...(m.get(e.id) ?? []), e])
    return m
  }
  const sm = byId(screens), am = byId(answers)
  for (const r of reports) {
    if (r.action !== '보고' || out.some((x) => x.id === r.id)) continue
    // 12/2 처음 판은 「종류」였다 (분야로 바꿈): 둘 다 읽는다
    const kind = pick(REPORT_KINDS, r.fields.get('분야') ?? r.fields.get('종류'))
    const type: ReportType = pick(REPORT_TYPES, r.fields.get('유형')) ?? feedbackKindOf(kind ?? '버그')
    const importance = pick(REPORT_LEVELS, r.fields.get('중요도'))
    const urgency = pick(REPORT_URGENCIES, r.fields.get('긴급'))
    const what = r.fields.get('무엇')
    if (!kind || !importance || !urgency || !what) continue
    const files = r.fields.get('관련 파일')?.split(' · ').map((s) => s.trim()).filter(Boolean)
    const pictures = r.fields.get('그림')?.split(' · ').map((s) => s.trim()).filter((s) => /^pictures\//.test(s))
    const rep: Report = {
      id: r.id, at: at(r), chat: r.fields.get('대화') ?? '', ...(r.fields.get('보낸 이') && { by: r.fields.get('보낸 이') }), ...(r.fields.get('모델') && { model: r.fields.get('모델') }),
      kind, type, what, evidence: r.evidence, importance, urgency,
      ...(r.fields.get('영향') && { impact: r.fields.get('영향') }), ...(r.fields.get('제안') && { proposal: r.fields.get('제안') }),
      ...(files?.length && { files }), ...(r.fields.get('부위') && { target: r.fields.get('부위') }), ...(pictures?.length && { pictures }),
      state: '대기',
    }
    type Ev = { kind: 's'; e: Entry } | { kind: 'a'; e: Entry }
    const events: Ev[] = [...(sm.get(r.id) ?? []).map((e) => ({ kind: 's' as const, e })), ...(am.get(r.id) ?? []).map((e) => ({ kind: 'a' as const, e }))]
      .sort((x, y) => at(x.e).localeCompare(at(y.e)) || x.e.order - y.e.order)
    const answered: Answered[] = []
    for (const ev of events) {
      if (ev.kind === 's') {
        const verdict = pick(SCREEN_VERDICTS, ev.e.action)
        if (!verdict || rep.state === '받음') continue
        const crit = Number(ev.e.fields.get('제안 기준')) || (OLD_CRITERION[Number(ev.e.fields.get('기준'))] ?? 0)
        const imp = pick(REPORT_LEVELS, ev.e.fields.get('중요도')), urg = pick(REPORT_URGENCIES, ev.e.fields.get('긴급')), typ = pick(REPORT_TYPES, ev.e.fields.get('유형'))
        const before = pick(SCREEN_VERDICTS, ev.e.fields.get('다시 판정'))
        rep.screen = {
          at: at(ev.e), verdict, reasons: ev.e.reasons.length ? ev.e.reasons : ev.e.fields.get('까닭') ? [ev.e.fields.get('까닭')!] : [], chat: ev.e.fields.get('검수 대화') ?? '',
          ...(crit >= 1 && crit <= 5 && { criterion: crit }), ...(ev.e.fields.get('합칠 곳') && { into: ev.e.fields.get('합칠 곳') }),
          ...(imp && { importance: imp }), ...(urg && { urgency: urg }), ...(typ && { type: typ }), ...(before && { before }),
        }
        rep.state = verdict === '올림' ? '올림' : verdict === '보류' ? '대기' : '거름'
        if (verdict === '보류') { rep.held = true; rep.holds = (rep.holds ?? 0) + 1 } else delete rep.held
        continue
      }
      const answer = pick(REPORT_ANSWERS, ev.e.action)
      if (!answer) continue
      const key = ev.e.fields.get('피드백'), note = ev.e.fields.get('말')
      answered.push({ at: at(ev.e), answer, ...(note && { note }), ...(key && { key }) })
      if (answer === '받음') { rep.state = '받음'; if (key) rep.key = key; delete rep.held }
      else if (answer === '거절') { rep.state = '거름'; rep.rejected = true; delete rep.held }
      else if (answer === '되살림') { rep.state = '올림'; rep.restored = true; delete rep.held; delete rep.rejected }
    }
    if (answered.length) rep.answers = answered
    out.push(rep)
  }
  return out.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
}

/** 검수를 한 번도 받지 않은 보고 */
export const unscreened = (list: Report[]) => list.filter((r) => r.state === '대기' && !r.screen)
/** 검수가 볼 것: 검수 전 + 보류 */
export const toScreen = (list: Report[]) => list.filter((r) => r.state === '대기')
/** 그림의 이름만 (차례 · 겹침 없이): 보고가 적은 mockups/ 이름과, 앱이 옮겨 적은 pictures/<날짜-시각>-mockup-<이름>.<확장자>(feedbackMockups.ts copyMockups)가 같아진다 */
const pictureNames = (list: string[] = []) => [...new Set(list.map((x) => oneLine(x
  .replace(/^pictures\/\d{4}-\d{2}-\d{2}-\d{4}-mockup-/, '').replace(/\.(?:png|jpe?g|webp|gif|html)$/i, '').replace(/^\d{4}-\d{2}-\d{2}-/, ''), 300)))].sort()
/**
 * 같은 대화가 글자까지 같은 보고를 이미 보냈고 아직 열려 있으면(대기 · 올림) 그 보고. 도구 부르기를 되풀이하는 고장이 같은 항목을 쌓지 않게 한다.
 * 보고 수를 세지 않는다. 근거나 그림을 더하거나 바꾼 보고, 끝난 보고(받음 · 거름)와 같은 글은 새 보고다
 */
export function sameOpenReport(list: Report[], b: ReportBody): Report | undefined {
  const words = (x: ReportBody) => reportBlock('', { date: '', time: '' }, { ...x, by: undefined, model: undefined, pictures: pictureNames(x.pictures) })
  const mine = words(b)
  return list.find((r) => (r.state === '대기' || r.state === '올림') && words(r) === mine)
}
/** 지금 중요도 · 긴급 (검수가 다시 매겼으면 그 값) */
export const levelOf = (r: Report): { importance: ReportLevel; urgency: ReportUrgency; type: ReportType } => ({ importance: r.screen?.importance ?? r.importance, urgency: r.screen?.urgency ?? r.urgency, type: r.screen?.type ?? r.type })

/**
 * 보고한 쪽이 읽는 검수 결과 (MCP feedback_report_results, 12/2 피드백 「에이전트 제안」 #3: 보내고 끝이라 어떤 보고가 쓸모 있었는지 배우지 못하고
 * 같은 문제를 여러 대화가 거듭 보냈다). chat = 부른 대화 (mine이면 그 대화 것만).
 * 목록은 짧게(12/27: 보내기 전에 관계없는 까닭까지 읽었다): 번호 · 무엇 · 상태 · 판정 · 기준 번호 · 합친 곳. 근거와 까닭은 id로 하나를 고를 때만.
 * query는 보고 전체에서 찾는다: 에이전트마다 같은 문제를 다른 말로 적으므로 한 말만 맞아도 보이고, 많이 맞은 것부터(같으면 새것부터)
 */
export function resultsText(list: Report[], o: { chat?: string; mine?: boolean; max?: number; query?: string; id?: string } = {}): string {
  const max = o.max ?? 20
  if (o.id) {
    const r = list.find((x) => x.id === o.id)
    return r ? fullResult(r, o.chat) : `No report has the id ${o.id}.`
  }
  const from = o.mine ? list.filter((r) => r.chat === o.chat) : list
  const words = [...new Set(foldText(o.query ?? '').split(/\s+/).filter(Boolean))]
  const rows = words.length ? matching(from, words) : from
  const where = o.mine ? 'Reports from this conversation' : 'Reports from every conversation'
  const cut = rows.length > max
  return [
    words.length ? `${where}: ${rows.length} of ${from.length} match${cut ? ` (best ${max} shown)` : ''}` : `${where}: ${rows.length}${cut ? ` (newest ${max} shown)` : ''}`,
    'Before you send a report, check that the same problem is not here: search all reports with query. Read the evidence and the reasons of one report with id. A criterion number is the one in the description of feedback_report; 합침 = already reported or already being fixed.',
    ...(rows.length ? rows.slice(0, max).map((r) => shortResult(r, o.chat)) : [words.length ? '(no report matches; try other words for the same problem)' : '(none)']),
  ].join('\n')
}

/** 찾는 말이 하나라도 든 보고: 맞은 말이 많은 것부터 (같으면 받은 차례 그대로) */
function matching(list: Report[], words: string[]): Report[] {
  return list.map((r) => {
    const text = foldText([r.id, r.kind, r.what, ...r.evidence.map((e) => e.text), r.impact, r.proposal, r.target, ...(r.files ?? []), ...(r.screen?.reasons ?? []), r.screen?.into, r.key].filter(Boolean).join('\n'))
    return { r, hits: words.filter((w) => text.includes(w)).length }
  }).filter((x) => x.hits > 0).sort((a, b) => b.hits - a.hits).map((x) => x.r)
}

const resultState = (r: Report) => r.state === '대기' ? (r.held ? '대기 (held: the screening could not check it yet)' : '대기 (waiting for screening)')
  : r.state === '올림' ? `올림 (raised to the user${r.restored ? ', restored by the user' : ''})` : r.state === '받음' ? '받음 (the user accepted it as feedback)'
    : r.rejected ? '거름 (the user rejected it)' : '거름 (dropped or merged by the screening)'
const verdictText = (s: Screened) => `${s.verdict}${s.criterion ? ` (criterion ${s.criterion})` : ''}${s.into ? ` into ${s.into}` : ''}`
const resultHead = (r: Report, chat?: string) => `${r.id} · ${r.at.replace('T', ' ').slice(0, 16)} · ${r.kind}${chat && r.chat === chat ? ' · this conversation' : ''}`

/** 목록의 한 보고: 두 줄 */
function shortResult(r: Report, chat?: string): string {
  const state = r.state === '대기' ? (r.held ? '대기 (held)' : '대기') : r.rejected ? '거름 (by the user)' : r.state
  const note = r.answers?.some((a) => a.note) ? ' · has a user note' : ''
  return `- ${resultHead(r, chat)} · ${state}${r.screen ? ` · screening: ${verdictText(r.screen)}` : ''}${r.key ? ` → feedback ${r.key}` : ''}${note}\n  ${r.what}`
}

/** 고른 보고 하나의 전문 */
function fullResult(r: Report, chat?: string): string {
  const { type, importance, urgency } = levelOf(r)
  const numbered = (xs: string[]) => xs.map((x, i) => `  ${i + 1}. ${x}`)
  return [
    `${resultHead(r, chat)} · ${type} · ${importance}/${urgency}`,
    `what: ${r.what}`,
    `state: ${resultState(r)}`,
    'evidence:', ...numbered(r.evidence.map((e) => `[${e.kind}] ${e.text}`)),
    ...(r.impact ? [`impact: ${r.impact}`] : []),
    ...(r.proposal ? [`proposal: ${r.proposal}`] : []),
    ...(r.target ? [`target: ${r.target}`] : []),
    ...(r.files?.length ? [`files: ${r.files.join(' · ')}`] : []),
    ...(r.screen ? [`screening: ${verdictText(r.screen)}`, ...numbered(r.screen.reasons)] : []),
    ...(r.answers ?? []).map((a) => `user: ${a.answer}${a.key ? ` → feedback ${a.key}` : ''}${a.note ? ` — ${a.note}` : ''}`),
  ].join('\n')
}

/** 유형이 없던 처음 판(12/2)의 보고가 받을 유형: 디자인은 제안, 나머지는 수정. 지금은 보고의 유형(검수가 다시 매겼으면 그 값)을 그대로 쓴다 */
const feedbackKindOf = (k: string): ReportType => (k === '디자인' ? '제안' : '수정')

/** 받은 보고의 피드백 글: 보고서 양식을 그대로 (문제 · 근거 · 영향 · 제안 · 관련 파일 · 검수) */
export function reportFeedbackText(r: Report): string {
  const { importance, urgency } = levelOf(r)
  return [
    `[에이전트 제안 · ${r.kind} · 중요도 ${importance} · 긴급 ${urgency}] ${r.what}`,
    '',
    '근거:',
    ...r.evidence.map((e, i) => `${i + 1}. [${e.kind}] ${e.text}`),
    ...(r.impact ? ['', `영향: ${r.impact}`] : []),
    ...(r.proposal ? ['', `제안: ${r.proposal}`] : []),
    ...(r.files?.length ? ['', `관련 파일: ${r.files.join(' · ')}`] : []),
    ...(r.screen ? ['', `검수 (${r.screen.verdict}):`, ...r.screen.reasons.map((x, i) => `${i + 1}. ${x}`)] : []),
  ].join('\n')
}

/** 시각 (date · time, 초까지) */
export function stampOf(d: Date): { date: string; time: string } {
  const p = (n: number) => String(n).padStart(2, '0')
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` }
}
export const reportIdOf = (when: { date: string; time: string }, nonce: string) => `r-${when.date.replace(/-/g, '')}-${when.time.replace(/:/g, '')}-${nonce}`

export type { Screened }
