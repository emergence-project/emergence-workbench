// 「의견 보내기」의 의견을 담당 대화에 넣는다 (명세 107 C7, 규칙은 명세 102 절 7 · 8).
// - 10초 동안 모아 한 번에 보낸다(중앙의 묶음과 같은 값). 대화가 일하는 중이면 차례가 끝난 뒤에 보낸다.
// - 대화에 넣는 데 성공했을 때만 sent-at을 적는다. 받을 대화가 없거나(맡은 대화 없음 · 보관 · 끝남) 사용자가 멈춰 두었으면 깨우지 않고, 새 대화를 열지 않는다.
// - 기다리는 것은 메모리에만 둔다: 앱이 다시 켜지면 sent-at이 없는 의견은 「의견 전달 못 함」으로 남고, 사용자가 다시 보낸다.
import { LIBRARY_RID } from '@rw/core'
import type { OpinionDelivery, Task } from '@rw/core/contract/tasks'
import type { AgentChats } from './agentChats.js'
import { LIVE } from './agentChatsBase.js'
import { t as tl } from './i18n.js'
import { writesFormat2 } from './taskFormat2.js'
import { unsentOpinions } from './taskUnsent.js'
import { markSent } from './taskVerdict.js'
import { readTask } from './tasks.js'
import type { Workbench } from './workbench.js'

export const OPINION_BUNDLE_MS = 10_000

/** 대화에 보일 글과 에이전트에게 넘길 글(도구 안내처럼 영어) */
export function opinionsMessage(t: Task, opinions: ReturnType<typeof unsentOpinions>): { shown: string; prompt: string } {
  const shown = [tl(`의견 보내기 (${t.title})`, `Comments (${t.title})`), ...opinions.map((o) => `${o.id}: ${o.reason}`)].join('\n\n').slice(0, 20_000)
  const prompt = [
    `The user read your report on task ${t.id} and sent back ${opinions.length === 1 ? 'one claim' : `${opinions.length} claims`} with comments.`,
    ...opinions.map((o) => `${o.id}: ${o.statement}\nThe user's comment:\n${o.reason}`),
    'Read the task again with read_task (keep reportHash), do what the comments ask, and report with report_task: revise each claim with claims.update, or answer it with a new claim (claims.add with replaces). Only the user judges claims.',
  ].join('\n\n')
  return { shown, prompt }
}

export class TaskOpinions {
  private timers = new Map<string, NodeJS.Timeout>()
  constructor(private readonly chats: () => Pick<AgentChats, 'list' | 'send' | 'stoppedByUser'> | undefined, private readonly wbOf: (rid: string) => Workbench, private readonly bundleMs = OPINION_BUNDLE_MS) {}

  /** 의견을 받을 대화: 이 컴퓨터의 이 프로젝트 대화이고 보관하지 않은 것만 */
  private receiver(rid: string, t: Task) {
    const row = t.v2?.chat ? this.chats()?.list().find((c) => c.id === t.v2?.chat) : undefined
    // 라이브러리의 작업은 짝 저장소의 대화가 맡는다 (taskStart.ts ChatAt)
    return row && (row.rid === rid || (rid === LIBRARY_RID && row.scope.also?.includes(rid))) && !row.archived ? row : undefined
  }

  /** 지금 이 작업의 의견이 어디까지 갔나 */
  state(rid: string, t: Task): OpinionDelivery {
    if (!unsentOpinions(t).length) return 'none'
    const chat = this.receiver(rid, t)
    if (!chat) return 'no-chat'
    if (this.chats()?.stoppedByUser(chat.id)) return 'stopped'
    return this.timers.has(`${rid}/${t.id}`) ? 'waiting' : 'unsent'
  }

  /** 모으기 시작한다. 이미 모으는 중이면 그 묶음에 든다 */
  queue(rid: string, id: string): void {
    const key = `${rid}/${id}`
    if (this.timers.has(key)) return
    const timer = setTimeout(() => { this.timers.delete(key); this.send(rid, id) }, this.bundleMs)
    timer.unref()
    this.timers.set(key, timer)
  }

  /** 모은 의견을 한 번에 보낸다. 동기다: 보내기와 sent-at 적기 사이에 다른 쓰기가 끼지 않는다 */
  send(rid: string, id: string): void {
    const key = `${rid}/${id}`
    clearTimeout(this.timers.get(key)); this.timers.delete(key)
    try {
      const wb = this.wbOf(rid)
      const t = readTask(wb, id)
      const opinions = unsentOpinions(t)
      const chat = this.receiver(rid, t)
      // 스위치를 끈 저장소에는 sent-at을 적지 못하니 보내지도 않는다
      if (!opinions.length || !chat || !writesFormat2(wb)) return
      if (this.chats()?.stoppedByUser(chat.id)) return
      if (LIVE.has(chat.state)) { this.queue(rid, id); return }
      const m = opinionsMessage(t, opinions)
      this.chats()?.send(chat.id, { text: m.shown }, m.prompt)
      markSent(wb, id, opinions.map((o) => o.id))
    } catch (e) { console.warn(`task opinions not delivered: ${id}: ${e instanceof Error ? e.message : String(e)}`) }
  }

  close(): void { for (const t of this.timers.values()) clearTimeout(t); this.timers.clear() }
}
