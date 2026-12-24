/**
 * 이름 사전 (docs/names.yaml, STATUS 할 일 16 · 12/8 사용자 결정): 이 앱에서 쓰는 이름마다 English · 뜻 · 쓰지 않을 말 · 코드 이름.
 * 서버 names.ts가 읽고 모양을 보며, 화면은 소개 › 참조 › 이름 사전에서 보인다(NamesTable.tsx).
 * 12/12 할 일 9: 화면 요소 이름(kind: screen)과 풀어 쓴 말(wording)도 이 파일에 있다. 화면 문구 검사(scripts/ci/check-wording.mjs)가 wording을 센다.
 */
import { z } from 'zod'

const Text = z.string().trim().min(1)
const Pair = z.object({ ko: Text, en: Text }).strict()

export const NameEntry = z.object({
  /** 이름 (한국어) */
  name: Text,
  en: Text,
  meaning: Pair,
  /** 쓰지 않을 말. 없으면 빈 목록 */
  avoid: z.object({ ko: z.array(Text), en: z.array(Text) }).strict(),
  /** 코드 · 파일 · API에서 쓰는 이름 (예: 흐름 → problem) */
  code: Text.optional(),
  /** 근거: 사용자 결정의 날짜나, 뜻을 옮겨 온 파일 */
  source: Text.optional(),
  /** screen이면 화면 요소 이름(소개 › 화면 요소 이름이 보인다), field면 양식의 칸 이름(.agents/forms/field-names.md). 없으면 낱말 */
  kind: z.enum(['screen', 'field']).optional(),
}).strict()
export type NameEntry = z.infer<typeof NameEntry>

/** 풀어 쓴 말: 화면 글에서 피할 말과 쓸 말. whole이면 글 전체가 그 말일 때만 센다 */
export const WordingEntry = z.object({ avoid: Text, use: Text, whole: z.literal(true).optional() }).strict()
export type WordingEntry = z.infer<typeof WordingEntry>

/** 파일 전체. 이름도, 풀어 쓴 말의 피할 말도 겹치지 않는다 */
export const NameDictionary = z.object({ names: z.array(NameEntry).min(1), wording: z.array(WordingEntry).optional() }).strict().superRefine((d, ctx) => {
  const seen = new Set<string>()
  d.names.forEach((n, i) => {
    if (seen.has(n.name)) ctx.addIssue({ code: 'custom', path: ['names', i, 'name'], message: `이름이 겹칩니다: ${n.name}` })
    seen.add(n.name)
  })
  const avoids = new Set<string>()
  d.wording?.forEach((w, i) => {
    if (avoids.has(w.avoid)) ctx.addIssue({ code: 'custom', path: ['wording', i, 'avoid'], message: `피할 말이 겹칩니다: ${w.avoid}` })
    avoids.add(w.avoid)
  })
})
export type NameDictionary = z.infer<typeof NameDictionary>

/** 화면이 받는 것. 파일이 없으면 names가 빈 목록이고, 파일이 틀리면 error에 까닭이 온다 */
export const NamesView = z.object({ names: z.array(NameEntry), error: z.string().optional() }).strict()
export type NamesView = z.infer<typeof NamesView>
