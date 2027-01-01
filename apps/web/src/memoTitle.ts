/**
 * 메모 목록의 제목과 태그 (12/26 피드백 「제목과 태그로도 충분하려나?」). 저장 형식은 그대로 글 하나이고, 둘 다 글에서 읽는다.
 * 태그는 띄어쓰기 뒤의 「#말」. 「# 제목」(띄어 쓴 것)과 「#123」(PR · 이슈 번호), 주소 속 #은 태그가 아니다.
 */
const TAG = /(^|\s)#([\p{L}_][\p{L}\p{N}_/-]*)/gu

/** 글에 적힌 태그, 처음 나온 차례로 한 번씩 */
export const memoTags = (text: string): string[] => [...new Set([...text.matchAll(TAG)].map((m) => m[2]!))]

/** 사용자가 적은 말을 태그 이름으로 (「#」는 떼고 띄어쓰기는 -로). 태그가 될 수 없는 말이면 null */
export function memoTagFrom(text: string): string | null {
  const name = text.trim().replace(/^#/, '').trim().replace(/\s+/g, '-')
  return memoTags(`#${name}`)[0] === name ? name : null
}

/** 메모들이 쓰는 태그와 그 메모 수: 많이 쓴 것부터, 같으면 이름 차례 */
export function tagCounts(memos: readonly { text: string }[]): [tag: string, count: number][] {
  const n = new Map<string, number>()
  for (const m of memos) for (const x of memoTags(m.text)) n.set(x, (n.get(x) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

/** 태그를 첫 줄 끝에 더한다. 첫 줄이 코드 · 수식 · 표 · 가로줄이면 그 줄이 깨지므로 위에 새 줄로 둔다 */
export function addMemoTag(text: string, tag: string): string {
  if (memoTags(text).includes(tag)) return text
  const [first = '', ...rest] = text.trim().split('\n')
  if (/^(?:```|~~~|\$\$|\|)|^([-*_])(?:\s*\1){2,}\s*$/.test(first)) return [`#${tag}`, first, ...rest].join('\n')
  return [`${first.trimEnd()} #${tag}`, ...rest].join('\n')
}

/** 글에서 그 태그를 모두 뺀다. 태그만 있던 줄은 줄째 뺀다. 다른 글은 그대로 둔다 */
export function removeMemoTag(text: string, tag: string): string {
  return text.split('\n').flatMap((line) => {
    if (!memoTags(line).includes(tag)) return [line]
    const left = line.replace(TAG, (all: string, _before: string, name: string) => (name === tag ? '' : all))
    // 줄 맨 앞의 태그를 뺀 자리에 남는 빈칸은 함께 뺀다
    return left.trim() ? [line.startsWith('#') ? left.trimStart() : left] : []
  }).join('\n').trim()
}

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
