// 앱 고치기 대화를 클라우드에서 (명세 154): 고를 수 있는 클라우드 · 대화의 클라우드 카드 · 터미널에 넣을 명령. 보내고 받는 일은 agentCloud.ts · cloudLink.ts
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { CloudCardBody, CloudChoices, CloudSend, type CloudKind } from '@rw/core/contract/agentCloud'
import { ChatOne } from '@rw/core/contract/agentChats'
import type { CloudChats } from '../agentCloud.js'
import type { CloudLink, CloudPr } from '../cloudLink.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { repeat } from '../scheduler.js'
import { WorkbenchError } from '../workbench.js'
import { byUser, type AccountsRelay } from './claudeAccounts.js'

/** 클라우드에 맡기는 것은 코드를 밖으로 보내고 계정의 한도를 쓰는 일이라 사용자의 화면에서만 (에이전트의 도구로는 못 한다) */
export function cloudOk(req: Pick<FastifyRequest, 'headers'>, cloud: CloudKind | undefined, device?: AccountsRelay['device']): void {
  if (cloud && !byUser(req, { ...(device && { device }) })) throw new WorkbenchError(403, t('클라우드에는 사용자가 화면에서만 맡깁니다', 'Only you can send work to the cloud, on the screen'))
}

export interface CloudRoutes {
  link: CloudLink
  /** 그 브랜치의 PR (cloudLink.ts cloudPrs) */
  pr: (branch: string) => Promise<CloudPr | undefined>
  /** 보내면 안 되는 이름들: 등록한 연구 프로젝트 */
  names: () => string[]
  device?: AccountsRelay['device']
}

export function registerAgentCloud(app: FastifyInstance, chats: CloudChats, o: CloudRoutes): void {
  chats.clouds = o.link
  chats.cloudPr = o.pr
  chats.privateNames = o.names
  repeat(app, { name: '클라우드의 결과 보기', first: 30_000, every: 60_000, run: () => chats.tickCloud() })

  app.get('/api/agent-chats/cloud', replies(CloudChoices), async (): Promise<CloudChoices> => ({ clouds: o.link.choices() }))
  /** 줄 선 대화를 클라우드로 · 이 컴퓨터에서 하기 · 결과 받지 않기 · 확인하고 합치기 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/cloud-card', replies(ChatOne), async (req): Promise<ChatOne> => {
    if (!byUser(req, { ...(o.device && { device: o.device }) })) throw new WorkbenchError(403, t('이 카드는 사용자가 화면에서만 답합니다', 'Only you can answer this card, on the screen'))
    return { chat: await chats.cloudCard(req.params.id, parseBody(CloudCardBody, req.body)) }
  })
  /** Enter를 기다리는 대화의 명령과 보낼 글: 화면이 터미널에 넣는다 */
  app.get<{ Params: { id: string } }>('/api/agent-chats/:id/cloud-send', replies(CloudSend), async (req): Promise<CloudSend> => chats.cloudSend(req.params.id))
}
