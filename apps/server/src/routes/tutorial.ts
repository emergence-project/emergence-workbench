// 시작하기 (12/2 공개 배포 준비 PR C): 진행 읽기 · ② 고른 폴더 · ③ 시작 · 마침 / 건너뜀 / 다시 보기. 일은 tutorial.ts
import type { FastifyInstance } from 'fastify'
import { ChatOne } from '@rw/core/contract/agentChats'
import * as C from '@rw/core/contract/tutorial'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { tutorialAsk, tutorialCentral, tutorialFolder, tutorialState, tutorialView } from '../tutorial.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

export function registerTutorial(app: FastifyInstance, ctx: RouteContext): void {
  const d = { registry: ctx.registry, wbOf: ctx.wbOf, recordsRoot: ctx.recordsRoot }
  app.get('/api/tutorial', replies(C.TutorialView), async (): Promise<C.TutorialView> => tutorialView(d))
  app.post('/api/tutorial/folder', replies(C.TutorialView), async (req): Promise<C.TutorialView> => tutorialFolder(d, parseBody(C.TutorialFolderBody, req.body).rid))
  app.post('/api/tutorial/ask', replies(C.TutorialView), async (): Promise<C.TutorialView> => tutorialAsk(d))
  app.put('/api/tutorial', replies(C.TutorialView), async (req): Promise<C.TutorialView> => tutorialState(d, parseBody(C.TutorialStateBody, req.body).state))
  /** 「중앙과 이어서 정하기」 (명세 171): 사용자가 화면에서 누를 때만. 시작하기의 진행이 이 컴퓨터에 있어 이 컴퓨터의 중앙에 말한다 */
  app.post('/api/tutorial/central', replies(ChatOne), async (req): Promise<ChatOne> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('사용자가 화면에서 직접 누르는 일입니다', 'Only the user does this on the screen'))
    if (!ctx.agentChats) throw new WorkbenchError(404, t('여기서는 에이전트 대화를 쓸 수 없습니다', 'Agent conversations are not available here'))
    return { chat: tutorialCentral(d, ctx.agentChats) }
  })
}
