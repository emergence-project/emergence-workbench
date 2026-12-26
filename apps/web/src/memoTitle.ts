/**
 * 메모 목록의 제목과 태그 (12/26 피드백 「제목과 태그로도 충분하려나?」). 저장 형식은 그대로 글 하나이고, 둘 다 글에서 읽는다.
 * 태그는 띄어쓰기 뒤의 「#말」. 「# 제목」(띄어 쓴 것)과 「#123」(PR · 이슈 번호), 주소 속 #은 태그가 아니다.
 */
const TAG = /(^|\s)#([\p{L}_][\p{L}\p{N}_/-]*)/gu

/** 글에 적힌 태그, 처음 나온 차례로 한 번씩 */
export const memoTags = (text: string): string[] => [...new Set([...text.matchAll(TAG)].map((m) => m[2]!))]

/** 제목: 태그와 목록 · 제목 표시를 뺀 첫 줄. 태그뿐인 메모는 첫 줄 그대로 */
export function memoTitle(text: string): string {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  for (const l of lines) {
    const title = l.replace(TAG, '$1').replace(/^(?:#{1,6}|[-*]|\d+\.)\s+/, '').replace(/\s+/g, ' ').trim()
    if (title) return title
  }
  return lines[0] ?? ''
}
