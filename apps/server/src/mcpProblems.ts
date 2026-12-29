// 에이전트용 입구(mcp.ts)의 흐름 도구: problems · problem_brief · problem_read · problem_exceptions. 읽기만 한다 (명세 113)
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import * as C from '@rw/core/contract/problems'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
type Hints = { readonly readOnlyHint: boolean; readonly openWorldHint: false; readonly destructiveHint?: false; readonly idempotentHint?: false }

/** 연결할 때 에이전트에게 주는 순서 (mcp.ts INSTRUCTIONS의 한 줄) */
export const PROBLEM_INSTRUCTIONS = 'Flows (the app screen 흐름 · Flow; the folder workbench/problems/) are an older record of questions, claims and attempts and are read-only: problems lists them, problem_brief gives a short brief, problem_read every field, problem_exceptions the exceptions. Do not write under workbench/problems/. New work on a question goes in a task (the task lines above say how one starts on this connection): task_report for the results and claims, task_run_add for calculations and checks; the user judges the claims.'

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const json = (v: unknown): Text => text(JSON.stringify(v, null, 1))
const enc = encodeURIComponent
export function registerProblemTools(server: McpServer, o: {
  project: z.ZodString
  read: (url: string) => Promise<Reply>
  ro: Hints
}): void {
  const { project, read, ro } = o
  const problem = z.string().describe('Flow id (from the problems tool)')
  const attempt = z.string().describe('Attempt id (a, b, c … from problem_brief or problem_read)')
  const claim = z.string().describe('Claim number (1, 2, 3 … from problem_brief or problem_read)')
  const R = (rid: string, id?: string) => `/api/researches/${enc(rid)}/problems${id ? `/${enc(id)}` : ''}`

  server.registerTool('problems', {
    title: 'List flows',
    description: 'Flows of a project (workbench/problems/): id, question, state (open = the user started it; draft = the user is still writing its message; proposed = suggested by an agent, waiting for the user; closed), attempts used / limit, counts by attempt state, the next candidate and why work is stopped (stop).',
    inputSchema: { project },
    annotations: ro,
  }, async ({ project: rid }) => {
    const r = await read(R(rid))
    if (!r.ok) return r.error
    const b = C.ProblemList.parse(r.body)
    return json({ problems: b.problems.map(({ waiting: _w, ...row }) => row), ...(b.diagnostics.length && { diagnostics: b.diagnostics }) })
  })

  server.registerTool('problem_brief', {
    title: 'Read a flow (short brief)',
    description: 'A short brief of one flow, under 3KB: the question, the user\'s message (the sentence if the answer is yes, if it is no) and reader, the grading rule, the claims (number, computed state, which side or which claim each supports, the attempts that ground it), lessons of dropped attempts (do not go down the same path), attempts awaiting a verdict, the next candidate and the limit. Read this first; use problem_read only when you need every field.',
    inputSchema: { project, problem },
    annotations: ro,
  }, async ({ project: rid, problem: id }) => {
    const r = await read(`${R(rid, id)}/brief`)
    return r.ok ? text(C.ProblemBrief.parse(r.body).markdown) : r.error
  })

  server.registerTool('problem_read', {
    title: 'Read a flow (all fields)',
    description: 'Every field of one flow: its claims (statement, condition, the claim above or the side, computed state, attempts aimed at each) and its attempts (the claim aimed at, what was done, result, files, verdict with the check outside the fitted condition), lessons, direction reports and the user\'s decisions. With claim, only that claim and the attempts aimed at it. With attempt, only that attempt.',
    inputSchema: { project, problem, claim: claim.optional(), attempt: attempt.optional() },
    annotations: ro,
  }, async ({ project: rid, problem: id, claim: cid, attempt: aid }) => {
    const r = await read(R(rid, id))
    if (!r.ok) return r.error
    const p = C.ProblemOne.parse(r.body).problem
    if (cid) {
      const c = p.claims.find((x) => x.id === cid.trim())
      return c ? json({ claim: c, attempts: p.attempts.filter((a) => a.claim === c.id), under: p.claims.filter((x) => x.under === c.id) }) : text(`No claim ${cid} in flow ${id}. Claims: ${p.claims.map((x) => x.id).join(', ') || 'none'}.`)
    }
    if (!aid) return json(p)
    const a = p.attempts.find((x) => x.id === aid.toLowerCase())
    return a ? json(a) : text(`No attempt ${aid} in flow ${id}. Attempts: ${p.attempts.map((x) => x.id).join(', ') || 'none'}.`)
  })

  const X = (rid: string) => `/api/researches/${enc(rid)}/problem-exceptions`
  server.registerTool('problem_exceptions', {
    title: 'List exceptions to the flow rules',
    description: 'The exception lines of a project, newest first: what the app refused under a rule (kind refused, with the rule) and what agents or the user recorded. With problem, only that flow.',
    inputSchema: { project, problem: problem.optional() },
    annotations: ro,
  }, async ({ project: rid, problem: id }) => {
    const r = await read(X(rid))
    if (!r.ok) return r.error
    const all = C.FlowExceptionList.parse(r.body).exceptions
    return json({ exceptions: id ? all.filter((e) => e.problem === id) : all })
  })
}
