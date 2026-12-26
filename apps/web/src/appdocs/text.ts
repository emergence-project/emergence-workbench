import { ideaApproved, specFrontMatter, specSection, unfenced } from '@rw/core'

/** 앱 문서의 글 한 장을 화면에 맞게 나눈다 (명세 133). 파일의 글은 바꾸지 않고, 보이는 자리만 정한다 */

export interface DocText {
  /** 글의 첫 # 제목을 뺀 본문 (제목은 화면이 크게 보인다) */
  body: string
  heading: string | null
}

const FENCE = /^\s*(`{3,}|~{3,})/
/** 코드 울타리 밖의 줄에만 f를 부른다. null을 주면 그 줄을 뺀다 */
function mapLines(text: string, f: (line: string) => string | null): string {
  let fence: string | null = null
  return text.split(/\r?\n/).flatMap((l) => {
    const m = FENCE.exec(l)?.[1]
    if (fence) { if (m && m[0] === fence[0] && m.length >= fence.length) fence = null; return [l] }
    if (m) { fence = m; return [l] }
    const out = f(l)
    return out === null ? [] : [out]
  }).join('\n')
}

/** 머리말 · HTML 주석 · 첫 # 제목을 뺀다 */
export function docText(text: string): DocText {
  let heading: string | null = null
  const plain = specFrontMatter(text).body.replace(/^[ \t]*<!--[\s\S]*?-->[ \t]*$/gm, '')
  const body = mapLines(plain, (l) => {
    const h = heading === null ? /^#[ \t]+(.+?)[ \t]*#*$/.exec(l)?.[1] : undefined
    if (!h) return l
    heading = h
    return null
  }).trim()
  return { body, heading }
}

/** 제목 아래 줄과 「정보」가 이미 보이는 것만 적힌 줄: 「상위 목표: 링크 하나」 · 「상태: 초안. 승인 전.」. 뜻이 더 있는 줄은 남긴다 */
const GOAL_ONLY = /^(?:\*\*)?상위 목표(?:\*\*)?:(?:\*\*)?\s*(?:\[[^\]]*\]\([^)]*\)|`[^`]*`|없음)?\s*\.?\s*$/
const STATE_ONLY = /^(?:\*\*)?상태(?:\*\*)?:(?:\*\*)?\s*(?:(?:초안|작성 중|승인 전|승인 기다림|승인함|진행 중|확인 기다림|완료)\s*[.·,]?\s*)+$/
export const withoutRepeats = (body: string) => mapLines(body, (l) => (GOAL_ONLY.test(l) || STATE_ONLY.test(l) ? null : l)).trim()

/** 명세의 열두 칸 (12/26 사용자 결정). 1–6은 「승인할 내용」, 7–12는 「자세한 내용」 */
export const REPORT_PARTS = ['목표', '배경', '변경', '정할 것', '위험', '확인할 것', '작업 계획', '완료 조건', '하지 않을 것', '건드릴 영역', '참고', '승인'] as const
export type ReportName = (typeof REPORT_PARTS)[number]
export const BRIEF_COUNT = 6
/** extra = 「참고」에 모은 칸의 제목들 */
export interface SpecReport { parts: { n: number; name: ReportName; text: string | null }[]; extra: string[] }
const OWN = '내가 읽을 것', AGENTS = '에이전트가 읽을 것'
/** 옛 명세의 칸 이름. 옛 글의 「변경」은 자세한 글이다: 짧은 것은 「내가 읽을 것」 안에 있다 */
const OLD_NAMES: Record<string, ReportName> = { '바꿀 것': '작업 계획', 변경: '작업 계획' }
const isPart = (name: string): name is ReportName => (REPORT_PARTS as readonly string[]).includes(name)

/**
 * 명세 한 장을 열두 칸으로 나눈다. 파일은 고치지 않고 보이는 자리만 정한다. 정한 이름이 아닌 칸은 「참고」에 제목 그대로 모은다: 어느 줄도 버리지 않는다.
 * 새 양식은 `## 1. 목표`로 시작하고 `##`에서만 나눈다. 옛 명세는 굵은 글씨의 이름(`**목표.**`)에서도 나눈다
 */
export function specReport(body: string): SpecReport {
  const fresh = unfenced(body).some((l) => /^## 1\.[ \t]+목표[ \t]*$/.test(l)), seen = unfenced(body)
  const blocks: { name: string | null; heading: boolean; lines: string[] }[] = [{ name: null, heading: false, lines: [] }]
  const known = (name: string) => isPart(base(name)) || base(name) in OLD_NAMES || base(name) === OWN || base(name) === AGENTS
  body.split(/\r?\n/).forEach((raw, i) => {
    const l = seen[i]!, cur = blocks.at(-1)!
    const h = /^(#{2,6})[ \t]+(?:\d+\.[ \t]*)?(.+?)\.?[ \t]*#*$/.exec(l), b = fresh ? null : /^\*\*([^*]+?)(?:\.\*\*|\*\*(?=[ \t]*$))[ \t]*(.*)$/.exec(l)
    if (h && (h[1] === '##' || (!fresh && (!cur.heading || known(h[2]!))))) blocks.push({ name: h[2]!, heading: true, lines: [] })
    // 이름 모를 굵은 글씨가 ## 칸 안에 있으면 그 칸의 글이다
    else if (b && (!cur.heading || known(b[1]!))) blocks.push({ name: b[1]!, heading: false, lines: b[2] ? [b[2]] : [] })
    else cur.lines.push(raw)
  })
  const got = new Map<ReportName, string[]>(), extra: string[] = []
  const add = (name: ReportName, text: string) => { if (text.trim()) got.set(name, [...(got.get(name) ?? []), text.trim()]) }
  for (const { name, lines } of blocks) {
    const text = lines.join('\n').trim(), key = name === null ? null : base(name)
    if (key === null || key === AGENTS) add('참고', text)
    else if (key === OWN) for (const [part, words] of briefParts(lines)) add(part, words)
    else {
      const to = fresh ? undefined : OLD_NAMES[key], part = to ?? (isPart(key) ? key : null), more = name!.slice(key.length).trim()
      if (part) { add(part, more ? `${more}\n\n${text}` : text); continue }
      extra.push(name!)
      add('참고', `### ${name}\n\n${mapLines(text, (l) => (/^#{3,5}[ \t]/.test(l) ? `#${l}` : l))}`)
    }
  }
  // 「내가 읽을 것」이 없는 옛 명세는 바꿀 것이 한 번만 적혀 있다
  if (!got.has('변경') && got.has('작업 계획')) { got.set('변경', got.get('작업 계획')!); got.delete('작업 계획') }
  return { parts: REPORT_PARTS.map((name, i) => ({ n: i + 1, name, text: got.get(name)?.join('\n\n') ?? null })), extra }
}
/** 칸 이름 뒤의 괄호(「완료 조건 (12/24)」)를 뺀 이름 */
function base(name: string): string { return name.replace(/[ \t]*\([^)]*\)$/, '').trim() }
/** 「내가 읽을 것」의 네 칸. 이름 없는 줄은 앞 칸의 글이다 */
function briefParts(lines: string[]): [ReportName, string][] {
  const out: [ReportName, string[]][] = [['변경', []]]
  for (const l of lines) {
    const m = /^(?:[-*][ \t]+)?\*\*(변경|정할 것|위험|확인할 것)\.\*\*[ \t]*(.*)$/.exec(l), name = REPORT_PARTS.find((x) => x === m?.[1])
    if (m && name) out.push([name, [m[2]!]])
    else out.at(-1)![1].push(l)
  }
  // 줄머리를 떼었으니 그 아래의 들여 쓴 줄을 한 단 당긴다. 앞에 빈 줄이 있어야 목록으로 보인다
  return out.map(([name, [first = '', ...rest]]) => [name, `${first}\n${rest.some((l) => l.trim()) ? '\n' : ''}${rest.map((l) => l.replace(/^ {2}/, '')).join('\n')}`])
}
/** 접힌 줄에 보이는 첫 줄 */
export const firstLine = (text: string): string => {
  const l = unfenced(text).find((x) => x.trim() && !/^\s*(?:#|\||[-*_]{3,}\s*$)/.test(x)) ?? ''
  return l.replace(/^\s*(?:[-*]|\d+\.)\s+/, '').replace(/^\[[ xX]\]\s*/, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '').trim()
}

/** 결정 기록: 첫 ## 앞은 적는 법, 그 뒤가 결정. ##이 없으면 모두 결정으로 본다 */
export function splitDecisions(body: string): { how: string; decisions: string } {
  const at = body.search(/^## /m)
  return at < 0 ? { how: '', decisions: body } : { how: body.slice(0, at).trim(), decisions: body.slice(at).replace(/^## [^\n]*\n?/, '').trim() }
}

const QUOTE = /^\s*[-*]\s+사용자의 말/
/** 사용자의 말만 적힌 줄을 뺀 글 */
export const cutQuotes = (body: string) => mapLines(body, (l) => (QUOTE.test(l) ? null : l))
export interface Vision { text: string; quotes: string[]; ideas: { title: string; text: string; quotes: string[]; /** 그 줄의 원문: 승인할 때 화면에 보인 줄로 보낸다 */ line: string; /** 앱에서 승인한 날 */ approved: string | null }[]; aims: { title: string; text: string }[] }
/** 비전 글: 비전의 글과 사용자의 말, 승인 전의 새 생각, 공통 목적. 없는 칸은 비운다 */
export function readVision(body: string): Vision {
  const lines = (name: string) => (specSection(body, name) ?? '').split('\n')
  const said = (l: string) => l.replace(/^\s*[-*]\s+/, '')
  const items = (name: string) => {
    const out: { title: string; text: string; quotes: string[]; line: string }[] = []
    for (const l of lines(name)) {
      const m = /^\d+\.\s+\*\*(.+?)\.?\*\*\s*(.*)$/.exec(l)
      if (m) out.push({ title: m[1]!, text: m[2]!, quotes: [], line: l })
      else if (QUOTE.test(l)) out.at(-1)?.quotes.push(said(l))
    }
    return out
  }
  const vision = lines('비전')
  return {
    text: vision.filter((l) => !QUOTE.test(l)).join('\n').trim(), quotes: vision.filter((l) => QUOTE.test(l)).map(said),
    ideas: items('비전에 더할 것').map((x) => ({ ...x, text: x.text.replace(/\s*\(승인: \d{4}-\d{2}-\d{2}\)\s*$/, ''), approved: ideaApproved(x.text) })), aims: items('공통 목적').map(({ title, text }) => ({ title, text })),
  }
}

/** 글 속의 상대 링크 → 저장소 기준 경로. 바깥 주소 · 쪽 안 자리(#)는 null */
export function linkedPath(from: string, href: string): string | null {
  if (!href || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href)) return null
  let to = href.replace(/[?#].*$/, '')
  try { to = decodeURIComponent(to) } catch { /* 잘못 적은 % 글은 그대로 */ }
  const seg = to.startsWith('/') ? [] : from.split('/').slice(0, -1)
  for (const s of to.split('/')) {
    if (s === '..') { if (!seg.length) return null; seg.pop() }
    else if (s && s !== '.') seg.push(s)
  }
  return seg.join('/') || null
}

// ---------- 읽던 자리 ----------
const plain = (s: string) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_#>|\s-]/g, '')
/** 화면에 보이던 글 토막이 든 줄의 자리. 찾지 못하면 0 */
export function posOf(body: string, shown: string): number {
  const key = plain(shown).slice(0, 14)
  if (!key) return 0
  let at = 0
  for (const l of body.split('\n')) { if (plain(l).includes(key)) return at; at += l.length + 1 }
  return 0
}
