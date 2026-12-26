// 명세를 맡은 에이전트와 맡기 (명세 133 PR 4, agentTake.ts)
import type { FastifyInstance } from 'fastify'
import { APP_RID } from '@rw/core/contract/agentChats'
import { SpecClaims, SpecTakeBody, SpecTaken } from '@rw/core/contract/appSpecs'
import type { TakeChats } from '../agentTake.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import { pickOk, type AccountsRelay } from './claudeAccounts.js'

export function registerAppSpecs(app: FastifyInstance, chats: TakeChats, device?: AccountsRelay['device']): void {
  app.get('/api/agent-work/specs', replies(SpecClaims), async (): Promise<SpecClaims> => chats.specClaims())
  /** 맡기는 것은 화면의 사용자만: 공개 저장소에 PR을 열고 새 대화를 띄운다. MCP 입구가 붙이는 x-rw-agent가 있으면 화면이 아니다 */
  app.post('/api/agent-work/specs/take', replies(SpecTaken), async (req): Promise<SpecTaken> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('명세를 맡기는 것은 사용자만 합니다. 에이전트 도구로는 하지 못합니다', 'Only the user hands out a spec. An agent tool cannot'))
    const b = parseBody(SpecTakeBody, req.body)
    pickOk(req, chats.costlyPick({ rid: APP_RID, agent: b.agent }, b.account), device)
    return chats.takeSpec(b)
  })
}
