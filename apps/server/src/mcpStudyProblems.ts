// 에이전트용 입구(mcp.ts)의 study_problems_add: 공부 주제의 「문제와 복습」에 문제를 더한다 (명세 181 PR 4, studyProblems.ts).
// 더하기만 한다: 있는 문제를 고치거나 지우지 못하고, 결과는 사용자가 풀 때만 적힌다. 낸 쪽은 「에이전트」로 남는다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { AddStudyProblemsBody, StudyProblemIn, StudyProblemsAdded, STUDY_PROBLEMS_MAX } from '@rw/core/contract/studyProblems'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

export function registerStudyProblems(server: McpServer, o: { post: (url: string, payload: unknown) => Promise<Reply>; w: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }; chat?: string }): void {
  const p = StudyProblemIn.shape
  server.registerTool('study_problems_add', {
    title: 'Add study problems',
    description: `Add problems to a study topic, for the user to solve on its page 「문제와 복습」 (Problems and review). The app keeps the results and brings each problem back for review. Use it only when the user asks for problems and the library has a topic for them; without one, a quiz in the conversation is a screen_show card. First read the chapter with study_chapter: it shows the goals, the notes and the problems already there, so none is repeated. Ask for understanding, base every problem on a source you have read, and make each wrong choice a mistake someone could really make. Up to ${STUDY_PROBLEMS_MAX} in one call.`,
    inputSchema: {
      topic: z.string().trim().min(1).describe('Topic id, from study_chapter'),
      set: AddStudyProblemsBody.shape.set.options[1].shape.title.describe('Name of the set they go into, such as "Attention: check yourself". Problems added under the same name join that set'),
      problems: z.array(z.object({
        chapter: z.number().int().min(1).optional().describe('Number of the chapter, from study_chapter. Leave it out when the problem spans the topic'),
        q: p.q.describe('The question, Markdown with $…$ math'),
        choices: p.choices.describe('Two to five choices. Omit for a short written answer'),
        answer: p.answer.describe('With choices: the number of the right one, such as "2". Without: a model answer'),
        why: p.why.describe('Why it is right, and why the likely wrong answer is wrong'),
        sources: p.sources.unwrap().min(1).describe('What it is based on: [[concept note name]], [@bib key] or a web address'),
      }).strict()).min(1).max(STUDY_PROBLEMS_MAX),
    },
    annotations: o.w,
  }, async ({ topic, set, problems }) => {
    const r = await o.post(`/api/library/study/${encodeURIComponent(topic)}/problems`, { set: { title: set }, problems: problems.map(({ chapter, ...x }) => ({ ...x, ...(chapter !== undefined && { chapter: chapter - 1 }) })), ...(o.chat && { chat: o.chat }) } satisfies AddStudyProblemsBody)
    if (!r.ok) return r.error
    const b = StudyProblemsAdded.parse(r.body)
    return { content: [{ type: 'text', text: `Added ${b.added} problem(s) to "${b.set.title}" on the topic's 「문제와 복습」 page. ${b.door ? ' A card with the button 「문제 풀기」 (Solve) is in the conversation.' : ''} Tell the user in one or two lines what they cover. Do not write the questions or any answer in chat: the page shows the answers after the user answers.` }] }
  })
}
