/**
 * 명세의 토의를 공개 명세에서 떼어 둔 물음 (2026-12-31 사용자 결정). 공개 명세에는 `- Q1. 답 기다림`이나 `- Q1. 정한 결과 (날짜)` 한 줄만 있고,
 * 물음 · 배경 · 선택 · 답의 원문은 개인 저장소에 있다 (서버 specTalks.ts). 글을 받아 글을 돌려준다: 파일을 쓰지 않는다.
 * 답했는지는 언제나 공개 글이 정한다: 개인 저장소는 원문만 채우므로, 승인과 합치기의 판정은 이 파일과 상관없다.
 */
import { editLines, oneLineWords, privateIn, sectionRanges } from './doc-edit.js'
import { questionLines, specFrontMatter, specSection, TALK_SET, TALK_WAIT, unfenced, type AskOption, type SpecCondition, type SpecQuestion } from './spec-doc.mjs'
import { JUDGE_SET, type SpecJudgment } from './spec-progress.mjs'

export const waitLine = (id: string) => `- ${id}. ${TALK_WAIT}`

/**
 * 개인 저장소에 둔 물음 하나. answers의 at이 가장 늦은 것이 지금의 답이다. by = 물은 대화.
 * 「아님」의 이유(#C1)와 다르게 정한 말(#J1)도 같은 꼴이다: text는 그 조건이나 판단의 글이고, 말이 answers에 쌓인다. n = 같은 날 그 판단을 다르게 정한 것이 몇째인가 (없으면 첫째)
 */
export interface TalkEntry { text: string; by?: string | undefined; background?: string | undefined; multi?: boolean | undefined; recommended?: string[] | undefined; options: AskOption[]; answers: { at: string; day: string; words: string; n?: number | undefined }[] }

/** 「아님」을 누르면 공개 명세의 `아님: 날짜 · ` 뒤에 적는 말. 이유는 개인 저장소에 있다 */
export const REJECT_SET = '다름'
const wordsOn = (talk: TalkEntry | undefined, day: string, n = 1) => talk?.answers.filter((a) => a.day === day && (a.n ?? 1) === n).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).at(-1)?.words
/** 공개 글에서 읽은 조건에 「아님」의 이유를 채운다. 그 전에 공개 글에 적은 이유는 그대로다 */
export function withReason<C extends Pick<SpecCondition, 'id' | 'rejected'>>(c: C, entry: (id: string) => TalkEntry | undefined): C {
  const day = c.rejected?.endsWith(` · ${REJECT_SET}`) ? c.rejected.slice(0, 10) : null, words = day && wordsOn(entry(c.id), day)
  return words ? { ...c, rejected: `${day} · ${words}` } : c
}
/** 그 날 그 판단을 다르게 정한 줄의 수 (JUDGE_SET으로 적은 것만) */
export const judgedOnDay = (j: Pick<SpecJudgment, 'changed'>, day: string): number => j.changed.filter((c) => c.on === day && c.words === JUDGE_SET).length
/** 공개 글에서 읽은 판단에 다르게 정한 말을 채운다. 되돌린 뒤 다시 정해도 줄과 말이 어긋나지 않게 같은 날의 몇째 줄인지로 찾는다. 원문이 없으면 맡은 대화가 적은 결과가 보인다 */
export function withJudged<J extends SpecJudgment>(j: J, entry: (id: string) => TalkEntry | undefined): J {
  if (!j.changed.some((c) => c.words === JUDGE_SET)) return j
  const talk = entry(j.id)
  return { ...j, changed: j.changed.map((c, i, all) => (c.words === JUDGE_SET ? { ...c, words: wordsOn(talk, c.on, judgedOnDay({ changed: all.slice(0, i + 1) }, c.on)) ?? c.result ?? c.words } : c)) }
}

/** 공개 글에서 읽은 물음에 원문을 채운다. 토의를 떼어 둔 물음이 아니면 그대로다 */
export function withTalk(q: SpecQuestion, talk: TalkEntry | undefined): SpecQuestion {
  if (!q.talk || !talk) return q
  // 바꾼 답을 버려 공개 글이 앞의 결과로 돌아갔으면 그 결과의 답을 보인다. 맡은 대화가 다시 쓴 결과면 마지막 답이다
  const all = [...talk.answers].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)), last = all.filter((a) => `${a.day} · ${publicResult(talk, a.words)}` === q.answer).at(-1) ?? all.at(-1)
  return {
    id: q.id, text: talk.text, background: talk.background ?? null, options: talk.options, talk: true,
    ...(talk.multi && { multi: true }), ...(talk.recommended?.length && { recommended: talk.recommended }),
    answer: q.answer && (last ? `${last.day} · ${last.words}` : q.answer),
  }
}

/** 공개 명세에 적을 결과: 고른 선택지의 이름만 그대로 적는다. 직접 쓴 말이 조금이라도 섞였으면 「정함」이다 */
export function publicResult(q: Pick<TalkEntry, 'options' | 'multi'>, said: string): string {
  const names = q.options.map((o) => oneLineWords(o.name)), one = oneLineWords(said)
  const picked = names.includes(one) || (!!q.multi && one.split(' · ').every((x) => names.includes(x)))
  return picked && !privateIn(one) ? one : TALK_SET
}

/** 떼어 둔 물음의 줄을 정한 결과로 바꾼다. 그 번호의 줄이 하나가 아니거나 떼어 둔 물음이 아니면 null */
export const settleTalk = (text: string, id: string, result: string, day: string): string | null => editLines(text, (seen, raw) => {
  if (!/^Q\d+$/.test(id)) return false
  const at = sectionRanges(seen, '정할 것').flatMap(([a, b]) => seen.slice(a, b).flatMap((l, i) => (new RegExp(`^[-*][ \\t]+(?:\\*\\*)?${id}\\.`).test(l) ? [a + i] : [])))
  if (at.length !== 1 || !questionLines(seen[at[0]!]!)[0]?.talk || /^\s+\S/.test(seen[at[0]! + 1] ?? '')) return false
  raw[at[0]!] = `- ${id}. ${result} (${day})`
  return true
})

const asksIn = (text: string) => questionLines(specSection(specFrontMatter(text).body, '정할 것') ?? '')
/** 원문으로 적은 물음의 번호들. 「답 기다림」이나 결과의 줄 아래에 들여 쓴 글이 있는 것도 원문이다 */
function rawIn(text: string): string[] {
  const lines = (specSection(specFrontMatter(text).body, '정할 것') ?? '').split('\n').filter((l) => l.trim())
  const under = lines.flatMap((l, i) => { const id = /^[-*][ \t]+(?:\*\*)?(Q\d+)\./.exec(l)?.[1]; return id && /^\s/.test(lines[i + 1] ?? '') ? [id] : [] })
  return asksIn(text).flatMap((q) => (q.id && (!q.talk || under.includes(q.id)) ? [q.id] : []))
}
/** 공개 명세에 원문으로 새로 적은 물음의 번호들. before = 이미 공개된 글들: 거기에 원문으로 있던 번호는 뺀다. 한 줄만 공개된 번호는 빼지 않는다 */
export function openAsks(after: string, before: readonly string[]): string[] {
  const had = new Set(before.flatMap(rawIn))
  return [...new Set(rawIn(after).filter((id) => !had.has(id)))]
}
/** 그 번호의 물음의 묶음들: 물음 줄과 그 아래에 들여 쓴 줄 (끝의 빈 줄은 뺀다) */
export function askBlocks(text: string, id: string): string[] {
  const raw = text.split('\n'), seen = unfenced(text)
  return sectionRanges(seen, '정할 것').flatMap(([a, b]) => raw.slice(a, b).flatMap((l, i, all) => {
    if (/^[-*][ \t]+(?:\*\*)?(Q\d+)\./.exec(l)?.[1] !== id) return []
    const end = all.findIndex((x, k) => k > i && /^\S/.test(x))
    return [all.slice(i, end < 0 ? all.length : end).join('\n').trimEnd()]
  }))
}
/**
 * 떼어 둔 물음의 줄 가운데 앱이 모르는 것의 번호들: 공개된 글(before)과 다르게 새로 적었는데, 원문이 없거나 그 날짜의 답이 없거나, main에 이미 문장으로 적힌 결과를 다르게 바꾼 것.
 * 고른 선택지면 그 이름이어야 하고, 직접 쓴 답이면 「정함」이나 맡은 대화가 옮긴 문장이다. 문장은 main에 들어가기 전까지 다듬을 수 있다
 */
export function unknownResults(after: string, before: readonly string[], entry: (id: string) => TalkEntry | undefined, main = before): string[] {
  const talks = (texts: readonly string[]) => texts.flatMap(asksIn).filter((q) => q.talk), was = talks(before), landed = talks(main)
  return [...new Set(asksIn(after).flatMap((q) => {
    if (!q.talk || !q.id || was.some((x) => x.id === q.id && x.answer === q.answer)) return []
    const talk = entry(q.id)
    if (!talk) return [q.id]
    if (!q.answer) return []
    const day = q.answer.slice(0, 10), results = talk.answers.filter((a) => a.day === day).map((a) => publicResult(talk, a.words))
    const moved = landed.some((x) => x.id === q.id && x.answer?.startsWith(day) && x.text !== TALK_SET && !results.includes(x.text))
    return (q.text !== TALK_SET && results.includes(q.text)) || (results.includes(TALK_SET) && !moved) ? [] : [q.id]
  }))]
}
