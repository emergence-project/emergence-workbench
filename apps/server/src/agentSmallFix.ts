// 노트의 작은 실수는 바로 고친다 (명세 136 5): 오타 · 띄어쓰기 · 깨진 링크처럼 에이전트가 small로 고른 고침은 내 문단이어도 파일에 쓰고,
// 커밋에 이유(Small-Fix)를 남겨 버전 기록에서 본다. 되돌리기도 거기서 한다. 앱은 한 문단 안의 고침인지, 바뀐 글자가 SMALL_CHARS까지인지와 확인 · 잠금만 본다.
// 커밋하지 못한 고침(git 밖 · 올리지 않은 고침이 섞인 파일)은 버전 기록에 남지 않으므로 수정 검토에 올린다 (reviewFixes).
import { changedChars } from '@rw/core'
import type { EditTarget } from '@rw/core/contract/agentEdits'
import { splitInfo } from '@rw/core/contract/conceptInfo'
import { applyEdits, syncPending, keepForReview, pendingAgentBlocks, readTarget, targetKey, writeTarget, type AgentEditStore, type TargetIo, type WriteRequest } from './agentEdits.js'
import { diffBlocks, sectionAt, splitBlocks } from './agentEditsDiff.js'
import { takeInto } from './agentSuggest.js'
import { splitFrontmatter } from './conceptNotes.js'
import { t } from './i18n.js'
import { ConflictError, WorkbenchError } from './workbench.js'
import { wantedInfo } from './agentEdits.js'

export type NoteEdit = WriteRequest['edits'][number]
/** 바로 고친 문단 하나. user = 사용자의 문단이었다 (수정 검토에 올려도 그 뒤의 큰 고침은 제안이 된다) */
export interface SmallFix { before: string; after: string; reason: string; user: boolean }

/** 한 번에 보낸 작은 고침이 한 문단에서 바꿀 수 있는 글자 수 (지운 글자 + 더한 글자, 문단마다 합쳐서). 넘으면 제안이 된다 (사용자 결정 12/26 · 12/27) */
export const SMALL_CHARS = 30

const oneLine = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)

const over = (x: { before: string; after: string }) => changedChars(x.before, x.after) > SMALL_CHARS

/** 이 고침이 한 문단 안에서만 바꾸면 그 문단의 앞뒤 글 (글자 수는 보지 않는다). 문단을 더하거나 지우거나 합치거나, 머리말을 고치면 null */
function within(text: string, e: NoteEdit): { text: string; before: string; after: string } | null {
  const next = applyEdits(text, [e])
  const base = splitBlocks(text), cur = splitBlocks(next)
  const hunks = diffBlocks(base, cur), h = hunks[0]
  if (!h || hunks.length !== 1 || base.length !== cur.length || h.b1 - h.b0 !== 1 || h.c1 - h.c0 !== 1 || !h.base || !h.current) return null
  return h.b0 === 0 && /^---\r?\n/.test(base[0]!) ? null : { text: next, before: h.base, after: h.current }
}

/**
 * 작은 고침만 먼저 가린다. rest = 보통 길로 갈 나머지. 한 문단을 넘은 작은 고침은 hold를 붙여 제안으로 보낸다.
 * 한 문단의 작은 고침을 합쳐 SMALL_CHARS를 넘으면 그 문단의 작은 고침을 모두 제안으로 보낸다: 나눠 보내 한도를 넘거나, 문장이 반만 바뀌지 않게 (12/27).
 * agent = 수정 검토를 기다리는 에이전트 문단: 거기의 작은 고침은 그 검토에 함께 보이도록 보통 길로 보낸다
 */
export function splitSmall(body: string, edits: NoteEdit[], agent: ReadonlySet<string>, mine: ReadonlySet<string> | null | undefined): { text: string; fixes: SmallFix[]; rest: NoteEdit[] } {
  if (!edits.some((e) => e.small)) return { text: body, fixes: [], rest: edits }
  applyEdits(body, edits) // 틀린 바꾸기는 하나라도 쓰기 전에 거절한다
  const held = new Set<NoteEdit>() // 문단의 합이 한도를 넘은 작은 고침
  for (;;) {
    let text = body
    const fixes: (SmallFix & { from: NoteEdit[] })[] = [], rest: NoteEdit[] = []
    for (const e of edits) {
      const one = e.small && !held.has(e) && found(text, e.old) ? within(text, e) : null
      if (!one || agent.has(one.before)) { rest.push(e.small && (!one || over(one)) ? { ...e, hold: true } : e); continue }
      text = one.text
      const same = fixes.find((x) => x.after === one.before), reason = oneLine(e.reason)
      if (same) { same.after = one.after; same.from.push(e); same.reason = [same.reason, reason].filter(Boolean).join(' · ') } else fixes.push({ before: one.before, after: one.after, reason, user: !mine || mine.has(one.before), from: [e] })
    }
    // 넘은 문단의 고침을 빼고 처음부터 다시 가린다: 뺀 고침 뒤의 글에 기댄 고침도 함께 빠지게. held가 늘 때만 다시 돌아 끝난다
    const big = fixes.filter(over).flatMap((x) => x.from)
    if (big.length) { for (const e of big) held.add(e); continue }
    // 나머지가 작은 고침 뒤의 글에서 자리를 찾지 못하면(서로 겹친 고침) 나누지 않고 모두 보통 길로 보낸다
    try { applyEdits(text, rest) } catch { return { text: body, fixes: [], rest: edits.map((e) => (e.small && (held.has(e) || spans(body, e)) ? { ...e, hold: true } : e)) } }
    return { text, fixes: fixes.map(({ from: _, ...x }) => x), rest }
  }
}

const found = (text: string, old: string) => { const at = text.indexOf(old); return at >= 0 && text.indexOf(old, at + 1) < 0 }
const spans = (text: string, e: NoteEdit) => { const one = found(text, e.old) ? within(text, e) : null; return !one || over(one) }

/** 작은 고침만 파일에 쓴다. 쓸 것이 없으면(확인한 노트 · 잠긴 노트 포함) null: 요청 그대로 보통 길로 간다 */
export function writeSmall(io: TargetIo, store: AgentEditStore, req: WriteRequest): { hash: string; fixes: SmallFix[]; rest: NoteEdit[] } | null {
  if (!Array.isArray(req.edits) || !req.edits.some((e) => e?.small)) return null
  const st = readTarget(io, req.target, true, true)
  if (st.confirmed || st.locked) return null
  if (st.hash !== req.baseHash) throw new ConflictError(t('다른 곳에서 파일이 바뀌어 쓰지 않았음. 다시 읽어 주세요', 'Not written: the file was changed elsewhere. Read it again'), st.hash)
  const { head, body } = splitInfo(st.text)
  wantedInfo(io, head, req.info) // 함께 보낸 정보가 틀렸으면 쓰기 전에 거절한다
  const key = targetKey(req.target)
  const { text, fixes, rest } = splitSmall(body, req.edits, pendingAgentBlocks(st.text, syncPending(store, key, st.text)), req.mine)
  if (!fixes.length) return { hash: st.hash, fixes, rest }
  const hash = writeTarget(io, req.target, head + text, st.hash)
  syncPending(store, key, head + text) // 기다리는 검토가 있으면 그 기준판에도 옮긴다: 버전 기록에서 볼 고침을 두 번 검토하지 않게
  return { hash, fixes, rest }
}

/** 커밋하지 못해 버전 기록에 남지 않은 작은 고침을 수정 검토에 올린다. 그사이 바뀐 문단은 뺀다 */
export function reviewFixes(io: TargetIo, store: AgentEditStore, target: EditTarget, fixes: SmallFix[], agent: string | undefined): void {
  const key = targetKey(target), st = readTarget(io, target)
  const p = syncPending(store, key, st.text)
  let base = p?.base ?? st.text
  const kept = fixes.filter((x) => { const back = st.text.includes(x.after) ? takeInto(base, { before: x.after, after: x.before }) : null; if (back === null) return false; base = back; return true })
  if (!kept.length) return
  const now = new Date().toISOString()
  if (p) store.update((d) => { const x = d.pending.find((y) => y.key === key); if (x) x.base = base })
  keepForReview(store, { key, target, title: st.title, before: base, after: st.text, now, agent, small: kept.filter((x) => x.user).map((x) => x.after),
    reasons: kept.filter((x) => x.reason).map((x) => ({ text: x.after, reason: x.reason, ...(agent && { by: agent }), at: now })) })
}

/**
 * 버전 기록의 작은 고침 하나를 되돌린다: 그 커밋이 바꾼 문단을 지금 글에서 찾아 앞의 글로 바꾼다. 하나라도 그사이 바뀌었으면 409, 잠긴 노트는 423.
 * before · after = 그 커밋 전후의 파일 글
 */
export function revertSmall(io: TargetIo, target: EditTarget, before: string, after: string): string {
  const st = readTarget(io, target)
  const [a, b] = [before, after].map((x) => splitBlocks(splitFrontmatter(x).body)) as [string[], string[]]
  let text: string | null = st.text
  // 문단 전체가 고친 글 그대로일 때만 되돌린다: 「끝.」은 「끝..」에도 들어 있어, 글자만 찾으면 다른 글을 바꾼다
  const whole = new Set(splitBlocks(splitFrontmatter(st.text).body).map((x) => x.trim()))
  for (const h of diffBlocks(a, b)) text = text !== null && h.base && whole.has(h.current) ?takeInto(text, { before: h.current, after: h.base, section: sectionAt(b.slice(0, h.c0).join('')) }) : null
  if (text === null || text === st.text) throw new WorkbenchError(409, t('그 뒤에 이 문단이 바뀌어 되돌리지 못했습니다. 본문에서 고쳐 주세요', 'Not reverted: this paragraph changed after the fix. Edit it in the note'))
  return writeTarget(io, target, text, st.hash)
}
