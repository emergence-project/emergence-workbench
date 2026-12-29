/**
 * 피드백과 대화의 연결 (명세 155): 피드백의 「관련 대화」, 앱 고치기 대화의 「관련 피드백」, 만든 대화의 보관(agentFeedbackTick.ts)이 이 함수 하나를 쓴다.
 * 새로 저장하는 것은 없다. 대화에 적힌 맡은 피드백 · PR 번호와, 맡은 대화의 작업 목록에서 찾는다.
 * - 맡음(owner): 처리 기록을 적는 대화 (keysOf, 옛 묶음 대화는 모두)
 * - 만듦(maker): 처리 기록의 결과(commit)나 기다리는 PR(waits_pr)을 낸 대화, 맡은 대화가 작업 목록으로 그 피드백의 일을 맡긴 대화 (PR을 열기 전에도)
 */
import type { FeedbackLink } from '@rw/core/contract/feedback'
import type { Stored } from './agentChatsStored.js'
import { noteOf } from './agentWork.js'
import type { FeedbackListItem } from './feedback.js'
import { approvedAll, keysOf } from './feedbackGroups.js'

/** 연결을 찾는 데 보는 대화의 칸. 다른 컴퓨터의 대화는 올린 줄(ChatRow)이라 앞선 PR과 작업 목록이 없다: 맡은 피드백과 지금 PR로만 잇는다 */
export type LinkedChat = Pick<Stored, 'id' | 'title' | 'scope' | 'updated' | 'feedback' | 'bundle' | 'pr'> & Partial<Pick<Stored, 'lastMerged' | 'olderMerged' | 'work'>>

/** 이 대화가 앱 저장소에 낸 PR 모두 (앞선 것까지). 다른 앱을 고치는 대화의 번호는 이 저장소의 번호가 아니다 */
const prsOf = (c: LinkedChat): number[] => c.scope.app ? [] : [c.pr, c.lastMerged?.pr, ...(c.olderMerged ?? []).map((m) => m.pr)].flatMap((p) => p ? [p.number] : [])

/** 지금 처리가 가리키는 PR: 결과와 기다리는 PR. 지난 판(revised)의 PR은 보지 않는다 */
function prsIn({ status: st }: Pick<FeedbackListItem, 'status'>): number[] {
  // 기다리던 PR이 합쳐진 뒤에도 새 처리를 적기 전까지는 그 PR이다. 두 컴퓨터의 기록을 합치면 새 처리 옆에 옛 waited_pr이 남을 수 있다 (core feedback-buckets.ts waitOver와 같은 규칙)
  const over = st?.waited_pr, waited = over?.state === 'merged' && !(st?.handled_at && st.handled_at > over.at) ? over.number : undefined
  return [Number(/^#(\d+)$/.exec(st?.commit ?? '')?.[1]), st?.waits_pr, waited].filter((n): n is number => !!n)
}

/** 피드백마다 맡은 대화 먼저, 그다음 만든 대화를 최근 것부터. 한 대화가 둘 다이면 맡음 한 줄 */
export function feedbackLinks(chats: readonly LinkedChat[], items: readonly Pick<FeedbackListItem, 'key' | 'status'>[]): FeedbackLink[] {
  const recent = [...chats].sort((a, b) => b.updated.localeCompare(a.updated))
  const owners = new Map<string, LinkedChat[]>(), makers = new Map<number, LinkedChat[]>()
  const add = <K,>(m: Map<K, LinkedChat[]>, k: K, c: LinkedChat) => { const at = m.get(k); if (at) at.push(c); else m.set(k, [c]) }
  for (const c of recent) {
    for (const k of new Set(keysOf(c))) add(owners, k, c)
    for (const n of new Set(prsOf(c))) add(makers, n, c)
  }
  /** 맡은 대화가 작업 목록으로 맡긴 대화: 피드백 키 → 대화 id */
  const handed = new Map<string, Set<string>>()
  for (const c of new Set([...owners.values()].flat())) {
    const mine = keysOf(c)
    for (const x of noteOf(c)?.items ?? []) {
      const key = x.links?.feedback
      if (!key || !mine.includes(key)) continue
      const ids = handed.get(key) ?? new Set<string>()
      for (const k of x.chats ?? []) ids.add(k.id)
      handed.set(key, ids)
    }
  }
  return items.flatMap((e) => {
    const own = owners.get(e.key) ?? [], prs = prsIn(e), ids = handed.get(e.key)
    const made = recent.length && (prs.length || ids?.size) ? recent.filter((c) => !own.includes(c) && (ids?.has(c.id) || prs.some((n) => makers.get(n)?.includes(c)))) : []
    const link = (role: FeedbackLink['role']) => (c: LinkedChat): FeedbackLink => ({ key: e.key, chat: c.id, title: c.title, role })
    return [...own.map(link('owner')), ...made.map(link('maker'))]
  })
}

/** 만듦으로 이어진 피드백 가운데 사용자가 아직 승인하지 않은 것이 있는 대화들: PR이 앱에 들어와도 저절로 보관하지 않는다 (PR 2) */
export function makersWaiting(chats: readonly LinkedChat[], items: readonly FeedbackListItem[]): Set<string> {
  return new Set(feedbackLinks(chats, items.filter((e) => !approvedAll([e]))).flatMap((l) => l.role === 'maker' ? [l.chat] : []))
}
