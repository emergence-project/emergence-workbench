import { namedParts } from './headings.js'

/** 증명 검토 (명세 110)에서 고르고 건네는 글. 창(화면)과 첫 말(서버)이 같은 글을 쓴다 */

/** 검토할 증명: 3절 전체나 그 제목의 글. 비었거나 그 제목이 없으면 null */
export function proofText(process: string | undefined, part?: string): string | null {
  const text = part === undefined ? process?.trim() : namedParts(process ?? '').find((p) => p.name === part)?.text
  return text ? text : null
}

const PREMISE = /정의|가정|기호|표기|definition|assumption|notation|convention/i
/** 함께 건네는 1절의 정의와 가정: 제목이 그렇게 적힌 부분만. 그런 제목이 없으면 1절 전체다 (빠뜨리면 증명을 읽지 못한다) */
export function premiseText(plan: string | undefined): { text: string; whole: boolean } | null {
  const picked: { start: number; end: number; text: string }[] = []
  for (const p of namedParts(plan ?? '')) if (PREMISE.test(p.title) && !picked.some((x) => p.start < x.end)) picked.push({ start: p.start, end: p.start + p.text.length, text: p.text })
  if (picked.length) return { text: picked.map((p) => p.text).join('\n\n'), whole: false }
  return plan?.trim() ? { text: plan.trim(), whole: true } : null
}
