/** 기계 검증 확장의 API 계약 (명세 123). 서버 plugins/verification · 화면 plugins/verification */
import { z } from 'zod'
import { DocBlock, DocBlockLabelBody } from './docs.js'
import { TaskStart } from './tasks.js'
import { BLOCK_STATES } from '../plugins/verification/index.js'

/** Lean 검사 결과의 단계. definition = 증명할 것이 없는 정의. 「증명됨」(proved)은 앱이 돌린 검사의 결과에서만 나온다 */
export const LEAN_STAGES = ['failed', 'statement', 'conditional', 'proved', 'definition'] as const
const short = z.string().max(500)
/** 검사 도구가 이름표마다 적는 한 줄 */
export const LeanItem = z.object({
  label: z.string().regex(/^[a-z0-9]{5}$/),
  /** Lean의 이름과 그 자리 (저장소 기준) */
  name: short.min(1), file: short.min(1), line: z.number().int().positive().optional(),
  /** Lean 문장 (증명은 빼고) */
  statement: z.string().max(20_000),
  stage: z.enum(LEAN_STAGES),
  /** 조건부일 때: 아직 증명하지 않은 가정 */
  assumes: z.array(short).max(100).default([]),
  axioms: z.array(short).max(100).default([]),
}).strict()
/** 검사 도구가 RW_CHECK_OUT에 적는 파일 */
export const LeanReport = z.object({ version: z.literal(1), items: z.array(LeanItem).max(5000), problems: z.array(z.string().max(2000)).max(500).default([]) }).strict()

export const VerificationBlock = DocBlock.extend({
  state: z.enum(BLOCK_STATES),
  /** 이 블록이 쓰는 다른 블록 (노트의 Uses 줄에 적힌 그대로) */
  refs: z.array(z.string()),
  /** 이 블록을 참조하거나 끼워 넣은 곳의 수 */
  uses: z.number().int(),
  /** 라이브러리의 블록을 쓰는 다른 프로젝트의 노트 */
  usedIn: z.array(z.object({ rid: z.string(), project: z.string(), doc: z.string(), note: z.string() }).strict()).optional(),
  /** 사용자가 보관했다: 할 일이 없으면 목록에서 숨긴다 */
  archived: z.literal(true).optional(),
  /** 블록의 글이나 상태가 마지막으로 바뀐 때 (ms) */
  at: z.number(),
  /** 그 주장이 성립하는 조건 */
  condition: z.string().optional(),
  /** 이 상태를 읽은 작업의 주장. 맡긴 적이 없으면 없다 */
  claim: z.object({
    task: z.string(), id: z.string(),
    /** 그 작업을 닫았다 */
    closed: z.literal(true).optional(),
  }).strict().optional(),
  /** 이 컴퓨터의 앱이 돌린 Lean 검사의 결과. stale = 그 뒤에 Lean 코드가 바뀜 */
  lean: LeanItem.omit({ label: true }).extend({ at: z.string(), stale: z.literal(true).optional() }).strict().optional(),
  /** 뜻 점검의 결과: 검증한 것을 수식으로 옮긴 글과, 블록의 글과 갈리는 점. stale = 점검한 뒤 바뀐 것(블록의 글 · Lean 문장 · 계산) */
  meaning: z.object({ at: z.string(), agent: z.string(), model: z.string().optional(), result: z.enum(['same', 'different']), statement: z.string(), differences: z.array(z.string()), stale: z.array(z.enum(['block', 'lean', 'runs'])).optional() }).strict().optional(),
  /** 뜻을 점검할 Lean 문장이나 계산이 있다 */
  checkable: z.literal(true).optional(),
}).strict()
/** GET /researches/:rid/verification: 프로젝트의 블록 모두. 목록은 저장하지 않고 노트와 작업에서 만든다 */
export const VerificationList = z.object({
  blocks: z.array(VerificationBlock),
  /** 태그와 이름이 같은 개념노트의 제목 · 다른 이름 (한국어 이름으로도 찾는다). 그런 개념노트가 없는 태그는 없다 */
  tagNames: z.record(z.string(), z.array(z.string())),
}).strict()
/** GET /verification/all: 모든 프로젝트의 블록. failed = 읽지 못한 프로젝트의 이름 */
export const VerificationAll = z.object({ tagNames: VerificationList.shape.tagNames, blocks: z.array(VerificationBlock.extend({ rid: z.string(), project: z.string() })), failed: z.array(z.string()) }).strict()
/** PUT /verification/pair: 라이브러리와 짝인 저장소(등록한 프로젝트)를 고른다. 여러 연구가 함께 쓰는 검증 코드를 그곳에 둔다. null = 고르지 않음 */
export const Pair = z.object({ rid: z.string().nullable() }).strict()
/** GET /researches/:rid/verification/promote?label=: 라이브러리에 올릴 때 함께 옮길 블록. 참조하는 블록이 앞에 온다. stop = 올릴 수 없는 까닭 */
export const PromotePlan = z.object({
  moves: z.array(z.object({ label: z.string(), title: z.string(), body: z.string(), kind: DocBlock.shape.kind, note: z.string(), state: z.enum(BLOCK_STATES) }).strict()),
  stop: z.string().optional(),
}).strict()
/** POST …/verification/promote: 사용자만. seen = 화면이 보인 함께 옮길 블록. 개념노트로 옮긴 뒤 코드를 옮기고 검사하는 일을 새 대화에 맡긴다. 돌려주는 것은 라이브러리의 작업(TaskOne) */
export const PromoteBody = z.object({ label: z.string().regex(/^[a-z0-9]{5}$/), concept: z.string().min(1), seen: z.array(z.string()).min(1), start: TaskStart }).strict()
/** GET …/verification/mathlib?q=: 이 컴퓨터에 받아 둔 Mathlib의 선언. missing = 받아 둔 것이 없다 */
export const MathlibQuery = z.object({ q: z.string().trim().min(1).max(200) })
export const MathlibFound = z.object({ total: z.number(), items: z.array(z.object({ name: z.string(), kind: z.string(), statement: z.string(), file: z.string(), line: z.number() }).strict()), missing: z.literal(true).optional() }).strict()
/** POST /researches/:rid/verification/hand-over: 화면이 본 블록 하나를 새 작업의 주장으로 만들어 새 대화에 맡긴다. note = 사용자가 덧붙인 말. 돌려주는 것은 만든 작업(TaskOne) */
export const HandBlockBody = z.object({ block: DocBlockLabelBody, note: z.string().max(4000).optional(), start: TaskStart, /** false = 시작 자료와 막힌 길을 주지 않는다 (견주는 시험, C15) */ material: z.boolean().optional() }).strict()
/** POST …/verification/archive: 블록을 보관하거나 되돌린다. 이름표가 없으면 붙인다 */
export const ArchiveBody = z.object({ block: DocBlockLabelBody, on: z.boolean() }).strict()
/** GET …/verification/material?label= : 그 블록의 시작 자료 */
export const MaterialQuery = z.object({ label: z.string().regex(/^[a-z0-9]{5}$/) }).strict()
export const Material = z.object({ text: z.string() }).strict()
/** POST …/verification/meaning/start: 사용자만. 검증하지 않은 새 대화를 열어 뜻을 점검한다 */
export const MeaningStart = z.object({ label: z.string().regex(/^[a-z0-9]{5}$/), start: TaskStart }).strict()
export const MeaningStarted = z.object({ chat: z.string() }).strict()
/** POST …/verification/meaning: 앱이 그 블록을 점검하라고 연 대화의 보고 */
export const MeaningBody = z.object({
  chat: z.string().min(1), label: z.string().regex(/^[a-z0-9]{5}$/), result: z.enum(['same', 'different']),
  statement: z.string().trim().min(1).max(20_000), differences: z.array(z.string().trim().min(1).max(1000)).max(20).default([]),
}).strict()
/** GET /researches/:rid/verification/approved: 승인한 뒤 바뀐 블록(주장의 블록과 그 뜻이 기대는 블록)마다 승인한 때의 글 */
export const ApprovedQuery = z.object({ task: z.string().min(1), claim: z.string().min(1) }).strict()
export const ApprovedTexts = z.object({
  /** body는 노트의 git 이력에서 찾은 글. 커밋한 적이 없으면 없다 */
  blocks: z.array(z.object({ label: z.string(), body: z.string().optional() }).strict()),
}).strict()

/** GET /researches/:rid/verification/check: 검사 명령과 허락, 지금 도는 검사, 마지막 결과 */
export const CheckStatus = z.object({
  /** missing = workbench/verification.yaml이 없음, broken = 읽지 못함(error) */
  config: z.enum(['missing', 'broken', 'ready']), error: z.string().optional(),
  command: z.array(z.string()).optional(), lean: z.string().optional(),
  /** 허락에 드는 파일 모두 (저장소 기준) */
  files: z.array(z.string()).optional(),
  /** 허락할 것의 지문. 화면이 본 것과 같은 때만 허락을 받는다 */
  print: z.string().optional(),
  approval: z.enum(['none', 'changed', 'ok']),
  /** 허락한 뒤 바뀐 것: 파일 경로나 command */
  changed: z.array(z.string()).optional(),
  /** 검사에 쓰는 Lean 라이브러리(Mathlib 등). 꾸러미가 없는 프로젝트에는 없다. bytes = 받아 둔 크기 */
  library: z.object({ packages: z.array(z.string()), lean: z.string(), mathlib: z.boolean(), state: z.enum(['missing', 'getting', 'ready']), bytes: z.number().optional(), error: z.string().optional() }).strict().optional(),
  /** 라이브러리의 검증 코드를 둔 프로젝트와 Lean · mathlib의 판이 같은지. 판이 다르면 그 코드를 불러 쓸 수 없다 */
  pair: z.object({ project: z.string(), same: z.boolean(), lean: z.string(), theirs: z.string(), /** Lean은 같고 mathlib의 커밋이 다르다 */ mathlib: z.literal(true).optional() }).strict().optional(),
  /** 수정 권한: 앱 고치기 대화가 고칠 수 있는 폴더. 꺼져 있으면 켤 때 열릴 폴더 */
  edit: z.object({ on: z.boolean(), dirs: z.array(z.string()) }).strict().optional(),
  /** 이 컴퓨터에서 돌릴 수 없는 까닭 */
  blocked: z.string().optional(),
  running: z.object({ at: z.string() }).strict().optional(),
  /** 마지막으로 돌린 것. error가 있으면 결과를 바꾸지 않았다 */
  last: z.object({ at: z.string(), seconds: z.number(), error: z.string().optional() }).strict().optional(),
  /** 결과 파일. trusted = 이 컴퓨터의 앱이 적은 그대로다. 아니면 블록에 결과를 보이지 않는다 */
  result: z.object({ at: z.string(), trusted: z.boolean(), stale: z.boolean(), items: z.number(), problems: z.array(z.string()) }).strict().optional(),
}).strict()
/** POST …/check/approve: 사용자만 */
export const CheckApproveBody = z.object({ print: z.string().min(1) }).strict()

export type LeanItem = z.infer<typeof LeanItem>
export type LeanReport = z.infer<typeof LeanReport>
export type CheckStatus = z.infer<typeof CheckStatus>
export type ApprovedTexts = z.infer<typeof ApprovedTexts>
export type HandBlockBody = z.input<typeof HandBlockBody>
export type ArchiveBody = z.input<typeof ArchiveBody>
export type VerificationBlock = z.infer<typeof VerificationBlock>
export type VerificationAll = z.infer<typeof VerificationAll>
export type Pair = z.infer<typeof Pair>
export type PromotePlan = z.infer<typeof PromotePlan>
export type PromoteBody = z.input<typeof PromoteBody>
export type MathlibFound = z.infer<typeof MathlibFound>
export type VerificationList = z.infer<typeof VerificationList>
export type MeaningStart = z.input<typeof MeaningStart>
export type MeaningStarted = z.infer<typeof MeaningStarted>
