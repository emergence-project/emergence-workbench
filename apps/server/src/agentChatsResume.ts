/** 멈춘 대화를 같은 세션으로 이어 가기 (agentChats.ts에서 나눔): 앱이 다시 켜진 뒤 저절로 · 「이어 하기」. 다시 켤 때 무엇을 이어 갈지는 agentChatsBase.ts가 고른다 */
import type { Chat } from '@rw/core/contract/agentChats'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { interruptedPrompt } from './agentInterrupted.js'
import { cardAnswersAfter } from './agentCardAnswers.js'
import { nudgedLast } from './agentCentralDigest.js'
import { relayTag } from './agentRelay.js'
import { LIVE, type SendBody, type Stored } from './agentChatsBase.js'
import { AgentChatsAppPr } from './agentChatsAppPr.js'

export abstract class AgentChatsResume extends AgentChatsAppPr {
  abstract send(id: string, m: SendBody, prompt?: string): Chat

  /**
   * 멈춘 차례를 잇는 말: 멈춘 차례의 마지막 지시를 함께 넘긴다 (세션을 잃었어도 무엇을 하던 중인지 안다). 줄 선 지시로 남았으면 그것을 읽으니 붙이지 않는다.
   * 앱이 보낸 말(보고 부탁 · 앞서 이어 간 말)은 지시가 아니라 건너뛴다. 멈춘 차례가 보고 부탁 차례였으면 보고만 쓰라고 덧붙인다 (11/30).
   * 그 지시 뒤에 사용자가 시안 · 질문 · 계획 카드에 한 답도 붙인다: 카드의 답은 사용자 말로 남지 않아, 지시만 붙이면 옛 지시가 가장 새 말로 읽힌다 (12/28, agentCardAnswers.ts).
   * cut = 끊긴 명령이 있으면: 결과를 모르니 먼저 상태를 보고, 바꾸는 명령은 그냥 다시 돌리지 않게 (agentInterrupted.ts)
   */
  protected againPrompt(c: Stored, text: string, cut: string): string {
    const nudged = nudgedLast(c.items)
    const u = (c.pending ?? []).length ? undefined : [...c.items].reverse().find((it) => it.kind === 'user' && !it.nudge && !it.resumed), q = u?.kind === 'user' && u.text.trim() ? `\n> ${relayTag(u)}${u.text.slice(0, 2000).replace(/\n/g, '\n> ')}` : ''
    const ask = nudged ? t('\n\n멈춘 차례는 앱이 보고(「## 보고」 절)만 부탁한 차례였습니다. 일을 다시 하지 말고 보고만 써 주세요.', '\n\nThe stopped turn was the app asking only for your report (the "## 보고" section). Do not redo the work; write only the report.') : ''
    const cards = (c.pending ?? []).length ? [] : cardAnswersAfter(c.items, u), list = cards.map((x) => `\n> - ${x.replace(/\n/g, '\n>   ')}`).join('')
    const said = list && t(`\n\n그 지시 뒤에 사용자가 카드에 한 답 (지시와 다르면 이 답을 따릅니다. 맨 아래가 가장 나중 답입니다):${list}`, `\n\nThe user's answers on cards after that instruction (where they differ from it, follow the answers; the last line is the newest):${list}`)
    return (q ? text + t(`\n\n멈춘 차례의 마지막 지시:${q}`, `\n\nThe last instruction of the stopped turn:${q}`) : text) + said + ask + cut
  }

  /** 앱이 다시 켜질 때 돌던 대화를 같은 세션으로 이어 간다 (그 사이 사용자가 손댄 대화는 그대로). 이어 간 대화 수 */
  resumeRestarted(): number { this.resumed = true; return this.resumeCut() }
  /** 그 일만: 벽이 바뀌었거나 다시 붙지 못한 대화를 도중에 새로 열 때도 부른다 (agentChatsRun.ts reopen) */
  protected resumeCut(): number {
    let n = 0
    for (const id of this.restarted.splice(0)) {
      const c = this.chats.get(id)
      const cuts = this.cut.get(id) ?? []
      this.cut.delete(id)
      if (!c || c.state !== 'stopped' || c.archived) continue
      if (!this.orderly.delete(id)) c.restarts = (c.restarts ?? 0) + 1
      const text = t('앱이 다시 켜졌습니다. 멈춘 데서 이어서 해 주세요.', 'The app restarted. Please continue where you stopped.')
      try {
        this.send(id, { text }, this.againPrompt(c, text, interruptedPrompt(cuts)))
        // 이어 간 말 표시: 보고 부탁 차례를 이은 것도 부탁한 차례로 센다 (nudgedLast가 건너뛴다)
        const r = [...c.items].reverse().find((it) => it.kind === 'user')
        if (r?.kind === 'user') { r.resumed = true; this.write(c) }
        n++
      } catch { this.leftStopped.push(id) /* 이어 가지 못하면 멈춤 그대로 (사용자나 중앙이 이어서 지시한다) */ }
    }
    this.drain()
    return n
  }

  /** 오류 · 멈춤 · 앱 재시작 뒤 이어 하기 (같은 세션에 "이어서" 한 마디, 기다리던 지시가 있으면 그것과 함께) */
  resume(id: string, typed = false): Chat { // typed = 화면에서 누름 (holdsBack)
    const c = this.must(id)
    if (LIVE.has(c.state)) throw new WorkbenchError(409, t('이미 일하는 중입니다', 'It is already working'))
    return this.send(id, { text: t('이어서 해 주세요.', 'Please continue.'), app: true, ...(typed && { typed: true as const }) })
  }
}
