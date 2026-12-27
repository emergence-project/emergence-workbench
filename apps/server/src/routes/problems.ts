// 옛 흐름 (workbench/problems/): 읽기만 한다 (명세 113). 요청·응답 모양은 @rw/core/contract/problems
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/problems'
import { replies } from '../contract.js'
import { t } from '../i18n.js'
import { problemBrief } from '../problemBrief.js'
import { listExceptions } from '../problemExceptions.js'
import { readProblem, scanProblems } from '../problems.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

type P = { Params: { rid: string; id: string } }

/** 쓰기를 거절하는 말. 업데이트 전에 연 대화의 옛 도구(attempt_add 등)도 이 길로 쓰므로 에이전트가 이 글을 받는다 */
const closed = () => t('흐름은 읽기만 합니다. 새 일은 작업으로 합니다: 새 질문은 앱 안 대화에서는 task_report, 앱 밖에서는 task_add, 결과와 주장은 task_report, 계산 · 검증은 task_run_add.',
  'Flows are read-only. New work goes in tasks: a new question through task_report inside an app conversation or task_add from outside the app, task_report for results and claims, task_run_add for calculations and checks.')
const noVerdict = () => t('흐름은 읽기만 합니다. 에이전트가 판정하는 도구는 없습니다. 작업의 주장은 사용자가 판정합니다.',
  'Flows are read-only. No tool replaces the verdict of an agent: the user judges the claims of a task.')

export function registerProblems(app: FastifyInstance, ctx: RouteContext): void {
  const { wbOf } = ctx
  const R = '/api/researches/:rid/problems', X = '/api/researches/:rid/problem-exceptions'
  app.get<{ Params: { rid: string } }>(R, replies(C.ProblemList), async (req): Promise<C.ProblemList> => scanProblems(wbOf(req.params.rid)))
  app.get<P>(`${R}/:id`, replies(C.ProblemOne), async (req): Promise<C.ProblemOne> => ({ problem: readProblem(wbOf(req.params.rid), req.params.id) }))
  /** 이어받기 요약 (MCP problem_brief, 3KB 이하) */
  app.get<P>(`${R}/:id/brief`, replies(C.ProblemBrief), async (req): Promise<C.ProblemBrief> => ({ markdown: problemBrief(wbOf(req.params.rid), req.params.id) }))
  app.get<{ Params: { rid: string } }>(X, replies(C.FlowExceptionList), async (req): Promise<C.FlowExceptionList> => ({ exceptions: listExceptions(wbOf(req.params.rid)) }))

  const no = (say: () => string) => async () => { throw new WorkbenchError(409, say()) }
  app.patch(`${R}/:id`, replies(C.ProblemOne), no(closed))
  app.delete(`${R}/:id`, replies(C.ProblemOne), no(closed))
  for (const url of [R, X, `${R}/:id/open`, `${R}/:id/close`, `${R}/:id/claims`, `${R}/:id/attempts`, `${R}/:id/attempts/record`, `${R}/:id/attempts/:aid/start`, `${R}/:id/attempts/:aid/report`, `${R}/:id/report`, `${R}/:id/decide`]) app.post(url, replies(C.ProblemOne), no(closed))
  app.post(`${R}/:id/attempts/:aid/verdict`, replies(C.ProblemOne), no(noVerdict))
}
