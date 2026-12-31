/**
 * 앱 문서에서 사용자가 고치고 승인하고 답할 때 글을 바꾸는 함수 (명세 133 PR 5). 글을 받아 글을 돌려준다: 파일 · git · 네트워크를 쓰지 않는다.
 * 건드리지 않은 줄은 바이트까지 그대로다. 줄 끝(CRLF)도 그 글의 것을 따른다. 서버(appDocsWrite.ts)와 화면이 함께 쓴다.
 */
import { approvalLine, APPROVED_SECTIONS, changedAfterApproval, specApproval, specFrontMatter, specSection, unfenced, type SpecDoc } from './spec-doc.mjs'
import { readTodo, TODO_FILE } from './dev-status.mjs'
import { foldPath, protectedPaths } from './chat-protected.js'
import { askRulesFor, denyWritePaths, FIXED_PROTECTED, okProtectedPath, protectedGroups } from './protected-edit.js'
import { approvalHead, approvalNote, isReport, REPORT_PARTS, reportRanges, seenLines } from './spec-doc.mjs'

// ---------- 고치는 방식 ----------
/** 직접 고치는 글의 길이 한도. 넘으면 말로 먼저 고친다 */
export const LONG_DOC = 10_000
export type DocWay = 'direct' | 'words' | 'read'
export type DocWayWhy = 'about' | 'note' | 'done' | 'gathered' | 'long' | 'file'
interface TabLike { id: string; folder?: string | undefined; file?: string | undefined; groups?: { items: (string | { folder: string })[] }[] | undefined }

/** 글이 든 탭 (docs/about/index.yaml의 tabs). 어느 탭도 아니면 undefined이고 앱 소개로 본다 */
export const docTabOf = (tabs: readonly TabLike[], path: string): string | undefined => tabs.find((x) => x.file === path || (x.folder && path.startsWith(`${x.folder}/`))
  || x.groups?.some((g) => g.items.some((it) => (typeof it === 'string' ? it === path : path.startsWith(`${it.folder}/`)))))?.id

/** 사용자가 그 글을 고치는 방식: 직접 · 말로 먼저 · 읽기만 (까닭과 함께) */
export function docWay(path: string, o: { tab: string | undefined; chars: number; spec?: Pick<SpecDoc, 'archived' | 'state'> | null | undefined }): { way: DocWay; why?: DocWayWhy } {
  if (!path.endsWith('.md')) return { way: 'read', why: 'file' }
  if (path === TODO_FILE) return { way: 'read', why: 'gathered' }
  if (path.includes('/archive/') || o.spec?.archived || (o.spec?.state === '완료' && path.startsWith('.agents/specs/'))) return { way: 'read', why: 'done' }
  if (o.tab === 'goals' || o.tab === 'decisions') return o.chars > LONG_DOC ? { way: 'words', why: 'long' } : { way: 'direct' }
  if (o.tab === 'specs' || o.tab === 'guides' || o.tab === 'standards') return { way: 'words' }
  return { way: 'read', why: o.tab === 'notes' ? 'note' : o.tab === 'status' ? 'gathered' : 'about' }
}

// ---------- 머리말과 본문 ----------
/** 머리말(그 뒤 줄 끝까지)과 본문. 이어 붙이면 원래 글이다 */
export function splitFront(text: string): { front: string; body: string } {
  const { body } = specFrontMatter(text)
  return { front: text.slice(0, text.length - body.length), body }
}
const eolOf = (text: string) => (/\r\n/.test(text) ? '\r\n' : '\n')
/** 고친 본문을 그 글의 머리말에 붙인 온 글. 편집기는 줄 끝을 \n으로 줄 수 있어, 바뀐 줄만 넣고 나머지 줄은 원래의 바이트를 둔다 */
export function withBody(text: string, body: string): string {
  const { front, body: old } = splitFront(text), raw = old.split('\n'), cr = eolOf(old) === '\r\n' ? '\r' : ''
  const plain = (x: string) => x.replace(/\r$/gm, '')
  for (const h of docHunks(plain(old), plain(body)).reverse()) {
    const last = h.at + h.del.length === raw.length
    raw.splice(h.at, h.del.length, ...h.add.map((l, i) => (last && i === h.add.length - 1 ? l : l + cr)))
  }
  return front + raw.join('\n')
}

export const FRONT_FIELDS = ['title', 'short', 'area', 'goal', 'summary', 'status'] as const
export type FrontField = (typeof FRONT_FIELDS)[number]
/** 머리말의 칸을 고친다. 고친 칸의 줄만 바뀌고, 없던 칸은 끝에 더한다. 빈 글이면 그 줄을 지운다. 여러 줄에 걸친 값(목록 · 블록 글)은 한 줄로 바꾸면 깨지므로 던진다 */
export function setFront(text: string, fields: Partial<Record<FrontField, string | undefined>>): string {
  const eol = eolOf(text), { front, body } = splitFront(text)
  const lines = front ? front.replace(/\r?\n$/, '').split(/\r?\n/) : ['---', '---']
  const has = specFrontMatter(text).fields
  for (const k of FRONT_FIELDS) {
    const v = fields[k]?.replace(/\s+/g, ' ').trim()
    if (v === undefined || v === (has[k] ?? '')) continue
    const at = lines.findIndex((l) => l.startsWith(`${k}:`))
    if (at >= 0 && (/^(?:\s+\S|- )/.test(lines[at + 1] ?? '') || /^[\w-]+:\s*(?:[|>][-+\d]*\s*(?:#.*)?$|[[{](?!.*[\]}])|"(?!.*"\s*(?:#.*)?$)|'(?!.*'\s*(?:#.*)?$))/.test(lines[at]!))) throw new Error(`multi-line front matter: ${k}`)
    // 영역은 목록([가, 나])으로 적을 수 있어 따옴표로 감싸지 않는다. 나머지는 YAML이 다르게 읽지 않게 감싼다
    const line = `${k}: ${k === 'area' || /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(v) ? v : JSON.stringify(v)}`
    if (at >= 0) lines.splice(at, 1, ...(v ? [line] : []))
    else if (v) lines.splice(lines.length - 1, 0, line)
  }
  // 칸이 하나도 남지 않으면 머리말도 없다: 빈 머리말(---만 두 줄)은 읽는 쪽이 본문으로 읽는다
  if (lines.length === 2) return body
  return lines.join(eol) + eol + body
}

// ---------- 바뀐 곳 ----------
/** 바뀐 곳 하나: a의 at째 줄부터 del을 빼고 add를 넣는다. to = b에서의 자리 */
export interface DocHunk { at: number; to: number; del: string[]; add: string[] }
export function docHunks(a: string, b: string): DocHunk[] {
  const A = a.split('\n'), B = b.split('\n')
  let s = 0, x = A.length, y = B.length
  while (s < x && s < y && A[s] === B[s]) s++
  while (x > s && y > s && A[x - 1] === B[y - 1]) { x--; y-- }
  const n = x - s, m = y - s, out: DocHunk[] = []
  if (!n && !m) return out
  // 아주 큰 바꿈은 한 덩어리로 본다 (칸이 n×m이다)
  if (n * m > 16_000_000) return [{ at: s, to: s, del: A.slice(s, x), add: B.slice(s, y) }]
  const w = m + 1, T = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i * w + j] = A[s + i] === B[s + j] ? T[(i + 1) * w + j + 1]! + 1 : Math.max(T[(i + 1) * w + j]!, T[i * w + j + 1]!)
  let i = 0, j = 0, h: DocHunk | null = null
  while (i < n || j < m) {
    if (i < n && j < m && A[s + i] === B[s + j]) { h = null; i++; j++; continue }
    if (!h) out.push(h = { at: s + i, to: s + j, del: [], add: [] })
    if (j >= m || (i < n && T[(i + 1) * w + j]! >= T[i * w + j + 1]!)) h.del.push(A[s + i++]!)
    else h.add.push(B[s + j++]!)
  }
  return out
}

/** 그새 바뀐 글(theirs) 위에 내가 바꾼 곳(base → mine)을 얹는다. 같은 줄을 둘 다 고친 곳은 얹지 않고 missed로 준다 */
export function mergeDoc(base: string, mine: string, theirs: string): { text: string; missed: DocHunk[] } {
  const my = docHunks(base, mine), their = docHunks(base, theirs), missed: DocHunk[] = [], out = theirs.split('\n')
  for (const h of [...my].reverse()) {
    const end = h.at + h.del.length
    // 맞닿은 자리도 겹친 것으로 본다: 어느 것이 먼저인지 모른다
    if (their.some((t) => t.at <= end && t.at + t.del.length >= h.at)) { missed.unshift(h); continue }
    const shift = their.filter((t) => t.at < h.at).reduce((k, t) => k + t.add.length - t.del.length, 0)
    out.splice(h.at + shift, h.del.length, ...h.add)
  }
  return { text: out.join('\n'), missed }
}

/** 직접 쓴 답을 공개 명세에 옮기기 전의 말 (spec-talk.ts): 맡은 대화가 공개해도 되는 한 문장으로 바꾼다 */
export const TALK_SET = '정함'
const SET_LINE = new RegExp(`^- (Q\\d+)\\. ${TALK_SET} \\(\\d{4}-\\d{2}-\\d{2}\\)$`), RESULT_LINE = /^[-*][ \t]+(?:\*\*)?(Q\d+)\..*\(\d{4}-\d{2}-\d{2}\)$/
/** 앱이 새로 적은 「정함」 줄을 맡은 대화가 결과의 문장으로 바꾼 것은 그 줄을 넣은 것이다: 그 물음의 줄을 앱이 적은 줄로 읽는다 */
function resultsAsSet(base: string, mine: string, now: string): string {
  const had = new Set(base.split('\n').map((l) => l.trim())), set = new Map(mine.split('\n').flatMap((l) => { const id = SET_LINE.exec(l.trim())?.[1]; return id && !had.has(l.trim()) ? [[id, l] as const] : [] }))
  // 고치기 전부터 있던 결과의 줄은 새로 옮긴 것이 아니다 (답을 바꾼 때)
  return set.size ? now.split('\n').map((l) => (had.has(l.trim()) ? l : set.get(RESULT_LINE.exec(l.trimEnd())?.[1] ?? '') ?? l)).join('\n') : now
}
/** base → mine으로 바꾼 것이 now에 들어 있는가: 더한 줄이 있고 뺀 줄이 없다. 다른 줄이 함께 바뀌었어도 된다 */
export function hasChange(base: string, mine: string, theirs: string): boolean {
  const now = resultsAsSet(base, mine, theirs)
  const count = (t: string) => { const m = new Map<string, number>(); for (const l of t.split('\n')) { const k = l.trim(); if (k) m.set(k, (m.get(k) ?? 0) + 1) } return m }
  const a = count(base), b = count(mine), c = count(now), of = (m: Map<string, number>, l: string) => m.get(l) ?? 0
  const lines = [...new Set([...a.keys(), ...b.keys()])].filter((l) => of(a, l) !== of(b, l))
  // 빈칸이나 차례만 바꾼 것은 줄의 수로 알 수 없다
  return lines.length ? lines.every((l) => (of(b, l) > of(a, l) ? of(c, l) >= of(b, l) : of(c, l) <= of(b, l))) : now === mine
}

const SECTION = /^\*\*([^*]+?)(?:\s*\([^)]*\))?\.\*\*|^#{1,6}[ \t]+(?:\d+\.[ \t]*)?(.+?)[ \t]*#*$/
/** 그 줄이 든 칸의 이름 (바뀐 곳 위에 적는다) */
export function sectionAt(text: string, line: number): string | null {
  const lines = unfenced(text)
  for (let i = Math.min(line, lines.length - 1); i >= 0; i--) { const m = SECTION.exec(lines[i]!); if (m) return m[1] ?? m[2] ?? null }
  return null
}

// ---------- 앱이 적는 줄 ----------
/** 사용자의 말을 한 줄로 */
export const oneLineWords = (s: string) => s.replace(/\s+/g, ' ').trim()
/** 공개 저장소에 적으면 안 되는 것: 이 컴퓨터의 경로와 대화의 링크 */
const PRIVATE = /(?:\/Users\/|\/home\/)[^\s/]+|[A-Za-z]:\\Users\\|#\/agent\/|\bagent-chats\/|https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|[\w.-]+\.ts\.net)|https?:\/\/(?:www\.)?claude\.ai\/|https?:\/\/chatgpt\.com\/|https?:\/\/(?:chat\.openai|gemini\.google)\.com\//i
export const privateIn = (s: string): string | null => PRIVATE.exec(s)?.[0] ?? null
/** 앞의 글에 없던 비공개 글 (이미 있던 것은 그 글을 고친 사람의 것이다) */
export const newPrivate = (before: string, after: string): string | null => docHunks(before, after).flatMap((h) => h.add).map(privateIn).find((x) => x !== null) ?? null

/** 줄을 고르는 일은 읽는 쪽과 같은 줄(seenLines)을 보고, 바꾸는 일은 원문의 줄에 한다 */
export { edit as editLines, rangesOf as sectionRanges }
function edit(text: string, f: (seen: string[], raw: string[]) => boolean): string | null {
  const { front, body } = splitFront(text), eol = eolOf(text), raw = body.split(/\r?\n/)
  return f(seenLines(body), raw) ? front + raw.join(eol) : null
}
const PENDING = /^(\s*)(?:승인 전|미승인|아직[^.]*)\.?(?:\s*\d{4}-\d{2}-\d{2} 앱에서 승인을 취소함\.?)?\s*/
const headAt = (seen: string[]) => { const head = approvalHead(seen); return seen.findIndex((l) => head.test(l)) }
/** 「승인」 칸이 없는 글의 끝에 그 칸을 만든다 */
const addApproval = (seen: string[], raw: string[], words: string, ...more: string[]) => { while (raw.length && !raw.at(-1)!.trim()) raw.pop(); raw.push('', ...(isReport(seen) ? ['## 12. 승인', '', words] : [`**승인.** ${words}`]), ...more, '') }
/** 「승인」 칸의 첫 글이 있는 줄 (견줌 줄과 괄호뿐인 설명은 지나친다). 새 양식은 다음 `##` 제목 앞까지만 본다: 빈 「승인」 칸 뒤에 다른 칸이 있어도 그 칸에 적지 않게 */
const firstIn = (seen: string[], at: number) => {
  const next = isReport(seen) ? seen.findIndex((l, i) => i > at && /^##[ \t]+\S/.test(l)) : -1
  return seen.findIndex((l, i) => i > at && (next < 0 || i < next) && !!l.trim() && !/^[-*_(\s]*견줌:/.test(l) && !approvalNote(l))
}
/** 「승인」 칸의 머리가 제목 줄인가 (아니면 글이 이어 적힌 「**승인.** …」이다) */
const isHeadLine = (l: string) => /^##[ \t]/.test(l)

/** 단추로 한 승인을 적는 말. sum = 그때 다섯 칸의 해시. first = 대화에서 먼저 승인한 날: 맨 앞에 두어야 승인한 날이 그대로여서 그 뒤에 합친 PR이 진행에서 빠지지 않는다 */
export const approvalWords = (day: string, commit: string, sum?: string, first?: string | null) => `${first ? `${first} 대화에서 승인 · ` : ''}${day} 앱에서 「승인」 단추를 누름 · 글 \`${commit.slice(0, 12)}\`${sum ? ` · 칸 \`${sum.slice(0, 12)}\`` : ''}.`
/** 앱의 「승인」 단추로 한 승인인가: 지금의 승인 줄만 본다 (취소한 승인은 그 아래에 남아 있다) */
export const pressedInApp = (text: string): boolean => /\d{4}-\d{2}-\d{2} 앱에서 「승인」 단추를 누름/.test(approvalLine(text))
/** 「건드릴 영역」의 「고위험:」 줄에 전체 경로로 적은 파일. 줄에 파일과 쉼표 · 가운뎃점 말고 다른 말이 있으면 그 줄은 세지 않는다: 고친다는 뜻인지 앱이 풀이하지 않는다. 다른 줄에 딸린 줄(들여쓴 줄)도, 화면에서 가려질 수 있는 HTML이 든 글도 세지 않는다 */
export function writtenFiles(text: string): string[] {
  const { body } = specFrontMatter(text), area = specSection(body, '건드릴 영역') ?? ''
  if (body.includes('<!--') || /<[a-z/]/i.test(area)) return []
  return area.split('\n').flatMap((l) => {
    const list = /^ ?(?:[-*]\s+)?고위험:((?:[\s,·]*`[^`\s*]+`)+)\s*\.?\s*$/.exec(l)?.[1] ?? ''
    return [...list.matchAll(/`([^`]+)`/g)].map((m) => m[1]!).filter((p) => !p.endsWith('/'))
  })
}
/**
 * 앱에서 한 번 더 승인하면 달라지는 명세인가: 대화에서 말로 승인했고, 고위험 파일을 적었다. 카드 없이 합칠 때 앱은 앱에서 누른 승인만 센다 (12/26 사용자 결정).
 * 처음 승인과 같은 것을 본다: 「내가 읽을 것」이 다 있고, 다른 에이전트가 지금의 글과 견준 결과가 「맞음」이다. 승인한 뒤 칸이 바뀐 명세는 「진행 승인」으로 다시 승인한다
 */
export const approvableAgain = (spec: SpecDoc, text: string): boolean =>
  spec.kind === 'spec' && !spec.design && spec.approved && !spec.archived && spec.state !== '완료' && !spec.changedSections.length
  && !spec.gaps.length && !!spec.compare?.ok && !spec.compare.stale && !pressedInApp(text) && writtenFiles(text).length > 0
/** 「승인」 칸의 첫 줄에 승인을 적는다. 앞의 승인과 사용자의 말은 그 아래에 남긴다. 칸이 없으면 글 끝에 만든다. 승인한 글에는 머리말의 status를 두지 않는다 (.agents/specs/README.md 「꼴」). 취소하면 cancelDoc이 다시 적는다 */
export function approveDoc(text: string, words: string): string {
  return edit(setFront(text, { status: '' }), (seen, raw) => {
    const at = headAt(seen)
    if (at < 0) { addApproval(seen, raw, words); return true }
    const inline = isHeadLine(raw[at]!) ? null : raw[at]!.slice('**승인.**'.length)
    if (inline?.trim()) {
      const rest = PENDING.test(inline) ? inline.replace(PENDING, '').trim() : null
      raw.splice(at, 1, `**승인.** ${words}${rest ? ` ${rest}` : ''}`, ...(rest === null ? ['', inline.trim()] : []))
      return true
    }
    const first = firstIn(seen, at)
    if (first >= 0 && PENDING.test(raw[first]!)) { const rest = raw[first]!.replace(PENDING, '').trim(); raw[first] = `${words}${rest ? ` ${rest}` : ''}` }
    else if (inline === null) raw.splice(at + 1, 0, '', words)
    else raw[at] = `**승인.** ${words}`
    return true
  })!
}
/** 승인을 취소한다: 첫 줄을 「승인 전」으로 하고 앞의 승인은 그 아래에 남긴다. 승인한 글이 아니면 null */
export function cancelDoc(text: string, day: string): string | null {
  if (!specApproval(text).approved) return null
  const words = `승인 전. ${day} 앱에서 승인을 취소함.`
  const out = edit(text, (seen, raw) => {
    const at = headAt(seen), inline = isHeadLine(raw[at]!) ? '' : raw[at]!.slice('**승인.**'.length).trim()
    if (inline) raw.splice(at, 1, `**승인.** ${words}`, '', `취소한 승인: ${inline}`)
    // firstIn은 다음 `##` 제목 앞까지만 본다: 거기에 없어도 승인한 글이므로 승인 줄은 반드시 있다
    else { const found = firstIn(seen, at), first = found < 0 ? seen.indexOf(approvalLine(text), at) : found; raw[first] = `취소한 승인: ${raw[first]!.trim()}`; raw.splice(first, 0, words, '') }
    return true
  })!
  return setFront(out, { status: '승인 기다림' })
}
/** 견준 결과를 「승인」 칸의 「승인 전」 줄 아래에 적는다. 앞의 견줌 줄은 바꾼다 */
export function compareDoc(text: string, line: string): string {
  return edit(text, (seen, raw) => {
    const old = seen.findIndex((l) => /^[-*\s]*견줌:/.test(l))
    if (old >= 0) { raw[old] = line; return true }
    const at = headAt(seen)
    if (at < 0) { addApproval(seen, raw, '승인 전.', '', line); return true }
    const inline = /^\*\*승인\.\*\*\s*\S/.test(raw[at]!), first = inline ? at : firstIn(seen, at)
    raw.splice((first >= 0 ? first : at) + 1, 0, '', line)
    return true
  })!
}

/** 물음 하나 아래에 답을 적는다. 이미 답했거나 물음이 없으면 null. id = Q1, 번호 없는 물음(「승인할 내용」의 「정할 것」)은 Q. was = 바꿀 답: 지금 적힌 답과 글자까지 같을 때만 그 줄을 바꾼다 */
function answerIn(seen: string[], raw: string[], from: number, to: number, id: string, words: string, was?: string): boolean {
  const q = id === 'Q' ? /^(\s*)[-*][ \t]+\*\*정할 것\.\*\*/ : new RegExp(`^(\\s*)[-*][ \\t]+(?:\\*\\*)?${id}\\.`)
  const at = seen.findIndex((l, i) => i >= from && i < to && q.test(l))
  if (at < 0) return false
  const pad = q.exec(seen[at]!)![1]!
  let end = at + 1, last = at
  for (; end < to; end++) {
    const l = seen[end]!
    if (!l.trim()) continue
    if (/^\s*/.exec(l)![0].length <= pad.length) break
    const old = /^\s+[-*][ \t]+답:[ \t]*(\S.*)$/.exec(l)?.[1]
    if (old !== undefined) {
      if (was === undefined || old.trim() !== was) return false
      raw[end] = `${pad}  - 답: ${words}`
      return true
    }
    last = end
  }
  if (was !== undefined) return false
  raw.splice(last + 1, 0, `${pad}  - 답: ${words}`)
  return true
}
/** 새 양식의 번호 없는 물음: 「정할 것」 칸 전체(두 번 적었으면 둘 다)가 물음 하나라 글이 있는 마지막 줄 아래에 답을 적는다 */
function answerPart(seen: string[], raw: string[], parts: [number, number][], words: string): boolean {
  const at = parts.flatMap(([from, to]) => seen.slice(from + 1, to).flatMap((l, i) => (l.trim() ? [from + 1 + i] : [])))
  if (!at.length || at.some((i) => /^\s*[-*][ \t]+(?:답:[ \t]*\S|(?:\*\*)?Q\d+\.)/.test(seen[i]!))) return false
  raw.splice(at.at(-1)! + 1, 0, `  - 답: ${words}`)
  return true
}
/** 그 이름의 칸들 [머리 줄, 끝). 새 양식은 같은 이름을 두 번 적으면 읽는 쪽(specSection)이 둘 다 읽으므로 모두 준다. 옛 양식은 첫 칸 하나다 */
const rangesOf = (seen: string[], name: string): [number, number][] => {
  if (isReport(seen) && REPORT_PARTS.some((x) => x === name)) return reportRanges(seen, name)
  const at = seen.findIndex((l) => new RegExp(`^(?:\\*\\*${name}(?:\\s*\\([^)]*\\))?\\.?\\*\\*|#{2,6}[ \\t]+(?:\\d+\\.[ \\t]*)?${name}[ \\t]*$)`).test(l))
  if (at < 0) return []
  const end = seen.findIndex((l, i) => i > at && /^(?:\*\*[^*]+\.\*\*|#{1,6}[ \t])/.test(l))
  return [[at, end < 0 ? seen.length : end]]
}
/** 명세 · 목표의 물음에 답을 적는다. 두 칸에 같은 번호의 물음이 있으면 어느 것의 답인지 몰라 null이다 */
export const answerSpec = (text: string, id: string, day: string, words: string, was?: string): string | null => edit(text, (seen, raw) => {
  if (!/^Q\d*$/.test(id)) return false
  const report = isReport(seen), parts = rangesOf(seen, id === 'Q' && !report ? '내가 읽을 것' : '정할 것'), said = `${day} · ${oneLineWords(words)}`
  if (report && id === 'Q') return was === undefined && answerPart(seen, raw, parts, said)
  const own = report ? parts.filter(([a, b]) => seen.slice(a, b).some((l) => new RegExp(`^[-*][ \\t]+(?:\\*\\*)?${id}\\.`).test(l))) : parts
  return own.length === 1 && answerIn(seen, raw, own[0]![0], own[0]![1], id, said, was)
})

// ---------- 할 일 파일 ----------
/** 할 일 하나의 줄들 [처음, 끝) */
function todoAt(text: string, id: string): [number, number] | null {
  const { body } = splitFront(text), lines = body.split(/\r?\n/)
  let part = false
  const order = (() => { const t = readTodo(text); return [...t.mine, ...t.next, ...t.later].map((x) => x.id) })()
  if (order.filter((x) => x === id).length !== 1) return null
  for (let i = 0; i < lines.length; i++) {
    const h = /^##[ \t]+(.+?)[ \t]*$/.exec(lines[i]!)?.[1]
    if (h !== undefined) { part = h === '내가 할 일' || h === '다음' || h === '나중에'; continue }
    if (!part || !/^[-*][ \t]+\S/.test(lines[i]!)) continue
    // 같은 줄 하나만 넣은 할 일 파일로 읽어 id를 견준다: id를 정하는 규칙은 readTodo 하나다
    if (readTodo(`## 다음\n${lines[i]!}`).next[0]?.id !== id) continue
    let end = i + 1
    while (end < lines.length && !/^(?:[-*][ \t]+\S|#)/.test(lines[end]!)) end++
    while (end > i + 1 && !lines[end - 1]!.trim()) end--
    return [i, end]
  }
  return null
}
export const answerTodo = (text: string, todo: string, id: string, day: string, words: string): string | null => {
  const at = todoAt(text, todo)
  return at && edit(text, (seen, raw) => /^Q\d+$/.test(id) && answerIn(seen, raw, at[0], at[1], id, `${day} · ${oneLineWords(words)}`))
}
/** 「했음」: 그 할 일의 줄을 지운다 (명세 규칙 「끝낸 일은 줄을 지운다」) */
export const doneTodo = (text: string, id: string): string | null => {
  const at = todoAt(text, id)
  return at && edit(text, (_, raw) => { raw.splice(at[0], at[1] - at[0]); return true })
}
/** 「할 일 더하기」: 「다음」의 끝에 한 줄. 갈래가 없으면 null */
export const addTodo = (text: string, words: string): string | null => edit(text, (seen, raw) => {
  const at = seen.findIndex((l) => /^##[ \t]+다음[ \t]*$/.test(l))
  if (at < 0) return false
  let end = seen.findIndex((l, i) => i > at && /^##?[ \t]/.test(l))
  if (end < 0) end = raw.length
  while (end > at + 1 && !raw[end - 1]!.trim()) end--
  const line = `- **${oneLineWords(words).replace(/\*\*/g, '').replace(/\.$/, '')}.**`
  raw.splice(end, 0, ...(end === at + 1 ? ['', line] : [line]))
  return true
})

// ---------- 비전에 더할 생각 ----------
const IDEA = /^\d+\.\s+\*\*(.+?)\.?\*\*/
/** 그 줄에 승인한 날짜를 적는다. 이미 승인했거나 없거나, 화면에 보인 줄(line)과 다르면 null */
export const approveIdea = (text: string, title: string, line: string, day: string): string | null => edit(text, (seen, raw) => {
  const r = rangesOf(seen, '비전에 더할 것')[0]
  const at = r ? seen.findIndex((l, i) => i > r[0] && i < r[1] && IDEA.exec(l)?.[1] === title) : -1
  if (at < 0 || ideaApproved(raw[at]!) || raw[at]!.trimEnd() !== line.trimEnd()) return false
  raw[at] = `${raw[at]!.trimEnd()} (승인: ${day})`
  return true
})
export const ideaApproved = (line: string): string | null => /\(승인: (\d{4}-\d{2}-\d{2})\)\s*$/.exec(line)?.[1] ?? null

// ---------- 사용자가 직접 고친 승인한 글 ----------
export const conditionLine = (l: string) => /^[-*][ \t]+(?:\[([ xX])\][ \t]*)?(?:\*\*)?(C\d+[a-z]?)\.(.*)$/.exec(l)
/** 문구가 바뀐 완료 조건의 [x]와, 앞의 문구를 다른 에이전트가 확인한 줄을 지운다 */
export function uncheckChanged(before: string, after: string): string {
  const words = (t: string) => new Map(unfenced(splitFront(t).body).flatMap((l) => { const m = conditionLine(l); return m ? [[m[2]!, m[3]!.trim()] as const] : [] }))
  const old = words(before)
  return edit(after, (seen, raw) => {
    let other = false
    const gone = new Set<number>()
    seen.forEach((l, i) => {
      const m = conditionLine(l)
      if (m) other = old.has(m[2]!) && old.get(m[2]!) !== m[3]!.trim()
      else if (/^\S/.test(l)) other = false
      if (other && m && /x/i.test(m[1] ?? '')) raw[i] = raw[i]!.replace(/\[[xX]\]/, '[ ]')
      else if (other && /^\s+(?:[-*][ \t]+)?확인:/.test(l)) gone.add(i)
    })
    raw.splice(0, raw.length, ...raw.filter((_, i) => !gone.has(i)))
    return true
  })!
}
/**
 * 사용자가 승인한 명세 · 목표를 직접 고쳐 저장한 글: 다섯 칸이 바뀌었으면 끝에 `고침:` 줄을 적고(그 저장이 승인인지는 서버가 정한다) 문구가 바뀐 조건의 [x]를 지운다.
 * 방법만 고쳤거나 승인하지 않은 글이면 그대로 둔다
 */
export function savedByUser(before: string, after: string, day: string, how = '사용자가 앱에서 직접 고침'): { text: string; sections: string[] } {
  const sections = specApproval(before).approved ? changedAfterApproval(before, after).filter((s) => APPROVED_SECTIONS.includes(s)) : []
  if (!sections.length) return { text: after, sections }
  const eol = eolOf(after), out = uncheckChanged(before, after)
  return { text: `${out.replace(/(?:\r?\n)*$/, '')}${eol}고침: ${day} · ${sections.join(' · ')} · ${how}${eol}`, sections }
}

// ---------- 말로 맡긴 글 ----------
export interface DocPatch { path: string; before: string; after: string }
/** 에이전트가 글로 낸 바뀌는 곳: 파일마다 `FILE: 경로` 뒤에 SEARCH/REPLACE 덩어리 (Aider의 꼴). 바뀌지 않은 줄은 옮겨 적지 않는다 */
export function readPatches(answer: string): { path: string; find: string; put: string }[] {
  const out: { path: string; find: string; put: string }[] = []
  let path = '', at: 'find' | 'put' | null = null, find: string[] = [], put: string[] = []
  for (const l of answer.split(/\r?\n/)) {
    if (!at) {
      const f = /^[ \t#*]*FILE:[ \t]*`?([^`\s]+)`?/.exec(l)
      if (f) path = f[1]!
      else if (/^<{5,} ?SEARCH\s*$/.test(l)) { at = 'find'; find = []; put = [] }
    } else if (at === 'find' && /^={5,}\s*$/.test(l)) at = 'put'
    else if (at === 'put' && /^>{5,} ?REPLACE\s*$/.test(l)) { out.push({ path, find: find.join('\n'), put: put.join('\n') }); at = null } else (at === 'find' ? find : put).push(l)
  }
  return out
}
/** 덩어리를 글에 넣는다. 찾는 글이 정확히 한 번 있어야 한다: 아니면 그 까닭을 던진다 */
export function applyPatches(text: string, patches: readonly { find: string; put: string }[]): string {
  const crlf = eolOf(text) === '\r\n'
  let out = crlf ? text.replace(/\r\n/g, '\n') : text
  for (const { find, put } of patches) {
    if (!find.trim()) throw new Error('empty search text')
    const at = out.indexOf(find)
    if (at < 0 || out.indexOf(find, at + 1) >= 0) throw new Error(`${at < 0 ? 'not found' : 'found more than once'}: ${find.split('\n')[0]!.slice(0, 80)}`)
    out = out.slice(0, at) + put + out.slice(at + find.length)
  }
  return crlf ? out.replace(/\n/g, '\r\n') : out
}

// ---------- 글마다의 잠금 ----------
/** 앱 문서의 「잠금」 스위치로 하나씩 잠근 글이 모이는 묶음의 설명 (.agents/rules/development.md는 영어다) */
export const LOCKED_ONE_BY_ONE = 'Texts the user locked one by one on the app docs screen'
/** 누를 수 없는 까닭: 목록을 읽지 못함 · 코드에 고정된 글 · 폴더째 잠긴 글(folder) · 목록과 묻기 규칙에 그 글 하나로 적을 수 없는 파일 이름 */
export interface DocLock { on: boolean; why?: 'unread' | 'fixed' | 'folder' | 'name'; folder?: string }
/** 묻기 규칙이 다른 글까지 가리키는 말로 읽는 글자 */
const PATTERN = /[*?[\]{}()!#]/
/** 글 하나의 잠금과, 스위치를 누를 수 있는가. locks = 잠긴 글 목록의 경로 (읽지 못했으면 null이고 잠긴 것으로 본다) */
export function lockOf(path: string, locks: readonly string[] | null): DocLock {
  if (!locks) return { on: true, why: 'unread' }
  const at = foldPath(path), folder = locks.find((x) => x.endsWith('/') && at.startsWith(foldPath(x)))
  if (folder) return { on: true, why: 'folder', folder }
  const on = locks.some((x) => foldPath(x) === at)
  return FIXED_PROTECTED.some((x) => foldPath(x) === at) ? { on, why: 'fixed' } : PATTERN.test(path) || !okProtectedPath(path) ? { on, why: 'name' } : { on }
}
const lockRow = (g: { ko: string; paths: readonly string[] }) => `  - ${g.ko}: ${g.paths.map((x) => `\`${x}\``).join(', ')}`
/** 목록에 글 하나를 넣거나 뺀 글. 한 줄만 바뀌고 다른 줄은 바이트까지 그대로다. 이미 그러면 받은 글 그대로다. 목록의 꼴이 이상하거나 스위치로 바꿀 수 없는 글이면 던진다 */
export function setLocked(md: string, path: string, on: boolean): string {
  const groups = protectedGroups(md), was = groups.flatMap((g) => g.paths), now = lockOf(path, was)
  if (now.why) throw new Error(`스위치로 바꿀 수 없는 글입니다: ${now.folder ?? path}`)
  if (now.on === on) return md
  const at = on ? groups.findIndex((g) => g.ko === LOCKED_ONE_BY_ONE) : groups.findIndex((g) => g.paths.some((x) => foldPath(x) === foldPath(path)))
  const lines = md.split('\n'), old = groups[at] ?? groups.at(-1)!, i = lines.indexOf(lockRow(old))
  if (i < 0 || lines.lastIndexOf(lockRow(old)) !== i) throw new Error('잠긴 글 목록에서 고칠 줄을 찾지 못했습니다')
  const paths = on ? [...(at < 0 ? [] : old.paths), path] : old.paths.filter((x) => foldPath(x) !== foldPath(path))
  const row = paths.length ? [lockRow({ ko: at < 0 ? LOCKED_ONE_BY_ONE : old.ko, paths })] : []
  if (at < 0) lines.splice(i + 1, 0, ...row); else lines.splice(i, 1, ...row)
  const out = lines.join('\n'), want = on ? [...was, path] : was.filter((x) => foldPath(x) !== foldPath(path)), got = protectedGroups(out).flatMap((g) => g.paths)
  if (got.length !== want.length || !want.every((x) => got.includes(x))) throw new Error('고친 목록을 다시 읽지 못했습니다')
  return out
}

/** JSON 글에서 한 줄에 하나씩 적은 목록 하나를 바꾼다. 같은 값의 줄은 그대로다 */
function jsonList(json: string, key: string, next: readonly string[]): string {
  const lines = json.split('\n'), heads = lines.flatMap((l, i) => (l.trim() === `"${key}": [` ? [i] : [])), from = heads[0] ?? -1
  const to = lines.findIndex((l, i) => i > from && /^\s*\],?$/.test(l))
  if (heads.length !== 1 || to < 0) throw new Error(`.claude/settings.json의 ${key} 줄을 읽지 못했습니다`)
  const pad = `${/^\s*/.exec(lines[from]!)![0]}  `
  return [...lines.slice(0, from + 1), ...next.map((x, i) => `${pad}${JSON.stringify(x)}${i < next.length - 1 ? ',' : ''}`), ...lines.slice(to)].join('\n')
}
const under = (o: unknown, key: string): unknown => (o && typeof o === 'object' ? Reflect.get(o, key) : undefined)
/** 고친 목록에 맞춘 .claude/settings.json: 묻기 규칙(permissions.ask)과 셸 쓰기 막기(sandbox.filesystem.denyWrite). CI가 목록과 견준다. 그 밖의 줄은 그대로다 */
export function lockSettings(json: string, was: string, now: string): string {
  const before = protectedPaths(was), after = protectedPaths(now), all: unknown = JSON.parse(json)
  const put = (text: string, parent: unknown, key: string, made: (now: readonly string[], was: readonly string[], current: readonly string[]) => string[]): string => {
    const list = under(parent, key)
    if (!parent || typeof parent !== 'object' || !Array.isArray(list) || !list.every((x) => typeof x === 'string')) throw new Error(`.claude/settings.json의 ${key} 값을 읽지 못했습니다`)
    // 이미 어긋난 설정을 여기서 맞추면 누르지 않은 줄까지 바뀐다
    if (made(before, before, list).join('\n') !== list.join('\n')) throw new Error(`.claude/settings.json의 ${key}가 잠긴 글 목록과 이미 달라 바꾸지 않았습니다`)
    const next = made(after, before, list)
    Reflect.set(parent, key, next)
    return jsonList(text, key, next)
  }
  let out = put(json, under(all, 'permissions'), 'ask', askRulesFor)
  // 샌드박스를 쓰지 않는 설정에는 만들지 않는다
  if (under(all, 'sandbox') !== undefined) out = put(out, under(under(all, 'sandbox'), 'filesystem'), 'denyWrite', denyWritePaths)
  if (JSON.stringify(JSON.parse(out)) !== JSON.stringify(all)) throw new Error('.claude/settings.json을 고친 뒤 다시 읽지 못했습니다')
  return out
}
