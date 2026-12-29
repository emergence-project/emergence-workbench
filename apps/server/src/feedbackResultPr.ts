/**
 * 처리 기록이 결과로 적는 PR (agentFeedbackTick.ts에서 나눔, 12/27 피드백 「처리 기록」).
 * 전에는 언제나 대화의 지금 PR이었다: 피드백을 고쳐 합친 대화가 상관없는 PR을 또 열면 그 번호가 처리의 결과로 적혔다
 */
import type { FeedbackListItem } from './feedback.js'
import type { FixedByDeps } from './feedbackFixedBy.js'
import type { Stored } from './agentChatsStored.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

type PrState = Pick<Stored, 'pr' | 'merged' | 'lastMerged' | 'olderMerged'>

/**
 * 지금 PR을 앞 PR로 남긴다: 다시 맡거나 새 PR(next)을 올리기 앞에 부른다. 같은 PR에 다시 올린 것이면 그대로 둔다.
 * 번호가 바뀌었으면 합침을 아직 알아채지 못했어도(1분마다 본다) 남긴다: 잊으면 어느 PR의 결과인지 물을 수 없다
 */
export function keepPr(c: PrState, next?: number): void {
  if (!c.pr || c.pr.number === next) return
  if (c.lastMerged) c.olderMerged = [...(c.olderMerged ?? []), c.lastMerged]
  c.lastMerged = { pr: { ...c.pr }, sha: !c.merged || c.merged === 'merged' ? '' : c.merged }
}

/**
 * 다른 PR(pr)을 결과로 적으려는 대화의 지금 PR이 합치지 않고 닫혔으면 그 번호 (12/29 에이전트 제안): 합쳐질 수 없으니 다른 PR을 적어도 된다.
 * GitHub을 읽지 못하면 undefined: 열려 있을지 모르는 제 PR을 두고 다른 PR을 결과로 적지 않게
 */
export async function closedOwn(d: Pick<FixedByDeps, 'prOnGithub'>, c: PrState, pr: number | undefined): Promise<number | undefined> {
  const own = c.pr?.number
  if (!pr || !own || c.merged || own === pr) return undefined
  const v = await d.prOnGithub?.(own).catch(() => undefined)
  return typeof v === 'object' && v.state === 'CLOSED' ? own : undefined
}

/** 제 PR(own)이 아직 합쳐질 수 있어 다른 PR을 결과로 적지 않는다는 거절: 기록에 없는 제 PR이 그 답의 승인으로 합쳐지지 않게 (12/26 독립 검토). GitHub을 기다리는 사이에 연 PR도 본다 */
export const ownPrOpen = (own: number): WorkbenchError => new WorkbenchError(409, t(
  `이 대화의 PR #${own}이 합쳐지거나 닫힌 것을 확인하지 못해 다른 PR을 결과로 적지 않습니다`,
  `This conversation's own PR #${own} is not known to be merged or closed, so another PR is not recorded`))

/** 닫은 PR을 대화에서 뗀다: PR을 열지 않은 대화처럼, 결과로 적은 PR이 앱에 들어오고 승인하면 보관된다. 남겨 두면 합쳐지기를 끝없이 기다린다. 그 사이 합쳐졌으면 떼지 않는다 */
export function dropPr(c: Stored, closed: number): void {
  if (c.merged || c.pr?.number !== closed) return
  delete c.pr; delete c.ci; delete c.ciSince; delete c.ciFailed; delete c.ciPassed; delete c.ciSeen; delete c.ciRetries
}

/** 이 대화의 지금 PR(합쳤으면 그 커밋과), 없으면 다시 맡기 전에 합친 PR (12/25). merged = 합친 커밋 ('merged' = 커밋을 모름) */
export function currentPr(c: PrState): { number: number; merged?: string } | undefined {
  if (c.pr) return { number: c.pr.number, ...(c.merged && { merged: c.merged }) }
  return c.lastMerged && { number: c.lastMerged.pr.number, merged: c.lastMerged.sha || 'merged' }
}

/**
 * 「반영」이 결과로 적을 PR 번호. 이 대화의 PR이 없고 답이 적혀 있던 번호를 밝히지도 않았으면 undefined.
 * 적을 수 있는 번호는 이 대화의 PR과 이 항목에 마지막으로 적힌 번호다. 답의 첫 줄이 그 가운데 하나를 밝히면(「(#20)」 · 「#20」) 그것이고, 밝히지 않았으면 하나뿐일 때만 그것이다.
 * 둘 이상이면 짐작하지 않고 모두 알리며 던진다 (12/27 독립 검토): 지금 PR로 짐작하면 상관없는 PR이, 적혀 있던 번호로 짐작하면 다시 고치기 전의 옛 PR이 적힌다
 */
export function resultNumber(c: PrState, status: FeedbackListItem['status'], note = ''): number | undefined {
  const now = currentPr(c)?.number
  // 이 항목에 마지막으로 적힌 번호. 「확인 필요」 판은 번호가 없어 앞 판도 본다
  const last = [status?.commit, ...(status?.revised ?? []).map((r) => r.commit).reverse()].map((x) => Number(/^#(\d+)$/.exec(x ?? '')?.[1])).find(Boolean)
  // 제 PR이 없으면(열지 않음 · 닫아서 뗌) 답의 첫 줄이 적혀 있던 번호를 다시 밝힌 때만 그것이다 (12/29 독립 검토): 빠지면 다음 판에 결과가 없어진다
  if (now === undefined) {
    const line = note.split('\n')[0]!, inside = [...line.matchAll(/\(#(\d+)\)/g)]
    return (inside.length ? inside : [...line.matchAll(/#(\d+)/g)]).some((m) => Number(m[1]) === last) ? last : undefined
  }
  const past = [...(c.olderMerged ?? []), ...(c.lastMerged ? [c.lastMerged] : [])].map((m) => m.pr.number)
  const known = [...new Set([now, ...past, ...(last ? [last] : [])])].sort((a, b) => a - b)
  if (known.length === 1) return known[0]
  // 괄호 안의 번호가 앞선다: 「#10에 이어 수정 완료 (#20)」
  for (const form of [/\(#(\d+)\)/g, /#(\d+)/g]) {
    const said = new Set([...note.split('\n')[0]!.matchAll(form)].map((m) => Number(m[1])).filter((n) => known.includes(n)))
    if (said.size === 1) return [...said][0]
  }
  const list = known.map((n) => `#${n}`).join(' · ')
  throw new WorkbenchError(409, t(
    `어느 PR이 이 피드백을 고쳤는지 알 수 없어 아무것도 적지 않았습니다 (${list}). 답의 첫 줄에 고친 PR의 번호를 「수정 완료 (#번호)」로 밝혀 다시 보내세요. 이 피드백과 상관없는 PR의 번호는 적지 마세요`,
    `Which pull request fixed this feedback is not clear, so nothing was recorded (${list}). Name the one that fixed it in the first line of note, 「수정 완료 (#number)」, and send again. Do not name a pull request that has nothing to do with this feedback`))
}
