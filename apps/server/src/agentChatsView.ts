/** 대화를 바꾸지 않고 읽는 것 (agentChats.ts에서 나눔): 목록 · 하나 · 앱 밖에서 이어 보기 · 일하는 대화 · 다시 시작이 기다릴 대화 */
import fs from 'node:fs'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import type { Chat, ChatItem, ChatRow, QueueWhy, WorkState } from '@rw/core/contract/agentChats'
import { canShelve, chatBusy, type ChatHeld } from './chatShelf.js'
import { accountEnv } from './claudeAccounts.js'
import { inList } from './agentChatsList.js'
import { olderFile } from './agentChatOlder.js'
import { packFile } from './agentTidy.js'
import { noteGone } from './chatBackup.js'
import { interruptedCommands } from './agentInterrupted.js'
import { readJsonKeepingCorrupt } from './fsutil.js'
import { LIVE, rowOf, wireOf, type Stored } from './agentChatsBase.js'
import { AgentChatsRun } from './agentChatsRun.js'
import { COMMAND_GRACE_MS } from './restartHold.js'

/** 앱 안에서 답하는 중인 검토 · 단체방 구성원의 줄 */
const answering = (it: ChatItem): boolean => (it.kind === 'review' || it.kind === 'member') && it.text === undefined && !it.error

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

  // ---------- 저장 공간 정리 (명세 93, storageTidy.ts) ----------

  /** 지워도 되는지의 조건은 chatShelf.ts에 있다 (고위험 목록). 여기서는 대화 줄 밖의 것만 알려 준다 */
  private heldOf(c: Stored): ChatHeld { return { session: this.sessions.has(c.id), queued: this.queue.some((q) => q.id === c.id) } }
  /** 휴지통으로 보내도 되는 대화와 그 파일들 */
  shelved(): { id: string; title: string; files: string[] }[] {
    return [...this.chats.values()].filter((c) => canShelve(c, this.heldOf(c))).map((c) => ({ id: c.id, title: c.title, files: [this.fileOf(c.id), packFile(this.deps.dir, c.id), olderFile(this.deps.dir, c.id)].filter((f) => fs.existsSync(f)) }))
  }
  /** 목록에서 뺀다 (파일은 부르는 쪽이 옮긴다). 돌려준 함수는 다시 넣는다. 그 사이 쓰게 된 대화면 없음 */
  unlist(id: string): (() => void) | undefined {
    const c = this.chats.get(id)
    if (!c || !canShelve(c, this.heldOf(c))) return undefined
    this.chats.delete(id)
    noteGone(this.deps.dir, id) // 다시 넣으면 대화가 있으니 백업에서도 그대로 둔다 (agentShare.ts upload)
    return () => { if (!this.chats.has(id)) this.chats.set(id, c) }
  }
  /** 되살린 파일의 대화를 목록에 다시 넣는다. 보관하며 압축한 대화의 파일만 받는다 */
  takeBack(id: string): boolean {
    if (this.chats.has(id)) return false
    const c = readJsonKeepingCorrupt<Stored>(this.fileOf(id))
    if (!c || c.id !== id || !c.archived || !c.packed) return false
    this.chats.set(id, c)
    this.deps.notify(rowOf(c))
    return true
  }
  /** 에이전트가 열려 있거나 도는 대화들의 작업 폴더 (그 꾸러미는 쓰는 중이다) */
  busyFolders(): string[] {
    return [...new Set([...this.chats.values()].filter((c) => chatBusy(c, this.heldOf(c))).map((c) => this.cwdOf(c)))]
  }

  /**
   * 다시 시작이 기다릴 대화 (11/28): running = 차례가 도는 대화, background = 차례는 끝났지만 뒤에서 명령(계산 등)이 도는 대화.
   * command = running 가운데 지금 명령의 결과를 기다리는 대화: 다시 켜면 「끊긴 명령」이 될 것이 있는 대화다 (agentInterrupted.ts와 같은 판단).
   * 허락 · 계획 카드를 기다리는 대화는 세지 않는다: 다시 켜도 카드가 남고 답하면 이어 간다 (agentAskRestore.ts)
   * 에이전트 백그라운드 실행기 아래의 대화도 세지 않는다: 다시 켜도 차례와 계산이 이어진다 (명세 162). 앱 안에서 도는 것만 센다:
   * tools = 앱 도구가 도는 대화 (도구마다 COMMAND_GRACE_MS까지), 그 대화에서 답하는 중인 검토 · 단체방 구성원은 전처럼 running
   */
  restartHolds(): { running: number; background: number; command: number; tools: number } {
    let running = 0, background = 0, command = 0, tools = 0
    for (const c of this.chats.values()) {
      const s = this.sessions.get(c.id)
      if (c.keep && (s?.keeper || s?.joining) && !(c.state === 'running' && c.items.some(answering))) {
        if ([...this.toolRuns.get(c.id) ?? []].some((r) => Date.now() - r.at < COMMAND_GRACE_MS)) tools++
        continue
      }
      // 뒤에서 명령이 도는 대화는 차례가 돌든 아니든 계산 쪽으로 센다 (11/29 검토): 차례로만 세면 상한 뒤 다시 시작해 그 계산이 끊긴다
      if (c.live && (c.tasks ?? 0) > 0) background++
      else if (c.state === 'running') { running++; if (interruptedCommands(c.items).length) command++ }
    }
    return { running, background, command, tools }
  }
  /**
   * 도는 차례나 뒤에서 도는 계산이 있는 대화 수. 다시 켜도 이어지는 것까지 센다: 「쉬는 때」의 판단 (명세 162).
   * 기다려도 붙을 수 없는 대화는 세지 않는다: 「멈춤」을 누를 때까지 끝나지 않아, 세면 저절로 다시 켜기를 끝없이 미룬다
   */
  workingNow(): number { return [...this.chats.values()].filter((c) => !this.sessions.get(c.id)?.stuck && ((c.state === 'running' && !this.joinShown(c)) || (c.live && (c.tasks ?? 0) > 0))).length }

  /** 대화마다 지금 도는 앱 도구와 시작한 때 */
  private readonly toolRuns = new Map<string, Set<{ at: number }>>()
  /** 앱 도구 하나를 돌리는 동안 적어 둔다 (routes/agentChats.ts mcpFor). id가 없으면 중앙 대화의 도구다 */
  async duringTool<T>(chat: string | undefined, run: () => T | Promise<T>): Promise<T> {
    const id = chat ?? [...this.chats.values()].find((c) => c.rid === CENTRAL_RID && this.sessions.has(c.id))?.id
    if (!id) return run()
    const runs = this.toolRuns.get(id) ?? new Set(), mark = { at: Date.now() }
    this.toolRuns.set(id, runs.add(mark))
    try { return await run() } finally { runs.delete(mark); if (!runs.size) this.toolRuns.delete(id) }
  }
}
