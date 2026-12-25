import type { RunRecord } from './contract/tasks.js'

/** 검산을 열 수 없는 까닭. 화면은 단추를 끄고 까닭을 보이고, 서버는 같은 규칙으로 거절한다 */
export type RunCheckBlock = 'kind' | 'check' | 'same' | 'no-commit' | 'dirty' | 'lost'
export function runCheckBlock(r: RunRecord, duplicates: readonly string[], lost: readonly string[]): RunCheckBlock | undefined {
  if (r.kind !== 'calc') return 'kind'
  if (r.checks) return 'check'
  if (duplicates.includes(r.id)) return 'same'
  if (!r.commit) return 'no-commit'
  if (r.dirty) return 'dirty'
  return lost.includes(r.commit) ? 'lost' : undefined
}
