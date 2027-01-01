// 프로젝트 제안의 도구 (명세 164): 켠 프로젝트의 앱 안 대화만 받는다. 제안 · 지난 제안과 답 읽기 · 거르기의 판정(거르는 대화만).
// 사용자의 답을 적는 도구는 두지 않는다. 설명은 ASD-STE100 원칙으로 쓴다 (plugins/proposals/mcp.ts와 같다)
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { PROJECT_PROPOSAL_CRITERIA, proposalsText } from '@rw/core'
import * as C from '@rw/core/contract/projectProposals'
import type { Text } from './mcp.js'
import type { McpOptions } from './mcpOptions.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
interface Deps {
  project: z.ZodString
  read: (url: string) => Promise<Reply>
  write: (url: string, payload: unknown) => Promise<Reply>
  ro: { readOnlyHint: true; openWorldHint: false }
  writeOnce: { readOnlyHint: false; destructiveHint: false; idempotentHint: false; openWorldHint: false }
}

/** 연결 안내 한 줄 */
export const PROJECT_PROPOSALS_BRIEF = 'The user wants ideas for this project: when your work shows a useful next step or direction that nobody asked for, search proposal_list with query, send proposal_add if the idea meets the five criteria in its description, and continue your work. Never start a proposal yourself: only the user turns one into a task. A problem in the app goes to feedback_report when you have that tool, not here.'

const text = (s: string) => ({ content: [{ type: 'text' as const, text: s }] })
const CRITERIA = PROJECT_PROPOSAL_CRITERIA.map((c) => `${c.n}. ${c.en}`)

/** 제안을 켠 프로젝트의 대화만 도구를 받는다. 앱이 나온 곳을 적으므로 대화를 모르는 입구에는 없다 */
export function registerProjectProposals(server: McpServer, d: Deps, { chat, appChat, central, proposals, asked }: McpOptions): void {
  if (!chat || appChat || central || !proposals) return
  /** 앱이 제안을 거르라고 연 대화 */
  const screens = asked === 'proposals'
  const at = (rid: string) => `/api/researches/${encodeURIComponent(rid)}/proposals`
  server.registerTool('proposal_list', {
    title: 'Past proposals for a project',
    description: 'The ideas that agents proposed for this project, and what became of each: the verdict of the screening, and the answer of the user with the reason. Before you propose, search with query, so that you do not repeat an idea. Without query it shows the newest. Give id to read one in full.' + (screens ? ' waiting: true gives every proposal that waits for screening, in full.' : ''),
    inputSchema: {
      project: d.project,
      query: z.string().max(200).optional().describe('Words to find, separated by spaces. One matching word is enough; proposals that match more words come first'),
      id: z.string().max(100).optional().describe('One proposal id, to read it in full. The other fields are then ignored'),
      waiting: z.boolean().optional().describe('Only the proposals that wait for screening, in full'),
      max: z.number().int().min(1).max(50).optional().describe('How many (default 20)'),
    },
    annotations: d.ro,
  }, async ({ project, ...o }) => {
    const r = await d.read(at(project))
    if (!r.ok) return r.error
    const b = C.ProposalList.parse(r.body)
    if (!b.on) return text('Agent proposals are off in this project.')
    return text([proposalsText(b.proposals, o), ...(b.broken.length ? [`Files that the app cannot read: ${b.broken.map((x) => `${x.file} (${x.message})`).join(' · ')}`] : [])].join('\n\n'))
  })
  if (!screens) server.registerTool('proposal_add', {
    title: 'Propose something for a project',
    description: [
      'Propose one idea for this project that the user did not ask for: a check, a direction, a connection or a missed item. Another conversation screens it with the same criteria, and the user decides. It is not a task and nobody starts it before the user makes it one.',
      'Criteria. Propose only when all five are true. The number of proposals has no limit.',
      ...CRITERIA,
      'For criterion 3, search proposal_list with query and read task_list before you propose.',
      'Do not use this tool for a problem in the app: use feedback_report. Do not use it for work that follows directly from your task: put that in next of task_report.',
      'The app adds the conversation, its task and the agent. After you send it, continue your work. Do not start the proposal and do not wait for an answer.',
      'Writing rules: write in the language of the user. Use short sentences, with one fact in each.',
    ].join('\n'),
    inputSchema: {
      project: d.project,
      what: C.ProposalBody.shape.what.describe('What to do, in one sentence'),
      evidence: z.array(z.object({
        kind: z.enum(C.PROPOSAL_EVIDENCE_KINDS).describe('file (a note or another file of the project) · task (a task, one of its claims or runs) · lit (a paper) · concept (a concept note of the library)'),
        ref: C.ProposalEvidence.shape.ref.describe('The place. file: path from the repository root, with #heading if useful. task: the task id, or <task id>#C-01 or <task id>#R1. lit: bib key, DOI or address. concept: concept id. The app refuses a place that does not exist'),
        says: C.ProposalEvidence.shape.says.describe('What that place says, and why it supports the idea'),
        guess: z.boolean().optional().describe('true when you did not open the place and check it. The user then sees it as a guess'),
      }).strict()).min(1).max(8).describe('One entry for each place'),
      expect: C.ProposalBody.shape.expect.describe('What the project learns or saves if the idea is right'),
      firstCheck: C.ProposalBody.shape.firstCheck.describe('The cheapest single step that can show the idea is wrong'),
      done: C.ProposalBody.shape.done.describe('What result finishes the work, or makes it stop'),
      again: C.ProposalBody.shape.again.describe('Only to propose an earlier idea again: its id, and what changed since'),
      slug: C.ProposalBody.shape.slug.describe('2-5 English words for the file name, when what is not in English'),
    },
    annotations: d.writeOnce,
  }, async ({ project, ...a }) => {
    const r = await d.write(at(project), { ...a, chat })
    if (!r.ok) return r.error
    const { proposal } = C.ProposalOne.parse(r.body)
    return text(`Proposal ${proposal.id} is kept in ${proposal.file}. It waits for screening, and then for the user. Do not start it. Continue your work.`)
  })
  if (screens) server.registerTool('proposal_screen', {
    title: 'Screen proposals',
    description: [
      'Record your verdict on one or more proposals of this project. Read them first with proposal_list and waiting: true. Open each place of evidence yourself.',
      'Criteria:', ...CRITERIA,
      'keep: it meets all five. Keep every such proposal; the number has no limit. merge: the same idea is already a proposal or a task; give into. drop: it fails a criterion; give criterion. hold: you could not open the evidence; the next screening checks it again. Do not hold a proposal because there are many.',
      'reasons: one to five lines, one fact each, in the language of the user. The user sees them.',
      'If one item is wrong, the app records nothing. Fix it and call again. You cannot screen a proposal that this conversation made or that the user answered.',
    ].join('\n'),
    inputSchema: {
      project: d.project,
      items: z.array(z.object({
        id: z.string().describe('Proposal id'), verdict: z.enum(C.PROPOSAL_VERDICTS), reasons: C.ProposalVerdict.shape.reasons,
        criterion: C.ProposalVerdict.shape.criterion.describe(`For drop: ${PROJECT_PROPOSAL_CRITERIA.map((c) => `${c.n} = ${c.short}`).join(' · ')}`),
        into: z.string().optional().describe('For merge: the id of the other proposal or the task'),
      }).strict()).min(1).max(20),
    },
    annotations: d.writeOnce,
  }, async ({ project, items }) => {
    const r = await d.write(`${at(project)}/screen`, { chat, items })
    if (!r.ok) return r.error
    return text(`Recorded ${C.ProposalScreened.parse(r.body).saved} verdicts.`)
  })
}
