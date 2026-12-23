/** 앱 고치기 대화의 PR 올리기와 CI 보기 (agentChats.ts에서 나눔). 에이전트의 app_submit · app_checks가 부른다. 합치기(app_merge)는 agentCentralReview.ts에 있다 */
import type { AppChecks, AppSubmitBody, AppSubmitted, AppSynced } from '@rw/core/contract/agentChats'
import { newPrRound, notStarted, type AppWork } from './appWorktree.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { CHECK_EVERY_MS, type Stored } from './agentChatsBase.js'
import { AgentChatsSide } from './agentChatsSide.js'

export abstract class AgentChatsAppPr extends AgentChatsSide {
  /** 앱 고치기 대화: 바뀐 것을 커밋해 올리고 PR을 연다 (에이전트의 app_submit. 허락 판정은 judge가 이미 했다) */
  async appSubmit(id: string, b: AppSubmitBody): Promise<AppSubmitted> {
    const { c, w } = this.appOf(id)
    const pr = await w.submit(c.worktree!, c.branch!, { title: b.title, body: b.body, ...((c.agent ?? 'claude-code') !== 'claude-code' && { unboxed: true }) })
    c.pr = { number: pr.number, url: pr.url }; c.ci = 'pending'; newPrRound(c)
    this.touch(c)
    return pr
  }

  /** 앱 고치기 대화: 최신 main과 꾸러미를 작업 폴더에 넣는다 (에이전트의 app_sync) */
  async appSync(id: string): Promise<AppSynced> {
    const { c, w } = this.appOf(id)
    if (!w.sync) throw new WorkbenchError(400, t('이 앱에서는 쓰지 않습니다', 'Not available for this app'))
    return w.sync(c.worktree!)
  }

  /**
   * 앱 고치기 대화: 그 PR의 CI (에이전트의 app_checks). wait분(최대 10) 동안 끝날 때까지 기다릴 수 있다:
   * 에이전트가 sleep으로 기다리거나 되풀이해 묻느라 차례를 쓰지 않게 (10/22). 대화를 멈추면 그때까지의 결과를 돌려준다
   */
  async appChecks(id: string, wait = 0, every = CHECK_EVERY_MS): Promise<AppChecks> {
    const { c, w } = this.appOf(id)
    const until = Date.now() + Math.min(Math.max(wait, 0), w.profile?.ciWaitMin ?? 10) * 60_000
    for (;;) {
      const r = await w.checks(c.worktree!, c.branch!)
      if (r.done || Date.now() + every > until || !this.aborts.has(id)) return wait && !r.done ? notStarted(r, w.profile?.selfHosted) : r
      await new Promise((ok) => setTimeout(ok, every))
    }
  }

  private appOf(id: string): { c: Stored; w: AppWork } {
    const c = this.must(id)
    const w = this.workOf(c)
    if (!w) throw new WorkbenchError(400, t('앱 고치기 대화가 아닙니다', 'Not an app conversation'))
    if (!c.worktree || !c.branch) throw new WorkbenchError(409, t('작업 폴더를 아직 만들지 않았습니다', 'The work folder is not ready yet'))
    return { c, w }
  }
}
