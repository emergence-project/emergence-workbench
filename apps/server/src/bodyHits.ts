/**
 * 본문 찾기의 한 노트 판정 (개념노트 색인과 프로젝트 노트 찾기가 함께 쓴다, 명세 70): 모든 낱말이 이름이나 본문에 있으면
 * 낱말이 있는 줄마다 그 줄이 속한 절 제목(per개까지), 없으면 null. words는 소문자.
 * 적은 말이 그대로 든 줄, 낱말이 많이 든 줄이 먼저다 (같으면 앞줄부터): 흔한 낱말 하나만 든 앞줄이 찾는 줄을 밀어내지 않게
 */
export function bodyHits(names: string, body: string, words: string[], per: number): { line: number; heading: string; text: string }[] | null {
  const lower = `${names} ${body}`.toLowerCase()
  if (!words.every((w) => lower.includes(w))) return null
  const hits: { line: number; heading: string; text: string }[][] = []
  const phrase = words.join(' ')
  let heading = ''
  let fence = false
  const lines = body.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!
    if (/^\s*```/.test(l)) fence = !fence
    const h = !fence && /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(l)
    if (h) heading = h[1]!
    const ll = l.toLowerCase()
    const n = words.filter((w) => ll.includes(w)).length + (words.length > 1 && ll.includes(phrase) ? 1 : 0)
    if (n) (hits[n] ??= []).push({ line: i + 1, heading, text: l.trim().slice(0, 200) })
  }
  return hits.reverse().flat().slice(0, per)
}
