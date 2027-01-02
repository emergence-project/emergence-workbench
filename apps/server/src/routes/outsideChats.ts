import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { ChatList, ChatOne } from '@rw/core/contract/agentChats'
import * as C from '@rw/core/contract/outsideChats'
import { OutsideSaid, OutsideSayBody } from '@rw/core/contract/outsideCard'
import { KEY_HEADER } from '../appKey.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { allChats, outsideChatText } from '../mcpCentralRead.js'
import { nameOutside, outsideCaller, outsidePerms } from '../outsideGuard.js'
import { WorkbenchError } from '../workbench.js'
import { remoteServer } from '../serverRelay.js'
import type { RouteContext } from './context.js'

/**
 * 앱 밖 에이전트의 대화 읽기 (명세 195 PR 2): 그 회사에 대화 읽기를 켰는지는 outsideGuard.ts가 먼저 본다. 여기서는 고른 프로젝트의 대화만 준다.
 * 글로 줄이고 가리는 것까지 서버가 한다: 가리기 전의 대화를 앱 밖 입구로 보내지 않는다.
 * 대화는 앱 안의 도구와 같은 주소로 읽어, 대화가 서버에서 돌면 서버의 것을 읽는다 (routes/chatPlace.ts)
 */
export function registerOutsideChats(app: FastifyInstance, ctx: RouteContext): void {
  const { opts } = ctx
  const reader = (req: FastifyRequest) => {
    const perms = outsidePerms(req)
    if (!perms) throw new WorkbenchError(403, t('앱 밖 에이전트의 주소입니다', 'This address is for agents outside the app'))
    return async (url: string) => {
      const r = await app.inject({ method: 'GET', url, headers: { ...(opts.key && { [KEY_HEADER]: opts.key }) } })
      if (r.statusCode !== 200) {
        const why = z.object({ error: z.string() }).safeParse(r.json<unknown>())
        throw new WorkbenchError(r.statusCode, why.success ? why.data.error : t('대화를 읽지 못했습니다', 'Could not read the conversation'))
      }
      const body = r.json<unknown>(), one = ChatOne.safeParse(body)
      if (one.success) {
        if (perms.scope && !perms.scope.includes(one.data.chat.rid)) throw new WorkbenchError(403, t('사용자가 이 에이전트의 회사에 고르지 않은 프로젝트의 대화입니다', 'This conversation is in a project the user has not chosen for this agent\'s company'))
        nameOutside(req, one.data.chat.title)
        return { ok: true as const, body }
      }
      const list = ChatList.parse(body), { scope } = perms
      return { ok: true as const, body: scope ? { ...list, chats: list.chats.filter((c) => scope.includes(c.rid)) } : list }
    }
  }
  /** 중앙에 말하기 (outsideSay.ts). 대화가 다른 컴퓨터에서 돌면 받지 않는다: 그 컴퓨터는 이 컴퓨터의 권한을 모른다 */
  app.post('/api/outside/say', replies(OutsideSaid), async (req): Promise<OutsideSaid> => {
    const who = outsideCaller(req)
    if (!who) throw new WorkbenchError(403, t('앱 밖 에이전트의 주소입니다', 'This address is for agents outside the app'))
    if (remoteServer(opts) || !ctx.agentChats) throw new WorkbenchError(409, t('대화가 다른 컴퓨터에서 돕니다. 중앙에 말하기는 대화가 도는 컴퓨터의 에이전트만 합니다', 'Conversations run on another computer. Only an agent on that computer can speak to Central'))
    nameOutside(req, t('중앙', 'Central'))
    return ctx.agentChats.outsideSay({ ...who, text: parseBody(OutsideSayBody, req.body).text })
  })
  const said = (r: Awaited<ReturnType<typeof allChats>>): C.OutsideText => ({ text: r.content.map((c) => c.text).join('\n') })
  app.get('/api/outside/chats', replies(C.OutsideText), async (req): Promise<C.OutsideText> => said(await allChats(reader(req), parseBody(C.OutsideFind, req.query))))
  app.get<{ Params: { id: string } }>('/api/outside/chats/:id', replies(C.OutsideText), async (req): Promise<C.OutsideText> => said(await outsideChatText(reader(req), req.params.id, parseBody(C.OutsidePart, req.query))))
}
