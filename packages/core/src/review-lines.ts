/** 다른 에이전트의 검토 글을 줄로 읽는 법. 검토 카드(화면)와 주 대화에 남는 검토 한 줄(서버)이 같은 수를 센다 (명세 168) */
export interface ReviewLine { level: 'fix' | 'look' | 'none' | 'other'; text: string }

/** 검토 글의 한 줄: 고칠 것 · 볼 것 · 그 밖 */
export function reviewLines(text: string): ReviewLine[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = /^[-*\d.)\s]*(고칠 것|볼 것|fix|check)\s*\**\s*[:：]\s*\**\s*(.*)$/i.exec(l)
    if (m) return { level: /^(고칠 것|fix)$/i.test(m[1]!) ? 'fix' : 'look', text: m[2]! }
    return { level: /^[-*\d.)\s]*(고칠 것 없음|nothing to fix)/i.test(l) ? 'none' : 'other', text: l }
  })
}

/** 「고칠 것」과 「볼 것」의 수. odd = 정한 꼴이 아니라 셀 수 없음: 「고칠 것 없음」이라고 적지도 않았으므로 문제가 없다고 보면 안 된다 */
export function reviewCounts(text: string): { fix: number; look: number; odd?: true } {
  const lines = reviewLines(text), n = (level: ReviewLine['level']) => lines.filter((l) => l.level === level).length
  const fix = n('fix'), look = n('look')
  return { fix, look, ...(!fix && !look && !n('none') && { odd: true as const }) }
}

/** 에이전트가 읽을 검토의 수 한 마디. 검토 글은 사용자가 넘긴다 */
export const reviewSaid = (r: { fix: number; look: number; odd?: true | undefined; failed?: true | undefined }): string =>
  r.failed ? 'failed' : r.odd ? 'finished, findings could not be counted' : `${r.fix} to fix, ${r.look} to double-check`
