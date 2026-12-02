// 시작하기 (12/2 공개 배포 준비 PR C): 진행 읽기 · ② 고른 폴더 · ③ 시작 · 마침 / 건너뜀 / 다시 보기. 일은 tutorial.ts
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/tutorial'
import { parseBody, replies } from '../contract.js'
import { tutorialAsk, tutorialFolder, tutorialState, tutorialView } from '../tutorial.js'
import type { RouteContext } from './context.js'

export function registerTutorial(app: FastifyInstance, ctx: RouteContext): void {
  const d = { registry: ctx.registry, wbOf: ctx.wbOf, recordsRoot: ctx.recordsRoot }
  app.get('/api/tutorial', replies(C.TutorialView), async (): Promise<C.TutorialView> => tutorialView(d))
  app.post('/api/tutorial/folder', replies(C.TutorialView), async (req): Promise<C.TutorialView> => tutorialFolder(d, parseBody(C.TutorialFolderBody, req.body).rid))
  app.post('/api/tutorial/ask', replies(C.TutorialView), async (): Promise<C.TutorialView> => tutorialAsk(d))
  app.put('/api/tutorial', replies(C.TutorialView), async (req): Promise<C.TutorialView> => tutorialState(d, parseBody(C.TutorialStateBody, req.body).state))
}
