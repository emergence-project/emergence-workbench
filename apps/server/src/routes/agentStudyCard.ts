// 공부 주제를 에이전트와 정하는 길 (명세 181 PR 2, ../agentStudyCard.ts). study_propose는 카드를 열 뿐이다. 만들기 · 적용 · 시작 · 취소는 화면의 사용자만 누른다
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { ChatOne } from '@rw/core/contract/agentChats'
import { StudyAskBody, StudyAsked, StudyCardAnswerBody, StudyNoteAskBody, StudyNoteAsked, StudyTalk, StudyTalkBody, StudyTalks } from '@rw/core/contract/studyCard'
import type { FeedbackCardChats } from '../agentFeedbackCardChats.js'
import type { StudyDoor } from '../agentStudyCard.js'
import { knownOnly, parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { libraryBibEntries } from '../papers.js'
import { backInStudy, keepState, readyNote } from '../studyNotes.js'
import { WorkbenchError } from '../workbench.js'
import { askServer, fromDevice, remoteServer } from '../serverRelay.js'
import type { RouteContext } from './context.js'

const TALKS = '/api/library/study-talks'
/** 서버의 대답을 이만큼만 기다린다: 닿지 않아도 공부 화면이 늦지 않게 */
const SERVER_WAIT_MS = 3_000

function userOnly(req: FastifyRequest): void {
  if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('공부 주제는 사용자가 공부 화면에서 직접 만들고 적용합니다', 'Only the user makes or changes a study topic, on the study page'))
}

export function registerAgentStudyCard(app: FastifyInstance, chats: FeedbackCardChats, ctx: Pick<RouteContext, 'registry' | 'conceptIndex' | 'opts'>): void {
  const relayFetch = ctx.opts.chatPlace?.fetch
  /** 대화가 도는 서버 (이 컴퓨터가 서버이거나 다른 컴퓨터가 넘긴 요청이면 없다) */
  const server = (req: FastifyRequest) => fromDevice(ctx.opts)(req.headers) ? null : remoteServer(ctx.opts)
  /** 이 컴퓨터의 것에 서버에서 도는 대화의 것을 더한다. 전에는 이 컴퓨터의 것만 보여, 서버의 대화가 낸 안을 여기서 찾거나 답할 수 없었다 */
  const talks = async (req: FastifyRequest): Promise<StudyTalks> => {
    const mine = chats.studyTalks(), keeps = chats.studyKeeps(door), at = server(req)
    if (!at) return { talks: mine, keeps }
    const got = StudyTalks.safeParse(knownOnly(StudyTalks, await Promise.race([askServer(at, TALKS, {}, relayFetch).catch(() => undefined), new Promise((r) => { setTimeout(r, SERVER_WAIT_MS).unref() })])))
    const here = new Set(mine.map((x) => x.chat)), cards = new Set(keeps.map((x) => x.card.id))
    return { talks: [...mine, ...(got.success ? got.data.talks.filter((x) => !here.has(x.chat)) : [])], keeps: [...keeps, ...(got.success ? got.data.keeps?.filter((x) => !cards.has(x.card.id)) ?? [] : [])] }
  }
  const door: StudyDoor = {
    lib: () => ctx.registry.libraryPath,
    paper: (key) => libraryBibEntries(ctx.registry.libraryPath).some((e) => e.key === key),
    concept: (id) => ctx.conceptIndex()?.rows([id])[0]?.title,
    ready: (b) => { const ix = ctx.conceptIndex(); try { return readyNote(ctx.registry.libraryPath, ix, b) } finally { ix?.invalidate() } },
    kept: (note) => keepState(ctx.registry.libraryPath, note),
    back: (note) => backInStudy(ctx.registry.libraryPath, note),
  }
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/study-note', replies(StudyNoteAsked), async (req): Promise<StudyNoteAsked> => {
    await ctx.conceptIndex()?.ready()
    return chats.studyNoteAsk(req.params.id, parseBody(StudyNoteAskBody, req.body), door)
  })
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/study', replies(StudyAsked), async (req): Promise<StudyAsked> => chats.studyAsk(req.params.id, parseBody(StudyAskBody, req.body), door))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/study-card', replies(ChatOne), async (req): Promise<ChatOne> => {
    userOnly(req)
    return { chat: chats.studyAnswer(req.params.id, parseBody(StudyCardAnswerBody, req.body), door) }
  })
  app.get(TALKS, replies(StudyTalks), async (req): Promise<StudyTalks> => talks(req))
  app.post(TALKS, replies(StudyTalk), async (req): Promise<StudyTalk> => {
    userOnly(req)
    await ctx.conceptIndex()?.ready()
    return chats.studyTalk(parseBody(StudyTalkBody, req.body), door)
  })
  app.delete<{ Params: { chat: string } }>(`${TALKS}/:chat`, replies(StudyTalks), async (req): Promise<StudyTalks> => {
    userOnly(req)
    const id = req.params.chat, at = server(req)
    if (at && !chats.list(undefined).some((c) => c.id === id && !c.machine)) await askServer(at, `${TALKS}/${encodeURIComponent(id)}`, { method: 'DELETE' }, relayFetch)
    else chats.studyQuit(id)
    return talks(req)
  })
}
