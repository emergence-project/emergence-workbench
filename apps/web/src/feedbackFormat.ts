import { localStamp, shortStamp } from './taskView'

/** 처리한 피드백과 표의 한 줄 요약: 줄마다 목록 기호를 빼고 항목 사이를 구분한다. */
export function feedbackSummary(text: string): string {
  return text.split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean).join(' · ')
}

/** 「10/4 09:30」: 다른 화면의 시각과 같은 꼴 (taskView.ts shortStamp). 다른 해는 연도까지 「2025/10/4 09:30」 */
export function feedbackWhen(date: string, time: string, year = new Date().getFullYear()): string {
  return `${date.startsWith(`${year}-`) ? '' : `${date.slice(0, 4)}/`}${shortStamp(`${date} ${time}`)}`.trim()
}

/** 피드백 표 둘의 「시각」 칸 (td에 펼쳐 넣는다). 연도가 붙은 긴 시각에는 fbp-when-year를 달아 칸 폭을 맞춘다 (styles/feedback.css) */
export function whenCell(date: string, time: string, year?: number): { className: string; children: string } {
  const children = feedbackWhen(date, time, year)
  return { className: `mono fbp-when${/^\d{4}\//.test(children) ? ' fbp-when-year' : ''}`, children }
}

/** 처리 기록 · 답의 시각(reviews.yaml의 at: 2026-10-04T14:00)과 대화의 시각(ISO)을 같은 꼴로 */
export function whenOf(at: string): string {
  const stamp = /Z$|[+-]\d\d:\d\d$/.test(at) ? localStamp(Date.parse(at)) : at
  return feedbackWhen(stamp.slice(0, 10), stamp.slice(11, 16))
}

/**
 * 공개 저장소의 버그 양식(.github/ISSUE_TEMPLATE/bug.yml)을 미리 채운 새 이슈 주소 (2026-10-08 결정, .agents/reference/maintaining.md).
 * 칸 이름은 양식의 id. 화면 그림은 넣지 않는다: 연구 내용이 공개될 수 있어서 올리는 사람이 직접 판단해 붙인다
 */
export function issueDraftUrl(base: string, f: { text: string; area: string; snippet?: string; route: string; version?: string | null; environment: string }): string {
  const first = feedbackSummary(f.text.split(/\r?\n/).find((l) => l.trim()) ?? '')
  const title = first.length > 80 ? `${first.slice(0, 79)}…` : first
  const q = new URLSearchParams({ template: 'bug.yml', title, what: f.snippet ? `${f.text.trim()}\n\n> ${f.snippet}` : f.text.trim(), area: f.area, route: f.route })
  if (f.version) q.set('version', f.version)
  q.set('environment', f.environment)
  return `${base}?${q}`
}

/** 모아 보내는 이슈 초안에 넣는 피드백 하나 */
export interface IssueItem { date: string; time: string; kind: string; text: string; area: string; route?: string; version?: string }
/** GitHub 새 이슈 주소가 너무 길면 열리지 않아(약 8천 자) 그 안에서 자른다 */
export const ISSUE_URL_MAX = 7500

/** 이슈 쓰기 화면에 미리 채우는 버그 양식의 칸 (칸 이름은 양식의 id) */
export interface IssueFields { title: string; what: string; area: string; version?: string; environment: string }
/** 초안을 만들며 가린 것의 수: 열쇠(API 키 · 토큰) · 이 컴퓨터의 경로 · 메일 주소 */
export type HiddenKind = 'key' | 'path' | 'email'
export type Hidden = Partial<Record<HiddenKind, number>>

/**
 * 공개 이슈에 나가면 안 되는 것 (12/12 「GitHub에 올리기」): 이름 있는 열쇠 꼴, 「token: 값」 꼴, 이 컴퓨터의 경로, 메일 주소.
 * 가린 자리에는 [hidden: …]이 남아 사용자가 확인 창에서 보고, 필요하면 직접 다시 쓴다
 */
const HIDE: [HiddenKind, RegExp, string][] = [
  ['key', /\b(?:sk-(?:ant-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[abposr]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35})/g, '[hidden: key]'],
  ['key', /\b((?:api[_-]?key|access[_-]?token|auth[_-]?token|token|secret|password|passwd)\s*[:=]\s*)(["']?)(?!\[hidden)[^\s"']{6,}\2/gi, '$1[hidden: key]'],
  ['path', /(?<![\w/.:-])(?:~|\/Users|\/home|\/private|\/var\/folders|\/Volumes|\/mnt|\/tmp)\/[^\s)\]'"`>,]*/g, '[hidden: path]'],
  ['path', /(?<![\w/])[A-Za-z]:\\[^\s)\]'"`>,]*/g, '[hidden: path]'],
  ['email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[hidden: email]'],
]

/** 글에서 열쇠 · 경로 · 메일 주소를 가리고, 가린 수를 hidden에 더한다 */
export function hideSecrets(text: string, hidden: Hidden = {}): string {
  let out = text
  for (const [kind, re, to] of HIDE) {
    out = out.replace(re, (...m: string[]) => {
      hidden[kind] = (hidden[kind] ?? 0) + 1
      return to.replace('$1', m[1] ?? '')
    })
  }
  return out
}

/**
 * 화면 주소는 화면의 종류까지만 (#/r/<연구>/notes/<파일> → #/r/…/notes): 연구 이름 · 파일 경로가 공개 이슈에 나가지 않게
 */
export function shortRoute(route: string): string {
  const parts = route.replace(/^#?\/?/, '').split(/[/?]/).filter(Boolean)
  if (!parts.length) return '#/'
  if (parts[0] === 'r') return parts.length > 2 ? `#/r/…/${parts[2]}` : '#/r/…'
  return `#/${parts.slice(0, 2).join('/')}`
}

/** 미리 채운 새 이슈 주소 */
export function issueUrl(base: string, f: IssueFields): string {
  const q = new URLSearchParams({ template: 'bug.yml', title: f.title, what: f.what, area: f.area })
  if (f.version) q.set('version', f.version)
  q.set('environment', f.environment)
  return `${base}?${q}`
}

/** 이슈 초안: 미리 채울 칸, 넣은 항목 수, 가린 것 */
export interface IssueDraft { fields: IssueFields; included: number; hidden: Hidden }

/**
 * 고른 피드백 여럿을 이슈 하나로 (10/22 사용자: "등록해 두고 한 번에 보낸다").
 * 버그 양식의 what 칸에 번호를 붙여 차례로 적고, 화면 · 버전은 항목마다 그 줄에 둔다. 그림은 넣지 않는다(issueDraftUrl과 같은 이유).
 * 열쇠 · 경로 · 메일 주소는 가리고 화면 주소는 줄인다(12/12). 주소가 길어지면 거기까지만 넣고, 넣은 수를 돌려준다
 */
export function issueDraft(base: string, items: IssueItem[], environment: string): IssueDraft {
  const hidden: Hidden = {}
  const clean = items.map((x) => ({ ...x, text: hideSecrets(x.text, hidden), area: hideSecrets(x.area, hidden), ...(x.route && { route: shortRoute(x.route) }) }))
  const one = (x: IssueItem, i: number) => {
    const where = [x.area, x.route, x.version && `v ${x.version}`].filter(Boolean).join(' · ')
    return `${i + 1}. [${x.kind}] ${x.text.trim().replace(/\r?\n/g, '\n   ')}\n   (${x.date} ${x.time}${where ? ` · ${where}` : ''})`
  }
  const build = (n: number): IssueFields => {
    const list = clean.slice(0, n)
    const title = list.length === 1 ? feedbackSummary(list[0]!.text).slice(0, 80) : `피드백 ${list.length}개 (${list[0]!.date}${list.length > 1 && list.at(-1)!.date !== list[0]!.date ? ` – ${list.at(-1)!.date}` : ''})`
    const areas = [...new Set(list.map((x) => x.area).filter(Boolean))]
    const versions = [...new Set(list.map((x) => x.version).filter((v): v is string => !!v))]
    return { title, what: list.map(one).join('\n\n'), area: areas.join(', '), ...(versions.length > 0 && { version: versions.join(', ') }), environment }
  }
  let n = clean.length
  let fields = build(n)
  while (n > 1 && issueUrl(base, fields).length > ISSUE_URL_MAX) fields = build(--n)
  return { fields, included: n, hidden }
}
