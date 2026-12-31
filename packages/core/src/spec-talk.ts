/**
 * 명세의 토의를 공개 명세에서 떼어 둔 물음 (2026-12-31 사용자 결정). 공개 명세에는 `- Q1. 답 기다림`이나 `- Q1. 정한 결과 (날짜)` 한 줄만 있고,
 * 물음 · 배경 · 선택 · 답의 원문은 개인 저장소에 있다 (서버 specTalks.ts). 글을 받아 글을 돌려준다: 파일을 쓰지 않는다.
 * 답했는지는 언제나 공개 글이 정한다: 개인 저장소는 원문만 채우므로, 승인과 합치기의 판정은 이 파일과 상관없다.
 */
import { editLines, oneLineWords, privateIn, sectionRanges, TALK_SET } from './doc-edit.js'
import { questionLines, specFrontMatter, specSection, TALK_WAIT, type AskOption, type SpecQuestion } from './spec-doc.mjs'

export const waitLine = (id: string) => `- ${id}. ${TALK_WAIT}`

/** 개인 저장소에 둔 물음 하나. answers의 at이 가장 늦은 것이 지금의 답이다 */
export interface TalkEntry { text: string; background?: string | undefined; multi?: boolean | undefined; recommended?: string[] | undefined; options: AskOption[]; answers: { at: string; day: string; words: string }[] }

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
