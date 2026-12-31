/** 대화의 맥락에 넣지 않고 곁에서 묻는 것 (agentChats.ts에서 나눔): 곁 질문(/btw) · 계정 사용량(/usage) · 기록 초안 */
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { KindChat } from '@rw/core'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import { HERE, t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { costlyPick, knownAccount } from './claudeAccounts.js'
import type { AgentRunner } from './agentRun.js'
import { clip } from './agentPolicy.js'
import { recordDraftPrompt, sidePrompt } from './agentPrompts.js'
import { MAX_TEXT, now, wireOf } from './agentChatsBase.js'
import { AgentChatsView } from './agentChatsView.js'

export abstract class AgentChatsSide extends AgentChatsView {
  /**
   * 곁 질문 (Claude Code의 /btw): 에이전트를 멈추거나 그 맥락에 넣지 않고, 작은 모델이 이 대화의 짧은 요약만 보고 답한다.
   * 긴 대화에서 "이건 뭐야?" 한 줄에 앞 내용 전체를 다시 읽지 않게 (10/22)
   */
  side(id: string, q: string): Chat {
    const c = this.must(id)
    const ask = this.deps.runner.side
    if (!ask) throw new WorkbenchError(404, t(`${HERE.ko}에서는 곁 질문을 쓸 수 없습니다`, `Side questions are not available on ${HERE.en}`))
    const it: Extract<ChatItem, { kind: 'side' }> = { kind: 'side', at: now(), q: clip(q, 4000) }
    this.push(c, it)
    void ask({ prompt: sidePrompt(c, q), cwd: this.cwdOf(c) })
      .then((a) => { it.answer = clip(a.trim() || t('(답이 비었습니다)', '(empty answer)'), MAX_TEXT) })
      .catch((e: Error) => { it.error = clip(e.message, 500) })
      .finally(() => this.touch(c))
    return wireOf(c)
  }

  /**
   * /usage (11/30 사용자 승인 시안): 계정마다 5시간 · 주간 사용량을 읽어 이 대화에 카드로 남긴다. Codex 대화는 Codex 계정, 그 밖은 Claude 계정 (12/28).
   * 에이전트에게 보내지 않아 일하는 중에도 바로 보이고 차례 · 토큰을 쓰지 않는다
   */
  usage(id: string): Chat {
    const c = this.must(id), codex = c.agent === 'codex'
    const book = codex ? this.deps.accounts?.codex : this.deps.accounts?.claude
    if (!book) throw new WorkbenchError(404, t(`${HERE.ko}에서는 계정 사용량을 볼 수 없습니다`, `Account usage is not available on ${HERE.en}`))
    const it: Extract<ChatItem, { kind: 'usage' }> = { kind: 'usage', at: now(), ...(codex && { agent: 'codex' as const }) }
    this.push(c, it)
    void book.usage(codex ? this.deps.others?.codex?.usage : this.deps.runner.usage, codex || c.agent === 'claude-code' ? c.account ?? DEFAULT_ACCOUNT : '')
      .then((rows) => { it.rows = rows })
      .catch((e: Error) => { it.error = clip(e.message, 500) })
      .finally(() => this.touch(c))
    return wireOf(c)
  }

  /** 계정마다 사용량 묻기 (설정 › 에이전트 › 에이전트 계정과 기기관리의 목록이 비었거나 오래된 한도를 채울 때, routes/claudeAccounts.ts) */
  usageReader(): AgentRunner['usage'] { return this.deps.runner.usage }
  /** 고른 에이전트와 계정으로 새 대화를 열 수 있나. 조용히 바꾸지 않고 까닭을 알린다 (12/1). 새 대화를 여는 길은 모두 여는 앞에 부른다: 만들고 맡기기 · 재실행 · 노트 댓글이 키 없는 Gemini를 막지 않던 것 (12/31) */
  startable(b: { agent?: string | undefined; account?: string | undefined; cloud?: unknown }): void {
    this.deps.keyed?.(b)
    if (!knownAccount(this.deps.accounts, b.agent ?? 'claude-code', b.account)) throw new WorkbenchError(404, t(`고른 계정이 ${HERE.ko}에 없습니다. 계정 목록을 다시 열어 고르세요.`, `The picked account is not on ${HERE.en}. Reopen the account list and pick again.`))
  }
  /** 대화의 계정으로 지정한 것이 쓴 만큼 돈을 낼 수 있는 계정이면 그 이유 (사용자만 고른다, routes/claudeAccounts.ts pickOk). 대화 = 있는 대화의 id나 새 대화의 갈래 */
  costlyPick(c: string | (KindChat & { agent?: string | undefined }), id: string | undefined): string | undefined {
    if (!id) return undefined
    const x = typeof c === 'string' ? this.must(c) : c
    return costlyPick(this.deps.accounts, { ...x, agent: x.agent ?? 'claude-code' }, id)
  }

  /** 「기록으로 남기기」: 작은 모델이 대화를 읽고 기록 초안을 쓴다 (대화의 맥락에는 들지 않는다) */
  async recordDraft(id: string, place: string): Promise<{ text: string }> {
    const c = this.must(id)
    const ask = this.deps.runner.side
    if (!ask) throw new WorkbenchError(404, t(`${HERE.ko}에서는 기록 초안을 쓸 수 없습니다`, `Record drafts are not available on ${HERE.en}`))
    if (!c.items.some((it) => it.kind === 'text' && !it.sub)) throw new WorkbenchError(400, t('아직 에이전트의 답이 없어 남길 것이 없습니다', 'Nothing to keep yet: the agent has not answered'))
    const text = (await ask({ prompt: recordDraftPrompt(c, place, this.deps.lang?.()), cwd: this.cwdOf(c) })).trim()
    if (!text) throw new WorkbenchError(502, t('초안이 비었습니다. 다시 눌러 주세요', 'The draft came back empty. Try again'))
    return { text: clip(text, 4000) }
  }
}
