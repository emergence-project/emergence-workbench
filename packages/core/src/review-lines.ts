/** 다른 에이전트의 검토 글을 줄로 읽는 법. 검토 카드(화면)와 주 대화에 남는 검토 한 줄(서버)이 같은 수를 센다 (명세 168) */
export interface ReviewLine { level: 'fix' | 'look' | 'none' | 'other'; text: string }

/** 검토 글의 한 줄: 고칠 것 · 볼 것 · 그 밖 */
export function reviewLines(text: string): ReviewLine[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = /^[-*\d.)\s]*(고칠 것|볼 것|fix|check)\s*[:：]\s*(.*)$/i.exec(l)
    if (m) return { level: /^(고칠 것|fix)$/i.test(m[1]!) ? 'fix' : 'look', text: m[2]! }
    return { level: /^(고칠 것 없음|nothing to fix)/i.test(l) ? 'none' : 'other', text: l }
  })
}

/** 「고칠 것」과 「볼 것」의 수 */
export function reviewCounts(text: string): { fix: number; look: number } {
  const lines = reviewLines(text)
  return { fix: lines.filter((l) => l.level === 'fix').length, look: lines.filter((l) => l.level === 'look').length }
}
