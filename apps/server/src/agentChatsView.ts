/** 대화를 바꾸지 않고 읽는 것 (agentChats.ts에서 나눔): 목록 · 하나 · 앱 밖에서 이어 보기 · 일하는 대화 · 다시 시작이 기다릴 대화 */
import fs from 'node:fs'
import type { Chat, ChatRow, QueueWhy, WorkState } from '@rw/core/contract/agentChats'
import { accountEnv } from './claudeAccounts.js'
import { inList } from './agentChatsList.js'
import { interruptedCommands } from './agentInterrupted.js'
import { LIVE, rowOf, wireOf } from './agentChatsBase.js'
import { AgentChatsRun } from './agentChatsRun.js'

export abstract class AgentChatsView extends AgentChatsRun {
  /** 줄 선 대화들의 까닭 (줄은 하나라 모두 같다). 다시 시작을 기다리는 것이면 없다 */
  protected queueWhy(): QueueWhy | undefined {
    const r = this.deps.holding?.() ? undefined : this.roomNow()
    return r && !r.ok ? r.why : undefined
  }
  /** 줄 선 까닭에 업데이트 기다림까지. restart = 앱이 다시 시작하기를 기다림 */
  protected waitWhy(): QueueWhy | 'restart' | undefined { return this.deps.holding?.() ? 'restart' : this.queueWhy() }
  /** 지금 도는 수 · 줄 선 수와 까닭 (읽기만, routes/settingsNow.ts). 도는 수는 동시 실행 수로 세는 것이다 */
  loadView(): { running: number; queued: number; why?: QueueWhy | 'restart' } {
    const queued = this.queue.length
    const why = queued ? this.waitWhy() : undefined
    return { running: this.loadNow().live, queued, ...(why && { why }) }
  }
  private toldWhy?: QueueWhy
  /** 줄 선 까닭이 바뀌었으면(메모리 → CPU) 화면에 알린다. 여유를 다시 잴 때마다 부른다 */
  tellQueue(): void {
    const why = this.queueWhy()
    if (why === this.toldWhy) return
    this.toldWhy = why
    for (const q of this.queue) { const c = this.chats.get(q.id); if (c) this.deps.notify(rowOf(c)) }
  }

  /** also: 이 프로젝트를 함께 보는 대화(scope.also)도 넣는다 (에이전트 칸 목록, 명세 59) */
  list(rid?: string, also = false): ChatRow[] {
    const at = new Map(this.queue.map((q, i) => [q.id, i + 1])) // 줄 선 차례 (목록의 「대기 n번째」)
    const why = at.size ? this.queueWhy() : undefined
    return [...this.chats.values()].filter((c) => inList(c, rid, also)).sort((a, b) => b.updated.localeCompare(a.updated)).map((c) => ({ ...rowOf(c), ...(c.state === 'queued' && at.has(c.id) && { queue: at.get(c.id), ...(why && { queueWhy: why }) }) }))
  }
  get(id: string): Chat {
    const c = this.must(id), why = c.state === 'queued' ? this.queueWhy() : undefined
    return { ...wireOf(c), ...(why && { queueWhy: why }) }
  }

  /** 앱 밖에서 이어 보기 (11/30 「이 대화」 기본정보의 Finder · 터미널 단추): 작업 폴더, Claude Code 세션, 그 계정의 환경 변수. 이 컴퓨터의 대화만 */
  outsideOf(id: string): { dir: string; session?: string; agent: string; running: boolean; env: Record<string, string> } {
    const c = this.must(id)
    // 따로 둔 작업 폴더를 치웠으면 저장소 · 설정 폴더로 대신하지 않는다: 엉뚱한 폴더를 열고 그 세션도 찾지 못한다 (11/30 검토). 빈 값이면 라우트가 404
    const dir = c.worktree && !fs.existsSync(c.worktree) ? '' : this.cwdOf(c)
    return { dir, ...(c.sessionId && { session: c.sessionId }), agent: c.agent, running: c.state === 'running', env: accountEnv(this.deps.accounts, c) }
  }

  work(): WorkState {
    return { chats: [...this.chats.values()].filter((c) => LIVE.has(c.state)).map((c) => ({ id: c.id, rid: c.rid, title: c.title, state: c.state, scope: c.scope, claims: c.claims })) }
  }

  /**
   * 다시 시작이 기다릴 대화 (11/28): running = 차례가 도는 대화, background = 차례는 끝났지만 뒤에서 명령(계산 등)이 도는 대화.
   * command = running 가운데 지금 명령의 결과를 기다리는 대화: 다시 켜면 「끊긴 명령」이 될 것이 있는 대화다 (agentInterrupted.ts와 같은 판단).
   * 허락 · 계획 카드를 기다리는 대화는 세지 않는다: 다시 켜도 카드가 남고 답하면 이어 간다 (agentAskRestore.ts)
   */
  restartHolds(): { running: number; background: number; command: number } {
    let running = 0, background = 0, command = 0
    for (const c of this.chats.values()) {
      // 뒤에서 명령이 도는 대화는 차례가 돌든 아니든 계산 쪽으로 센다 (11/29 검토): 차례로만 세면 상한 뒤 다시 시작해 그 계산이 끊긴다
      if (c.live && (c.tasks ?? 0) > 0) background++
      else if (c.state === 'running') { running++; if (interruptedCommands(c.items).length) command++ }
    }
    return { running, background, command }
  }
}
