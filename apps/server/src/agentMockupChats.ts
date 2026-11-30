/**
 * 시안 카드를 여는 · 기다리는 · 새 차례에 답을 싣는 길 (agentChats.ts에서 나눔, 11/30 「시안 승인은 사용자만」). 카드의 일 자체는 agentMockupAsk.ts.
 * 답하기 · 멈춤 · 보관 · 지우기에서 카드를 다루는 것은 AgentChats에 그대로 있다
 */
import { APP_RID, type MockupAskBody, type MockupAsked, type MockupState } from '@rw/core/contract/agentChats'
import { AgentChats, type Stored } from './agentChats.js'
import type { SendBody } from './agentChatsBase.js'
import { deliverAfterCommand, mockupState, openMockup, takeMockupAnswers, WAIT_MAX } from './agentMockupAsk.js'
import { CC_COMMAND, promptFor } from './agentPrompts.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export class MockupChats extends AgentChats {
  /**
   * 새 차례를 열 때 답했지만 아직 가지 않은 시안 카드의 답을 지시 앞에 붙인다 (꼭 한 번, agentMockupAsk.ts).
   * 명령(/compact 등)으로 여는 차례는 앞에 붙이면 명령이 아니게 되므로, 그 답은 따로 새 말로 보낸다
   */
  protected override start(c: Stored, m: SendBody, prompt?: string): void {
    if (CC_COMMAND.test((prompt ?? m.text).trim())) {
      super.start(c, m, prompt)
      deliverAfterCommand(c, this.mockupOps())
      return
    }
    const left = takeMockupAnswers(c)
    super.start(c, m, left.length ? [...left, promptFor(c, m, prompt)].join('\n\n') : prompt)
  }

  /** 시안 카드 열기 (mockup_ask, agentMockupAsk.ts): 앱 고치기 대화만 */
  mockupAsk(id: string, b: MockupAskBody): MockupAsked {
    const c = this.must(id)
    if (c.rid !== APP_RID) throw new WorkbenchError(400, t('시안 카드는 앱 고치기 대화에서만 엽니다', 'Mockup cards are for app conversations only'))
    return openMockup(c, b, { touch: (x) => this.touch(x) })
  }

  /** 시안 카드의 답을 기다린다 (wait초까지, 짧게 거듭 본다. 앱이 닫히는 중이면 바로 돌려준다) */
  async mockupWait(id: string, ask: string, wait = 0, every = 500): Promise<MockupState> {
    const until = Date.now() + Math.min(Math.max(wait, 0), WAIT_MAX) * 1000
    for (;;) {
      // 앱이 닫히는 중: closing을 돌려주어 도구가 다시 묻지 않게 한다 (카드는 남고 답은 다시 켠 뒤 새 말로 간다)
      if (this.closing) return { state: 'closing' }
      const c = this.must(id)
      const s = mockupState(c, ask)
      if (s.state === 'answered') this.touch(c) // 답이 갔다(delivered)는 것을 곧 저장한다: 다시 켠 뒤 두 번 가지 않게
      if (s.state !== 'wait' || Date.now() + every > until) return s
      await new Promise((ok) => setTimeout(ok, every))
    }
  }
}
