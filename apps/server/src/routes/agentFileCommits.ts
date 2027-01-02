// 에이전트가 앱 MCP로 새로 만들거나 바꾼 파일도 에이전트 이름으로 커밋해 올린다 (12/16 사용자 결정, 안정성 검토 #6).
// 전에는 고치기(note_edit · concept_edit, routes/agentEdits.ts)만 커밋해서, note_new로 만든 노트와 output_add 작업물,
// 맡긴 일 · 주제 파일은 git에 들어가지 않았다(다른 기기에 가지 않고 되돌릴 이력도 없었다. eval-1에서 작업물 43개 중 9개만 git에 있었다).
// 각 라우트에 커밋을 붙이지 않고 한 곳에서 한다: 그 요청이 쓴 파일과 내용을 모아(writeLog.ts) 그것만 커밋한다.
// 요청 전 · 뒤의 git status를 견주지 않는다: 그사이 다른 사람 · 다른 요청이 바꾼 파일까지 에이전트 이름으로 올라갔다.
// 요청 전부터 커밋하지 않은 파일(사람이 고치던 것)은 섞지 않는다(exactCommit.ts). 고치기와 같은 길(commitAgentWrite → pathsync)로 올린다.
// 「확정한 것만 정본에」(12/15 설계 3단계)가 지어지면 고치기와 함께 이 길도 바뀐다.
import path from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { LIBRARY_RID, studyOfPlace } from '@rw/core'
import { commitAgentWrite, repoTopOf } from '../agentCommit.js'
import { collectInto, WriteLog } from '../writeLog.js'
import type { RouteContext } from './context.js'

/** 커밋하는 에이전트 쓰기 라우트 → 커밋 메시지에 쓰는 일 이름. 더하면 agentFileCommits.test.ts에도 더한다 */
export const WRITES: Record<string, string> = {
  'POST /api/researches/:rid/notes': 'new note',
  'POST /api/researches/:rid/outputs': 'add output',
  'POST /api/researches/:rid/tasks': 'add task',
  'POST /api/researches/:rid/tasks/:id/report': 'report task',
  'POST /api/researches/:rid/tasks/:id/checkpoint': 'checkpoint task',
  // 형식 2 (명세 106): 보고와 실행 기록. 새 작업 파일 · 새 runs.jsonl(추적하지 않는 파일)도 에이전트 이름으로 커밋된다
  'POST /api/researches/:rid/task-reports': 'report task',
  'POST /api/researches/:rid/task-runs': 'record run',
  'POST /api/researches/:rid/task-attempts': 'record attempt',
  // 프로젝트 제안과 거르기의 판정 (명세 164)
  'POST /api/researches/:rid/proposals': 'add proposal',
  'POST /api/researches/:rid/proposals/screen': 'screen proposals',
  'POST /api/researches/:rid/topics': 'new topic',
  'PATCH /api/researches/:rid/notes/head': 'set note info',
}

interface Pending { top: string; log: WriteLog; what: string; agent: string }
const pending = new WeakMap<FastifyRequest, Pending>()

export function registerAgentFileCommits(app: FastifyInstance, ctx: RouteContext): void {
  if (ctx.opts.agentCommits === false || ctx.opts.sandbox) return
  app.addHook('preHandler', async (req) => {
    const agent = req.headers['x-rw-agent']
    const what = WRITES[`${req.method} ${req.routeOptions.url}`]
    const rid = (req.params as { rid?: string } | undefined)?.rid
    if (typeof agent !== 'string' || !agent || !what || !rid) return
    try {
      // 공부 주제에 건넨 작업물(_study:<주제>)은 라이브러리에 있다
      const top = await repoTopOf(path.join(ctx.repoPath(studyOfPlace(rid) ? LIBRARY_RID : rid), 'workbench'))
      if (top) pending.set(req, { top, log: new WriteLog(), what, agent })
    } catch { /* 등록하지 않은 프로젝트: 라우트가 알린다 */ }
  })
  // 라우트가 이 안에서 돌게 done으로 잇는다 (async hook에서 켜면 라우트까지 이어지지 않는다)
  app.addHook('preHandler', (req, _reply, done) => { const p = pending.get(req); if (p) collectInto(p.log, done); else done() })
  // 응답을 다 보낸 뒤(onResponse)가 아니라 보내기 전에: 이어지는 요청이 쓴 차례대로 저장소 줄에 선다. 커밋은 기다리지 않는다
  app.addHook('onSend', async (req, reply, payload) => {
    const p = pending.get(req)
    if (!p) return payload
    pending.delete(req)
    const writes = p.log.take()
    if (reply.statusCode < 400 && writes.length) {
      void commitAgentWrite(p.top, writes, p.agent, (rels) => `${p.what} ${rels[0]}${rels.length > 1 ? ` (+${rels.length - 1})` : ''}`)
        .catch((e: unknown) => req.log.warn(e, '에이전트가 만든 파일 커밋 실패'))
    }
    return payload
  })
}
