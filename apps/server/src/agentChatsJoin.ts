/**
 * 백그라운드 실행기에 다시 붙는 동안의 대화 (명세 162 PR 4, agentChatsRun.ts의 run이 쓴다).
 * 실행기가 살아 있는데 답이 늦으면 붙을 때까지 기다린다(agentKeeper.ts attachKeeper). 그동안에도 대화는 돌던 상태 그대로이고,
 * 보낸 말은 「다음에 보냄」(pending)에 두었다가 붙은 뒤에 넘긴다: 붙기 전에 앱이 꺼져도 말을 잃지 않게
 */
import type { ChatItem } from '@rw/core/contract/agentChats'
import { t } from './i18n.js'
import type { Turn } from './agentRun.js'
import { CC_COMMAND, turnOf } from './agentPrompts.js'
import { keyOf, LIVE, now, RENEW, type Session, showQueued, type Stored } from './agentChatsBase.js'
import { AgentChatsTurns } from './agentChatsTurns.js'
import type { Keep } from './agentKeep.js'

const WAITING = () => t('에이전트의 답이 늦어 다시 잇는 중입니다. 돌던 일은 끊지 않고 기다립니다', 'The agent is slow to answer. Reconnecting without stopping its work')

export abstract class AgentChatsJoin extends AgentChatsTurns {
  /** 다시 붙기를 시작한다. 붙기 전에 에이전트를 닫으면(보관 · 환경 바뀜 등) 붙기도 그만둔다 */
  protected joinStart(s: Session, abort: AbortController): void { s.joining = () => abort.abort(RENEW) }

  /** 살아 있는 실행기가 답하지 않아 기다린다(true) · 기다리다 붙었다(false). 기다림은 앱이 갑자기 꺼진 것이 아니므로 그 수에서 뺀다 */
  protected joinWait(c: Stored, keep: Keep, waiting: boolean): void {
    if (waiting) {
      delete keep.tries
      if (!this.waitLine(c)) { this.push(c, { kind: 'notice', at: now(), text: WAITING() }); return }
    } else {
      keep.tries = 1
      this.joinLine(c, true)
    }
    this.touch(c)
  }
  private waitLine(c: Stored): Extract<ChatItem, { kind: 'notice' }> | undefined {
    return c.items.find((it): it is Extract<ChatItem, { kind: 'notice' }> => it.kind === 'notice' && it.text === WAITING())
  }
  /** 「다시 잇는 중」 줄을 끝난 말로 바꾼다 */
  protected joinLine(c: Stored, ok: boolean): void {
    const it = this.waitLine(c)
    if (it) it.text = ok ? t('답이 늦던 에이전트에 다시 이었습니다', 'Reconnected to the agent that was slow to answer') : t('답이 늦던 에이전트에 다시 잇지 못했습니다', 'Could not reconnect to the agent that was slow to answer')
  }

  /** 다시 붙는 동안 보낸 말을 넘긴다. 붙었고(opened) 실행기가 입력을 받을 수 있을 때(control) 한 번 */
  protected joinDeliver(c: Stored, s: Session): void {
    const queued = c.pending
    if (!queued?.length || s.renew || s.left || s.inbox.closed) return
    if (LIVE.has(c.state)) {
      // 도는 차례에 섞어 읽을 수 있는 말만 앞에서부터. 명령 · 댓글 · 기록의 글과 그 뒤의 말은 send와 같이 차례 뒤로
      if (s.stale || s.key !== keyOf(c) || !this.sameFolders(c, s)) return
      const shown = c.items.flatMap((it) => (it.kind === 'user' && it.queued ? [it] : [])).slice(-queued.length)
      let n = 0
      for (const p of queued) {
        const turn: Turn = p
        if (p.apart || CC_COMMAND.test(p.prompt.trim()) || shown[n]?.comment || s.later?.(turn) || !this.pushNoted(c, s, p)) break
        if (shown[n]) shown[n]!.mid = true
        n++
      }
      if (!n) return
      c.pending = queued.slice(n)
    } else {
      if (this.settled(c)) { this.fitAccount(c); this.fitTrust(c) }
      if (s.inbox.closed) return // 권한이 좁아져 닫았다: 닫히면(finish) 새로 연 에이전트가 읽는다
      if (s.key !== keyOf(c) || !this.sameFolders(c, s)) { this.close(s); return }
      const { rest, prompt, images, typed } = turnOf(queued), apart = queued[0]!.apart
      if (!this.pushNoted(c, s, { prompt, ...(images.length && { images }), ...(typed && { typed: true }), ...(apart && { apart }) })) return
      if (s.idle) { clearTimeout(s.idle); s.idle = undefined }
      c.state = 'running'
      delete c.stoppedBy
      c.pending = rest
    }
    s.last = Date.now()
    showQueued(c, c.pending.length)
    if (!c.pending.length) delete c.pending
    this.touch(c)
  }

  /** 스위치를 끈 뒤: 하던 차례를 마치면 실행기 아래의 에이전트를 닫는다 (뒤에서 도는 계산이 있으면 그 뒤에) */
  protected override turnEnd(c: Stored, s: Session, state: 'idle' | 'stopped' = 'idle'): void {
    if (s.keeper && this.deps.keeper?.on() === false) s.stale = true
    super.turnEnd(c, s, state)
  }
}
