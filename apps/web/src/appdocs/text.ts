import { ideaApproved, specFrontMatter, specSection } from '@rw/core'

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

/** 명세의 「내가 읽을 것」과 나머지. 그 칸이 없는 옛 명세는 own이 null이고 rest가 글 전체다 */
export function splitOwn(body: string): { own: string | null; rest: string } {
  const own = specSection(body, '내가 읽을 것')
  if (own === null) return { own, rest: body }
  let skip = false
  const rest = mapLines(body, (l) => {
    if (/^(?:\*\*내가 읽을 것\.?\*\*|#{2,6}\s+내가 읽을 것\s*$)/.test(l)) { skip = true; return null }
    if (skip && /^(?:\*\*[^*]+\.\*\*|#{1,6}\s|(?:끝|고침|옮김):)/.test(l)) skip = false
    // 화면이 이 이름의 칸을 그리므로 글의 같은 제목은 한 번 더 보이지 않는다
    return skip || /^(?:\*\*에이전트가 읽을 것\.?\*\*|#{2,6}\s+에이전트가 읽을 것)\s*$/.test(l) ? null : l
  }).trim()
  return { own, rest }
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

/** 글자 수를 짧게: 830자 · 9.5천 자 · 1.2만 자 */
export function charCount(n: number, lang: 'ko' | 'en'): string {
  if (lang === 'en') return `${n.toLocaleString('en')} characters`
  const cut = (x: number) => String(Math.round(x * 10) / 10)
  return n < 1000 ? `${n}자` : n < 9950 ? `${cut(n / 1000)}천 자` : `${cut(n / 10000)}만 자`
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
