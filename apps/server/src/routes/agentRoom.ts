// 중앙 방 (11/20 사용자 결정 "중앙 = 여럿이 말하는 방"): 사용자의 방 관리(초대 · 권한 · 내보내기 · 규칙)와 방장의 MCP 도구(room_ask · room_invite · room_remove)
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/agentChats'
import type { DebateChats } from '../agentDebate.js'
import { parseBody, replies } from '../contract.js'
import { WorkbenchError } from '../workbench.js'
import { t } from '../i18n.js'

export function registerAgentRoom(root: FastifyInstance, chats: DebateChats): void {
  // 단체방 · 토론이 꺼져 있으면(12/2 새 설치) 이 API는 모두 404: 화면 · 도구 어디서도 부르지 않는다
  void root.register(async (app) => {
    app.addHook('onRequest', async () => { if (!chats.groupRoom()) throw new WorkbenchError(404, t('단체방 · 토론이 꺼져 있습니다', 'Group room and debate are off')) })
    // 토론 대화 (11/20 「토론 + 정해진 4단계」): 열기(사용자 · 방장) · 설정 · 끝내기. 더 묻기와 멈추기는 보통 대화의 messages · stop
    app.post('/api/agent-debate', replies(C.DebateOpened), async (req): Promise<C.DebateOpened> => { const b = parseBody(C.DebateOpenBody, req.body); return { id: chats.openDebate(b.q, 'user', b.agents).id } })
    app.post('/api/agent-debate/host', replies(C.DebateOpened), async (req): Promise<C.DebateOpened> => { const b = parseBody(C.DebateOpenBody, req.body); return { id: chats.openDebate(b.q, 'host', b.agents).id } })
    app.post<{ Params: { id: string } }>('/api/agent-debate/:id/settings', replies(C.Chat), async (req): Promise<C.Chat> => chats.debateSettings(req.params.id, parseBody(C.DebateSettingsBody, req.body)))
    app.post<{ Params: { id: string } }>('/api/agent-debate/:id/end', replies(C.Chat), async (req): Promise<C.Chat> => chats.endDebate(req.params.id))
    app.get('/api/agent-room', replies(C.RoomState), async (): Promise<C.RoomState> => chats.roomState())
    app.post('/api/agent-room/invite', replies(C.RoomState), async (req): Promise<C.RoomState> => { const b = parseBody(C.RoomInviteBody, req.body); return chats.invite(b.agent, 'user', b.perm) })
    app.post('/api/agent-room/perm', replies(C.RoomState), async (req): Promise<C.RoomState> => { const b = parseBody(C.RoomPermBody, req.body); return chats.setPerm(b.agent, b.perm) })
    app.post('/api/agent-room/model', replies(C.RoomState), async (req): Promise<C.RoomState> => { const { agent, ...pick } = parseBody(C.RoomModelBody, req.body); return chats.setModel(agent, pick) })
    app.post('/api/agent-room/remove', replies(C.RoomState), async (req): Promise<C.RoomState> => chats.removeMember(parseBody(C.RoomAgentBody, req.body).agent, 'user'))
    // 답하는 중인 참가자 멈추기 (12/29)
    app.post('/api/agent-room/stop', replies(C.RoomState), async (req): Promise<C.RoomState> => chats.stopAsk(parseBody(C.RoomAgentBody, req.body).agent))
    app.post('/api/agent-room/rules', replies(C.RoomState), async (req): Promise<C.RoomState> => chats.setRules(parseBody(C.RoomRulesBody, req.body)))
    app.post('/api/agent-room/verdict', replies(C.RoomState), async (req): Promise<C.RoomState> => { const b = parseBody(C.VerdictFlipBody, req.body); return chats.flip(b.at, b.flipped) })
    // 방장(중앙 대화의 MCP)만 부른다
    app.post('/api/agent-room/host/invite', replies(C.RoomState), async (req): Promise<C.RoomState> => { const b = parseBody(C.RoomInviteBody, req.body); return chats.invite(b.agent, 'host', b.perm, b.reason) })
    app.post('/api/agent-room/host/remove', replies(C.RoomState), async (req): Promise<C.RoomState> => chats.removeMember(parseBody(C.RoomAgentBody, req.body).agent, 'host'))
    app.post('/api/agent-room/host/ask', replies(C.RoomAnswer), async (req): Promise<C.RoomAnswer> => { const b = parseBody(C.RoomAskBody, req.body); return { answer: await chats.hostAsk(b.agent, b.question) } })
  })
}
