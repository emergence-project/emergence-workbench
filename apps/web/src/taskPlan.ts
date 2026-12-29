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

/** 완료 조건 제목을 넣은 1절: 목표 아래, 「계획」 제목 앞. 이미 제목이 있으면 그대로 (명세 156 PR 6 「완료 조건 정하기」) */
export function withEndHeading(text: string, heading: string): string {
  const { ask, plan } = splitPlan(text)
  if (END.test(ask)) return text
  const head = `${ask ? `${ask}\n\n` : ''}### ${heading}\n\n- `
  return plan === null ? head : `${head}\n\n${text.slice(ask ? text.indexOf(ask) + ask.length : 0).trimStart()}`
}

const END = /^#{1,6}\s+(?:완료 조건|끝낼 조건|Done condition)/im
/** 1절에 완료 조건이 적혀 있는가: 제목 아래에 글이 있을 때. 없으면 「저장하고 승인」을 두지 않는다 (명세 156 PR 5) */
export function hasEndCondition(text: string): boolean {
  const lines = splitPlan(text).ask.split('\n'), at = lines.findIndex((l) => END.test(l))
  if (at < 0) return false
  const rest = lines.slice(at + 1), end = rest.findIndex((l) => /^#{1,6}\s/.test(l))
  return rest.slice(0, end < 0 ? undefined : end).some((l) => l.replace(/^\s*[-*]\s*/, '').trim())
}
