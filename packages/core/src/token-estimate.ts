/**
 * 글의 토큰 수를 어림한다 (명세 133 PR 3: 환경마다 늘 받는 길이를 앞뒤로 견줄 때). 모델의 토크나이저가 아니다: 같은 식으로 잰 두 수를 견주는 데만 쓴다.
 * 한글 · 한자 · 가나는 한 글자를 한 토큰, 나머지는 네 글자를 한 토큰으로 센다
 */
export function estimateTokens(text: string): number {
  const wide = text.match(/[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)?.length ?? 0
  return Math.round(wide + ([...text].length - wide) / 4)
}
