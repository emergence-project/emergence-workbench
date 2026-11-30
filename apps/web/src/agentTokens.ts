/** 토큰 수: 1.2k · 48k · 1.3M */
export function tokensName(n: number): string {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`
  return `${(n / 1_000_000).toFixed(1)}M`
}

/** 맥락 크기와 요약하는 선: 87k / 167k (선을 모르는 에이전트는 크기만) */
export function contextName(c: { used: number; window: number; compactAt?: number }): string {
  return c.compactAt ? `${tokensName(c.used)} / ${tokensName(c.compactAt)}` : tokensName(c.used)
}

/**
 * 대화의 추정 비용: 차례 끝의 cost는 SDK total_cost_usd라 그 에이전트를 연 뒤의 누적값이다(이어 연 세션은 앞 차례 값을 안고 시작, /clear면 0부터).
 * 그래서 앞 값보다 늘어난 만큼만 더하고, 줄었으면(새로 연 · /clear) 새 값 전체를 더한다 (11/30: 예전에는 누적값을 그대로 더해 몇 배로 부풀었다, 서버 agentSpend.ts와 같은 셈)
 */
export function costOf(results: { cost?: number; spent?: number }[]): number {
  let total = 0, last: number | undefined
  for (const r of results) {
    // 서버가 센 이 차례의 몫이 있으면 그것 (되돌려 가른 세션도 맞게). 없으면(11/30 전 기록) 누적값에서 짐작
    if (r.spent !== undefined) { total += r.spent; if (r.cost !== undefined) last = r.cost; continue }
    if (r.cost === undefined) continue
    total += last === undefined || r.cost < last ? r.cost : r.cost - last
    last = r.cost
  }
  return total
}
