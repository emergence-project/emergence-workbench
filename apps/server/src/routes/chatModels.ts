// 모델 메뉴의 목록과 「새 모델 확인」 (1/1 피드백 「모델이 새로 나오면 쉽게 업데이트」): 대화를 돌리는 Claude Code를 그 자리에서 업데이트한다 (claudeUpdate.ts)
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/agentChats'
import { isAcp } from '../agentKinds.js'
import { checkNewModels } from '../claudeUpdate.js'
import { replies } from '../contract.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'

export function registerModels(app: FastifyInstance, chats: { models(agent?: string): Promise<C.ModelChoice[]> }, sandbox: boolean): void {
  /** 고를 수 있는 모델 (맥의 Claude Code에게 물어 30분 기억, 못 띄우면 빈 목록) */
  app.get<{ Querystring: { agent?: string } }>('/api/agent-chats/models', replies(C.ChatModels), async (req): Promise<C.ChatModels> => ({ models: await chats.models(isAcp(req.query.agent) ? req.query.agent : undefined) }))
  /** 프로그램을 새로 받는 일이라 사용자가 화면에서만. 예제 모드는 이 컴퓨터의 claude를 건드리지 않는다 */
  app.post('/api/agent-chats/models/update', replies(C.ClaudeUpdated), async (req): Promise<C.ClaudeUpdated> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('새 모델 확인은 사용자가 화면에서 합니다', 'Only the user checks for new models, on the screen'))
    if (sandbox) return { state: 'done', version: '2.1.358', changed: false }
    try { return await checkNewModels() } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      throw new WorkbenchError(502, t(`Claude Code를 업데이트하지 못했습니다: ${why}`, `Could not update Claude Code: ${why}`))
    }
  })
}
