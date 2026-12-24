/**
 * 앱 문서 화면의 읽기 API (명세 133 PR 2a, 서버 appDocs.ts · routes/appDocs.ts). 읽기만 한다.
 * 글은 받아 둔 origin/main에서 읽고, git이 없는 앱(내려받은 앱)은 앱에 든 소개만 준다.
 */
import { z } from 'zod'
import { SPEC_STATES, type SpecDoc } from '../spec-doc.mjs'

const nullable = z.string().nullable()
const Words = z.object({ ko: z.string(), en: z.string().optional() }).strict()

/** 명세 · 목표 한 장에서 읽은 것 (core spec-doc.mjs의 SpecDoc) */
export const AppDocSpec: z.ZodType<SpecDoc> = z.object({
  file: z.string(), kind: z.enum(['spec', 'goal']), archived: z.boolean(), number: z.number().int().nullable(),
  title: z.string(), short: nullable, area: z.array(z.string()), goal: nullable, summary: nullable,
  state: z.enum(SPEC_STATES).nullable(), design: z.boolean(),
  approved: z.boolean(), approvedOn: nullable, changedSections: z.array(z.string()),
  end: z.object({ date: nullable, word: nullable, text: z.string() }).strict().nullable(),
  moved: z.object({ date: z.string(), left: z.array(z.string()) }).strict().nullable(),
  conditions: z.object({
    list: z.array(z.object({
      id: z.string(), text: z.string(), methods: z.array(z.enum(['시험', '그림', '사용자 확인'])), checked: z.boolean(), evidence: nullable,
      review: z.object({ ok: z.boolean(), text: z.string() }).strict().nullable(), confirmed: nullable, rejected: nullable,
      user: z.boolean(), built: z.boolean(), reviewed: z.boolean(), done: z.boolean(),
    }).strict()),
    total: z.number().int(), done: z.number().int(), unnumbered: z.number().int(), countable: z.boolean(),
  }).strict(),
  brief: z.object({ change: nullable, decide: nullable, risk: nullable, check: nullable }).strict().nullable(),
  questions: z.array(z.object({ id: nullable, text: z.string(), answer: nullable, background: nullable, options: z.array(z.object({ name: z.string(), text: nullable }).strict()) }).strict()),
  checks: z.array(z.object({ id: z.string(), text: z.string(), rejected: nullable }).strict()),
  paths: z.array(z.string()), prs: z.array(z.number().int()),
  agents: z.array(z.object({ pr: z.number().int(), branch: z.string(), where: z.enum(['app', 'outside']), chat: nullable, name: nullable }).strict()),
}).strict()

export const AppDoc = z.object({
  /** 저장소 기준 경로 */
  path: z.string(),
  title: Words,
  /** 머리말 summary (스킬은 description, 명세 · 목표는 없으면 「목표」의 첫 문장). 없으면 null */
  summary: Words.nullable(),
  /** 고친 날 (YYYY-MM-DD, main의 기록에서). 내려받은 앱은 null */
  updated: nullable,
  /** 사용자가 승인해야 바뀌는 글인가 (.agents/rules/development.md의 목록) */
  locked: z.boolean(),
  /** 명세와 목표만 */
  spec: AppDocSpec.nullable(),
}).strict()
export type AppDoc = z.infer<typeof AppDoc>

/** 초안이 있는 곳. id를 /api/app-docs/file의 from에 넣는다 */
export const AppDocSource = z.object({
  id: z.string(),
  /** chat = 앱 고치기 대화의 작업 폴더, folder = 앱 밖 작업 폴더, pr = 열린 PR */
  kind: z.enum(['chat', 'folder', 'pr']),
  /** 폴더 이름(chat은 대화 id)이나 브랜치 이름 */
  name: z.string(),
  pr: z.number().int().nullable(),
  url: nullable,
}).strict()
export type AppDocSource = z.infer<typeof AppDocSource>

/** main에 아직 없는 명세 · 목표 */
export const AppDraft = z.object({
  path: z.string(),
  title: z.string(),
  /** 다른 계정이나 fork의 PR이면 false: 제목은 PR의 제목이고 글과 spec이 없다. 내 차례에 세지 않는다 */
  trusted: z.boolean(),
  /** 고친 때 (ISO) */
  updated: nullable,
  spec: AppDocSpec.nullable(),
  /** 같은 초안이 있는 곳들. 첫째의 글을 읽은 것이다 */
  sources: z.array(AppDocSource).min(1),
}).strict()
export type AppDraft = z.infer<typeof AppDraft>

export const AppDocs = z.object({
  /** main = 받아 둔 origin/main, bundle = 앱에 든 글(앱 소개만) */
  source: z.enum(['main', 'bundle']),
  /** 관리자 앱인가. 아니면 앱 소개만 담는다 */
  admin: z.boolean(),
  commit: nullable,
  /** 이 컴퓨터가 GitHub에서 마지막으로 받은 때 (ISO). 모르면 null */
  fetchedAt: nullable,
  /** 잠긴 글 목록의 경로. 폴더의 자물쇠는 core isProtected로 본다. 목록을 읽지 못하면 null이고, 그때는 모든 글을 잠긴 것으로 보인다 */
  locks: z.array(z.string()).nullable(),
  docs: z.array(AppDoc),
  drafts: z.array(AppDraft),
  /** 할 일 파일에서 사용자 차례인 것: 내가 할 일과, 답하지 않은 물음 (내 차례의 수를 세는 데 쓴다. 온 글은 /api/app-docs/status) */
  todo: z.object({ mine: z.array(z.object({ id: z.string(), title: z.string() }).strict()), asks: z.array(z.object({ id: z.string(), title: z.string(), todo: z.string() }).strict()) }).strict(),
  /** 열린 PR을 마지막으로 읽은 때와, 지금 읽지 못한 까닭. PR을 읽지 않는 앱은 둘 다 null */
  prs: z.object({ at: nullable, error: nullable }).strict(),
}).strict()
export type AppDocs = z.infer<typeof AppDocs>

/** git ls-tree -r origin/main과 같은 목록 (관리자 앱만) */
export const AppDocsTree = z.object({ commit: z.string(), files: z.array(z.string()) }).strict()
export type AppDocsTree = z.infer<typeof AppDocsTree>

export const AppDocFileQuery = z.object({
  path: z.string().min(1).max(500),
  /** 초안이면 AppDocSource.id. 없으면 main(내려받은 앱은 앱에 든 글) */
  from: z.string().min(1).max(200).optional(),
}).strict()
/** 이 컴퓨터에 있는 그 파일을 맥 앱으로 연다 (「맥 앱으로 열기」) */
export const AppDocOpen = AppDocFileQuery
export type AppDocOpen = z.infer<typeof AppDocOpen>
export const AppDocOk = z.object({ ok: z.literal(true) }).strict()
export type AppDocOk = z.infer<typeof AppDocOk>
export const AppDocFile = z.object({
  path: z.string(),
  from: nullable,
  /** 글이 아니거나(그림 등) 1MB가 넘거나 링크면 null */
  text: nullable,
  size: z.number().int(),
  updated: nullable,
  locked: z.boolean(),
  /** 이 컴퓨터에 있는 그 파일의 전체 경로 (「전체 경로 복사」). 없으면 null */
  fullPath: nullable,
}).strict()
export type AppDocFile = z.infer<typeof AppDocFile>
