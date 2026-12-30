// 폐기한 주장의 근거에 오류가 있을 때 다시 봐야 할 것 (명세 180 C6). 저장하지 않고 읽을 때마다 계산한다: 폐기를 거두면 표시도 사라진다.
// 시작은 그 주장이 근거로 든 실행과 문헌이다. 그 실행이 든 시도, 그 시도를 근거로 쓴 시도(이어서 끝까지), 그 시도들의 실행으로 번진다.
// 기록에 적힌 연결만 따른다: 같은 입력 파일을 썼다거나 뒤에 했다는 것으로 짐작하지 않는다.
import type { Claim } from '@rw/core/contract/tasks'
import type { Attempt } from '@rw/core/contract/taskAttempts'

/** 의심의 까닭: 어느 주장을 무슨 이유로 폐기했나 */
export interface SuspectCause { claim: string; why: 'method-error' | 'bad-data'; at: string }
export interface Suspects { runs: Map<string, SuspectCause[]>; lits: Map<string, SuspectCause[]>; attempts: Map<string, SuspectCause[]> }

/** litKey = 같은 문헌을 가리키는 여러 이름(키 · DOI)을 하나로 */
export function suspectsOf(claims: readonly Claim[], attempts: readonly Attempt[], litKey: (ref: string) => string = (r) => r.trim()): Suspects {
  const out: Suspects = { runs: new Map(), lits: new Map(), attempts: new Map() }
  const add = (map: Map<string, SuspectCause[]>, key: string, cause: SuspectCause): boolean => {
    const had = map.get(key) ?? []
    if (had.some((c) => c.claim === cause.claim)) return false
    map.set(key, [...had, cause])
    return true
  }
  for (const c of claims) {
    const why = c.verdict === 'discard' ? c.discardWhy : undefined
    if (why !== 'method-error' && why !== 'bad-data') continue
    const cause: SuspectCause = { claim: c.id, why, at: c.judgedAt ?? '' }
    for (const e of c.evidence) {
      const ref = e.ref?.trim()
      if (!ref) continue
      if (e.kind === 'run') add(out.runs, ref, cause)
      if (e.kind === 'lit') add(out.lits, litKey(ref), cause)
    }
    const hit = (a: Attempt) => a.end?.runs.some((r) => out.runs.get(r)?.some((x) => x.claim === c.id)) || a.uses.some((u) => out.attempts.get(u)?.some((x) => x.claim === c.id))
    // 더 번지지 않을 때까지. 돌 때마다 시도가 하나 이상 늘어나므로 끝난다
    for (let more = true; more;) {
      more = false
      for (const a of attempts) if (hit(a) && add(out.attempts, a.id, cause)) { more = true; for (const r of a.end?.runs ?? []) add(out.runs, r, cause) }
    }
  }
  return out
}
