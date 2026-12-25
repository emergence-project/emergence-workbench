// 프로젝트 대화가 쓰기 도구로 덮어쓰기 전에 남긴 사본: 보기와 되살리기 (명세 136 C6, agentWriteCopies.ts)
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/research'
import { copyStore, listCopies, restoreCopy } from '../agentWriteCopies.js'
import { replies } from '../contract.js'
import type { RouteContext } from './context.js'

export function registerWriteCopies(app: FastifyInstance, ctx: RouteContext): void {
  // 대화 기록 폴더 곁이다 (routes/agentChats.ts의 dir과 같은 자리)
  const store = (rid: string) => copyStore(path.join(ctx.registry.configDir, 'agent-chats'), rid)
  app.get<{ Params: { rid: string } }>('/api/researches/:rid/write-copies', replies(C.WriteCopyList), async (req): Promise<C.WriteCopyList> => { ctx.wbOf(req.params.rid); return listCopies(store(req.params.rid)) })
  app.post<{ Params: { rid: string; id: string } }>('/api/researches/:rid/write-copies/:id/restore', replies(C.RestoredCopy), async (req): Promise<C.RestoredCopy> => restoreCopy({ store: store(req.params.rid), repo: ctx.wbOf(req.params.rid).repo, id: req.params.id }))
}
