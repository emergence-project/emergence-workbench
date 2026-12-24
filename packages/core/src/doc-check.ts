/**
 * 완료의 확인에서 글을 바꾸는 함수 (명세 133 PR 2c): 사용자의 「확인함」 · 「아님」 · 「다시 고르기」 · 「다시 열기」와, 앱이 연 확인 대화의 결과.
 * 글을 받아 글을 돌려준다. 조건은 번호와 글의 해시(sum)로 고른다: 그새 조건의 글이 바뀌었거나 같은 번호가 둘이면 null이다. 다른 줄은 바이트까지 그대로다.
 */
import { conditionLine, editLines, oneLineWords, sectionRange } from './doc-edit.js'
import { readSpecDoc, type SpecCondition, type SpecDoc } from './spec-doc.mjs'

/** 화면에서 고른 조건 */
export interface Pick { id: string; sum: string }
type Mark = '확인' | '확인함' | '아님'

/** 그 글에 있는 바로 그 조건. 번호가 겹치거나 글이 다르면 null */
export function conditionIn(text: string, { id, sum }: Pick): SpecCondition | null {
  const all = readSpecDoc(text, { file: '.agents/specs/0-x.md' }).conditions.list.filter((c) => c.id === id)
  return all.length === 1 && all[0]!.sum === sum ? all[0]! : null
}

/** 조건 하나의 [x]를 정하고(null이면 그대로), 표시 줄을 빼고, 줄을 더한다 */
function mark(text: string, pick: Pick, o: { x: boolean | null; drop: Mark[]; add?: string[] }): string | null {
  return conditionIn(text, pick) && editLines(text, (seen, raw) => {
    const at = sectionRange(seen, '완료 조건')
    const i = at ? seen.findIndex((l, n) => n >= at[0] && n < at[1] && conditionLine(l)?.[2] === pick.id) : -1
    if (!at || i < 0) return false
    let end = i + 1, last = i
    const gone: number[] = []
    for (; end < at[1]; end++) {
      if (/^\S/.test(seen[end]!)) break
      if (!raw[end]!.trim()) continue
      const m = /^\s+(?:[-*][ \t]+)?([^:\s]+):/.exec(seen[end]!)?.[1]
      if (o.drop.some((x) => x === m)) gone.push(end)
      last = end
    }
    raw.splice(last + 1, 0, ...(o.add ?? []).map((l) => `  - ${l}`))
    for (const n of gone.reverse()) raw.splice(n, 1)
    if (o.x !== null) raw[i] = raw[i]!.replace(/^([-*][ \t]+)(?:\[[ xX]\][ \t]*)?/, `$1${o.x ? '[x] ' : /^[-*][ \t]+\[/.test(raw[i]!) ? '[ ] ' : ''}`)
    return true
  })
}

/** 「확인함」: `[x]`와 날짜. 이 줄만으로는 세지 않는다: 누른 기록은 앱이 PR에 적는다 (spec-doc.mjs pressedLine) */
export const confirmCondition = (text: string, pick: Pick, day: string): string | null => mark(text, pick, { x: true, drop: ['확인함', '아님'], add: [`확인함: ${day} · 앱에서 「확인함」 단추를 누름`] })
/** 「아님」: 무엇이 다른지. `[x]`는 근거가 있는 조건이면 그대로 두고, 사용자 확인뿐인 조건이면 지운다 */
export function rejectCondition(text: string, pick: Pick, day: string, words: string): string | null {
  const c = conditionIn(text, pick)
  return c && mark(text, pick, { x: c.evidence ? null : false, drop: ['확인함', '아님'], add: [`아님: ${day} · ${oneLineWords(words)}`] })
}
/** 「다시 고르기」: 고르기 전으로 */
export function repickCondition(text: string, pick: Pick): string | null {
  const c = conditionIn(text, pick)
  return c && (c.confirmed || c.claimed || c.rejected) ? mark(text, pick, { x: c.evidence ? null : false, drop: ['확인함', '아님'] }) : null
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
/** 결과를 적는다: 맞으면 `확인:` 줄, 어긋나면 `[x]`도 지운다. 해 볼 방법의 초안은 방법이 없는 조건에만 적는다 */
export function reviewSpec(text: string, results: readonly Reviewed[], tries: readonly (Pick & { text: string })[], day: string): string | null {
  let out: string | null = text
  for (const r of results) out = out && mark(out, r, { x: r.ok ? null : false, drop: ['확인'], add: [`확인: ${day} · ${r.ok ? '맞음' : `어긋남 · ${oneLineWords(r.text).replace(/·/g, ',')}`} · 앱이 연 확인 대화`] })
  for (const x of tries) if (out && !conditionIn(out, x)?.how) out = mark(out, x, { x: null, drop: [], add: [`해 보기 (초안): ${oneLineWords(x.text)}`] })
  return out
}

/** 다른 에이전트가 확인할 조건: 근거가 다 붙고, 일하는 PR이 없고, 다시 만드는 중이 아닐 때만. 아니면 빈 목록 */
export function toReview(s: SpecDoc | null | undefined): SpecCondition[] {
  if (!s || s.kind !== 'spec' || s.archived || s.design || s.moved || !s.approved || s.changedSections.length || !s.conditions.countable || s.agents.length) return []
  const all = s.conditions.list
  return all.every((c) => c.built && !c.rejected) ? all.filter((c) => !c.reviewed) : []
}
/** 사용자가 확인할 것 가운데 해 보는 방법이 없는 조건 */
export const withoutTry = (s: SpecDoc | null | undefined): SpecCondition[] => (s && !s.archived ? s.conditions.list.filter((c) => c.user && !c.confirmed && !c.how) : [])
/** 확인하는 글이 같은가: 조건 · 근거 · 앞의 확인과 그 일을 한 PR */
export const reviewKey = (s: SpecDoc): string => JSON.stringify([s.conditions.list.map((c) => [c.id, c.sum, c.checked, c.evidence, c.review?.text ?? null]), [...s.prs].sort((a, b) => a - b)])
