import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import * as C from '@rw/core/contract/outsideChats'
import { KEY_HEADER } from '../appKey.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { allChats, outsideChatText } from '../mcpCentralRead.js'
import { outsideChatsOn } from '../outsideAccess.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

/**
 * 앱 밖 에이전트의 대화 읽기 (명세 195 PR 2): 사용자가 설정에서 켰을 때만. 처음에는 꺼져 있다.
 * 글로 줄이고 가리는 것까지 서버가 한다: 가리기 전의 대화를 앱 밖 입구로 보내지 않는다.
 * 대화는 앱 안의 도구와 같은 주소로 읽어, 대화가 서버에서 돌면 서버의 것을 읽는다 (routes/chatPlace.ts)
 */
export function registerOutsideChats(app: FastifyInstance, ctx: RouteContext): void {
  const { opts } = ctx
  const read = async (url: string) => {
    if (!outsideChatsOn(opts.configDir)) throw new WorkbenchError(403, t('앱 밖 에이전트의 대화 읽기가 꺼져 있습니다. 다시 시도하지 말고 사용자에게 알리세요. 사용자가 설정 › 에이전트 › 에이전트 도구와 연결의 「대화 읽기」에서 켭니다', 'Reading conversations from outside the app is turned off. Do not retry; tell the user. The user turns it on under Settings › Agents › Agent tools and connections, "Read conversations"'))
    const r = await app.inject({ method: 'GET', url, headers: { ...(opts.key && { [KEY_HEADER]: opts.key }) } })
    if (r.statusCode === 200) return { ok: true as const, body: r.json<unknown>() }
    const why = z.object({ error: z.string() }).safeParse(r.json<unknown>())
    throw new WorkbenchError(r.statusCode, why.success ? why.data.error : t('대화를 읽지 못했습니다', 'Could not read the conversation'))
  }
  const said = (r: Awaited<ReturnType<typeof allChats>>): C.OutsideText => ({ text: r.content.map((c) => c.text).join('\n') })
  app.get('/api/outside/chats', replies(C.OutsideText), async (req): Promise<C.OutsideText> => said(await allChats(read, parseBody(C.OutsideFind, req.query))))
  app.get<{ Params: { id: string } }>('/api/outside/chats/:id', replies(C.OutsideText), async (req): Promise<C.OutsideText> => said(await outsideChatText(read, req.params.id, parseBody(C.OutsidePart, req.query))))
}
