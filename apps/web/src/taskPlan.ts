/**
 * 작업의 1절을 「요청」(목표 · 완료 조건)과 「계획」으로 나눈다 (명세 156 PR 2). 화면에서만 나누고 파일은 그대로다.
 * 「계획」 제목부터 끝까지가 계획이다. 그 제목이 없으면 나누지 않는다. 코드 블록 안의 #은 제목이 아니다
 */
export function splitPlan(text: string): { ask: string; plan: string | null } {
  const lines = text.split('\n')
  let fence = ''
  for (const [i, line] of lines.entries()) {
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (mark) { if (!fence) fence = mark; else if (mark[0] === fence[0] && mark.length >= fence.length) fence = ''; continue }
    if (!fence && /^#{1,6}\s+(?:계획|Plan)(?![\p{L}\p{N}])/iu.test(line)) return { ask: lines.slice(0, i).join('\n').trim(), plan: lines.slice(i + 1).join('\n').trim() }
  }
  return { ask: text, plan: null }
}
