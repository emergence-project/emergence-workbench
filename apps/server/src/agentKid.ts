// 중앙 대화가 보는 하위 대화 한 줄 (agentCentral.ts에서 옮김): 열린 허락 카드 · 크리티컬 판정 · 줄 만들기
import { APP_RID, type CentralKid, type ChatItem } from '@rw/core/contract/agentChats'
import type { Stored } from './agentChats.js'
import { kidReport, lastReport, nudgedLast } from './agentCentralDigest.js'
import { openCards } from './agentChatsBase.js'
import { crashesOf, lastCrash } from './agentCrash.js'
import { touchesSecret } from '@rw/core'
import { CRITICAL, type Critical } from './critical.js'

export type Ask = Extract<ChatItem, { kind: 'ask' }>

/**
 * 하위 대화가 기다리는 카드: 기다리는 중이면 허락 · 계획 카드(마지막 것), 아니면 열린 시안 카드.
 * 시안 카드는 차례가 돌든(다른 카드에 답한 뒤) 끝났든 사용자가 답할 때까지 기다린다 (11/30, agentMockupAsk.ts)
 */
export function waitingCard(c: Stored): Ask | undefined {
  const { other, mockup } = openCards(c.items)
  return (c.state === 'waiting' ? other : undefined) ?? (c.archived ? undefined : mockup)
}

/**
 * 그 허락이 크리티컬하면 그 까닭 (CRITICAL 가운데 하나). 연구 프로젝트에서 고치기는 노트 변경이라 크리티컬.
 * 「외부」 카드는 판정이 적은 까닭(critical)을 따른다 (11/30 사용자 결정 「네트워크만 크리티컬」): 네트워크 · 시스템 프로그램은 외부로 내보내기,
 * 합치기 · 다시 시작 · 지우기 · 돈 · 계정 · git 내부는 그 이름, 작업 폴더 밖 읽기 · 임시 폴더 쓰기 때문에만 묻는 카드(none)는 중앙이 답한다(agentOutside.ts).
 * 까닭이 없는 옛 「외부」 카드는 전처럼 외부로 내보내기다
 */
export function criticalOf(a: Ask, kid: Pick<Stored, 'rid'>): Critical | undefined {
  const of = (key: Critical['key']) => CRITICAL.find((x) => x.key === key)
  if (a.does === 'delete') return of('delete')
  if (a.critical && a.critical !== 'none') return of(a.critical)
  // none 이어도 아래의 비밀 · 크리티컬 낱말은 그대로 본다 (11/30 검토: 폴더 밖 경로를 붙였다고 덜 크리티컬해지지 않게)
  if (a.does === 'outside' && a.critical !== 'none') return of('outside')
  if (kid.rid !== APP_RID && a.does === 'edit') return of('notes')
  // 비밀이 든 곳 읽기는 계정 일이다. 웹 보기는 검색어의 낱말(token · cost)로 크리티컬하게 보지 않는다 (11/23)
  if (touchesSecret(a.summary)) return of('money')
  if (a.does === 'web' || /^Web(Search|Fetch)$/.test(a.tool)) return undefined
  const s = `${a.tool} ${a.summary}`
  return CRITICAL.find((x) => x.re.test(s))
}

/** 하위 대화 한 줄 */
export function kidOf(c: Stored): CentralKid {
  const a = waitingCard(c)
  const wait = a && (a.mockup ? 'mockup' : a.plan !== undefined ? 'plan' : 'ask')
  const crit = a && criticalOf(a, c)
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
