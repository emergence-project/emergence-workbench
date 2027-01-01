/** 에이전트 대화: 차례를 돌리는 run(agentChatsRun.ts)의 앞뒤 일. 검토 · 거두기 · 제목 · 권한 좁힘 · 차례가 끝난 뒤 (agentChatsRun.ts에서 나눔) */
import crypto from 'node:crypto'
import { CENTRAL_RID, type Reviewer } from '@rw/core/contract/agentChats'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import { inGitBox } from './gitBox.js'
import { reviewersOf, type AgentSettings } from '@rw/core'
import { fillReview, reviewersFor, reviewJobs, shutWhy } from './agentReviewers.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import type { Turn } from './agentRun.js'
import { AgentChatsFolders } from './agentChatsFolders.js'
import { CC_COMMAND, turnOf } from './agentPrompts.js'
import { nameByAgent, needsTitle } from './agentChatTitle.js'
import { applyNarrow, narrowNote, noteChange } from './agentTrustNarrow.js'
import { splitFixMark } from './recordFix.js'
import { type Session, showQueued, type Stored, keyOf, now, rowOf, wireOf } from './agentChatsBase.js'
import { recordFailed } from './agentOriginAsks.js'
import { type MessageState, messageStateOf, withdrawFrom } from './agentChatsWithdraw.js'

/** 차례의 앞뒤에서 하는 일 */
export abstract class AgentChatsTurns extends AgentChatsFolders {
  /**
   * 에이전트가 터미널 출력을 읽었다는 기록 (12/14 피드백 19:34 2단계 안 A, routes/terminal.ts): 그 도구 줄(terminal_read)의 요약을
   * 「터미널 출력 n줄 읽음 · 가린 줄 m」으로 바꾼다. 도구 줄이 없으면(앱 밖에서 부름) 새 줄로 남긴다
   */
  noteTerminalRead(id: string, summary: string): void {
    const c = this.must(id)
    const step = c.items.slice(-20).reverse().find((it): it is Extract<ChatItem, { kind: 'step' }> => it.kind === 'step' && it.tool === 'terminal_read' && !it.summary)
    if (step) { step.summary = summary; this.touch(c) } else this.push(c, { kind: 'step', at: new Date().toISOString(), tool: 'terminal_read', summary, done: true })
  }

  /** 앱이 보낸 지시 하나가 에이전트에게 읽혔는가 (12/9 #928 맡을 시간, agentChatsWithdraw.ts) */
  messageState(id: string, prompt: string, line: string): MessageState {
    return messageStateOf(this.chats.get(id), this.sessions.get(id), prompt, line)
  }

  /** 아직 읽지 않은 지시 하나를 거두고 그 줄 자리에 note를 남긴다 (12/9 #928, agentChatsWithdraw.ts). 거뒀는가를 돌려준다 */
  withdraw(id: string, prompt: string, line: string, note: string): boolean {
    const c = this.chats.get(id)
    const r = c ? withdrawFrom(c, this.queue, prompt, line, note) : 'kept'
    if (c && r === 'ended') this.finish(c, 'idle') // 다음 차례를 기다리던 다른 지시가 있으면 이어서 읽는다
    else if (c && r === 'cut') this.touch(c)
    return r !== 'kept'
  }

  /** 에이전트가 첫 답을 마치며 짓는 제목 (chat_title, 12/2 agentChatTitle.ts): 첫 줄 제목일 때 한 번만, 사용자가 바꾼 제목 · 준 제목은 그대로 */
  nameByAgent(id: string, title: string): Chat {
    const c = this.must(id)
    if (nameByAgent(c, title)) this.touch(c)
    return wireOf(c)
  }
  /** 아직 첫 줄 제목이라 에이전트가 지을 차례인가 (그때만 chat_title 도구를 준다) */
  naming(id: string): boolean { const c = this.chats.get(id); return !!c && needsTitle(c) }

  /** 다른 에이전트의 검토 (agentReviewers.ts): 검토자마다 따로 묻고 카드를 하나씩 붙인다. 격리에 든 폴더라 띄우지 않은 검토자는 카드에 까닭을 남긴다 (명세 168) */
  review(id: string, auto = false, by: readonly Reviewer[] = ['codex']): Chat {
    const c = this.must(id), cwd = this.cwdOf(c)
    const { ask, shut } = reviewersFor(by, c.agent ?? 'claude-code', this.deps, inGitBox(cwd))
    const free = ask.filter((a) => !c.items.some((it) => it.kind === 'review' && it.by === a.by && it.text === undefined && !it.error))
    if (!free.length) throw new WorkbenchError(409, t('이미 검토하는 중입니다', 'A review is already running'))
    const jobs = reviewJobs(c, free, this.chats.values(), (k) => this.must(k)) // 카드를 붙이기 전에
    if (!auto) for (const a of shut) this.push(c, { kind: 'review', at: now(), by: a, edits: jobs[0]!.edits, error: shutWhy([a]) })
    const reviews = jobs.map((a) => {
      const it: Extract<ChatItem, { kind: 'review' }> = { kind: 'review', at: now(), by: a.by, edits: a.edits, ...(a.reports && { reports: a.reports }), ...(a.closed && { textOnly: true }), ...(auto && { auto }) }
      this.push(c, it)
      return { it, done: fillReview(a.ask, a.prompt, a.closed ? this.deps.project(CENTRAL_RID).repo : cwd, it, this.reviewMs, () => this.touch(c)) }
    })
    void Promise.all(reviews.map((r) => r.done)).then(() => this.reviewsDone(c, reviews.map((r) => r.it))).catch((e: unknown) => console.error('review line', e))
    return wireOf(c)
  }

  /**
   * 사용자가 화면에서 멈춰 세워 둔 대화인가 (명세 107 C7: 작업의 의견이 이런 대화를 깨우지 않는다). 앱 재시작 · 에이전트 · 한도로 멈춘 것은 아니다.
   * 표시(stoppedBy)는 새 차례가 시작할 때 지운다. 차례가 끝날 때 지우면, 멈추는 신호 뒤에 「잘 끝남」이 늦게 온 차례에서 사라진다. 화면 · 다른 컴퓨터에는 보내지 않는다
   */
  stoppedByUser(id: string): boolean { const c = this.chats.get(id); return c?.state === 'stopped' && c.stoppedBy === 'user' }

  /**
   * 대기 중인 좁힘을 적용한다 (12/1 「시작 권한은 좁아질 때만 열린 대화도 따라감」, agentTrustNarrow.ts). 설정이 좁아졌을 때 적어 둔 칸만.
   * 쉬는 대화와 차례를 여는 때에만 부른다(도는 차례의 권한은 바꾸지 않는다). 낮췄으면 대화 기록에 옅은 줄, 에이전트에게 가는 다음 말에 안내,
   * 그리고 열린 에이전트를 닫는다: ctx는 열 때 write · mode가 굳으므로 옛 세션으로 도는 차례(스스로 이어 감 · 하위 에이전트 완료)가 없게. true = 바뀜
   */
  protected fitTrust(c: Stored): boolean {
    const n = applyNarrow(c)
    if (!n) return false
    c.items.push({ kind: 'narrowed', at: now(), ...n })
    c.trustNote = narrowNote(n)
    const s = this.sessions.get(c.id)
    if (s) this.close(s)
    return true
  }
  /** 에이전트에게 가는 말 앞에 붙일 권한 안내 (한 번만). 에이전트에게 넘기는 자리(run · pushNoted)에서만 꺼낸다: 보내다 실패해도 사라지지 않게 */
  protected takeTrustNote(c: Stored, prompt: string): string {
    const note = c.trustNote
    if (!note || CC_COMMAND.test(prompt.trim())) return prompt
    delete c.trustNote
    return `${note}\n\n${prompt}`
  }
  /** 열어 둔 에이전트에 지시를 넘긴다 (send). 닫혔으면 넘기지 않고 안내도 꺼내지 않는다 */
  protected pushNoted(c: Stored, s: Session, p: Turn & { typed?: boolean }): boolean {
    if (s.inbox.closed) return false
    ;(s.given ??= []).push(p.prompt)
    const prompt = this.replyPrompt(c, p.prompt, p.typed)
    return s.inbox.push({ ...p, prompt: this.takeTrustNote(c, prompt), ...(s.keeper && { uuid: crypto.randomUUID() }) })
  }
  /**
   * 설정이 바뀐 때 (설정 PUT · 서버 값 맞춤): prev → 지금 설정에서 좁아진 칸만 대화마다 대기 중인 좁힘으로 적고,
   * 쉬는 대화(보관하지 않은)는 바로 적용한다. 도는 대화 · 보관한 대화는 다음 차례를 열 때(run · send).
   * 돌려주는 수 = 이번 저장으로 좁아질 열린 대화 수 (화면의 「열린 대화 n개가 다음 차례부터 좁아집니다」)
   */
  syncTrust(prev: AgentSettings): number {
    const s = this.deps.settings?.()
    if (!s) return 0
    let n = 0
    for (const c of this.chats.values()) {
      const had = JSON.stringify(c.narrowTo ?? null)
      if (noteChange(c, prev, s) && !c.archived) n++
      const changed = had !== JSON.stringify(c.narrowTo ?? null)
      if (!c.archived && this.settled(c) && this.fitTrust(c)) { this.write(c); this.deps.notify(rowOf(c)) }
      else if (changed) this.write(c)
    }
    return n
  }
  /** 차례 하나가 잘 끝남: 쉬는 상태로 두고 에이전트는 열어 둔다. 설정을 바꿔 기다리는 지시가 있으면 닫고 다시 연다(finish) */
  protected turnEnd(c: Stored, s: Session, state: 'idle' | 'stopped' = 'idle'): void {
    c.state = state
    c.claims = []
    if (state === 'idle') delete c.restarts
    if (c.record && c.recordTurn) {
      // 멈춘 차례는 기록에 적지 않는다 (사용자가 이어 쓰거나 대화에서 이어 하면 다시 넘긴다)
      c.recordTurn = false
      if (state === 'idle') this.writeRecordAnswer(c)
    }
    this.settleOrigin(c, s, state)
    // 저절로 검토 (설정 › 에이전트 › 권한과 자동화 범위): 이번 차례에 파일을 고쳤으면 「검토자」로 고른 에이전트 가운데 일한 에이전트가 아닌 것이 검토한다 (명세 168, 그 전에는 Claude의 대화만).
    // 검토자가 없거나 이 컴퓨터에서 쓸 수 없으면 건너뛰고, 끝난 차례는 여느 때처럼 사용자 차례로 남는다 (12/1 사용자 결정 「다른 에이전트가 없으면 나에게 묻는다」)
    const settings = this.deps.settings?.()
    const by = settings ? reviewersOf(settings).filter((a) => a !== 'gemini' || this.deps.geminiForNew?.() !== false) : []
    // 마지막 말과 마지막 저절로 한 검토 가운데 뒤의 것부터 본다: 뒤에서 돌던 명령이 끝나 새 말 없이 다시 쉬어도, 이미 검토한 고침을 또 검토하지 않는다
    const from = c.items.map((x) => x.kind === 'user' || (x.kind === 'review' && !!x.auto)).lastIndexOf(true)
    if (state === 'idle' && settings?.review === 'edits' && by.length && c.items.slice(from + 1).some((x) => x.kind === 'edit')) try { this.review(c.id, true, by) } catch { /* 검토 중이거나 쓸 수 있는 검토자가 없으면 건너뜀 */ }
    // 차례가 끝나 쉬게 된 대화: 도는 동안 좁아진 설정을 이제 맞춘다 (다음 차례는 새 값으로, send가 에이전트를 다시 연다)
    // 읽지 않은 지시(inbox에 남음 · SDK가 가져갔지만 아직 읽지 않음)가 있으면 같은 세션에서 이어 돌므로 낮추지 않고 대기로 둔다
    if (state === 'idle' && this.settled(c) && !s.inbox.size && !s.unread?.().length) this.fitTrust(c)
    this.touch(c)
    if (s.renew && this.jobsRun(c)) { this.next(); return } // 옛 벽의 계산이 끝나면 닫는다. 그동안 온 말은 줄을 선다
    if (state === 'idle' && !this.jobsRun(c)) s.keeper?.rest()
    if (state === 'idle' && this.passPending(c, s)) return
    if ((c.pending ?? []).length || (s.stale && this.settled(c))) { this.close(s); return }
    this.idleLater(c, s)
    this.next()
  }

  /**
   * 도는 차례에 읽지 못하는 에이전트(later)가 기다리게 한 말은 열어 둔 채 그대로 넘긴다.
   * 그 밖에 기다리던 말도 뒤에서 명령이 돌면, 닫지 않고 이 에이전트가 읽게 한다: 닫으면 그 명령이 끊긴다.
   * 환경이 바뀌어 기다린 말(명령이 끝나면 닫는다, stale)과 제 차례를 기다린 기록 글(apart, 12/28)이다
   */
  private passPending(c: Stored, s: Session): boolean {
    if (!c.pending?.length || !(s.later || this.jobsRun(c)) || s.key !== keyOf(c)) return false
    const moved = this.wallMoved(c, s), apart = c.pending[0]!.apart
    if (s.later ? s.stale || !this.sameFolders(c, s) : !moved && !apart) return false
    const { rest, prompt, images, typed } = turnOf(c.pending)
    if (!this.pushNoted(c, s, { prompt, ...(images.length && { images }), ...(typed && { typed: true }), ...(apart && { apart }) })) return false
    Object.assign(c, { pending: rest, state: 'running' }); if (moved) s.stale = true
    if (!rest.length) delete c.pending
    showQueued(c, rest.length)
    this.touch(c); return true
  }

  /** 이번 차례(마지막 내 지시 뒤)의 것과 주 에이전트의 마지막 글 */
  private lastTurn(c: Stored): { turn: ChatItem[]; text?: string } {
    let from = c.items.length; while (from > 0 && c.items[from - 1]!.kind !== 'user') from--
    const turn = c.items.slice(from)
    return { turn, text: [...turn].reverse().find((it): it is Extract<ChatItem, { kind: 'text' }> => it.kind === 'text' && !it.sub)?.text.trim() }
  }

  /** 기록 대화의 이번 차례 답: 주 에이전트의 마지막 글과 고친 곳 */
  protected writeRecordAnswer(c: Stored): void {
    if (!c.record || !this.deps.recordAnswer) return
    const { turn, text } = this.lastTurn(c)
    const edits = turn.filter((it): it is Extract<ChatItem, { kind: 'edit' }> => it.kind === 'edit').map((it) => ({ file: it.file, added: it.added, removed: it.removed }))
    if (!text && !edits.length) return
    const fix = splitFixMark(text ?? ''); c.needsEdit = (fix.needs && c.write === 'read') || undefined
    try { this.deps.recordAnswer(c.rid, c.record, fix.text, edits) } catch (e) { recordFailed(c, e) }
  }
}
