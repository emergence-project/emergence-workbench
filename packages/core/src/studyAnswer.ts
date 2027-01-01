/**
 * 공부 문제의 답 (명세 181): 템플릿마다 답을 적는 꼴과 채점. 서버(studyProblems.ts)와 화면(StudySolve.tsx)이 함께 쓴다.
 * 고르기는 번호 「2」, 여러 개 고르기는 작은 번호부터 「1,3」, O/X는 「O」나 「X」, 순서는 놓은 차례대로의 번호 「2,1,3」, 빈칸과 짧은 답은 적은 글이다.
 * 순서의 선택지는 맞는 차례로 적혀 있다. 화면은 mixed로 섞어 보이고, 정답은 「1,2,3」이다.
 */
export type StudyKind = 'pick' | 'many' | 'ox' | 'blank' | 'order' | 'own'
export interface StudyAsk { id?: string; kind?: 'ox' | 'blank' | 'order'; choices?: readonly string[]; answer: string }

/** 빈칸을 나타내는 글: 밑줄 셋 이상 */
export const STUDY_BLANK = /_{3,}/g

/** 답에 적힌 번호들. 번호가 아닌 것이 섞였으면 빈 배열 */
export function numbersOf(answer: string): number[] {
  const l = answer.split(',').map((x) => x.trim())
  return l.every((x) => /^[1-9]\d?$/.test(x)) ? l.map(Number) : []
}
export const kindOfStudy = (p: StudyAsk): StudyKind => p.kind ?? (!p.choices ? 'own' : p.answer.includes(',') ? 'many' : 'pick')
/** 순서 문제의 맞는 답 */
export const inOrder = (n: number): string => Array.from({ length: n }, (_, i) => i + 1).join(',')

const plain = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
/** 맞았는가. 짧은 답은 사용자가 정하므로 늘 거짓이다. 빈칸은 띄어쓰기와 대소문자를 가리지 않는다 */
export function isRightAnswer(p: StudyAsk, mine: string): boolean {
  const kind = kindOfStudy(p)
  if (kind === 'own') return false
  return kind === 'blank' ? plain(mine).replaceAll(' ', '') === plain(p.answer).replaceAll(' ', '') : mine === p.answer
}

/** 순서 문제의 줄을 섞은 차례 (1부터의 번호). 같은 문제는 늘 같은 차례이고, 맞는 차례 그대로는 나오지 않는다 */
export function mixed(seed: string, n: number): number[] {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const out = Array.from({ length: n }, (_, i) => i + 1)
  for (let i = n - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + i
    const j = (h >>> 0) % (i + 1)
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out.every((x, i) => x === i + 1) ? [...out.slice(1), out[0]!] : out
}
