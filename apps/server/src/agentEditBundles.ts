// 수정 검토의 묶음 (12/23 사용자 결정): 노트 하나의 바뀐 곳을 대화의 한 차례마다 묶어 한 번에 승인하거나 되돌린다.
// 에이전트가 쓸 때마다 바꾼 문단의 지문(전 → 후)을 그 차례에 적어 두고, 바뀐 곳마다 마지막으로 고친 차례를 찾는다.
import crypto from 'node:crypto'
import type { EditBundle } from '@rw/core/contract/agentEdits'
import { diffBlocks, splitBlocks, type Hunk } from './agentEditsDiff.js'

/** 쓰기가 온 차례: 앱 안 대화와 그 차례를 연 사용자 글의 시각. 앱 밖 에이전트 등은 둘 다 없다 */
export interface EditSource { chat?: string | undefined; turn?: string | undefined }

/** 한 차례가 바꾼 것. moves = 문단마다 [전 지문, 후 지문] (''이면 새 문단 · 지운 문단), 쓴 순서 */
export interface EditTurn { chat?: string; turn?: string; at: string; notes: string[]; moves: [string, string][] }

/** 이 노트에 적어 두는 차례의 수 (넘으면 오래된 것부터 버리고, 그 문단은 「이전 수정」이 된다) */
const MAX_TURNS = 200
const OUTSIDE = 'outside', BEFORE = 'before'

const mark = (text: string) => { const s = text.trim(); return s ? crypto.createHash('sha1').update(s).digest('hex').slice(0, 16) : '' }
const idOf = (x: EditSource) => (x.chat ? `${x.chat}|${x.turn ?? ''}` : OUTSIDE)

/** 이번 쓰기(before → after)를 그 차례에 더한 목록 */
export function addTurn(turns: EditTurn[] | undefined, w: EditSource & { before: string; after: string; at: string; note?: string | undefined }): EditTurn[] {
  const moves = diffBlocks(splitBlocks(w.before), splitBlocks(w.after)).map((h): [string, string] => [mark(h.base), mark(h.current)])
  const had = (turns ?? []).find((x) => idOf(x) === idOf(w))
  const next: EditTurn = {
    ...(w.chat && { chat: w.chat, ...(w.turn && { turn: w.turn }) }), at: w.at,
    notes: [...(had?.notes ?? []), ...(w.note ? [w.note] : [])].slice(-20), moves: [...(had?.moves ?? []), ...moves],
  }
  // 마지막에 쓴 차례가 늘 뒤: 같은 문단을 여럿이 고쳤으면 뒤의 것이 맡는다
  return [...(turns ?? []).filter((x) => x !== had), next].slice(-MAX_TURNS)
}

/**
 * 에이전트가 쓴 글(after)을 사용자가 다시 고쳤으면(current) 그 문단을 쓴 차례에 이어 적는다. 그래야 견줄 기준판 글이 없는 새 문단도 제 차례에 남는다.
 * 둘로 나눠 생긴 문단은 바로 앞(없으면 뒤) 문단의 차례를 따른다. 에이전트가 쓰지 않은 문단은 적지 않는다
 */
export function followUser(turns: EditTurn[], after: string, current: string): EditTurn[] {
  const old = splitBlocks(after)
  const add = new Map<EditTurn, [string, string][]>()
  const writer = (text: string | undefined) => { const at = mark(text ?? ''); return at ? [...turns].reverse().find((x) => x.moves.some(([, to]) => to === at)) : undefined }
  for (const u of diffBlocks(old, splitBlocks(current))) {
    const x = u.base ? writer(u.base) : writer(old[u.b0 - 1]) ?? writer(old[u.b0])
    if (x && u.current) add.set(x, [...(add.get(x) ?? []), [mark(u.base), mark(u.current)]])
  }
  return add.size ? turns.map((x) => (add.has(x) ? { ...x, moves: [...x.moves, ...add.get(x)!] } : x)) : turns
}

/** 이 바뀐 곳을 마지막으로 고친 차례.지금 글을 쓴 차례를 먼저 찾고, 없으면(지웠거나 사용자가 다시 고침) 기준판 글에서 바뀐 길을 따라간다 */
function turnOf(h: Hunk, turns: EditTurn[]): EditTurn | undefined {
  const now = mark(h.current)
  if (now) for (let k = turns.length - 1; k >= 0; k--) if (turns[k]!.moves.some(([, to]) => to === now)) return turns[k]
  let at = mark(h.base)
  let last: EditTurn | undefined
  if (at) for (const x of turns) for (const [from, to] of x.moves) if (at && from === at) { at = to; last = x }
  return last
}

/**
 * 바뀐 곳을 묶음으로 나눈다. 묶음은 고친 차례대로, 묶음 안은 문서 순서.
 * 차례를 찾지 못한 곳: 차례를 적기 전의 고침이 있는 노트면 「이전 수정」, 처음부터 적은 노트면 마지막 차례
 */
export function bundlesOf(p: { since: string; updated: string; notes: string[]; turns?: EditTurn[]; tracked?: boolean }, hunks: Hunk[]): EditBundle[] {
  const turns = p.turns ?? []
  const spare = p.tracked ? turns.at(-1) : undefined
  const of = new Map<EditTurn | undefined, string[]>()
  for (const h of hunks) {
    const x = turnOf(h, turns) ?? spare
    of.set(x, [...(of.get(x) ?? []), h.id])
  }
  const out: EditBundle[] = []
  const old = of.get(undefined)
  if (old) {
    const later = new Set(turns.flatMap((x) => x.notes))
    out.push({ id: BEFORE, kind: 'before', at: p.since, notes: p.notes.filter((n) => !later.has(n)), hunks: old })
  }
  for (const x of turns) {
    const ids = of.get(x)
    if (ids) out.push({ id: idOf(x), kind: x.chat ? 'chat' : 'outside', ...(x.chat && { chat: x.chat }), at: x.turn ?? x.at, notes: x.notes, hunks: ids })
  }
  return out
}
