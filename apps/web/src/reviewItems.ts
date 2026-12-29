import type { EditBundle, EditHunk, EditReview, EditReviewRow, EditSuggestion, EditTarget } from './api'
import { ownName, partName } from '@rw/core'
import { isInfo } from '@rw/core/contract/conceptInfo'
import { hunkKeys } from './hunkEdit'

/**
 * 수정 검토의 한 목록 (12/27 피드백 「본문에서 이전 것과 바뀐 것을 보여 주고 사이드바와 연결」): 아직 노트에 넣지 않은 제안(s)과
 * 이미 노트에 들어간 에이전트 고침(edit)을 모두 「제안 n」으로 센다. 사용자가 하는 판단이 같고, 다른 것은 정하기 전에 파일에 들어가 있는지뿐이다.
 * 오른쪽 사이드바(ReviewPane.tsx)와 본문의 표시(NoteSuggestions.tsx)가 이 목록을 함께 쓴다
 */
export interface ReviewItem {
  id: string
  title: string
  target: EditTarget
  before: string
  after: string
  section?: string
  /** 에이전트가 적은 이유 · 쓴 에이전트 · 시각 */
  reason?: string
  by?: string
  at?: string
  /** 아직 노트에 넣지 않은 제안 */
  s?: EditSuggestion
  /** 이미 노트에 들어간 고침 */
  edit?: { rv: EditReview; h: EditHunk }
}

/** 한 묶음: 대화의 한 차례가 낸 제안들 */
export interface ReviewGroup {
  id: string
  items: ReviewItem[]
  /** 만든 대화 (앱 밖 에이전트 · 옛 고침이면 없음) */
  chat?: string
  bundles: { rv: EditReview; b: EditBundle }[]
}

/** 글로 만드는 짧은 이름. 변경사항의 서버 id는 자리 번호라 하나를 정하면 바뀌므로 글로 잇는다 (hunkEdit.ts) */
function short(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return h.toString(36)
}

export function itemsOf(suggestions: readonly EditSuggestion[], reviews: readonly EditReview[]): ReviewItem[] {
  return [
    ...suggestions.map((s): ReviewItem => ({ id: s.id, title: s.title, target: s.target, before: s.before, after: s.after, ...(s.section && { section: s.section }), ...(s.reason && { reason: s.reason }), ...(s.by && { by: s.by }), at: s.at, s })),
    ...reviews.flatMap((rv) => {
      const keys = hunkKeys(rv.hunks)
      return rv.hunks.map((h, i): ReviewItem => ({
        id: `e-${short(rv.key)}-${short(keys[i]!)}`, title: rv.title, target: rv.target, before: h.base, after: h.current, ...(h.section && { section: h.section }),
        ...(h.reason && { reason: h.reason.reason, at: h.reason.at, ...(h.reason.by && { by: h.reason.by }) }), edit: { rv, h },
      }))
    }),
  ]
}

/** 본문이 알린 차례로. 본문에 없는 것(고치는 중 · LaTeX)은 온 차례로 뒤에 */
export function inOrder(items: readonly ReviewItem[], order: readonly string[]): ReviewItem[] {
  const at = new Map(order.map((id, i) => [id, i]))
  return items.map((x, i) => ({ x, i, n: at.get(x.id) ?? order.length })).sort((a, b) => a.n - b.n || a.i - b.i).map((v) => v.x)
}

/** 묶는다: 이미 들어간 것은 그 차례(bundle)로, 아직 넣지 않은 제안은 같은 대화의 그때 차례로(없으면 같은 대화끼리). 묶음은 첫 제안의 자리 차례 */
export function groupsOf(items: readonly ReviewItem[]): ReviewGroup[] {
  const turns = new Map<string, { rv: EditReview; b: EditBundle }>()
  for (const x of items) if (x.edit) for (const b of x.edit.rv.bundles) turns.set(`${x.edit.rv.key}|${b.id}`, { rv: x.edit.rv, b })
  const out = new Map<string, ReviewGroup>()
  for (const x of items) {
    let id = x.id, turn: { rv: EditReview; b: EditBundle } | undefined
    if (x.edit) {
      const { rv, h } = x.edit, b = rv.bundles.find((v) => v.hunks.includes(h.id))
      if (b) { id = `${rv.key}|${b.id}`; turn = { rv, b } }
    } else if (x.s?.chat) {
      const { chat, at } = x.s
      // 개념노트의 기다리는 제안은 이미 들어간 고침(빈 틀 등)과 묶지 않는다: 하나씩 읽고 승인하는 묶음이다 (12/28)
      const same = x.target.kind === 'concept' ? undefined : [...turns].filter(([, v]) => v.b.kind === 'chat' && v.b.chat === chat && Date.parse(v.b.at) <= Date.parse(at)).sort((a, b) => Date.parse(a[1].b.at) - Date.parse(b[1].b.at)).at(-1)
      id = same?.[0] ?? `chat|${chat}`
    }
    const g = out.get(id) ?? { id, items: [], bundles: [] }
    g.items.push(x)
    if (turn && !g.bundles.length) g.bundles.push(turn)
    const chat = turn?.b.chat ?? x.s?.chat
    if (chat) g.chat = chat
    out.set(id, g)
  }
  return [...out.values()]
}

/** 대화마다 모은 묶음: 왼쪽 「수정 검토」의 노트 ⋯에 대화마다 하나다 (명세 156 PR 4). 대화를 모르는 고침은 종류(이전 수정 · 대화 밖)마다 하나다 */
export function byChat(groups: readonly ReviewGroup[]): ReviewGroup[] {
  const out = new Map<string, ReviewGroup>()
  for (const g of groups) {
    const id = g.chat ? `chat|${g.chat}` : `none|${g.bundles[0]?.b.kind ?? 'outside'}`, old = out.get(id)
    out.set(id, old ? { ...old, items: [...old.items, ...g.items], bundles: [...old.bundles, ...g.bundles] } : { ...g, id })
  }
  return [...out.values()]
}

/** 화면에서 본 제안을 가리키는 글. 에이전트가 같은 제안을 다시 쓰면 달라진다: 「모두 승인」은 보인 글만 승인한다 */
export const seenKey = (x: Pick<ReviewItem, 'id' | 'after'>) => `${x.id}|${short(x.after)}`

/**
 * 개념노트에서 접어 둘 제안 (12/28 사용자가 고른 시안): 기다리는 제안이 둘 이상이면 보고 있는 하나만 펼친다. 아직 고르지 않았으면 첫째를 펼친다.
 * 패널은 접힌 것을 제목 한 줄로, 본문은 태그로만 보인다. list = 보이는 차례
 */
export function foldedOf(list: readonly ReviewItem[], focus: string | null): ReadonlySet<string> {
  const waiting = list.filter((x) => x.s && x.target.kind === 'concept')
  if (waiting.length < 2) return new Set()
  const open = list.some((x) => x.id === focus) ? focus : waiting[0]!.id
  return new Set(waiting.map((x) => x.id).filter((id) => id !== open))
}

/** 개념노트에 새로 넣는 글만 (붙을 자리의 문단은 뺀다). 새 글의 제안이 아니면 undefined */
export function newText(s: Pick<EditSuggestion, 'before' | 'after' | 'add'> | undefined): string | undefined {
  if (!s?.add) return undefined
  const { before, after, add } = s
  return (add.side === 'after' && after.startsWith(before) ? after.slice(before.length) : add.side === 'before' && after.endsWith(before) ? after.slice(0, after.length - before.length) : after).trim()
}

/** 접힌 제안의 이름: 넣는 글의 굵은 이름이나 제목. 정보의 고침은 「정보」 */
export const foldName = (x: Pick<ReviewItem, 'before' | 'after' | 'section' | 'title' | 's'>): string =>
  (isInfo(x.before) ? '' : partName(newText(x.s) ?? (x.after || x.before))) || x.section || x.title

/** 펼친 제안의 번호 옆 이름. 이름이 없는 글은 첫머리가 바로 아래에 있으므로 되풀이하지 않는다 */
export const openName = (x: Pick<ReviewItem, 'before' | 'after' | 's'>): string | undefined =>
  (isInfo(x.before) ? '' : ownName(newText(x.s) ?? (x.after || x.before))) || undefined

/** 정한 뒤 고를 제안: 목록에서 바로 뒤, 끝이었으면 바로 앞. 없으면 null */
export function nextOf(flat: readonly { id: string }[], gone: readonly string[]): string | null {
  const last = flat.reduce((n, x, i) => (gone.includes(x.id) ? i : n), -1), left = (x: { id: string }) => !gone.includes(x.id)
  return (flat.slice(last + 1).find(left) ?? flat.slice(0, Math.max(last, 0)).filter(left).at(-1))?.id ?? null
}

/** 정할 것의 수: 제안마다 하나 (12/27, 그 전에는 고침은 묶음마다 하나) */
export const countOf = (suggestions: readonly unknown[], rows: readonly { changes: number }[]): number => suggestions.length + rows.reduce((n, r) => n + r.changes, 0)

/** 왼쪽 「수정 검토」 화면의 노트 하나 (12/28): rows = 이미 들어간 고침의 목록 줄, held = 아직 넣지 않은 제안, count = 정할 제안의 수 */
export interface NoteToReview { key: string; title: string; target: EditTarget; rows: EditReviewRow[]; held: EditSuggestion[]; count: number }

/** 들어간 고침과 기다리는 제안을 노트마다 모은다 (서버가 준 차례, 제안만 있는 노트는 뒤에) */
export function notesOf(list: { reviews: readonly EditReviewRow[]; suggestions: readonly EditSuggestion[] }): NoteToReview[] {
  const out = new Map<string, NoteToReview>()
  const at = ({ key, title, target }: Pick<NoteToReview, 'key' | 'title' | 'target'>) => {
    const n = out.get(key) ?? { key, title, target, rows: [], held: [], count: 0 }
    out.set(key, n)
    return n
  }
  for (const r of list.reviews) at(r).rows.push(r)
  for (const s of list.suggestions) at(s).held.push(s)
  for (const n of out.values()) n.count = countOf(n.held, n.rows)
  return [...out.values()]
}

/** 아직 넣지 않은 제안에 고쳐 쓰던 글을 쥘 때의 이름과 꼴 (hunkEdit.ts는 검토 하나와 그 변경사항으로 쥔다) */
export const heldKey = (s: Pick<EditSuggestion, 'id'>) => `held:${s.id}`
export const heldReview = (s: EditSuggestion) => {
  const h: EditHunk = { id: s.id, b0: 0, b1: 0, c0: 0, c1: 0, base: s.before, current: s.after, ...(s.section && { section: s.section }) }
  return { h, rv: { key: heldKey(s), title: s.title, target: s.target, hunks: [h] } }
}
/** 이 제안에 적는 글을 쥐는 곳 */
export const hunkAt = (x: ReviewItem) => x.edit ?? heldReview(x.s!)
/** 적던 글이 이어질 수 있는 검토의 key: 이 밖의 글은 「적던 글이 남아 있습니다」로 보인다 */
export const openKeys = (reviews: readonly { key: string }[], suggestions: readonly EditSuggestion[]): string[] => [...reviews.map((r) => r.key), ...suggestions.map(heldKey)]
