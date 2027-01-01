import { conceptBaseName } from '@rw/core'

/** 소문자 낱말 → 주제의 글에 적힌 표기 (lstm → LSTM, hopfield → Hopfield) */
export type Spelling = ReadonlyMap<string, string>

const WORD = /\p{Script=Latin}[\p{Script=Latin}\p{N}]*/gu
const UPPER = /\p{Lu}/u

/**
 * 장 제목과 학습 목표에서 대문자 표기를 모은다. 소문자 id로 적힌 노트의 이름이 이것을 따른다.
 * - 첫 글자 뒤에 대문자가 있는 낱말(LSTM, ReLU)은 언제나 따른다.
 * - 첫 글자만 큰 낱말(Hopfield)은 글이나 제목의 첫 낱말이어서 큰 것일 수 있다. 소문자로 시작하는 낱말이나 한글 바로 뒤에 있고, 소문자로 적힌 곳이 없을 때만 따른다.
 */
export function spellingOf(chapters: readonly { title: string; goals: readonly string[] }[]): Spelling {
  const sure = new Map<string, string>(), maybe = new Map<string, string>(), lower = new Set<string>()
  for (const raw of chapters.flatMap((c) => [c.title, ...c.goals])) {
    // 수식과 코드의 글자는 이름이 아니다
    const text = raw.replace(/\$[^$]*\$|`[^`]*`/g, ' | ')
    for (const m of text.matchAll(WORD)) {
      const word = m[0], key = word.toLowerCase()
      if (word === key) lower.add(key)
      else if (UPPER.test(word.slice(1))) { if (!sure.has(key)) sure.set(key, word) }
      else if (word.length > 1 && /(?:\p{Script=Hangul}|(?<!\p{L})\p{Ll}[\p{L}\p{N}]*) $/u.test(text.slice(0, m.index)) && !maybe.has(key)) maybe.set(key, word)
    }
  }
  return new Map([...[...maybe].filter(([key]) => !lower.has(key)), ...sure])
}

/**
 * 아직 없는 노트의 이름: 경로 id(`concepts/비용 산정`)는 파일 이름 그대로, 영문 id는 하이픈을 띄어 쓰고 첫 글자를 크게.
 * 소문자로 적힌 낱말은 주제의 글에 있는 표기를 따른다
 */
export const planTitle = (id: string, spelling?: Spelling): string => id.includes('/') ? conceptBaseName(id)
  : id.replace(/[-_.]+/g, ' ').replace(/[^ ]+/g, (w) => spelling?.get(w) ?? w).replace(/^./, (c) => c.toUpperCase())
