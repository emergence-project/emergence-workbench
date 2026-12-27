// 중앙 대화가 보는 하위 대화 한 줄 (agentCentral.ts에서 옮김): 열린 허락 카드 · 크리티컬 판정 · 줄 만들기
import type { CentralKid, ChatItem } from '@rw/core/contract/agentChats'
import type { Stored } from './agentChats.js'
import { kidReport, lastReport, nudgedLast } from './agentCentralDigest.js'
import { waitCard } from './agentChatsBase.js'
import { crashesOf, lastCrash } from './agentCrash.js'
import { criticalCard, HEAVY_WHY, type CriticalWhy } from './critical.js'

export type Ask = Extract<ChatItem, { kind: 'ask' }>

/**
 * 하위 대화가 기다리는 카드: 목록(rowOf)과 같은 계산 (11/30). 기다리는 중이거나 멈춘 대화에 다시 켠 뒤 남은 허락 · 계획 카드,
 * 그 밖에 열린 시안 카드. 예전에는 기다리는 중만 보아 다시 켠 뒤 남은 계획 카드가 중앙에 「멈춤」으로 보였다
 */
export const waitingCard = (c: Stored): Ask | undefined => waitCard(c)

/** 그 허락이 크리티컬하면 그 까닭 (critical.ts criticalCard: 판정도 같은 함수로 본다). 무거운 카드(12/9)도 사용자만 답한다.
 * 읽지 못한 곳이 있는 외부 카드는 「읽지 못한 명령」의 꼴로 만들어져(critical.ts unreadShape) criticalCard가 거른다 (12/23) */
export const criticalOf = (a: Ask, kid: Pick<Stored, 'rid'>): CriticalWhy | undefined => criticalCard(a, kid.rid) ?? (a.heavy ? HEAVY_WHY : undefined)

/** 하위 대화 한 줄 */
export function kidOf(c: Stored): CentralKid {
  const a = waitingCard(c)
  const wait = a && (a.mockup ? 'mockup' : a.plan !== undefined ? 'plan' : 'ask')
  // 질문 카드도 사용자만 답한다 (12/27): 까닭이 없으면 중앙이 답할 허락으로 보인다
  const crit = a && (a.questions ? { ko: '질문' } : criticalOf(a, c))
  const own = kidReport(c.items)
  const report = own ?? lastReport(c.items)
  const crashes = c.state === 'error' && lastCrash(c.items) ? crashesOf(c.items).length : 0
  // 앱이 보고를 다시 부탁한 차례도 보고 없이 쉬며 끝남 (11/30): 사용자가 정할 일이 아니라 무채색 태그로만. 멈춤 · 오류로 끊긴 것은 빠진 것이 아니다
  const noReport = !own && c.state === 'idle' && nudgedLast(c.items)
  return {
    id: c.id, rid: c.rid, title: c.title, state: c.state, ...(wait && { wait }),
    ...(a && { ask: { id: a.id, ...(crit && { critical: crit.ko }) } }),
    ...(c.pr && { pr: { ...c.pr } }), ...(c.merged && { merged: c.merged }), ...(c.feedback && { feedback: c.feedback }), ...(c.bundle && { bundle: [...c.bundle] }),
    archived: !!c.archived, ...(c.summary && { summary: c.summary }), ...(report && { report }), ...(own && { reported: true }), updated: c.updated,
    ...(c.pr && c.ci && !c.merged && { ci: c.ci }), ...(c.todos.length && { todos: { done: c.todos.filter((x) => x.state === 'completed').length, total: c.todos.length } }), ...(crashes && { crashes }), ...(c.scope.app && { app: c.scope.app }), ...(noReport && { noReport }),
  }
}
