// 모델 목록을 메뉴에 짧게 보이기 (12/23 피드백 「구버전과 신버전이 같이 떠서 불편해」): 갈래(Opus · Sonnet …)마다 최신 하나, 나머지는 「이전 버전」
import type { ModelFamily } from './AgentPick'
import type { ChatModel, ModelChoice } from './api'

/** 목록에 없는 id면, 그 모델로 풀리는 줄의 값 (예: 전에 고른 claude-fable-5-2 → 최신을 따르는 fable). 새 버전이 나오면 옛 id가 목록에 따로 있어 그대로다 */
export const knownModel = (v: ChatModel, list: ModelChoice[]): ChatModel => (list.some((m) => m.value === v) ? v : list.find((m) => m.value !== 'default' && m.resolved === v)?.value ?? v)

/** 이름에서 버전을 뗀 갈래와 버전: 「Opus 5.6」 → opus · [5, 6], 「GPT-6.3 Astra」 → gpt- astra · [6, 3] */
function lineOf(name: string): { line: string; version: number[] } {
  const v = /\d+(?:\.\d+)*/.exec(name)?.[0]
  return { line: (v ? name.replace(v, '') : name).replace(/\s+/g, ' ').trim().toLowerCase(), version: v ? v.split('.').map(Number) : [] }
}
const newer = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  return false
}
/** 갈래마다 버전이 가장 높은 하나(latest)와 나머지(older). 차례는 받은 목록대로 */
export function latestModels(fams: ModelFamily[]): { latest: ModelFamily[]; older: ModelFamily[] } {
  const top = new Map<string, { f: ModelFamily; version: number[] }>()
  for (const f of fams) {
    const { line, version } = lineOf(f.name), now = top.get(line)
    if (!now || newer(version, now.version)) top.set(line, { f, version })
  }
  const best = new Set([...top.values()].map((x) => x.f))
  return { latest: fams.filter((f) => best.has(f)), older: fams.filter((f) => !best.has(f)) }
}
