// 「의견 보내기」의 의견을 담당 대화에 넣는다 (명세 107 C7, 규칙은 명세 102 절 7 · 8).
// - 10초 동안 모아 한 번에 보낸다(중앙의 묶음과 같은 값). 대화가 일하는 중이면 차례가 끝난 뒤에 보낸다.
// - 맡은 대화가 없거나 보관 · 삭제되었으면 프로젝트의 주 대화가 받는다 (12/26).
// - 대화에 넣는 데 성공했을 때만 sent-at을 적는다. 받을 대화가 없거나 사용자가 멈춰 두었으면 깨우지 않고, 새 대화를 열지 않는다.
// - 「승인하고 시작」(startPlan, 12/28)도 같은 대화가 받는다. 모으지 않고 바로 보낸다.
// - 기다리는 것은 메모리에만 둔다: 앱이 다시 켜지면 sent-at이 없는 의견은 「의견 전달 못 함」으로 남고, 사용자가 다시 보낸다.
import type { ChatRow } from '@rw/core/contract/agentChats'
import type { OpinionDelivery, Task } from '@rw/core/contract/tasks'
import type { AgentChats } from './agentChats.js'
import { LIVE } from './agentChatsBase.js'
import { t as tl } from './i18n.js'
import { writesFormat2 } from './taskFormat2.js'
import { holderOf, mainOf } from './taskHolder.js'
import { readFormat2 } from './taskReport2.js'
import { unsentOpinions } from './taskUnsent.js'
import { markSent } from './taskVerdict.js'
import { readTask } from './tasks.js'
import { WorkbenchError, type Workbench } from './workbench.js'

export const OPINION_BUNDLE_MS = 10_000

/** 맡은 대화가 없어 주 대화가 받을 때 덧붙이는 안내 */
const mainNote = (id: string, what: string) => `No conversation holds this task, so you get ${what} as the project's main conversation. Do short work here, and pass id ${id} to task_read and taskId ${id} to task_report and task_run_add. For longer work, hand the task to a sub-conversation: chat_open with taskId ${id}.`

/** 「승인하고 시작」에서 대화에 보일 글과 에이전트에게 넘길 글 */
function startMessage(t: Task, toMain: boolean): { shown: string; prompt: string } {
  const prompt = [
    `The user approved the plan of task ${t.id} ("${t.title}") and asks you to start the work now.`,
    ...(toMain ? [mainNote(t.id, 'the start')] : []),
    'Read the task again with task_read: section 1 holds the approved goal, done condition and plan, and it is locked now. Carry the plan through to the done condition. Log each calculation, formal check or build with task_run_add, and report with task_report.',
  ].join('\n\n')
  return { shown: tl(`계획을 승인했습니다. 시작해 주세요. (${t.title})`, `Plan approved. Please start. (${t.title})`), prompt }
}

/** 대화에 보일 글과 에이전트에게 넘길 글(도구 안내처럼 영어). toMain = 맡은 대화가 없어 주 대화가 받는다 */
export function opinionsMessage(t: Task, opinions: ReturnType<typeof unsentOpinions>, toMain = false): { shown: string; prompt: string } {
  const shown = [tl(`의견 보내기 (${t.title})`, `Comments (${t.title})`), ...opinions.map((o) => `${o.id}: ${o.reason}`)].join('\n\n').slice(0, 20_000)
  const prompt = [
    `The user read ${toMain ? 'the' : 'your'} report on task ${t.id} and sent back ${opinions.length === 1 ? 'one claim' : `${opinions.length} claims`} with comments.`,
    ...(toMain ? [mainNote(t.id, 'the comments')] : []),
    ...opinions.map((o) => `${o.id}: ${o.statement}\n${o.edited ? '(The user has also rewritten this statement. The comment may be about the earlier wording.)\n' : ''}The user's comment:\n${o.reason}`),
    'Read the task again with task_read (keep reportHash), do what the comments ask, and report with task_report: revise each claim with claims.update, or answer it with a new claim (claims.add with replaces). Only the user judges claims.',
  ].join('\n\n')
  return { shown, prompt }
}

export class TaskOpinions {
  private timers = new Map<string, NodeJS.Timeout>()
  constructor(private readonly chats: () => (Pick<AgentChats, 'send' | 'stoppedByUser'> & { listAll(): ChatRow[] }) | undefined, private readonly wbOf: (rid: string) => Workbench, private readonly bundleMs = OPINION_BUNDLE_MS) {}

  /** 의견을 받을 대화: 맡은 대화, 없으면 주 대화. 다른 컴퓨터의 대화가 맡고 있으면 이 컴퓨터에서는 보내지 못한다 */
  private receiver(rid: string, t: Task) {
    const rows = this.chats()?.listAll() ?? [], holder = holderOf(rows, rid, t)
    return holder?.machine ? undefined : holder ?? mainOf(rows, rid)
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
      const m = opinionsMessage(t, opinions, chat.id !== t.v2?.chat)
      this.chats()?.send(chat.id, { text: m.shown }, m.prompt)
      markSent(wb, id, opinions.map((o) => o.id))
    } catch (e) { console.warn(`task opinions not delivered: ${id}: ${e instanceof Error ? e.message : String(e)}`) }
  }

  /**
   * 「승인하고 시작」 (12/28): 1절을 승인한 뒤(save) 작업을 받을 대화에 시작하라고 한 번 보낸다. 사용자가 그 대화에 직접 말한 것과 같다: 멈춘 대화도 다시 시작한다.
   * 받을 대화가 없거나 이미 승인한 계획이면 아무것도 적지 않고 거절한다. 승인을 적은 뒤 보내지 못했으면 started: false
   */
  startPlan(rid: string, id: string, save: () => Task): { task: Task; started: boolean } {
    const t = readFormat2(this.wbOf(rid), id)
    if (t.v2.closed) throw new WorkbenchError(409, tl('닫은 작업입니다. 다시 연 뒤에 시작하세요.', 'This task is closed. Reopen it, then start.'))
    if (t.v2.planBy === 'user') throw new WorkbenchError(409, tl('이미 승인한 계획입니다. 시작은 오른쪽 에이전트 칸에서 말해 주세요.', 'The plan is already approved. Ask for the start in the agent panel on the right.'))
    const chat = this.receiver(rid, t)
    if (!chat) throw new WorkbenchError(409, tl('시작할 대화가 이 컴퓨터에 없습니다. 「계획 승인」만 하고, 시작은 대화에서 말해 주세요.', 'No conversation on this computer can start this task. Approve the plan only, and ask for the start in a conversation.'))
    const task = save()
    try {
      const m = startMessage(task, chat.id !== t.v2.chat)
      this.chats()?.send(chat.id, { text: m.shown }, m.prompt)
      return { task, started: true }
    } catch (e) {
      console.warn(`task start not delivered: ${id}: ${e instanceof Error ? e.message : String(e)}`)
      return { task, started: false }
    }
  }

  close(): void { for (const t of this.timers.values()) clearTimeout(t); this.timers.clear() }
}
