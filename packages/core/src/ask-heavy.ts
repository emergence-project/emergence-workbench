/**
 * 무거운 허락의 문장 (12/5 · 12/8 사용자 결정 「허락을 가볍고 무거운 둘로 나눈다」, 할 일 31):
 * git으로 되돌릴 수 없는 일(작업 원칙의 목록)은 카드를 한 번 누르지 않고 「사용자는 <대상>을 허용합니다」를 친다. 친 문장은 그 카드의 허락 줄에 남는다.
 * 대상(<> 안)은 그 일 하나다(예: 「notes/a.md 삭제」). 무엇이 무거운지는 서버의 판정(critical.ts heavyOf)이 정하고, 여기는 문장만 만든다.
 * 화면(문장을 보이고 친 것을 견줌)과 서버(친 것을 다시 견줌)가 같은 함수를 쓴다.
 */

/** 무거운 카드의 대상: 그 일 하나를 화면 말마다 (ko 「notes/a.md 삭제」 · en 「deleting notes/a.md」) */
export interface HeavyTarget { ko: string; en: string }

/** 한글 낱말 끝의 받침에 맞는 목적격 조사 (삭제 → 를 · 실행 → 을). 한글이 아니면 「을(를)」 */
export function objectParticle(word: string): string {
  const last = word.trim().at(-1) ?? ''
  const code = last.charCodeAt(0) - 0xac00
  if (code < 0 || code > 11171) return '을(를)'
  return code % 28 ? '을' : '를'
}

/** 칠 문장 */
export function heavySentence(target: HeavyTarget, lang: 'ko' | 'en'): string {
  return lang === 'ko' ? `사용자는 ${target.ko}${objectParticle(target.ko)} 허용합니다` : `The user allows ${target.en}`
}

/** 견줄 때는 빈칸 · 끝의 마침표 · 유니코드 꼴(NFC)만 고르고, 대소문자와 글자는 그대로 본다 */
const norm = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[.。]$/, '').trim()

/** 친 글이 그 카드의 문장(한국어 · 영어 어느 쪽이든)이면 그 문장, 아니면 undefined */
export function heavyTyped(target: HeavyTarget, typed: string | undefined): string | undefined {
  if (!typed) return undefined
  const got = norm(typed)
  return (['ko', 'en'] as const).map((l) => heavySentence(target, l)).find((s) => norm(s) === got)
}
