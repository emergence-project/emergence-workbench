import { BRIEF_COUNT, docHunks, ideaApproved, isReport, REPORT_PARTS, specFrontMatter, specSection, unfenced } from '@rw/core'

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

/** 답할 물음을 카드로 따로 보인 「정할 것」에 남는 글: 그 번호의 줄과 그 아래 들여 쓴 줄을 뺀다 */
export function withoutQuestions(text: string, ids: readonly (string | null)[]): string {
  let gone = false
  return mapLines(text, (l) => { if (/^\S/.test(l)) gone = ids.includes(/^[-*][ \t]+(?:\*\*)?(Q\d+)\./.exec(l)?.[1] ?? ''); return gone ? null : l }).trim()
}

/** 명세의 열두 칸 가운데 하나 (이름과 차례의 정본은 core의 REPORT_PARTS) */
export type ReportName = (typeof REPORT_PARTS)[number]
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
  const { fresh, blocks } = specBlocks(body), got = new Map<ReportName, string[]>(), extra: string[] = []
  const add = (name: ReportName, text: string) => { if (text.trim()) got.set(name, [...(got.get(name) ?? []), text.trim()]) }
  for (const { name, lines } of blocks) {
    const text = lines.join('\n').trim(), key = name === null ? null : base(name)
    if (key === null || key === AGENTS) add('참고', text)
    else if (key === OWN && !fresh) for (const x of briefParts(lines)) add(x.name, briefText(x.lines))
    else {
      const part = partOf(key, fresh), more = name!.slice(key.length).trim()
      if (part) { add(part, more ? `${more}\n\n${text}` : text); continue }
      extra.push(name!)
      add('참고', `### ${name}\n\n${mapLines(text, (l) => (/^#{3,5}[ \t]/.test(l) ? `#${l}` : l))}`)
    }
  }
  // 「내가 읽을 것」이 없는 옛 명세는 바꿀 것이 한 번만 적혀 있다
  if (!got.has('변경') && got.has('작업 계획')) { got.set('변경', got.get('작업 계획')!); got.delete('작업 계획') }
  return { parts: REPORT_PARTS.map((name, i) => ({ n: i + 1, name, text: got.get(name)?.join('\n\n') ?? null })), extra }
}
const partOf = (key: string, fresh: boolean): ReportName | null => (fresh ? undefined : OLD_NAMES[key]) ?? (isPart(key) ? key : null)
/** 이름마다 나눈 덩어리. at = 이름이 적힌 줄(첫 덩어리는 -1), inline = 그 줄에 글도 이어 적혀 있어 lines의 첫 줄이 그 줄의 나머지다 */
interface Block { name: string | null; heading: boolean; at: number; inline: boolean; lines: string[] }
function specBlocks(body: string): { fresh: boolean; blocks: Block[] } {
  const seen = unfenced(body), fresh = isReport(seen)
  const blocks: Block[] = [{ name: null, heading: false, at: -1, inline: false, lines: [] }]
  const known = (name: string) => isPart(base(name)) || base(name) in OLD_NAMES || base(name) === OWN || base(name) === AGENTS
  body.split(/\r?\n/).forEach((raw, i) => {
    const l = seen[i]!, cur = blocks.at(-1)!
    const h = /^(#{2,6})[ \t]+(?:\d+\.[ \t]*)?(.+?)\.?[ \t]*#*$/.exec(l), b = fresh ? null : /^\*\*([^*]+?)(?:\.\*\*|\*\*(?=[ \t]*$))[ \t]*(.*)$/.exec(l)
    if (h && (h[1] === '##' || (!fresh && (!cur.heading || known(h[2]!))))) blocks.push({ name: h[2]!, heading: true, at: i, inline: false, lines: [] })
    // 이름 모를 굵은 글씨가 ## 칸 안에 있으면 그 칸의 글이다
    else if (b && (!cur.heading || known(b[1]!))) blocks.push({ name: b[1]!, heading: false, at: i, inline: !!b[2], lines: b[2] ? [b[2]] : [] })
    else cur.lines.push(raw)
  })
  return { fresh, blocks }
}
/** 칸 이름 뒤의 괄호(「완료 조건 (12/24)」)를 뺀 이름 */
function base(name: string): string { return name.replace(/[ \t]*\([^)]*\)$/, '').trim() }
/** 「내가 읽을 것」의 네 칸. 이름 없는 줄은 앞 칸의 글이다 */
function briefParts(lines: string[]): { name: ReportName; at: number; lines: string[] }[] {
  const out: { name: ReportName; at: number; lines: string[] }[] = [{ name: '변경', at: -1, lines: [] }]
  lines.forEach((l, at) => {
    const m = /^(?:[-*][ \t]+)?\*\*(변경|정할 것|위험|확인할 것)\.\*\*[ \t]*(.*)$/.exec(l), name = REPORT_PARTS.find((x) => x === m?.[1])
    if (m && name) out.push({ name, at, lines: [m[2]!] })
    else out.at(-1)!.lines.push(l)
  })
  return out
}
/** 줄머리를 떼었으니 그 아래의 들여 쓴 줄을 한 단 당긴다 */
const outdent = (l: string) => l.replace(/^ {2}/, '')
/** 읽는 화면의 글: 첫 줄 뒤에 빈 줄이 있어야 목록으로 보인다 */
const briefText = ([first = '', ...rest]: string[]) => `${first}\n${rest.some((l) => l.trim()) ? '\n' : ''}${rest.map(outdent).join('\n')}`

// ---------- 칸마다 고치기 ----------
/**
 * 칸 하나에 든 파일의 글 한 토막: 본문의 [from, to) 줄. 고친 글은 이 줄에만 들어간다 (putPiece).
 * head = 첫 줄에서 뗀 이름(「- **변경.** 」), brief = 「내가 읽을 것」의 글이라 둘째 줄부터 두 칸 들여 쓴다, title = 「참고」에 모은 칸의 제목
 */
export interface SpecPiece { n: number; from: number; to: number; head: string; brief: boolean; title: string | null; text: string }
/** 명세의 글을 칸마다의 토막으로. 읽는 화면(specReport)과 같은 덩어리에서 나누어 자리가 어긋나지 않는다 */
export function specPieces(body: string): SpecPiece[] {
  const raw = body.split(/\r?\n/), { fresh, blocks } = specBlocks(body), out: SpecPiece[] = []
  const add = (name: ReportName, first: number, lines: string[], inline: boolean, brief: boolean, title: string | null) => {
    let from = first, to = first + lines.length
    const shown = lines.map((l, i) => (brief && i > 0 ? outdent(l) : l))
    while (to > from + (inline ? 1 : 0) && !raw[to - 1]!.trim()) { to--; shown.pop() }
    if (!inline) while (from < to && !raw[from]!.trim()) { from++; shown.shift() }
    out.push({ n: REPORT_PARTS.indexOf(name) + 1, from, to, head: inline ? raw[from]!.slice(0, raw[from]!.length - lines[0]!.length) : '', brief, title, text: shown.join('\n') })
  }
  for (const { name, at, inline, lines } of blocks) {
    const first = inline ? at : at + 1, key = name === null ? null : base(name)
    if (key === null || key === AGENTS) {
      // 글의 제목과 숨은 말은 칸의 글이 아니다
      let skip = 0, hidden = false
      for (; skip < lines.length; skip++) { const l = lines[skip]!.trim(); if (hidden || l.startsWith('<!--')) hidden = !l.includes('-->'); else if (l && !(key === null && /^#[ \t]/.test(l))) break }
      if (skip < lines.length) add('참고', first + skip, lines.slice(skip), false, false, null)
    } else if (key === OWN && !fresh) {
      for (const x of briefParts(lines)) if (x.at >= 0 || x.lines.some((l) => l.trim())) add(x.name, first + Math.max(x.at, 0), x.lines, x.at >= 0, x.at >= 0, null)
    } else { const part = partOf(key, fresh); add(part ?? '참고', first, lines, inline, false, part ? null : name) }
  }
  if (!out.some((p) => p.n === 3 && p.text.trim())) for (const p of out) if (p.n === 7) p.n = 3
  return out.sort((a, b) => a.n - b.n || a.from - b.from)
}
/** 토막의 글을 바꾼 온 본문. 다른 줄과, 토막 안에서 바뀌지 않은 줄은 그대로다 */
export function putPiece(body: string, p: SpecPiece, text: string): string {
  const raw = body.split(/\r?\n/), old = raw.slice(p.from, p.to), next = text.replace(/\r/g, '').split('\n'), kept = new Map<number, string>()
  let a = 0, b = 0
  for (const h of [...docHunks(p.text, next.join('\n')), { at: old.length, to: next.length, del: [], add: [] }]) {
    while (a < h.at && b < h.to) kept.set(b++, old[a++]!)
    a = h.at + h.del.length; b = h.to + h.add.length
  }
  const write = (l: string, i: number) => (i === 0 ? p.head + l : p.brief && l.trim() ? `  ${l}` : l)
  // 첫 줄이던 줄이 내려가거나 다른 줄이 첫 줄이 되면 이름과 들여쓰기를 다시 붙인다
  const lines = next.map((l, i) => (i > 0 && p.head && kept.get(i) === old[0] ? write(l, i) : i === 0 && p.head ? write(l, 0) : kept.get(i) ?? write(l, i)))
  // 이름만 있는 칸에 처음 적을 때는 이름 줄과 다음 칸 사이를 띄운다
  if (p.from === p.to && text.trim()) { if (raw[p.from - 1]?.trim()) lines.unshift(''); if (raw[p.from]?.trim()) lines.push('') }
  return [...raw.slice(0, p.from), ...(p.from === p.to && !text.trim() ? [] : lines), ...raw.slice(p.to)].join('\n')
}
/** 적혀 있지 않은 칸을 그 글의 양식대로 제 차례에 더한 본문 */
export function addPiece(body: string, n: number, text: string): string {
  const name = REPORT_PARTS[n - 1]!, raw = body.split(/\r?\n/), { fresh, blocks } = specBlocks(body), said = text.replace(/\r/g, '').trim()
  const put = (at: number, lines: string[]) => [...raw.slice(0, at), ...lines, ...raw.slice(at)].join('\n')
  const own = blocks.find((b) => b.name !== null && base(b.name) === OWN)
  if (!fresh && own && n >= 3 && n <= 6) {
    const parts = briefParts(own.lines), next = parts.find((p) => p.at >= 0 && REPORT_PARTS.indexOf(p.name) + 1 > n)
    let at = own.at + 1 + (next ? next.at : own.lines.length)
    if (!next) while (at > own.at + 1 && !raw[at - 1]!.trim()) at--
    return put(at, [...(at === own.at + 1 ? [''] : []), ...`- **${name}.** ${said}`.split('\n').map((l, i) => (i && l.trim() ? `  ${l}` : l))])
  }
  const next = blocks.find((b) => { const part = b.name === null ? null : partOf(base(b.name), fresh); return !!part && REPORT_PARTS.indexOf(part) + 1 > n })
  let end = raw.length
  while (end > 0 && !raw[end - 1]!.trim()) end--
  const lines = fresh ? [`## ${n}. ${name}`, '', ...said.split('\n')] : `**${name}.** ${said}`.split('\n')
  return next ? put(next.at, [...lines, '']) : put(end, ['', ...lines])
}
/** 명세가 아닌 글의 토막: 제목(#)마다 하나이고 제목 줄을 함께 든다. 첫 제목 앞의 글도 하나다 */
export function docPieces(body: string): SpecPiece[] {
  const raw = body.split(/\r?\n/), seen = unfenced(body), heads = seen.flatMap((l, i) => (HEADING.test(l) ? [i] : []))
  const starts = heads[0] === 0 ? heads : [0, ...heads]
  return starts.flatMap((from, k) => {
    let to = starts[k + 1] ?? raw.length
    while (to > from && !raw[to - 1]!.trim()) to--
    return to > from || starts.length === 1 ? [{ n: 0, from, to, head: '', brief: false, title: HEADING.exec(seen[from]!)?.[1] ?? null, text: raw.slice(from, to).join('\n') }] : []
  })
}
const HEADING = /^#{1,6}[ \t]+(.+?)[ \t]*#*$/

/** 고칠 자리: 명세면 n = 칸의 번호, 그 밖의 글이면 0. i = 그 칸의 몇째 토막, line = 고른 줄의 글 */
export interface Spot { n: number; i: number; line?: string }
export const piecesOf = (body: string, n: number): SpecPiece[] => (n ? specPieces(body).filter((p) => p.n === n) : docPieces(body))
/** 고른 줄이 든 자리. heading = 고른 글 앞의 제목과 그 이름의 몇째인지: 같은 줄이 여러 절에 있어도 고른 절을 연다 */
export function spotOf(body: string, n: number, line: string, heading?: { text: string; nth: number }): Spot {
  const list = piecesOf(body, n), same = heading ? list.flatMap((p, i) => (p.title !== null && plain(p.title) === plain(heading.text) ? [i] : [])) : [], key = keyOf(line)
  return { n, i: same[heading?.nth ?? 0] ?? Math.max(0, key ? list.findIndex((p) => p.text.split('\n').some((l) => plain(l).includes(key))) : 0), line }
}

/** 「정할 것」의 글 끝에 빈 물음 하나를 더한다. rest = 그 칸의 다른 토막의 글 (번호가 겹치지 않게), at = 물음을 적을 자리 */
export function addQuestion(text: string, rest = ''): { text: string; at: number } {
  const old = /^\s*(?:[-*]\s+)?없음\.?\s*$/.test(text) ? '' : text.trimEnd(), n = Math.max(0, ...[...`${old}\n${rest}`.matchAll(/^\s*[-*][ \t]+(?:\*\*)?Q(\d+)\./gm)].map((m) => Number(m[1]))) + 1
  const head = `${old}${old ? '\n' : ''}- Q${n}. `
  return { text: `${head}\n  - 배경: \n  - 선택:  — \n  - 선택:  — `, at: head.length }
}

/** 새 양식의 「승인할 내용」이 적힌 줄 수와 한도. 물음 아래의 배경 · 선택 · 답은 세지 않는다 (core의 briefGaps와 같은 셈: 시험 docs.test.ts). 옛 양식이면 null */
export const BRIEF_LIMIT = 20
export function briefLines(body: string): number | null {
  const seen = unfenced(body)
  if (!isReport(seen)) return null
  const shown = seen.join('\n').replace(/`[^`\n]*`/g, (x) => x.replace(/<!--/g, '')).replace(/<!--[\s\S]*?(?:-->|$)/g, '')
  return REPORT_PARTS.slice(0, BRIEF_COUNT).reduce((k, name) => {
    const v = specSection(shown, name) ?? ''
    return k + (/[\p{L}\p{N}]/u.test(v) ? v.split('\n').filter((l) => l.trim() && (name !== '정할 것' || !/^\s+(?:[-*][ \t]+)?(?:배경|선택|답):/.test(l))).length : 0)
  }, 0)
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
const keyOf = (shown: string) => plain(shown).slice(0, 14)
/** 화면에 보이던 글 토막이 든 줄이 있나 */
export const hasLine = (body: string, shown: string) => { const key = keyOf(shown); return !!key && body.split('\n').some((l) => plain(l).includes(key)) }
/** 화면에 보이던 글 토막이 든 줄의 자리. 찾지 못하면 0 */
export function posOf(body: string, shown: string): number {
  const key = keyOf(shown)
  if (!key) return 0
  let at = 0
  for (const l of body.split('\n')) { if (plain(l).includes(key)) return at; at += l.length + 1 }
  return 0
}
