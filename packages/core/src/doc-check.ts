/**
 * 완료의 확인에서 글을 바꾸는 함수 (명세 133 PR 2c): 사용자의 「확인함」 · 「아님」 · 「다시 고르기」 · 「다시 열기」와, 앱이 연 확인 대화의 결과.
 * 글을 받아 글을 돌려준다. 조건은 번호와 글의 해시(sum)로 고른다: 그새 조건의 글이 바뀌었거나 같은 번호가 둘이면 null이다. 다른 줄은 바이트까지 그대로다.
 */
import { conditionLine, editLines, oneLineWords, sectionRanges } from './doc-edit.js'
import { readSpecDoc, type SpecCondition, type SpecDoc } from './spec-doc.mjs'

/** 화면에서 고른 조건 */
export interface ConditionPick { id: string; sum: string }
type Pick = ConditionPick
type Mark = '확인' | '확인함' | '아님'

/** 그 글에 있는 바로 그 조건. 번호가 겹치거나 글이 다르면 null */
export function conditionIn(text: string, { id, sum }: Pick): SpecCondition | null {
  const all = readSpecDoc(text, { file: '.agents/specs/0-x.md' }).conditions.list.filter((c) => c.id === id)
  return all.length === 1 && all[0]!.sum === sum ? all[0]! : null
}

/** 조건 줄과 그 아래 딸린 줄의 자리 [처음, 끝) */
function blockOf(seen: string[], raw: string[], id: string): [number, number] | null {
  const has = (l: string) => conditionLine(l)?.[2] === id, at = sectionRanges(seen, '완료 조건').find(([a, b]) => seen.slice(a, b).some(has))
  if (!at) return null
  const i = seen.findIndex((l, n) => n >= at[0] && has(l))
  let last = i
  for (let n = i + 1; n < at[1] && !/^\S/.test(seen[n]!); n++) if (raw[n]!.trim()) last = n
  return [i, last + 1]
}
const blockText = (text: string, id: string): string | null => {
  let out: string | null = null
  editLines(text, (seen, raw) => { const b = blockOf(seen, raw, id); if (b) out = raw.slice(b[0], b[1]).join('\n'); return true })
  return out
}
/**
 * before → after로 조건에 적은 것을, 그새 다른 곳이 바뀐 글(now)에 다시 적는다. 적은 조건이 now에서 글자까지 그대로일 때만이다: 바뀐 조건에 남의 확인이 옮겨 가지 않게.
 * 조건 말고 다른 곳도 바꾼 일이면 null
 */
export function replayMarks(before: string, after: string, now: string): string | null {
  const ids = readSpecDoc(after, { file: '.agents/specs/0-x.md' }).conditions.list.map((c) => c.id)
  if (new Set(ids).size !== ids.length) return null
  const moved = ids.flatMap((id) => { const a = blockText(before, id), b = blockText(after, id); return a !== null && b !== null && a !== b ? [{ id, a, b }] : [] })
  const put = (text: string): string | null => {
    let out: string | null = text
    for (const { id, a, b } of moved) out = out && blockText(out, id) === a ? editLines(out, (seen, raw) => { const at = blockOf(seen, raw, id)!; raw.splice(at[0], at[1] - at[0], ...b.split('\n')); return true }) : null
    return out
  }
  return moved.length && put(before) === after ? put(now) : null
}

/** 고친 글에서 앱이 적은 조건의 표시([x] · 확인 · 확인함 · 아님)만 앞의 글(before)로 되돌린 글. 사용자가 고친 나머지는 그대로다 */
export function withoutMarks(before: string, after: string): string {
  const marks = (block: string[]) => block.filter((l) => /^\s+(?:[-*][ \t]+)?(?:확인|확인함|아님):/.test(l)), box = (l: string) => /^[-*][ \t]+(\[[ xX]\][ \t]*)?/.exec(l)?.[1] ?? ''
  const ids = new Set(readSpecDoc(after, { file: '.agents/specs/0-x.md' }).conditions.list.map((c) => c.id))
  return editLines(after, (seen, raw) => {
    for (const id of ids) {
      const at = blockOf(seen, raw, id), was = blockText(before, id)?.split('\n') ?? []
      if (!at) continue
      const now = raw.slice(at[0], at[1]), old = marks(was), mine = marks(now)
      if (old.join('\n') === mine.join('\n')) continue
      const next = [now[0]!.replace(/^([-*][ \t]+)(?:\[[ xX]\][ \t]*)?/, (_, dash: string) => `${dash}${box(was[0] ?? '')}`), ...now.slice(1).filter((l) => !mine.includes(l)), ...old]
      raw.splice(at[0], at[1] - at[0], ...next); seen.splice(at[0], at[1] - at[0], ...next)
    }
    return true
  }) ?? after
}

/** 조건 하나의 [x]를 정하고(null이면 그대로), 표시 줄을 빼고, 줄을 더한다 */
function mark(text: string, pick: Pick, o: { x: boolean | null; drop: Mark[]; add?: string[] }): string | null {
  return conditionIn(text, pick) && editLines(text, (seen, raw) => {
    const at = blockOf(seen, raw, pick.id)
    if (!at) return false
    const i = at[0], gone = (l: string) => { const m = /^\s+(?:[-*][ \t]+)?([^:\s]+):/.exec(l)?.[1]; return o.drop.some((x) => x === m) }
    raw.splice(i, at[1] - i, ...raw.slice(i, at[1]).filter((_, n) => !gone(seen[i + n]!)), ...(o.add ?? []).map((l) => `  - ${l}`))
    if (o.x !== null) raw[i] = raw[i]!.replace(/^([-*][ \t]+)(?:\[[ xX]\][ \t]*)?/, `$1${o.x ? '[x] ' : /^[-*][ \t]+\[/.test(raw[i]!) ? '[ ] ' : ''}`)
    return true
  })
}

/** 「확인함」: `[x]`와 날짜. 이 줄만으로는 세지 않는다: 누른 기록은 앱이 PR에 적는다 (spec-doc.mjs pressedLine) */
export function confirmCondition(text: string, pick: Pick, day: string): string | null {
  return mark(text, pick, { x: true, drop: ['확인함', '아님'], add: [`확인함: ${day} · 앱에서 「확인함」 단추를 누름`] })
}
/** 글에 똑같은 줄이 이미 있을 때(에이전트가 적어 둔 것) 누른 「확인함」: 바뀐 글이 없으면 PR도 기록도 남지 않아 말을 조금 달리 적는다 */
export const confirmAgain = (text: string, pick: Pick, day: string): string | null => mark(text, pick, { x: true, drop: ['확인함', '아님'], add: [`확인함: ${day} · 앱에서 「확인함」 단추를 다시 누름`] })
/** 「확인 못 함」으로 남은 채 글에서 없어진 조건을 사용자가 없애도 된다고 눌렀다: 글의 끝에 적는다 */
export const goneCondition = (text: string, id: string, day: string): string => {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  return `${text.replace(/(?:\r?\n)*$/, '')}${eol}고침: ${day} · 완료 조건 ${id} · 사용자가 앱에서 없어진 것을 확인함${eol}`
}
/** 「확인 못 함」으로 사용자에게 온 조건이 「아님」을 받았다는 표시: 다시 고르면 떼고, 고친 뒤에는 이것이 남아 다시 확인받는다 (spec-doc.mjs isUnsure) */
const NOT = ' · 「아님」'
/** 「아님」: 무엇이 다른지. 앞선 다른 에이전트의 `확인:`도 지운다: 고친 뒤 다시 확인받게. `[x]`는 근거가 있는 조건이면 그대로 두고, 사용자 확인뿐인 조건이면 지운다 */
export function rejectCondition(text: string, pick: Pick, day: string, words: string): string | null {
  const c = conditionIn(text, pick)
  return c && mark(text, pick, { x: c.evidence ? null : false, drop: ['확인', '확인함', '아님'], add: [...(unsureOf(c) ? [`확인: ${c.review!.text}${NOT}`] : []), `아님: ${day} · ${oneLineWords(words)}`] })
}
/** 「다시 고르기」: 고르기 전으로 */
export function repickCondition(text: string, pick: Pick): string | null {
  const c = conditionIn(text, pick)
  if (!c || !(c.confirmed || c.claimed || c.rejected)) return null
  const back = c.review?.text.endsWith(NOT) ? [`확인: ${c.review.text.slice(0, -NOT.length)}`] : []
  return mark(text, pick, { x: c.evidence ? null : false, drop: [...(back.length ? ['확인' as const] : []), '확인함', '아님'], add: back })
}

/** 「다시 열기」: 모자란 조건의 확인을 모두 지우고 까닭을 적는다. 끝났다는 줄(`끝:`)과 옛 명세를 옮긴 줄(`옮김:`)도 뺀다 */
export function reopenSpec(text: string, picks: readonly Pick[], day: string): string | null {
  let out: string | null = text
  for (const p of picks) out = out && mark(out, p, { x: false, drop: ['확인', '확인함', '아님'], add: [`아님: ${day} · 완료한 뒤 앱에서 다시 엶`] })
  return out && picks.length ? editLines(out, (seen, raw) => {
    const gone = seen.flatMap((l, i) => (/^(?:끝|옮김):/.test(l) ? [i] : []))
    for (const i of gone.reverse()) raw.splice(i, 1)
    return true
  }) : null
}
/** 완료한 뒤에 있을 자리: `archive/`에서 꺼낸다 */
export const reopenedPath = (path: string) => path.replace(/^(\.agents\/specs\/)archive\//, '$1')

/** 확인 대화가 조건 하나에 낸 결과 */
export interface Reviewed extends Pick { ok: boolean; text: string }
/** 어긋난 조건 가운데 앞서 「확인함」이 적힌 것: 그 기록도 거둔다 */
export const withdrawn = (text: string, results: readonly Reviewed[]): string[] => results.filter((r) => { const c = !r.ok && conditionIn(text, r); return c && (c.confirmed || c.claimed) }).map((r) => r.id)
/** 결과와 함께 적는 것: 해 볼 방법의 초안(text, 없으면 빈 글)과, 확인 대화가 「확인 못 함」으로 답한 이유(unsure) */
export interface Tried extends Pick { text: string; unsure?: string }
/** 결과를 적는다: 맞으면 `확인:` 줄, 어긋나면 `[x]`와 앞선 「확인함」도 지운다. 해 볼 방법의 초안은 방법이 없는 조건에만 적는다 */
export function reviewSpec(text: string, results: readonly Reviewed[], tries: readonly Tried[], day: string): string | null {
  let out: string | null = text
  // 똑같은 「맞음」이 이미 적혀 있으면(에이전트가 적어 둔 것) 말을 조금 달리 적는다: 바뀐 글이 없으면 PR도 기록도 남지 않는다 (confirmAgain과 같다)
  const again = (r: Reviewed) => (out && conditionIn(out, r)?.review?.text === `${day} · 맞음 · 앱이 연 확인 대화` ? ' · 다시 적음' : '')
  for (const r of results) out = out && mark(out, r, { x: r.ok ? null : false, drop: r.ok ? ['확인'] : ['확인', '확인함'], add: [`확인: ${day} · ${r.ok ? '맞음' : `어긋남 · ${oneLineWords(r.text).replace(/·/g, ',')}`} · 앱이 연 확인 대화${r.ok ? again(r) : ''}`] })
  // 확인 못 함: [x]와 근거는 두고, 앞선 「확인함」은 지운다. 사용자가 이 답을 보고 다시 눌러야 채워진다
  for (const x of tries) if (out && x.unsure) out = mark(out, x, { x: null, drop: ['확인', '확인함'], add: [`확인: ${day} · 확인 못 함 · ${oneLineWords(x.unsure).replace(/·/g, ',')} · 앱이 연 확인 대화`] })
  for (const x of tries) if (out && x.text && !conditionIn(out, x)?.how) out = mark(out, x, { x: null, drop: [], add: [`해 보기 (초안): ${oneLineWords(x.text)}`] })
  return out
}

/** 다른 에이전트가 확인할 조건: 근거가 다 붙고, 일하는 PR이 없고, 다시 만드는 중이 아닐 때만. 아니면 빈 목록 */
export function toReview(s: SpecDoc | null | undefined): SpecCondition[] {
  if (!s || s.unread || s.kind !== 'spec' || s.archived || s.design || s.moved || !s.approved || s.changedSections.length || !s.conditions.countable || s.agents.length) return []
  const all = s.conditions.list
  return all.every((c) => c.built && !c.rejected) ? all.filter((c) => !c.reviewed) : []
}
/** 다른 에이전트가 「확인 못 함」으로 답해 사용자의 확인할 것이 된 조건의 이유. 아니면 null (판정은 spec-doc.mjs readConditions). 앱의 기록만 남고 그 줄이 글에 없으면 그렇다고 적는다 */
export const unsureOf = (c: SpecCondition): string | null => (c.user && c.reviewed && c.review && !c.review.ok && !c.review.claimed && /· 확인 못 함 · ([^·]+) ·/.exec(c.review.text)?.[1] || (c.held ? '이유가 글에서 지워짐' : null))
/** 사용자가 확인할 것 가운데 해 보는 방법이 없는 조건 */
export const withoutTry = (s: SpecDoc | null | undefined): SpecCondition[] => (s && !s.archived && !s.unread ? s.conditions.list.filter((c) => c.user && !c.confirmed && !c.how) : [])
/** 확인하는 글이 같은가: 조건 · 근거 · 앞의 확인과 그 일을 한 PR. 세지 않는 「맞음」은 없는 것과 같다: 그 줄을 적거나 고쳐 같은 확인을 또 열지 못하게 */
export const reviewKey = (s: SpecDoc): string => JSON.stringify([s.conditions.list.map((c) => [c.id, c.sum, c.checked, c.evidence, c.review?.claimed ? null : c.review?.text ?? null]), [...s.prs].sort((a, b) => a - b)])
