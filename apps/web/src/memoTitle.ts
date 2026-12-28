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

/**
 * 메모를 크게 볼 때: 첫 줄을 제목으로, 그 줄의 태그를 알약으로 올리고 나머지를 본문으로 둔다 (12/28 시안 C). 줄 가운데의 태그는 본문에 그대로 둔다.
 * 첫 줄이 목록 · 인용 · 코드 · 수식이거나 긴 문단이면 올리지 않는다(글이 갈라진다)
 */
export function splitMemo(text: string): { title?: string; tags: string[]; rest: string } {
  const [first = '', ...rest] = text.trim().split('\n')
  if (/^(?:[-*>|]|\d+\.\s|```|\$\$)/.test(first)) return { tags: [], rest: text }
  const title = first.replace(TAG, '$1').replace(/^#{1,6}\s+/, '').replace(/\s+/g, ' ').trim()
  return !title || title.length > 80 ? { tags: [], rest: text } : { title, tags: memoTags(first), rest: rest.join('\n').trim() }
}
