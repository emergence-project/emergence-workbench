/**
 * 대화가 만들었거나 말한 PR의 제목 · 상태 · 명세 (링크 칸의 「PR」과 글 속 PR 번호의 툴팁). 새로 저장하는 것은 없다.
 * - 합친 PR의 제목은 받아 둔 main의 기록에서, 명세와 단위는 앱 문서의 목록에서 찾는다
 * - main에 없는 번호(열린 PR, 합치지 않고 닫은 PR)만 GitHub에 하나씩 묻는다
 * - 제목을 알 수 없으면 번호와 주소만 준다
 */
import { prNumbers } from '@rw/core'
import type { AppDocs } from '@rw/core/contract/appDocs'
import type { ChatPr } from '@rw/core/contract/chatPrs'
import { z } from 'zod'
import type { Stored } from './agentChatsStored.js'
import type { RepoGh } from './repoStatus.js'

/** 앱 저장소의 PR 가운데 이미 아는 것. merged = 번호 → 합친 PR의 제목 */
export interface PrFacts { repo: string | null; merged: ReadonlyMap<number, string>; specs: ReadonlyMap<number, NonNullable<ChatPr['spec']>> }
/** 대화 하나에서 읽은 것. elsewhere = 다른 앱을 고치는 대화라 글 속 번호가 이 저장소의 번호가 아니다 */
export interface ChatPrSource { made: { number: number; url: string }[]; texts: string[]; elsewhere: boolean }
type Found = Pick<ChatPr, 'title' | 'state'>

/** 이 대화가 낸 PR 모두, 앞선 것까지 */
export const madePrs = (c: Pick<Stored, 'pr'> & Partial<Pick<Stored, 'lastMerged' | 'olderMerged'>>): { number: number; url: string }[] =>
  [c.pr, c.lastMerged?.pr, ...(c.olderMerged ?? []).map((m) => m.pr)].flatMap((p) => (p ? [{ number: p.number, url: p.url }] : []))

/** 한 번에 GitHub에 묻는 번호의 수, 바뀔 수 있는 것과 읽지 못한 것을 다시 묻기까지 */
const ASK_MAX = 10, RETRY_MS = 60_000
/** 아는 번호보다 이만큼 넘게 큰 것은 PR이 아니다 (색 `#123456` 등) */
const AHEAD = 200

const View = z.object({ title: z.string(), state: z.enum(['OPEN', 'MERGED', 'CLOSED']) })
const STATE = { OPEN: 'open', MERGED: 'merged', CLOSED: 'closed' } as const

/** main에 없는 번호 읽기. null = PR이 아님, undefined = 지금은 모름 */
export type PrAsker = (numbers: readonly number[]) => Promise<(n: number) => Found | null | undefined>
export function prAsker(gh: RepoGh | undefined, root: string, now: () => number = Date.now): PrAsker {
  const had = new Map<number, { found: Found | null | undefined; until: number }>()
  const ask = async (run: RepoGh, n: number): Promise<void> => {
    try {
      const v = View.parse(JSON.parse(await run(root, ['pr', 'view', String(n), '--json', 'title,state'])))
      had.set(n, { found: { title: v.title, state: STATE[v.state] }, until: v.state === 'MERGED' ? Infinity : now() + RETRY_MS })
    } catch (e) {
      const err: unknown = e && typeof e === 'object' ? Reflect.get(e, 'stderr') : undefined
      const none = /Could not resolve to a PullRequest|no pull requests? found|HTTP 404/i.test(`${e instanceof Error ? e.message : String(e)} ${typeof err === 'string' ? err : ''}`)
      // 읽지 못하면 앞서 읽은 것을 그대로 쓴다
      had.set(n, none ? { found: null, until: Infinity } : { found: had.get(n)?.found, until: now() + RETRY_MS })
    }
  }
  return async (numbers) => {
    if (gh) await Promise.all(numbers.filter((n) => (had.get(n)?.until ?? 0) <= now()).slice(0, ASK_MAX).map((n) => ask(gh, n)))
    return (n) => had.get(n)?.found
  }
}

/** PR 번호 → 맡은 명세와 단위. 고르는 규칙은 앱 문서의 것이다. 명세 둘 이상이 센 PR은 어느 것인지 몰라 잇지 않는다 */
export function specsByPr(docs: AppDocs['docs']): PrFacts['specs'] {
  const out = new Map<number, NonNullable<ChatPr['spec']>>(), many = new Set<number>()
  for (const d of docs) for (const n of new Set(d.spec?.kind === 'spec' ? d.spec.prs : [])) {
    if (out.has(n)) many.add(n)
    const unit = d.course?.units.find((u) => u.pr === n)?.units[0]
    out.set(n, { path: d.path, ...(unit && { unit: `PR ${unit}` }) })
  }
  for (const n of many) out.delete(n)
  return out
}

/** 만든 PR 먼저, 그다음 말한 PR. 저마다 번호가 큰 것부터이고 한 PR은 한 번만 */
export async function chatPrs(c: ChatPrSource, facts: PrFacts, ask: PrAsker): Promise<ChatPr[]> {
  const made = new Map(c.made.map((p) => [p.number, p.url])), { repo, merged, specs } = facts
  const mine = [...made.keys()].sort((a, b) => b - a)
  if (c.elsewhere || !repo) return mine.map((number) => ({ number, url: made.get(number)!, made: true }))
  const top = Math.max(0, ...merged.keys(), ...mine)
  const said = [...new Set(c.texts.flatMap((x) => prNumbers(x, repo)))].filter((n) => !made.has(n) && n <= top + AHEAD).sort((a, b) => b - a)
  const all = [...mine, ...said], found = await ask(all.filter((n) => !merged.has(n)))
  return all.flatMap((number): ChatPr[] => {
    const title = merged.get(number), other = title === undefined ? found(number) : { title, state: 'merged' as const }, spec = specs.get(number)
    if (other === null && !made.has(number)) return []
    return [{ number, url: made.get(number) ?? `${repo}/pull/${number}`, made: made.has(number), ...other, ...(spec && { spec }) }]
  })
}
