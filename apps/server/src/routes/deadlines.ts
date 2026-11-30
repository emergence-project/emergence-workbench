// 할 일 마감을 iCal 파일로 받기 (deadlinesIcs.ts): 홈의 한 일 달력 「마감 내보내기」
import type { FastifyInstance } from 'fastify'
import { deadlinesIcs, type DeadlineItem } from '../deadlinesIcs.js'
import { localDate } from '../fsutil.js'
import { openTodos } from '../todos.js'
import type { RouteContext } from './context.js'

export function registerDeadlines(app: FastifyInstance, ctx: RouteContext): void {
  /** rids: 쉼표로 나눈 프로젝트 id (홈에 보이는 것). 없으면 등록된 모든 프로젝트 */
  app.get<{ Querystring: { rids?: string } }>('/api/deadlines.ics', async (req, reply) => {
    const want = typeof req.query.rids === 'string' && req.query.rids ? new Set(req.query.rids.split(',')) : null
    const items: DeadlineItem[] = []
    for (const r of ctx.registry.list()) {
      if (want && !want.has(r.id)) continue
      let todos: ReturnType<typeof openTodos>
      try { todos = openTodos(ctx.wbOf(r.id).root) } catch { continue }
      for (const todo of todos) if (todo.due) items.push({ rid: r.id, project: r.title, target: todo.target, id: todo.id, due: todo.due, text: todo.text, ...(todo.where && { where: todo.where }) })
    }
    const name = `workbench-deadlines-${localDate(new Date())}.ics`
    return reply.header('content-type', 'text/calendar; charset=utf-8').header('content-disposition', `attachment; filename="${name}"`).send(deadlinesIcs(items))
  })
}
