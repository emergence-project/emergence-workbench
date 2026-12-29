/** 작업의 참고 자료 한 줄을 읽는 규칙: 화면의 칩(refText.ts)과 작업 제안 카드를 여는 서버(agentTaskCard.ts)가 같은 기준을 쓴다 */

/** 저장소 안의 파일 경로로 보이는가: 빈칸 없이 폴더와 확장자가 있는 글 */
export const looksLikeRepoPath = (s: string): boolean =>
  !/\s/.test(s) && !/^[a-z]+:\/\//i.test(s) && !s.startsWith('/') && /^[^/]+(\/[^/]+)+$/.test(s.replace(/^\.\//, '')) && /\.[A-Za-z0-9]{1,8}$/.test(s)

/** 개념노트 [[이름]] · 문헌 [@키] · 저장소 경로. 아는 꼴이 아니면(설명이 붙은 글, 주소 등) null */
export function readTaskRef(s: string): { kind: 'concept' | 'paper' | 'path'; key: string } | null {
  const concept = /^\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]$/.exec(s), paper = /^\[@([^\]\s;,]+)\]$/.exec(s)
  if (concept) return { kind: 'concept', key: concept[1]!.trim() }
  if (paper) return { kind: 'paper', key: paper[1]! }
  const path = s.replace(/^\.\//, '')
  return looksLikeRepoPath(path) ? { kind: 'path', key: path } : null
}
