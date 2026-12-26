/**
 * 깊은 검토의 모델 (12/26 사용자 결정 「만든 모델과 다른 모델로 고릅니다」): 전에는 늘 Opus라, Opus가 만든 PR을 Opus가 보았다.
 * - 대화를 돌린 모델의 갈래(Opus · Fable · Sonnet)를 보고 다른 갈래를 고른다. 그 모델이 없거나 한도가 찼으면 다음 갈래로 간다.
 * - 다른 갈래를 하나도 쓸 수 없으면 전처럼 Opus가 보고 by = same이다. 만든 모델이나 답한 모델을 모르면 unknown이다: 다른 모델이 보았다고 하지 않는다.
 * - 계정은 바꾸지 않는다: 묻는 길(ask)은 받은 그대로 쓴다.
 */
import type { ChatEffort, ModelChoice } from '@rw/core/contract/agentChats'
import { limitOf } from './agentBoard.js'
import type { OneShot, RunEvent } from './agentRun.js'

const FAMILIES = ['opus', 'fable', 'sonnet', 'haiku'] as const
export type Family = (typeof FAMILIES)[number]
/** 검토를 맡길 갈래, 앞이 먼저 (빠른 모델 Haiku에는 맡기지 않는다) */
const REVIEWERS: readonly Family[] = ['opus', 'fable', 'sonnet']
/** 다른 갈래를 쓸 수 없을 때의 모델 */
export const REVIEW_MODEL = 'opus'

/** 모델 이름의 갈래. 이름에 없으면 undefined */
export const familyOf = (model: string): Family | undefined => FAMILIES.find((f) => new RegExp(`(?:^|[^a-z])${f}(?:[^a-z]|$)`, 'i').test(model))

/** 앱이 대화에 적어 두는, 그 대화를 돌린 모델들 (agentChatsStored.ts Stored). 이 기록을 들이기 전의 차례가 있으면 UNKNOWN이 함께 있다 */
export interface MadeBy { madeBy?: string[] }
const UNKNOWN = '?'
const add = (c: MadeBy, name: string) => { if (!c.madeBy?.includes(name)) c.madeBy = [...(c.madeBy ?? []), name] }
export function noteMaker(c: MadeBy & { agent: string; model: string; items: readonly { kind: string }[] }): void {
  const seen = c.madeBy ?? (c.items.some((i) => i.kind !== 'user') ? [UNKNOWN] : [])
  const now = c.agent === 'claude-code' ? c.model : `${c.agent}:${c.model}`
  c.madeBy = seen.includes(now) ? seen : [...seen, now]
}
/** 하위 에이전트의 모델: 띄울 때 정한 모델, 없으면 그 답이 알린 모델. 답이 오기 전에는 「?호출」이라 모름이다 */
export function noteSub(c: MadeBy, e: RunEvent): void {
  if (e.type !== 'tool' && e.type !== 'text') return
  if (e.by?.model) { c.madeBy = c.madeBy?.filter((x) => x !== `${UNKNOWN}${e.by!.call}`); add(c, e.by.model) }
  if (e.type === 'tool' && (e.tool === 'Agent' || e.tool === 'Task')) add(c, typeof e.input.model === 'string' ? e.input.model : `${UNKNOWN}${e.id ?? ''}`)
}
/** 일을 이은 대화에 앞 대화를 돌린 모델을 더한다. 앞 대화에 기록이 없으면 모름이다 */
export function passMakers(from: MadeBy, to: MadeBy & { items: readonly { kind: string }[] }): void {
  to.madeBy = [...new Set([...(from.madeBy ?? [UNKNOWN]), ...(to.madeBy ?? (to.items.some((i) => i.kind !== 'user') ? [UNKNOWN] : []))])]
}
/** 만든 갈래들. sure = 모두 안다. Codex · Gemini는 Claude와 다른 모델이라 갈래 없이 안다 */
export function makersOf(c: MadeBy & { agent: string; model: string }): { families: Set<Family>; sure: boolean } {
  const names = c.madeBy?.length ? c.madeBy : [UNKNOWN, c.agent === 'claude-code' ? c.model : `${c.agent}:${c.model}`]
  const families = new Set(names.filter((n) => !n.startsWith(UNKNOWN)).flatMap((n) => familyOf(n) ?? []))
  return { families, sure: names.every((n) => (!n.startsWith(UNKNOWN) && familyOf(n) !== undefined) || /^(?:codex|gemini):/.test(n)) }
}

/** 그 모델을 쓸 수 없다는 오류인가: 한도이거나 없는 모델. 그 밖의 오류는 모델을 바꿔도 같다 */
const cannotUse = (e: unknown): boolean => {
  const s = e instanceof Error ? e.message : String(e)
  return !!limitOf(s) || /\bmodel\b[^\n]*(?:not (?:found|available|supported)|may not exist|may not have access|does not exist)|\bnot_found_error\b[^\n]*\bmodel\b/i.test(s)
}

/** used = 답한 모델 (실행 프로그램이 알린 이름, 없으면 부른 이름), by = 만든 모델과 다른 모델이 보았나 */
export interface Reviewer { used: string; by: 'other' | 'same' | 'unknown' }
export type ReviewAsk = (prompt: string) => Promise<string>

/**
 * 고른 모델로 work를 끝까지 한다. 도중에 그 모델을 쓸 수 없게 되면 다음 모델로 처음부터 다시 한다: 한 검토를 두 모델이 나눠 보지 않게.
 * models = 이 컴퓨터에서 고를 수 있는 모델 (모르면 빈 목록: 불러 보고 안다)
 */
export async function withReviewer<T>(ask: (o: OneShot) => Promise<string>, o: { cwd: string; effort: ChatEffort; made: ReturnType<typeof makersOf>; models: readonly ModelChoice[] }, work: (one: ReviewAsk) => Promise<T>): Promise<T & Reviewer> {
  const has = (f: Family) => !o.models.length || o.models.some((m) => familyOf(m.value) === f || familyOf(m.resolved ?? '') === f)
  const others = REVIEWERS.filter((f) => !o.made.families.has(f) && has(f))
  const order: string[] = others.includes(REVIEW_MODEL) ? others : [...others, REVIEW_MODEL]
  for (const [i, model] of order.entries()) {
    const said = new Set<string>()
    let answers = 0, named = 0
    try {
      const got = await work(async (prompt) => {
        let told = false
        const answer = await ask({ prompt, cwd: o.cwd, model, effort: o.effort, onModel: (m) => { told = true; said.add(m.model) } })
        answers++; if (told) named++
        return answer
      })
      // 부른 이름이 아니라 실제로 답한 이름으로 가린다: 실행 프로그램이 다른 모델로 바꿔 답할 수 있다
      const seen = [...(said.size ? said : [model])].map(familyOf), sure = o.made.sure && answers > 0 && named === answers && seen.every((f) => f !== undefined)
      return { ...got, used: [...said].join(' · ') || model, by: seen.some((f) => f !== undefined && o.made.families.has(f)) ? 'same' : sure ? 'other' : 'unknown' }
    } catch (e) {
      if (i === order.length - 1 || !cannotUse(e)) throw e
    }
  }
  throw new Error('no reviewer model')
}
