// 내 문단에 대한 에이전트 고침은 제안으로 (11/8 15:16 논의 → 11/16 「시안은 다 추천대로」, 시안 N7ik 2절 ②).
// git blame으로 문단마다 마지막에 쓴 사람이 사람인지 에이전트인지 본다(#419부터 에이전트 저장은 에이전트 이름으로 커밋).
// 사람이 쓴 문단을 고치는 에이전트 고침은 파일에 쓰지 않고 제안으로 둔다: 본문에 하이라이트로 보이고, 「승인」(12/1 전 이름 받기)을 눌러야 파일에 쓴다.
// 에이전트가 쓴 문단과 새 문단은 지금처럼 바로 고치고 수정 검토에서 승인한다. 받은 제안은 내 이름으로, 에이전트는 Co-Authored-By로 커밋한다
// (내 이름만 남기면 에이전트 문장이 사람 문단으로 보여 다음 에이전트 고침이 막힌다).
import fs from 'node:fs'
import type { EditTarget, SuggestionSay } from '@rw/core/contract/agentEdits'
import { diffBlocks, joinBlocks, keepChecked, readTarget, sectionAt, splitBlocks, writeTarget, type AgentEditStore, type Hunk, type TargetIo } from './agentEdits.js'
import { fillBlank, headOf, placeOf, placesOf, twinAt, type Twin } from './agentEditsDiff.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { coAuthors, isAgent, SMALL_FIX } from './fileHistory.js'
import { git } from './git.js'
import { locateFile } from './pathsync.js'
import path from 'node:path'
import { splitNoteFixes } from '@rw/core'
import { isInfo } from '@rw/core/contract/conceptInfo'
import { takeInfo } from './agentEditsInfo.js'
import { followTaken, inWrittenOrder, putPart, relocate } from './agentSuggestParts.js'

/** 제안 하나: 사람이 쓴 문단(before)을 에이전트가 바꾸려는 글(after). after가 ''면 지우자는 제안 */
export interface Suggestion {
  id: string
  key: string
  target: EditTarget
  /** 노트 제목 (쓸 때) */
  title: string
  before: string
  after: string
  section?: string
  /** 같은 절에 before와 똑같은 문단이 여럿일 때 몇째인가 (1/2) */
  twin?: Twin
  reason?: string
  by?: string
  at: string
  /** 이 제안을 만든 앱 안 에이전트 대화 (12/1). 의견을 그 대화로 보낸다. 앱 밖 에이전트 · 예전 제안은 없음 */
  chat?: string
  /** 의견을 보낸 뒤부터 주고받은 말 (12/27): 첫 말은 처음 제안의 이유. 수정 검토의 댓글로 보인다 */
  talk?: SuggestionSay[]
  /** 개념노트의 새 글 한 단위 (12/28, agentSuggestParts.ts): seq = 에이전트가 쓴 차례, side = before 문단의 어느 쪽에 넣나, in = 들어갈 절 */
  add?: { seq: number; side: 'after' | 'before' | 'blank'; in?: string }
}

/** 제안 아래에 말 하나를 더한다. 처음이면 제안의 이유가 첫 말이 된다. at(제안의 시각)은 바꾸지 않는다: 그 시각이 바뀌면 새 글이 온 것으로 본다 */
const talkWith = (s: Suggestion, say: SuggestionSay): SuggestionSay[] => {
  const had = s.talk ?? (s.reason ? [{ ...(s.by && { by: s.by }), at: s.at, text: s.reason }] : [])
  return [...had, { ...say, text: say.text.slice(0, 4000) }].slice(-60)
}
export function addTalk(store: AgentEditStore, id: string, say: SuggestionSay): void {
  store.update((d) => { d.suggestions = (d.suggestions ?? []).map((x) => (x.id === id ? { ...x, talk: talkWith(x, say) } : x)) })
}
/** 거둔 의견을 말에서 뺀다 (12/28): 마지막 말이 그 의견일 때만 */
export function dropTalk(store: AgentEditStore, id: string, text: string): void {
  store.update((d) => { d.suggestions = (d.suggestions ?? []).map((x) => { const last = x.talk?.at(-1); return x.id === id && last?.me && last.text === text.slice(0, 4000) ? { ...x, talk: x.talk!.slice(0, -1) } : x }) })
}
/** 의견을 받아 다시 쓴 제안이 이어받는 말: 새 글의 이유가 에이전트의 답이 된다. 주고받은 말이 없던 제안이면 없음 */
export const talkOn = (was: Suggestion | undefined, next: { reason?: string | undefined; by?: string | undefined; at: string; chat?: string | undefined }): { talk?: SuggestionSay[] } =>
  (was?.talk ? { talk: talkWith(was, { ...(next.by && { by: next.by }), ...(next.chat && { chat: next.chat }), at: next.at, text: next.reason ?? t('의견을 반영해 다시 제안했습니다', 'Suggested again with your comment') }) } : {})

/**
 * 제안을 만든 대화가 의견을 맡을 시간 (분). 12/8 사용자 결정 #928: 「그 제안을 만든 대화가 고친다. 일정 시간 안에 맡지 않으면 맡음이 풀려
 * 다른 대화가 맡을 수 있다」. 12/9 사용자 결정: 시간은 늘 30분이다(만들 때 정하지 않는다). 풀리면 이 컴퓨터의 한 번짜리 실행이 맡는다 (routes/agentEdits.ts)
 */
export const CLAIM_MIN = 30

/**
 * 사람이 마지막에 쓴 문단(trim한 글). 파일이 git 밖이거나 기록이 없으면 null: 주인을 모르는 것이고, 쓰는 쪽(agentEdits.ts unknownOwnerBlocks)이
 * 모든 문단을 사람 것으로 보아 제안으로 올린다 (12/1, 그 전에는 모두 바로 고쳤다).
 * 커밋하지 않은 줄은 사람의 것으로 본다. 에이전트가 작성자이거나 Co-Authored-By에 에이전트가 있는 커밋은 에이전트의 것.
 * body = 파일 끝의 그 부분만 문단으로 나눈다 (개념노트: 머리말을 뺀 본문. 에이전트 쓰기가 본문만 비교하므로 문단이 같게 나뉘어야 한다)
 * base = 그 파일을 담는 폴더(workbench · 라이브러리). 그 안에 따로 있는 저장소의 파일은 git 밖으로 본다
 * then = 지금 글이 아니라 그 커밋 때의 글로 본다 (file = 그때의 절대 경로, 버전 기록의 되돌리기)
 */
export async function humanBlocks(abs: string, body?: string, base = path.dirname(abs), then?: { rev: string; file: string; text: string }): Promise<Set<string> | null> {
  if (!abs || !path.isAbsolute(abs) || !fs.existsSync(abs)) return null
  const at = await locateFile(base, abs)
  if (!at) return null
  const { top } = at, rel = then ? path.relative(top, then.file) : at.rel
  // 작은 실수를 바로 고친 커밋(agentSmallFix.ts)은 건너뛰고 그 앞에 쓴 사람을 본다: 오타를 고쳤다고 내 문단이 에이전트 문단이 되지 않게
  const small = (await git(top, ['log', '--format=%H', `--grep=^${SMALL_FIX}:`]).catch(() => '')).split('\n').filter(Boolean)
  const blame = (...opts: string[]) => git(top, ['blame', ...opts, '--line-porcelain', ...small.flatMap((h) => ['--ignore-rev', h]), ...(then ? [then.rev] : []), '--', rel]).catch(() => '')
  // 빈칸만 바뀐 줄은 앞의 주인도 본다(-w): 끝에 줄바꿈이 없던 내 마지막 문단 뒤에 에이전트가 문단을 더하면, git은 줄바꿈이 붙은 내 줄을 에이전트가 쓴 것으로 본다 (12/27)
  const [out, loose] = await Promise.all([blame(), blame('-w')])
  if (!out) return null
  // 줄마다 커밋. 커밋마다 사람인지 (작성자 + 본문의 Co-Authored-By)
  const author = new Map<string, { name: string; mail: string }>()
  const commitsOf = (blamed: string): string[] => {
    const lines: string[] = []
    let cur = ''
    for (const l of blamed.split('\n')) {
      const head = l.match(/^([0-9a-f]{40}) \d+ \d+/)
      if (head) { cur = head[1]!; continue }
      if (l.startsWith('author ')) author.set(cur, { name: l.slice(7), mail: author.get(cur)?.mail ?? '' })
      else if (l.startsWith('author-mail ')) author.set(cur, { name: author.get(cur)?.name ?? '', mail: l.slice(12).replace(/^<|>$/g, '') })
      else if (l.startsWith('\t')) lines.push(cur)
    }
    return lines
  }
  const lineCommit = commitsOf(out), looseCommit = commitsOf(loose)
  const fixes = new Set(small)
  const commits = [...new Set([...lineCommit, ...looseCommit])].filter((h) => !/^0+$/.test(h))
  if (!commits.length) return null
  const bodies = new Map<string, string>()
  const log = await git(top, ['show', '-s', '--format=%x1e%H%x09%b', ...commits]).catch(() => '')
  for (const chunk of log.split('\u001e')) { const [h, ...b] = chunk.split('\t'); if (h?.trim()) bodies.set(h.trim(), b.join('\t')) }
  const human = new Map<string, boolean>()
  const isHuman = (h: string) => {
    if (/^0+$/.test(h) || fixes.has(h)) return true // 앞의 줄을 찾지 못한 작은 고침도 안전한 쪽으로
    if (!human.has(h)) {
      const a = author.get(h)
      const agent = (a && isAgent(a.name, a.mail)) || coAuthors(bodies.get(h) ?? '').some((c) => isAgent(c.name, c.email))
      human.set(h, !agent)
    }
    return human.get(h)!
  }
  // 문단마다 그 줄들 가운데 사람이 쓴 줄이 있으면 사람 문단
  const text = then?.text ?? fs.readFileSync(abs, 'utf8')
  const mine = new Set<string>()
  // 본문만 볼 때는 그 앞(머리말)의 줄 수만큼 건너뛴다. 그사이 파일이 바뀌어 본문이 끝에 없으면 파일 전체로 본다
  const part = body !== undefined && body !== text && text.endsWith(body) ? body : text
  let line = (text.slice(0, text.length - part.length).match(/\n/g) ?? []).length
  for (const b of splitBlocks(part)) {
    const n = (b.match(/\n/g) ?? []).length + (b.endsWith('\n') ? 0 : 1)
    const lines = b.split('\n')
    const human = (at: string[]) => at.slice(line, line + n).some((h, k) => lines[k]?.trim() && isHuman(h))
    if (b.trim() && (human(lineCommit) || human(looseCommit))) mine.add(b.trim())
    line += n
  }
  return mine
}

/**
 * 에이전트가 쓰려는 글(next)에서 사람 문단을 바꾸는 곳은 빼고(지금 글 그대로), 그 곳들을 제안으로 돌려준다.
 * 새 문단(기준판 쪽이 빈 곳)과 에이전트 문단은 그대로 쓴다. hold에 새 문단의 글이 있으면 그 문단도, hold = null이면 바뀐 곳을 모두 제안으로 둔다 (명세 136 5)
 */
export function holdHumanEdits(text: string, next: string, hold: Set<string> | null): { applied: string; held: { before: string; after: string; section?: string; twin?: Twin }[] } {
  // 본문이 빈 노트를 채우는 글: 붙일 문단이 없으므로 before가 빈 제안으로 둔다. 승인하면 takeInto가 빈 본문에 넣는다 (12/28)
  const head = headOf(text)
  if (!hold && next.startsWith(head) && !text.slice(head.length).trim()) { const after = next.slice(head.length).trim(); return { applied: text, held: after ? [{ before: '', after }] : [] } }
  const base = splitBlocks(text), cur = splitBlocks(next)
  const isHeld = (h: Hunk) => !hold || (h.b0 === h.b1 ? cur.slice(h.c0, h.c1) : base.slice(h.b0, h.b1)).some((b) => hold.has(b.trim()))
  const held = anchored(diffBlocks(base, cur).filter(isHeld), base, cur)
  if (!held.length) return { applied: hold ? next : text, held: [] }
  const out = [...cur]
  // 뒤에서부터 지금 글로 되돌려 앞 자리가 밀리지 않게. held는 글의 차례다: 지운 문단이 이어지면 c0가 같아, c0로 줄 세우면 차례가 뒤집히거나 글이 사라진다 (1/2)
  for (const h of [...held].reverse()) out.splice(h.c0, h.c1 - h.c0, ...base.slice(h.b0, h.b1))
  return {
    // 모두 제안이면 지금 글 그대로: 문단 끝의 빈칸은 견줄 때 보지 않으므로, 되돌려 맞춘 글에는 그 빈칸이 남는다 (1/2)
    applied: hold ? joinBlocks(out) : text,
    held: held.map((h) => {
      const front = base.slice(0, h.b0).join(''), section = sectionAt(front), raw = joinBlocks(base.slice(h.b0, h.b1)), before = raw.trim()
      const twin = twinAt(text, before, section, front.length + raw.length - raw.trimStart().length)
      return { before, after: joinBlocks(cur.slice(h.c0, h.c1)).trim(), ...(section && { section }), ...(twin && { twin }) }
    }),
  }
}

/** 두 제안이 같은 문단의 것인가. 똑같은 문단이 여럿이면 몇째인지까지 같아야 한다 (차례를 적기 전의 제안은 글만 본다) */
export const samePlace = (a: Pick<Suggestion, 'before' | 'twin'>, b: Pick<Suggestion, 'before' | 'twin'>): boolean =>
  a.before === b.before && (!a.twin || !b.twin || a.twin.nth === b.twin.nth)
/** 새 제안마다 id를 이어받을 앞의 제안. 하나는 한 번만 준다: 똑같은 문단 둘의 제안이 한 id를 받지 않게 */
export function heirs(was: readonly Suggestion[]): (h: Pick<Suggestion, 'before' | 'twin'>) => Suggestion | undefined {
  const left = [...was]
  return (h) => { const i = left.findIndex((x) => samePlace(x, h)); return i < 0 ? undefined : left.splice(i, 1)[0] }
}

type Span = Pick<Hunk, 'b0' | 'b1' | 'c0' | 'c1'>
/**
 * 새 문단만 넣는 곳은 승인할 때 자리를 찾을 수 있게 앞 문단(맨 앞이면 뒤 문단)과 묶는다. 묶어서 겹치거나 맞닿은 새 문단은 하나로 합친다.
 * 개념노트의 정보 조각은 파일에 없는 글이라 묶지 않는다: 묶으면 정보의 고침으로 읽혀 승인할 수 없다 (12/28)
 */
function anchored(hunks: Hunk[], base: string[], cur: string[]): Span[] {
  const out: Span[] = []
  for (const h of hunks) {
    const s: Span = { b0: h.b0, b1: h.b1, c0: h.c0, c1: h.c1 }, last = out[out.length - 1]
    if (h.b0 === h.b1) {
      if (last && last.b1 === h.b0 && last.c1 === h.c0) { last.c1 = h.c1; continue }
      // 지금 글 쪽만 정보 조각이면 그 사이의 첫 문단이 지워진 것이다: 그 문단을 새 글로 바꾸는 제안이 된다
      if (h.b0 > 0 && h.c0 > 0 && !isInfo(base[h.b0 - 1])) { s.b0--; if (!isInfo(cur[h.c0 - 1])) s.c0-- } else if (h.b1 < base.length && h.c1 < cur.length) { s.b1++; s.c1++ }
    }
    if (last && (s.b0 < last.b1 || s.c0 < last.c1)) { last.b1 = Math.max(last.b1, s.b1); last.c1 = Math.max(last.c1, s.c1) } else out.push(s)
  }
  if (out.some((s) => s.b0 === s.b1)) throw new WorkbenchError(409, t('빈 노트라 제안을 붙일 문단이 없습니다', 'The note is empty, so there is no paragraph to attach a suggestion to'))
  return out
}

/** 새 문단만 넣는 제안: 있던 글은 그대로이고 그 앞이나 뒤에 문단이 붙는다 (anchored가 앞 문단과 묶은 것). 빈 본문을 채우는 제안(before가 빈 글)도 */
export const addsOnly = (s: Pick<Suggestion, 'before' | 'after'>): boolean =>
  !s.before || ((s.after.startsWith(s.before) && /^[ \t]*\r?\n[ \t]*\r?\n/.test(s.after.slice(s.before.length)))
    || (s.after.endsWith(s.before) && /\n[ \t]*\r?\n$/.test(s.after.slice(0, -s.before.length))))

/**
 * 새 제안(next)이 앞의 제안(was)을 갈음하는가. 같은 문단에 다시 온 제안은 갈음한다. 다만 어느 한쪽이 새 문단만 넣는 제안이면 서로 다른 글이므로,
 * 같은 대화가 보냈거나 글까지 같을 때만 갈음한다 (12/27 사용자 결정: 다른 대화의 새 문단은 둘 다 남긴다). 대화를 모르면(앱 밖 에이전트) 남기는 쪽
 */
export const replaces = (next: Pick<Suggestion, 'before' | 'after' | 'twin'> & { chat?: string | undefined }, was: Pick<Suggestion, 'before' | 'after' | 'chat' | 'twin'>): boolean =>
  samePlace(next, was) && ((!addsOnly(next) && !addsOnly(was)) || (!!next.chat && next.chat === was.chat) || next.after === was.after)

/**
 * done을 승인해 글이 text에서 next가 됐다: 남은 제안이 가리키는 문단이 똑같은 문단들 가운데 몇째인지 다시 적는다.
 * 하나를 지우면 남은 것의 수와 차례가 바뀌고, 승인해 넣은 글이 다른 문단과 똑같아질 수도 있다
 */
function followTwins(all: readonly Suggestion[], done: Suggestion, text: string, next: string): Suggestion[] {
  const info = isInfo(done.before), at = info ? 0 : placeOf(text, done.before, done.section, done.twin), end = info ? 0 : at + done.before.length
  if (at < 0) return [...all]
  return all.map((s) => {
    if (s.key !== done.key || s.id === done.id || s.add || !s.before || isInfo(s.before)) return s
    const was = placeOf(text, s.before, s.section, s.twin)
    if (was < 0 || (was !== at && was < end && was + s.before.length > at)) return s
    const now = was < end ? was : was + next.length - text.length
    if (!placesOf(next, s.before, s.section).includes(now)) return s
    const { twin: _, ...rest } = s, twin = twinAt(next, s.before, s.section, now)
    return { ...rest, ...(twin && { twin }) }
  })
}

/** 제안을 받는다: 지금 글에서 before를 꼭 한 곳 찾아 after로 바꾼 글. 못 찾으면(그사이 고침) null */
export function takeInto(text: string, s: Pick<Suggestion, 'before' | 'after' | 'section' | 'twin'>): string | null {
  if (isInfo(s.before)) return takeInfo(text, s)
  if (!s.before) return s.after ? fillBlank(text, s.after) : null // 그사이 본문이 생겼으면 null
  const at = placeOf(text, s.before, s.section, s.twin)
  if (at < 0) return null
  if (s.after) return text.slice(0, at) + s.after + text.slice(at + s.before.length)
  // 지우는 제안: 뒤따르는 빈 줄도 함께
  const end = at + s.before.length
  const tail = text.slice(end).match(/^\n*/)![0]
  return text.slice(0, at) + text.slice(end + Math.min(tail.length, 2))
}

/** 제안 목록. scope = 프로젝트 id(그 프로젝트 노트) · library(개념노트) · key(노트 하나). 오래된 것이 위 */
export function listSuggestions(store: AgentEditStore, scope?: string): Suggestion[] {
  const all = store.read(true).suggestions ?? []
  const inScope = (s: Suggestion) => !scope || s.key === scope || (scope === 'library' ? s.target.kind === 'concept' : s.target.kind !== 'concept' && s.target.rid === scope)
  return inWrittenOrder(all.filter(inScope).sort((a, b) => a.at.localeCompare(b.at)))
}

/**
 * 제안 하나를 승인하거나 거절한다 (화면의 이름, 12/1 전에는 받기 · 버리기. take = 승인). 승인: 지금 파일에서 before를 찾아 after로 바꿔 쓴다(그사이 그 문단을 고쳐 못 찾으면 409, 제안은 남는다).
 * 거절: 제안만 지운다. 승인했으면 새 hash.
 * edited = 사용자가 고친 글로 승인한다 (12/27). seen = 고치기 시작할 때 본 제안의 글: 그사이 에이전트가 다시 제안했으면 쓰지 않는다
 */
export function decideSuggestion(io: TargetIo, store: AgentEditStore, id: string, take: boolean, edited?: { text: string; seen?: string | undefined }): { suggestion: Suggestion; hash?: string } {
  let s = (store.read().suggestions ?? []).find((x) => x.id === id)
  if (!s) throw new WorkbenchError(404, t('그 제안이 없습니다. 다시 열어 주세요', 'That suggestion is gone. Open it again'))
  let hash: string | undefined
  /** 승인한 뒤, 같은 자리에 기다리는 개념노트의 새 글이 붙을 자리를 옮긴다 (agentSuggestParts.ts) */
  let follow = (all: readonly Suggestion[]): readonly Suggestion[] => all
  if (take) {
    const st = readTarget(io, s.target), key = s.key
    s = relocate([s], key, st.text)[0]!
    if (edited?.seen !== undefined && edited.seen !== s.after) throw new WorkbenchError(409, t('고치는 사이 에이전트가 이 제안을 다시 썼습니다. 적던 글은 그대로 있으니 새 제안을 보고 정해 주세요', 'The agent rewrote this suggestion while you were editing. Your text is still here; look at the new suggestion and decide'))
    const put = edited ? { ...s, after: edited.text.trim() } : s, done = s
    const next = s.add ? putPart(st.text, put) : takeInto(st.text, put)
    if (next === null) throw new WorkbenchError(409, t('그사이 그 문단이 바뀌어 승인하지 못했습니다. 거절하고 다시 고쳐 달라고 해 주세요', 'Not approved: that paragraph changed in the meantime. Reject it and ask again'))
    hash = writeTarget(io, s.target, next, st.hash)
    if (st.checked) hash = keepChecked(io, s.target, hash)
    follow = (all) => followTwins(followTaken(relocate(all, key, st.text), done, put.after, next), done, st.text, next)
  }
  store.update((d) => { d.suggestions = follow(d.suggestions ?? []).filter((x) => x.id !== id) })
  return { suggestion: s, ...(hash && { hash }) }
}

/**
 * 의견을 받은 에이전트의 답에서 그 제안의 새 글을 뽑는다 (12/1 「의견 보내기 → 다시 제안」).
 * 답의 ```before 블록이 그 문단 그대로면 바로 뒤 ```after가 새 글이고, 문단의 일부만 적었으면(문단 안에 꼭 한 곳) 그 부분만 바꾼 문단이 새 글이다.
 * 같은 문단을 겨눈 고침이 없거나 새 글이 지금 문단과 같으면 null. say = 고침 블록을 뺀 답 글(이유로 쓴다)
 */
export function revisedAfter(s: Pick<Suggestion, 'before'>, answer: string): { after: string; say: string } | null {
  const { text, fixes } = splitNoteFixes(answer)
  const before = s.before.trim()
  for (const f of fixes) {
    const part = f.before.trim()
    if (!part) continue
    let after: string | null = null
    if (part === before) after = f.after.trim()
    else { const at = before.indexOf(part); if (at >= 0 && before.indexOf(part, at + 1) < 0) after = (before.slice(0, at) + f.after.trim() + before.slice(at + part.length)).trim() }
    if (after !== null && after !== before) return { after, say: text }
  }
  return null
}

/** 제안 하나의 글을 새 글로 바꾼다 (같은 id · 같은 문단). 그사이 승인 · 거절로 없어졌으면 null */
export function reviseSuggestion(store: AgentEditStore, id: string, next: { after: string; reason?: string; by?: string }, now = new Date().toISOString()): Suggestion | null {
  let out: Suggestion | null = null
  store.update((d) => {
    d.suggestions = (d.suggestions ?? []).map((x) => {
      if (x.id !== id) return x
      const { reason: _old, ...rest } = x
      const made: Suggestion = { ...rest, after: next.after, ...(next.reason && { reason: next.reason }), ...(next.by && { by: next.by }), at: now, ...talkOn(x, { ...next, at: now }) }
      out = made
      return made
    })
  })
  return out
}
