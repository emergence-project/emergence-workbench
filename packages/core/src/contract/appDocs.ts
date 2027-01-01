/**
 * 앱 문서 화면의 읽기 API (명세 133, 서버 appDocs.ts · routes/appDocs.ts)과, 화면의 사용자가 고치고 승인하는 API (PR 5, appDocsWrite.ts · appDocsCheck.ts).
 * 글은 받아 둔 origin/main에서 읽고, git이 없는 앱(내려받은 앱)은 앱에 든 소개만 준다.
 */
import { z } from 'zod'
import { FRONT_FIELDS } from '../doc-edit.js'
import { SPEC_STATES, type SpecDoc } from '../spec-doc.mjs'
import type { SpecJudgment } from '../spec-progress.mjs'
import { AskOption } from './devStatus.js'

const nullable = z.string().nullable()
const Words = z.object({ ko: z.string(), en: z.string().optional() }).strict()

const Question = z.object({ id: nullable, text: z.string(), answer: nullable, background: nullable, options: z.array(AskOption), multi: z.boolean().optional(), recommended: z.array(z.string()).optional(), talk: z.literal(true).optional() }).strict()
/** 앱 고치기 대화가 명세의 물음을 적는다 (spec_ask, 서버 specTalks.ts): 원문은 개인 저장소에 두고, 공개 명세에 넣을 한 줄을 돌려준다 */
const said = (max: number) => z.string().trim().min(1).max(max)
export const SpecAskBody = z.object({
  path: z.string().regex(/^\.agents\/(?:specs|goals)\/[^/\\]+\.md$/), id: z.string().regex(/^Q\d{1,3}$/), /** 앞의 이름: 명세의 이름을 바꿨으면 그 원문과 답을 새 이름으로 잇는다. 이때 question은 적지 않는다 */ moved_from: z.string().regex(/^\.agents\/(?:specs|goals)\/(?:archive\/)?[^/\\]+\.md$/).optional(), question: said(400).optional(), background: said(1200).optional(),
  multi: z.boolean().optional(), recommended: z.array(said(200)).max(20).optional(),
  options: z.array(z.object({ name: said(200), text: said(600).optional(), pros: said(400).optional(), cons: said(400).optional(), effect: said(400).optional() }).strict()).max(40).optional(),
}).strict()
export type SpecAskBody = z.infer<typeof SpecAskBody>
export const SpecAsked = z.object({ line: z.string(), /** 개인 저장소에 두는가. 없으면 이 컴퓨터에만 있다 */ shared: z.boolean() }).strict()
export type SpecAsked = z.infer<typeof SpecAsked>
const Judgment: z.ZodType<SpecJudgment> = z.object({
  id: z.string(), text: z.string(), decided: nullable, grounds: z.array(z.object({ name: z.string(), to: z.string() }).strict()), changed: z.array(z.object({ on: z.string(), words: z.string(), result: z.string().optional() }).strict()), mine: z.boolean(),
}).strict()

/** 명세 · 목표 한 장에서 읽은 것 (core spec-doc.mjs의 SpecDoc) */
export const AppDocSpec: z.ZodType<SpecDoc> = z.object({
  file: z.string(), unread: z.literal(true).optional(), kind: z.enum(['spec', 'goal']), archived: z.boolean(), number: z.number().int().nullable(),
  title: z.string(), short: nullable, area: z.array(z.string()), goal: nullable, meets: z.array(z.string()), summary: nullable,
  state: z.enum(SPEC_STATES).nullable(), design: z.boolean(),
  approved: z.boolean(), approvedOn: nullable, changedSections: z.array(z.string()), gaps: z.array(z.string()), asks: z.boolean(),
  compare: z.object({ date: z.string(), commit: z.string(), ok: z.boolean(), text: z.string(), stale: z.boolean() }).strict().nullable(),
  end: z.object({ date: nullable, word: nullable, text: z.string() }).strict().nullable(),
  moved: z.object({ date: z.string(), left: z.array(z.string()) }).strict().nullable(),
  conditions: z.object({
    list: z.array(z.object({
      id: z.string(), text: z.string(), methods: z.array(z.enum(['시험', '그림', '사용자 확인'])), checked: z.boolean(), evidence: nullable,
      review: z.object({ ok: z.boolean(), text: z.string(), claimed: z.literal(true).optional() }).strict().nullable(), confirmed: nullable, claimed: nullable, rejected: nullable,
      how: z.object({ text: z.string(), to: nullable, draft: z.boolean() }).strict().nullable(), sum: z.string(),
      user: z.boolean(), built: z.boolean(), reviewed: z.boolean(), done: z.boolean(), held: z.array(z.string()).optional(), gone: z.literal(true).optional(),
    }).strict()),
    total: z.number().int(), done: z.number().int(), unnumbered: z.number().int(), countable: z.boolean(),
  }).strict(),
  brief: z.object({ change: nullable, decide: nullable, risk: nullable, check: nullable }).strict().nullable(),
  questions: z.array(Question),
  checks: z.array(z.object({ id: z.string(), text: z.string() }).strict()),
  paths: z.array(z.string()), prs: z.array(z.number().int()),
  agents: z.array(z.object({ pr: z.number().int(), branch: z.string(), where: z.enum(['app', 'outside']), chat: nullable, name: nullable }).strict()),
}).strict()

/** 사용자가 화면에서 고친 글이 GitHub로 가는 길 (명세 133 PR 5, 서버 appDocsWrite.ts). 글마다 하나다 */
export const AppDocWrite = z.object({
  id: z.string(),
  path: z.string(),
  /** 함께 고친 글까지 */
  files: z.array(z.string()),
  /**
   * queued = 이 컴퓨터에 두고 연결을 기다림, opening = PR을 여는 중, waiting = 검사를 기다림, briefing = 고위험 영역이라 합치기 전 브리핑을 기다림,
   * blocked = 검사가 떨어졌거나 부딪힘, changed = 그새 main의 글이 바뀜, told = 그 글을 맡은 대화에 적어 달라고 전함, merged = 합침
   */
  state: z.enum(['queued', 'opening', 'waiting', 'briefing', 'blocked', 'changed', 'told', 'merged']),
  did: z.array(z.enum(['save', 'approve', 'cancel', 'answer', 'done', 'add', 'idea', 'front', 'words', 'undo', 'compare', 'confirm', 'reject', 'repick', 'reopen', 'review', 'lock', 'unlock'])),
  locked: z.boolean(),
  /** 고위험 영역의 글이 있다: 검사가 통과해도 합치기 전 브리핑을 기다린다. 잠긴 글이 모두 고위험은 아니다 */
  highRisk: z.boolean(),
  pr: z.object({ number: z.number().int(), url: z.string() }).strict().nullable(),
  error: nullable,
  /** 맡긴 대화 (막힌 PR · 브리핑) */
  chat: nullable,
  at: z.string(),
  /** 초안에 한 일이면 그 초안의 자리 (AppDocSource.id) */
  from: z.string().optional(),
  /** 합친 뒤 되돌릴 수 있는가 */
  undo: z.boolean(),
  /** 「잠금」 스위치로 연 일이면 어느 글들을 잠그는지(on) 푸는지. landed = 바뀐 목록을 이 컴퓨터가 받았다: 그 전까지 「바뀌는 중」이다 */
  lock: z.object({ on: z.boolean(), paths: z.array(z.string()), landed: z.boolean() }).strict().optional(),
}).strict()
export type AppDocWrite = z.infer<typeof AppDocWrite>

const Sha = z.string().regex(/^[0-9a-f]{64}$/)
const At = { path: z.string().min(1).max(500), from: z.string().min(1).max(200).optional() }
const Said = z.string().trim().min(1).max(4000)
/** 완료 조건 하나. sum = 화면에 보인 조건의 글의 해시 (SpecCondition.sum): 그새 글이 바뀌었으면 듣지 않는다 */
const Condition = { id: z.string().regex(/^C\d+[a-z]?$/), sum: z.string().regex(/^[0-9a-f]{14}$/) }
/** 화면의 사용자가 글에 하는 일. hash = 화면에 보인 글(온 글)의 sha256: 파일과 다르면 듣지 않는다 */
export const AppDocWriteBody = z.discriminatedUnion('op', [
  z.object({ op: z.literal('save'), ...At, hash: Sha, body: z.string().max(1024 * 1024) }).strict(),
  z.object({ op: z.literal('front'), ...At, hash: Sha, fields: z.partialRecord(z.enum(FRONT_FIELDS), z.string().max(500)) }).strict(),
  z.object({ op: z.literal('approve'), ...At, hash: Sha }).strict(),
  z.object({ op: z.literal('cancel'), ...At, hash: Sha }).strict(),
  /** line = 화면에 보인 그 줄의 원문: 지금 글의 줄과 글자까지 같을 때만 승인한다 */
  z.object({ op: z.literal('idea'), ...At, title: z.string().min(1).max(500), line: z.string().min(1).max(8000) }).strict(),
  /** id = 물음(Q1, 번호 없는 물음은 Q). 할 일 파일이면 todo에 그 할 일 */
  z.object({ op: z.literal('answer'), ...At, id: z.string().regex(/^Q\d*$/), todo: z.string().min(1).max(500).optional(), words: Said }).strict(),
  /** 한 글의 물음 여럿에 한 번에 답한다: 모두 적거나 하나도 적지 않고, 맡은 대화에 한 번만 전한다. was = 바꿀 답 (승인하기 전의 명세만): 지금 적힌 답과 같을 때만 바꾼다 */
  z.object({ op: z.literal('answers'), ...At, todo: z.string().min(1).max(500).optional(), answers: z.array(z.object({ id: z.string().regex(/^Q\d*$/), words: Said, was: z.string().min(1).max(8000).optional() }).strict()).min(1).max(50) }).strict(),
  /** 에이전트의 판단을 다르게 정한다. words는 개인 저장소에만 둔다 */
  z.object({ op: z.literal('judge'), ...At, hash: Sha, id: z.string().regex(/^J\d+$/), words: Said }).strict(),
  z.object({ op: z.literal('done'), todo: z.string().min(1).max(500) }).strict(),
  z.object({ op: z.literal('add'), words: Said }).strict(),
  /** 말로 맡겨 에이전트가 낸 글의 승인. id = AppDocCheck.id */
  z.object({ op: z.literal('words'), id: z.string().min(1).max(100) }).strict(),
  /** 목표와 그 명세들을 묶어 한 번에 승인한다 (명세 143). key = 화면에 보인 것의 해시 (AppDocBundle.key): 하나라도 바뀌었으면 듣지 않는다 */
  z.object({ op: z.literal('bundle'), path: At.path, key: Sha }).strict(),
  /** 합친 글을 앞의 글로. id = AppDocWrite.id */
  z.object({ op: z.literal('undo'), id: z.string().min(1).max(100) }).strict(),
  /** 완료의 확인 (PR 2c): 사용자가 써 보고 고른다. 「아님」에는 무엇이 다른지가 꼭 있다. repick = 다시 고르기 */
  z.object({ op: z.literal('confirm'), path: At.path, ...Condition }).strict(),
  z.object({ op: z.literal('reject'), path: At.path, ...Condition, words: Said }).strict(),
  z.object({ op: z.literal('repick'), path: At.path, ...Condition }).strict(),
  /** 완료한 명세를 다시 연다. picks = 모자란 조건들 */
  z.object({ op: z.literal('reopen'), path: At.path, picks: z.array(z.object(Condition).strict()).min(1).max(200) }).strict(),
  /** 「잠금」 스위치: 그 글을 잠긴 글 목록에 넣거나(on) 뺀다 */
  z.object({ op: z.literal('lock'), path: At.path, on: z.boolean() }).strict(),
])
export type AppDocWriteBody = z.infer<typeof AppDocWriteBody>
/** changed = 그새 글이 바뀌어 듣지 않았다: 지금의 글과 그 해시 */
export const AppDocWritten = z.object({ write: AppDocWrite.nullable(), changed: z.object({ text: z.string(), hash: Sha, before: nullable, /** 보내지 못한 내 글과 그 앞의 글 (되돌려받을 때) */ mine: z.object({ base: z.string(), text: z.string() }).strict().optional() }).strict().nullable() }).strict()
export type AppDocWritten = z.infer<typeof AppDocWritten>
/** 막힌 PR · 브리핑을 에이전트에게 맡기거나(hand), 고친 글을 버리거나(drop), 지금 다시 보낸다(retry) */
export const AppDocWriteAct = z.object({ id: z.string().min(1).max(100), act: z.enum(['hand', 'drop', 'retry']) }).strict()
export type AppDocWriteAct = z.infer<typeof AppDocWriteAct>

/** 에이전트의 「다시 시도」 (MCP doc_pr_retry: POST /api/agent-chats/:id/doc-pr-retry · /api/agent-central/doc-pr-retry). rerun = 떨어진 검사를 다시 돌렸다 */
export const AppDocRetry = z.object({ number: z.number().int().positive() }).strict()
export const AppDocRetried = z.object({ number: z.number(), title: z.string(), state: AppDocWrite.shape.state, error: nullable, rerun: z.boolean() }).strict()
export type AppDocRetried = z.infer<typeof AppDocRetried>

/** chat = 맡긴 대화 */
export const AppDocActed = AppDocWritten.extend({ chat: nullable })
export type AppDocActed = z.infer<typeof AppDocActed>

/** 에이전트가 글로만 답하는 일 (서버 appDocsCheck.ts): words = 말로 맡긴 고침, impact = 직접 고친 잠긴 글의 여파, compare = 승인하기 전의 견줌, done = 완료의 확인, bundle = 묶어서 승인하기 전에 목표와 명세들을 봄, goal = 맡긴 명세를 모두 한 뒤 목표의 조건을 봄 (맡긴 명세만 연다) */
export const AppDocCheck = z.object({
  id: z.string(), kind: z.enum(['words', 'impact', 'compare', 'done', 'bundle', 'goal']), path: z.string(), state: z.enum(['running', 'done', 'failed']),
  chat: nullable, at: z.string(),
  /** 사용자의 말 (words) */
  words: nullable,
  /** 여파를 물은 고친 글의 해시: 글을 또 고치면 다르다 (impact). 묶음이면 본 글들의 해시 (bundle) */
  hash: nullable,
  /** 바뀌는 글들 (words) */
  files: z.array(z.object({ path: z.string(), before: z.string(), after: z.string() }).strict()),
  /** 여파: 함께 고칠 글과 부딪히는 결정 */
  impact: nullable, error: nullable,
}).strict()
export type AppDocCheck = z.infer<typeof AppDocCheck>
export const AppDocCheckBody = z.discriminatedUnion('kind', [
  /** 승인하기 전의 견줌을 다시 */
  z.object({ kind: z.literal('compare'), ...At }).strict(),
  /** 실패한 완료의 확인을 다시, 또는 확인할 것을 해 보는 방법의 초안을 받기 */
  z.object({ kind: z.literal('done'), path: At.path }).strict(),
  /** 묶어서 승인하기 전에 다른 에이전트가 본다 */
  z.object({ kind: z.literal('bundle'), path: At.path }).strict(),
  /** 글의 자리마다 적은 의견을 자리의 글과 함께 묶어 보내므로 한 줄의 말보다 길다 (명세 177) */
  z.object({ kind: z.literal('words'), path: At.path, words: z.string().trim().min(1).max(16_000) }).strict(),
  z.object({ kind: z.literal('impact'), path: At.path, hash: Sha, body: z.string().max(1024 * 1024) }).strict(),
])
export type AppDocCheckBody = z.infer<typeof AppDocCheckBody>
export const AppDocCheckId = z.object({ id: z.string().min(1).max(100) }).strict()
/** 묶어서 승인하는 화면 (명세 143 PR 2, 서버 appDocsBundle.ts). 이 답 하나로 그리고 그 key로 승인한다 */
export const AppDocBundleQuery = z.object({ path: At.path }).strict()
export const AppDocBundle = z.object({
  path: z.string(), key: Sha,
  /** 지금 승인할 수 없는 까닭들. 비면 다른 에이전트가 본 뒤 승인할 수 있다 */
  why: z.array(z.string()),
  /** 목표와 할 명세를 모두 이미 승인했다 */
  approved: z.boolean(),
  /** 배경 · 이유 · 고르지 않은 방향 · 다시 볼 때 */
  reasons: z.array(z.object({ name: z.string(), text: z.string() }).strict()),
  conditions: z.array(z.object({ id: z.string(), text: z.string(), how: nullable, by: z.array(z.object({ path: z.string(), title: z.string() }).strict()) }).strict()),
  specs: z.array(z.object({ path: z.string(), title: z.string(), units: z.number().int(), /** 맡길 조각이 남았나 */ left: z.boolean(), area: z.array(z.string()), files: z.number().int(), risk: z.array(z.string()) }).strict()),
  /** 하지 않을 것과 그것을 적은 글 */
  not: z.array(z.object({ text: z.string(), from: z.string() }).strict()),
  /** 다른 에이전트가 본 것. none = 아직 보지 않음. similar의 path = 닮은 지난 목표 */
  seen: z.object({ state: z.enum(['none', 'running', 'done', 'failed']), chat: nullable, error: nullable, missing: z.array(z.string()), conflict: z.array(z.string()), similar: z.array(z.object({ path: nullable, text: z.string() }).strict()) }).strict(),
}).strict()
export type AppDocBundle = z.infer<typeof AppDocBundle>
/** 화면에 이름으로 보이는 파일의 수: 넘는 것은 수로만 알린다 */
export const REACH_NAMES = 30
/** 그 글을 받는 에이전트(없으면 빈 목록)와 그 글을 가리키는 파일의 수, 그 가운데 앞의 것들의 경로 */
export const AppDocReach = z.object({ agents: z.number().int(), files: z.number().int(), names: z.array(z.string()).max(REACH_NAMES) }).strict()
export type AppDocReach = z.infer<typeof AppDocReach>
/** 합친 PR 하나의 한 일: 커밋에 남지 않은 설명을 GitHub에서 읽은 것 (prDid) */
export const AppDocPrQuery = z.object({ number: z.coerce.number().int().positive() }).strict()
export const AppDocPrDid = z.object({ did: z.array(z.string()) }).strict()
export type AppDocPrDid = z.infer<typeof AppDocPrDid>
/** 할 일을 맡은 대화 */
export const AppDocTodoTake = z.object({ todo: z.string().min(1).max(500) }).strict()
export const AppDocChat = z.object({ chat: z.string() }).strict()
export type AppDocChat = z.infer<typeof AppDocChat>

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

/** 승인한 명세가 구현까지 가는 동안의 것 (명세 133 PR 7, core spec-progress.mjs) */
export const AppDocCourse = z.object({
  /** 「진행」의 줄: PR마다 하나, 아직 PR이 없는 단위마다 하나 */
  units: z.array(z.object({ units: z.array(z.string()), name: nullable, title: nullable, pr: z.number().int().nullable(), did: z.array(z.string()), state: z.enum(['wait', 'open', 'merged']) }).strict()),
  judgments: z.array(Judgment),
  /** 사용자가 앱에서 정한 말이 글에서 빠진 판단의 번호 */
  lost: z.array(z.string()),
  /** 맡은 브랜치에만 있고 아직 합치지 않은 물음과 판단. 답할 때 source.id를 from에 넣는다. changed = 그 브랜치가 바꾼 승인한 칸과 이미 있던 물음 · 판단의 칸 이름. null = 갈라진 때의 글을 몰라 견주지 못함 */
  branches: z.array(z.object({ source: AppDocSource, pr: z.number().int(), questions: z.array(Question), judgments: z.array(Judgment), changed: z.array(z.string()).nullable() }).strict()),
}).strict()
export type AppDocCourse = z.infer<typeof AppDocCourse>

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
  /** 잠금이 바뀌었지만 도는 앱의 목록은 아직 전과 같다: 앱 안 에이전트에게는 앱이 새 버전을 받은 뒤 적용된다 */
  lockLater: z.boolean().optional(),
  /** 고위험 영역의 글인가: 고치면 합치기 전 브리핑을 본다 (서버 highRisk.ts) */
  highRisk: z.boolean(),
  /** 명세와 목표만 */
  spec: AppDocSpec.nullable(),
  /** 승인한 명세만 */
  course: AppDocCourse.nullable(),
  /** 나중에 다시 볼 명세만 (core spec-revisit.mjs) */
  revisit: z.object({ when: z.string(), due: z.boolean() }).strict().optional(),
  /** 「건드릴 영역」 가운데 고위험 · 잠긴 파일: 앱이 읽어 보인다 */
  risk: z.array(z.string()),
  /** 글자 수 (긴 글은 말로 먼저 고친다) */
  chars: z.number().int(),
}).strict()
export type AppDoc = z.infer<typeof AppDoc>

/** main에 아직 없는 명세 · 목표 */
export const AppDraft = z.object({
  path: z.string(),
  title: z.string(),
  /** 다른 계정이나 fork의 PR이면 false: 제목은 PR의 제목이고 글과 spec이 없다. 내 차례에 세지 않는다 */
  trusted: z.boolean(),
  /** 고친 때 (ISO) */
  updated: nullable,
  spec: AppDocSpec.nullable(),
  risk: z.array(z.string()),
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
  /** 이 앱에서 글을 고치고 승인할 수 있는가 */
  editable: z.boolean(),
  writes: z.array(AppDocWrite),
  checks: z.array(AppDocCheck),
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
  /** 온 글의 sha256. 고치거나 승인할 때 화면에 보인 글로 돌려준다 */
  hash: nullable,
  /** 승인한 뒤 다섯 칸이 바뀐 글이면 승인한 때의 글 (「바뀐 곳」) */
  approved: nullable,
  size: z.number().int(),
  updated: nullable,
  locked: z.boolean(),
  /** 이 컴퓨터에 있는 그 파일의 전체 경로 (「전체 경로 복사」). 없으면 null */
  fullPath: nullable,
}).strict()
export type AppDocFile = z.infer<typeof AppDocFile>
