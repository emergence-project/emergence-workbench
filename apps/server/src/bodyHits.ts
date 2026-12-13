/**
 * 본문 찾기의 한 노트 판정 (개념노트 색인과 프로젝트 노트 찾기가 함께 쓴다, 명세 70): 모든 낱말이 이름이나 본문에 있으면
 * 낱말이 있는 줄마다 그 줄이 속한 절 제목(per개까지), 없으면 null. words는 소문자
 */
export function bodyHits(names: string, body: string, words: string[], per: number): { line: number; heading: string; text: string }[] | null {
  const lower = `${names} ${body}`.toLowerCase()
  if (!words.every((w) => lower.includes(w))) return null
  const hits: { line: number; heading: string; text: string }[] = []
  let heading = ''
  let fence = false
  const lines = body.split('\n')
  for (let i = 0; i < lines.length && hits.length < per; i++) {
    const l = lines[i]!
    if (/^\s*```/.test(l)) fence = !fence
    const h = !fence && /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(l)
    if (h) heading = h[1]!
    const ll = l.toLowerCase()
    if (words.some((w) => ll.includes(w))) hits.push({ line: i + 1, heading, text: l.trim().slice(0, 200) })
  }
  return hits
}
