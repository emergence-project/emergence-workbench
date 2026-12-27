// 제안 표시(NoteSuggestions.tsx)의 글 계산: 제안이 본문의 어느 문단을 고치자는 것인지 찾는다.

/** Markdown 기호와 빈칸을 뺀 글자. 대충 적은 글의 기호(=> · - 등)는 그려진 글에도 그대로 남으므로 양쪽을 같은 식으로 뺀다 */
const plain = (text: string) => text.replace(/[#>*_`[\]()!-]/g, ' ').replace(/\s+/g, '')

/** 그린 글이 원문과 달라 견주지 않는 것: 수식, 그리고 인용 [@키] · 각주 ^[글] · 넣은 것 ![[이름]] · 링크 [[대상|이름]] · 주소 · `경로` (12/27) */
const UNLIKE = /\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\\\(.*?\\\)|\[[^\]\n]*@[^\]\n]*\]|\^\[[^\]\n]*\]|!?\[\[[^\]\n]*\]\]|\]\([^)\n]*\)|`[^`\n]*`/
/** 그 자리 표시: 앞뒤의 글 조각이 차례대로 있는지만 본다 */
const GAP = '\u0000'

/**
 * 문단 글에서 비교할 앞부분: 수식과 Markdown 기호를 뺀 글자 24자 (빈칸 없이). 글자가 없으면 ''.
 * 그 안에 수식이 끼어 있으면 수식 자리에서 조각으로 나뉜다 (12/1: 앞머리에 수식이 든 문단을 찾지 못해 표시가 본문 맨 위로 갔다)
 */
export function placeKey(md: string): string {
  const parts = md.split(UNLIKE).map(plain).filter(Boolean)
  const out: string[] = []
  let left = 24
  for (const part of parts) {
    if (left <= 0) break
    out.push(part.slice(0, left))
    left -= part.length
  }
  return out.join(GAP)
}

/** 원문(LaTeX 편집기)에서 그 문단이 있는 줄. 없으면 null */
export function linesOf(source: string, before: string): { from: number; to: number } | null {
  const text = before.trim(), at = text ? source.indexOf(text) : -1
  if (at < 0) return null
  const from = source.slice(0, at).split('\n').length
  return { from, to: from + text.split('\n').length - 1 }
}

/** 그려진 문단의 글(textContent)에 그 앞부분이 들었는가 (조각이 여럿이면 차례대로) */
export function shownHas(shown: string, key: string): boolean {
  if (!key) return false
  const text = plain(shown)
  let from = 0
  for (const part of key.split(GAP)) {
    const at = text.indexOf(part, from)
    if (at < 0) return false
    from = at + part.length
  }
  return true
}
