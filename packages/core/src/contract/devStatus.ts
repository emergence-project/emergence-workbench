/** 개발 현황 (명세 133 PR 2b, 서버 devStatus.ts). 만드는 함수는 core dev-status.mjs 하나이고, 앱 서버와 `pnpm agent:dev-status`가 함께 쓴다 */
import { z } from 'zod'
import type { DevStatus } from '../dev-status.mjs'

const nullable = z.string().nullable()
const Words = z.object({ ko: z.string(), en: z.string() }).strict()
const ToDoc = z.object({ kind: z.literal('doc'), path: z.string(), from: z.string().optional() }).strict()
const ToTodo = z.object({ kind: z.literal('todo'), id: z.string() }).strict()
/** 물음의 답을 적을 글 (dev-status.d.mts AskTo) */
const AskTo = z.discriminatedUnion('kind', [ToDoc, ToTodo])
const To = z.discriminatedUnion('kind', [
  ToDoc,
  z.object({ kind: z.literal('pr'), url: z.string() }).strict(),
  ToTodo,
  z.object({ kind: z.literal('ask'), id: z.string() }).strict(),
  z.object({ kind: z.literal('feedback') }).strict(),
  z.object({ kind: z.literal('chat'), id: z.string() }).strict(),
])
/** 물음의 선택지 하나 (core spec-doc.mjs questionLines) */
export const AskOption = z.object({ name: z.string(), text: nullable, pros: z.string().optional(), cons: z.string().optional(), effect: z.string().optional() }).strict()
const Todo = z.object({ id: z.string(), number: z.number().int().nullable(), title: z.string(), body: z.string(), waits: z.array(Words) }).strict()
const Status: z.ZodType<DevStatus> = z.object({
  at: z.string(), mainAt: nullable, version: nullable, prs: z.object({ at: nullable, error: nullable }).strict(), chats: z.boolean(),
  sections: z.array(z.object({
    id: z.string(), name: Words, note: Words.nullable(), count: z.number().int(),
    groups: z.array(z.object({
      id: z.string(), name: Words, note: Words.nullable(), count: z.number().int(), unit: Words.nullable(),
      rows: z.array(z.object({ title: z.string(), area: z.array(z.string()), sub: Words, to: To.nullable() }).strict()),
      unknown: z.boolean().optional(),
    }).strict()),
  }).strict()),
  later: z.number().int(),
  todos: z.object({ mine: z.array(Todo), next: z.array(Todo), later: z.array(Todo) }).strict(),
  questions: z.array(z.object({ id: z.string(), title: z.string(), background: nullable, options: z.array(AskOption), multi: z.boolean().optional(), recommended: z.array(z.string()).optional(), talk: z.literal(true).optional(), source: Words, to: AskTo, from: z.string().optional() }).strict()),
  unread: z.array(z.string()),
}).strict()

/** name = 갈래 이름 (「정할 것」): 그 갈래의 줄을 모두 준다 */
export const DevStatusQuery = z.object({ name: z.string().min(1).max(40).optional() }).strict()
export const DevStatusReply = z.object({
  status: Status,
  /** 에이전트가 받는 글 그대로 */
  text: z.string(),
  /** 최근에 바뀐 글의 경로, 새것부터 (문서 홈) */
  recent: z.array(z.string()),
}).strict()
export type DevStatusReply = z.infer<typeof DevStatusReply>

/** 이 파일들을 고치는 다른 일 (GET /api/app-docs/works). files = 저장소 경로, 한 줄에 하나. chat · branch = 묻는 대화나 브랜치(자기 일은 뺀다), max = 줄 수 */
export const FileWorksQuery = z.object({ files: z.string().trim().min(1).max(8000), chat: z.string().max(100).optional(), branch: z.string().max(300).optional(), max: z.coerce.number().int().positive().optional() }).strict()
export const FileWorksReply = z.object({ /** 사흘 안에 고친 다른 일의 수 */ count: z.number().int(), /** 겹치는 일이 있다: 멈춘 일과 다른 계정의 PR도 센다 */ found: z.boolean(), /** 보지 못한 것이나 덜 새로운 것 */ gaps: z.array(z.string()), /** 에이전트가 받는 글. gaps도 들어 있다 */ text: z.string() }).strict()
export type FileWorksReply = z.infer<typeof FileWorksReply>

export const DocSearchQuery = z.object({ q: z.string().max(200) }).strict()
export const DocSearch = z.object({
  hits: z.array(z.object({
    path: z.string(),
    /** 본문에서 찾은 줄. 제목이나 파일 이름에서 찾았으면 null */
    line: nullable,
  }).strict()),
  /** 더 있으나 자른 수 */
  more: z.number().int(),
}).strict()
export type DocSearch = z.infer<typeof DocSearch>
