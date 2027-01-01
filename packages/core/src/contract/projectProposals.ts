/**
 * 프로젝트 제안의 API 계약 (명세 164): 에이전트가 연구 · 업무 프로젝트에 먼저 내는 할 일. 앱에 대한 제안(contract/proposals.ts)과 자리 · 파일 · 도구가 다르다.
 * 파일은 workbench/proposals/<날짜>-<이름>.md 하나에 제안 하나 (docs/repo-format.md §7.2). 규칙(기준 · 상태)은 core project-proposals.ts
 */
import { z } from 'zod'

/** 근거의 자리: 프로젝트 저장소의 파일 · 작업(주장 C-01 · 실행 R1까지) · 문헌(bib 키나 DOI · 주소) · 라이브러리의 개념노트 */
export const PROPOSAL_EVIDENCE_KINDS = ['file', 'task', 'lit', 'concept'] as const
/** 거르기의 판정: 남김 · 합침(같은 제안이나 작업이 이미 있음) · 거름(기준에 어긋남) · 보류(근거를 확인하지 못함) */
export const PROPOSAL_VERDICTS = ['keep', 'merge', 'drop', 'hold'] as const
/** 사용자의 답: 작업으로 만듦 · 나중에 · 쓰지 않음 · 되살림 */
export const PROPOSAL_ANSWERS = ['task', 'later', 'no', 'restore'] as const
/** 상태는 저장하지 않고 판정과 답에서 읽는다 (project-proposals.ts proposalState) */
export const PROPOSAL_STATES = ['waiting', 'kept', 'later', 'task', 'no', 'dropped', 'merged'] as const

const line = (max: number) => z.string().trim().min(1).max(max)
export const PROPOSAL_ID = /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*$/
const Id = z.string().regex(PROPOSAL_ID)
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

/** guess = 그 자리를 열어 확인하지 않았다 (화면의 「추정」) */
export const ProposalEvidence = z.object({ kind: z.enum(PROPOSAL_EVIDENCE_KINDS), ref: line(300), says: line(600), guess: z.boolean().optional() }).strict()

/** POST /researches/:rid/proposals: 에이전트의 제안. 빠진 칸은 계약이, 열리지 않는 근거의 자리는 서버가 거절한다 */
export const ProposalBody = z.object({
  what: line(200),
  evidence: z.array(ProposalEvidence).min(1).max(8),
  expect: line(600),
  firstCheck: line(600),
  done: line(600),
  /** 앞의 제안을 다시 낼 때: 그 제안의 id와 달라진 것 */
  again: z.object({ id: Id, changed: line(600) }).strict().optional(),
  /** 파일 이름의 영어 낱말 (제목이 한국어일 때) */
  slug: z.string().trim().max(60).optional(),
  chat: z.string(),
}).strict()

export const ProposalVerdict = z.object({
  verdict: z.enum(PROPOSAL_VERDICTS), reasons: z.array(line(300)).min(1).max(5),
  /** 어긋난 기준의 번호 (거름) */
  criterion: z.number().int().min(1).max(5).optional(),
  /** 합칠 제안이나 작업의 id (합침) */
  into: Id.optional(),
  at: z.string(), chat: z.string(),
}).strict()
/** POST /researches/:rid/proposals/screen: 거르는 대화의 판정. 하나라도 틀리면 아무것도 적지 않는다 */
export const ProposalScreenBody = z.object({
  chat: z.string(),
  items: z.array(ProposalVerdict.omit({ at: true, chat: true }).extend({ id: Id })).min(1).max(20),
}).strict()
export const ProposalScreened = z.object({ saved: z.number().int() }).strict()

export const ProposalAnswer = z.object({
  answer: z.enum(PROPOSAL_ANSWERS), at: z.string(),
  /** 쓰지 않는 까닭 */
  reason: z.string().optional(),
  /** 나중에: 이 날부터 다시 보인다 */
  until: Day.optional(),
  /** 만든 작업의 id */
  task: Id.optional(),
}).strict()
/** POST /researches/:rid/proposals/:id/answer: 사용자만. 작업으로 만드는 답은 작업을 만드는 길이 적는다 */
export const ProposalAnswerBody = z.discriminatedUnion('answer', [
  z.object({ answer: z.literal('later'), until: Day, baseHash: z.string() }).strict(),
  z.object({ answer: z.literal('no'), reason: z.string().trim().max(600).optional(), baseHash: z.string() }).strict(),
  z.object({ answer: z.literal('restore'), baseHash: z.string() }).strict(),
])

export const Proposal = z.object({
  id: z.string(), file: z.string(), hash: z.string(),
  what: z.string(), evidence: z.array(ProposalEvidence), expect: z.string(), firstCheck: z.string(), done: z.string(),
  again: z.object({ id: z.string(), changed: z.string() }).strict().optional(),
  /** 나온 곳: 앱이 적는다 */
  from: z.object({ chat: z.string(), task: z.string().optional() }).strict(),
  agent: z.string(), model: z.string().optional(), created: z.string(),
  verdicts: z.array(ProposalVerdict), answers: z.array(ProposalAnswer),
  state: z.enum(PROPOSAL_STATES),
}).strict()
export const ProposalOne = z.object({ proposal: Proposal }).strict()
/** GET /researches/:rid/proposals. on = 이 프로젝트에서 제안을 켰다. 꺼도 파일은 남고 목록만 비운다 */
export const ProposalList = z.object({
  on: z.boolean(), proposals: z.array(Proposal),
  /** 읽지 못한 파일과 까닭 */
  broken: z.array(z.object({ file: z.string(), message: z.string() }).strict()),
}).strict()

export type ProposalEvidence = z.infer<typeof ProposalEvidence>
export type ProposalBody = z.infer<typeof ProposalBody>
export type ProposalVerdict = z.infer<typeof ProposalVerdict>
export type ProposalScreenBody = z.infer<typeof ProposalScreenBody>
export type ProposalScreened = z.infer<typeof ProposalScreened>
export type ProposalAnswer = z.infer<typeof ProposalAnswer>
export type ProposalAnswerBody = z.infer<typeof ProposalAnswerBody>
export type ProposalState = (typeof PROPOSAL_STATES)[number]
export type Proposal = z.infer<typeof Proposal>
export type ProposalOne = z.infer<typeof ProposalOne>
export type ProposalList = z.infer<typeof ProposalList>
