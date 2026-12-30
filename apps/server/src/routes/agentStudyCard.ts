// 공부 주제를 에이전트와 정하는 길 (명세 181 PR 2, ../agentStudyCard.ts). study_propose는 카드를 열 뿐이다. 만들기 · 적용 · 시작 · 취소는 화면의 사용자만 누른다
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { ChatOne } from '@rw/core/contract/agentChats'
import { StudyAskBody, StudyAsked, StudyCardAnswerBody, StudyTalk, StudyTalkBody, StudyTalks } from '@rw/core/contract/studyCard'
import type { FeedbackCardChats } from '../agentFeedbackCardChats.js'
import type { StudyDoor } from '../agentStudyCard.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { libraryBibEntries } from '../papers.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

function userOnly(req: FastifyRequest): void {
  if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('공부 주제는 사용자가 공부 화면에서 직접 만들고 적용합니다', 'Only the user makes or changes a study topic, on the study page'))
}

export function registerAgentStudyCard(app: FastifyInstance, chats: FeedbackCardChats, ctx: Pick<RouteContext, 'registry' | 'conceptIndex'>): void {
  const door: StudyDoor = {
    lib: () => ctx.registry.libraryPath,
    paper: (key) => libraryBibEntries(ctx.registry.libraryPath).some((e) => e.key === key),
    concept: (id) => ctx.conceptIndex()?.rows([id])[0]?.title,
  }
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/study', replies(StudyAsked), async (req): Promise<StudyAsked> => chats.studyAsk(req.params.id, parseBody(StudyAskBody, req.body), door))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/study-card', replies(ChatOne), async (req): Promise<ChatOne> => {
    userOnly(req)
    return { chat: chats.studyAnswer(req.params.id, parseBody(StudyCardAnswerBody, req.body), door) }
  })
  app.get('/api/library/study-talks', replies(StudyTalks), async (): Promise<StudyTalks> => ({ talks: chats.studyTalks() }))
  app.post('/api/library/study-talks', replies(StudyTalk), async (req): Promise<StudyTalk> => {
    userOnly(req)
    await ctx.conceptIndex()?.ready()
    return chats.studyTalk(parseBody(StudyTalkBody, req.body), door)
  })
  app.delete<{ Params: { chat: string } }>('/api/library/study-talks/:chat', replies(StudyTalks), async (req): Promise<StudyTalks> => {
    userOnly(req)
    chats.studyQuit(req.params.chat)
    return { talks: chats.studyTalks() }
  })
}
