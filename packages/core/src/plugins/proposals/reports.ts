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
import { EVIDENCE_KINDS, REPORT_ANSWERS, REPORT_KINDS, REPORT_LEVELS, REPORT_URGENCIES, SCREEN_VERDICTS, type Answered, type Evidence, type Report, type ReportAnswer, type ReportBody, type ReportKind, type ReportLevel, type ReportUrgency, type ScreenItem, type Screened, type ScreenVerdict } from '../../contract/proposals.js'

export const REPORT_DIR = 'reports'
export const SCREEN_DIR = 'screening'
export const ANSWER_DIR = 'report-answers'
/** 한 대화가 보낼 수 있는 보고 수 */
export const REPORTS_PER_CHAT = 2
/** 검수 한 번에 올릴 수 있는 수 */
export const RAISE_MAX = 5
/** 정기 검수 시각, 그리고 기다리지 않고 검수하는 대기 수 */
export const SCREEN_AT = '22:00'
export const SCREEN_WAITING = 8
/** 검수 기준 (검수 대화의 첫 지시 · feedback_reports · 소개가 같은 글을 쓴다) */
export const SCREEN_CRITERIA: readonly { n: number; ko: string; en: string }[] = [
  { n: 1, ko: '근거를 재현할 수 있나: 직접 확인한다. 확인하지 못하면 보류', en: 'Can the evidence be reproduced: check it yourself. If you cannot, hold' },
  { n: 2, ko: '이미 있는 피드백 · 보고 · 열린 PR과 겹치나: 겹치면 합침(대상을 적는다)', en: 'Does it overlap an existing feedback item, report or open pull request: if so, merge (name it)' },
  { n: 3, ko: '사용자가 정한 것(결정 기록 · docs/rules/registry.json · 반려한 피드백)과 어긋나나: 어긋나면 거름', en: 'Does it go against what the user decided (decision log, docs/rules/registry.json, rejected feedback): if so, drop' },
  { n: 4, ko: '사용자가 겪은 불편의 근거 없이 새 기능 · 화면 · 설정을 늘리나: 늘리면 거름(slop)', en: 'Does it add a feature, screen or setting without evidence of a problem the user had: if so, drop (slop)' },
  { n: 5, ko: '고칠 크기에 비해 효과가 작나: 작으면 중요도를 낮추거나 거름', en: 'Is the effect small for the size of the fix: if so, lower the importance or drop' },
]

const HEAD = /^## (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) · ([^·]+?) · (r-[a-z0-9-]+)(?: · [a-z0-9]+)?$/
const FIELD = /^- ([^:]+): (.*)$/
const EVIDENCE_LINE = /^\s+\d+\. \[([^\]]+)\] (.*)$/
export const REPORT_ID = /^r-\d{8}-\d{6}-[a-z0-9]+$/

/** 한 줄 값: 줄바꿈 · 연속 공백을 공백 하나로 */
export const oneLine = (s: string, max = 600) => s.replace(/\s+/g, ' ').trim().slice(0, max)

interface Entry { date: string; time: string; action: string; id: string; fields: Map<string, string>; evidence: Evidence[]; order: number }

/** 파일 하나를 항목으로 (머리 줄이 이 꼴이 아닌 항목은 건너뛴다) */
export function parseReportFile(text: string, start = 0): Entry[] {
  const out: Entry[] = []
  let cur: Entry | null = null
  for (const l of text.replace(/\r\n/g, '\n').split('\n')) {
    if (l.startsWith('## ')) {
      if (cur) out.push(cur)
      const m = HEAD.exec(l)
      cur = m ? { date: m[1]!, time: m[2]!, action: m[3]!.trim(), id: m[4]!, fields: new Map(), evidence: [], order: start + out.length } : null
      continue
    }
    if (!cur) continue
    const e = EVIDENCE_LINE.exec(l)
    if (e) {
      const kind = EVIDENCE_KINDS.find((k) => k === e[1])
      if (kind) cur.evidence.push({ kind, text: e[2]!.trim() })
      continue
    }
    const f = FIELD.exec(l)
    if (f) cur.fields.set(f[1]!.trim(), f[2]!.trim())
  }
  if (cur) out.push(cur)
  return out
}

const pick = <T extends string>(list: readonly T[], v: string | undefined): T | undefined => list.find((x) => x === v)
const at = (e: Pick<Entry, 'date' | 'time'>) => `${e.date}T${e.time}`

/** 보고 항목 글 (머리 줄 포함) */
export function reportBlock(id: string, when: { date: string; time: string }, b: ReportBody): string {
  const lines = [
    `## ${when.date} ${when.time} · 보고 · ${id}`,
    `- 종류: ${b.kind}`,
    `- 무엇: ${oneLine(b.what, 300)}`,
    `- 중요도: ${b.importance}`,
    `- 긴급: ${b.urgency}`,
    b.impact && `- 영향: ${oneLine(b.impact)}`,
    b.proposal && `- 제안: ${oneLine(b.proposal)}`,
    b.files?.length && `- 관련 파일: ${b.files.map((f) => oneLine(f, 300)).join(' · ')}`,
    b.target && `- 부위: ${oneLine(b.target, 200)}`,
    `- 대화: ${oneLine(b.chat, 80)}`,
    b.by && `- 보낸 이: ${oneLine(b.by, 40)}`,
    '- 근거:',
    ...b.evidence.map((e, i) => `  ${i + 1}. [${e.kind}] ${oneLine(e.text)}`),
  ]
  return lines.filter(Boolean).join('\n')
}

/** 검수 판정 항목 글 */
export function screenBlock(when: { date: string; time: string }, nonce: string, chat: string, s: ScreenItem): string {
  return [
    `## ${when.date} ${when.time} · ${s.verdict} · ${s.id} · ${nonce}`,
    `- 까닭: ${oneLine(s.reason, 400)}`,
    s.criterion && `- 기준: ${s.criterion}`,
    s.into && `- 합칠 곳: ${oneLine(s.into, 200)}`,
    s.importance && `- 중요도: ${s.importance}`,
    s.urgency && `- 긴급: ${s.urgency}`,
    `- 검수 대화: ${oneLine(chat, 80)}`,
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
    const kind = pick(REPORT_KINDS, r.fields.get('종류'))
    const importance = pick(REPORT_LEVELS, r.fields.get('중요도'))
    const urgency = pick(REPORT_URGENCIES, r.fields.get('긴급'))
    const what = r.fields.get('무엇')
    if (!kind || !importance || !urgency || !what) continue
    const files = r.fields.get('관련 파일')?.split(' · ').map((s) => s.trim()).filter(Boolean)
    const rep: Report = {
      id: r.id, at: at(r), chat: r.fields.get('대화') ?? '', ...(r.fields.get('보낸 이') && { by: r.fields.get('보낸 이') }),
      kind, what, evidence: r.evidence, importance, urgency,
      ...(r.fields.get('영향') && { impact: r.fields.get('영향') }), ...(r.fields.get('제안') && { proposal: r.fields.get('제안') }),
      ...(files?.length && { files }), ...(r.fields.get('부위') && { target: r.fields.get('부위') }),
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
        const crit = Number(ev.e.fields.get('기준'))
        const imp = pick(REPORT_LEVELS, ev.e.fields.get('중요도')), urg = pick(REPORT_URGENCIES, ev.e.fields.get('긴급'))
        rep.screen = {
          at: at(ev.e), verdict, reason: ev.e.fields.get('까닭') ?? '', chat: ev.e.fields.get('검수 대화') ?? '',
          ...(crit >= 1 && crit <= 5 && { criterion: crit }), ...(ev.e.fields.get('합칠 곳') && { into: ev.e.fields.get('합칠 곳') }),
          ...(imp && { importance: imp }), ...(urg && { urgency: urg }),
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
/** 한 대화가 보낸 보고 수 */
export const reportsOf = (list: Report[], chat: string) => list.filter((r) => r.chat === chat).length
/** 지금 중요도 · 긴급 (검수가 다시 매겼으면 그 값) */
export const levelOf = (r: Report): { importance: ReportLevel; urgency: ReportUrgency } => ({ importance: r.screen?.importance ?? r.importance, urgency: r.screen?.urgency ?? r.urgency })

/** 받은 보고가 될 피드백 유형: 디자인은 제안(만들기 전에 사용자가 진행), 나머지는 수정 */
export const feedbackKindOf = (k: ReportKind): '수정' | '제안' => (k === '디자인' ? '제안' : '수정')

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
    ...(r.screen ? ['', `검수: ${r.screen.verdict} · ${r.screen.reason}`] : []),
  ].join('\n')
}

/** 시각 (date · time, 초까지) */
export function stampOf(d: Date): { date: string; time: string } {
  const p = (n: number) => String(n).padStart(2, '0')
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` }
}
export const reportIdOf = (when: { date: string; time: string }, nonce: string) => `r-${when.date.replace(/-/g, '')}-${when.time.replace(/:/g, '')}-${nonce}`

export type { Screened }
