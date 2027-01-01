/** 글 속 PR 번호 「#123」. 대화의 링크(웹 appLinks.ts)와 대화가 말한 PR의 목록(서버 chatPrs.ts)이 같은 것을 찾는다 */
export const PR_RE = /(?<![\w&#/])#(\d{1,6})(?!\w)/g

/** 글에 적힌 PR 번호들. repo(https://github.com/<주인>/<저장소>)를 주면 그 저장소의 PR 주소도 센다 */
export function prNumbers(text: string, repo?: string | null): number[] {
  const out = [...text.matchAll(PR_RE)].map((m) => Number(m[1]))
  if (repo) for (const part of text.split(`${repo}/pull/`).slice(1)) { const n = /^\d{1,6}(?!\d)/.exec(part)?.[0]; if (n) out.push(Number(n)) }
  return [...new Set(out)].filter((n) => n > 0)
}
