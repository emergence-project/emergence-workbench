/**
 * 작업 설명 (12/23 명세 127 PR 2): 한 대화가 직접 하는 일을 에이전트가 적어 두는 목록. 사용자는 「내 말」과 견주어 에이전트가 요청을 어떻게 이해했는지 본다.
 * - 저장: 대화 기록(agent-chats/<id>.json)의 work 칸. 대화 글 목록(items) 밖이라 글이 잘려도 남는다. 서버 apps/server/src/agentWork.ts
 * - 에이전트는 MCP 도구 work_note로만 고친다. 차례(order)는 사용자만 정한다
 * - 화면에는 작업 현황의 「작업 설명」 절로 (GET /api/agent-chats/:id/board 의 work, contract/agentBoard.ts)
 */
import { z } from 'zod'
import { specLinkOf, type SpecLink } from '../spec-doc.mjs'

/**
 * 단계: 시작 전 · 진행 중 · 끝남. handed = 다른 대화에 맡겼는데 어느 대화인지 적지 않음 (옛 기록. 이 목록에서 빠지고, 그 대화는 앱이 만든 줄로 보인다).
 * 12/27부터 맡긴 작업은 맡은 대화(chats)를 이어 목록에 남긴다: 화면의 상태는 이 단계가 아니라 그 대화의 지금 상태다 (12/24 「맡긴 작업은 목록에서 뺀다」를 바꿈)
 */
export const WORK_STAGES = ['todo', 'doing', 'done', 'handed'] as const
/** 화면에 보이는 단계 */
export const WORK_SHOWN_STAGES = ['todo', 'doing', 'done'] as const
export type WorkStage = (typeof WORK_STAGES)[number]

/**
 * 순위 (2027-01-01 사용자 승인 시안): 급함 · 보통 · 나중. 에이전트가 정하고, 사용자가 바꾼 순위(rankSet)는 에이전트가 덮지 못한다.
 * 보통은 적지 않는다: 순위가 없는 옛 작업은 보통이다. 모르는 값(뒤 버전)도 보통으로 읽어 목록 전체를 잃지 않는다
 */
export const WORK_RANKS = ['urgent', 'normal', 'later'] as const
export type WorkRank = (typeof WORK_RANKS)[number]
/** 순위대로 (같은 순위 안에서는 받은 차례 그대로) */
export const byRank = <T extends { rank?: WorkRank }>(xs: readonly T[]): T[] => WORK_RANKS.flatMap((r) => xs.filter((x) => (x.rank ?? 'normal') === r))

/** 한 대화의 작업 수 ·「작업 아님」으로 적어 두는 말의 수 */
export const WORK_ITEMS_MAX = 60
export const WORK_SKIPPED_MAX = 400
/** 작업에 옮겨 두는 「내 말」 원문의 길이 (대화 글이 잘린 뒤에도 보이게 옮겨 둔다) */
export const WORK_SAID_MAX = 1000
/** 작업 하나에 이어 두는 「내 말」의 수: 넘으면 오래된 말부터 빼고 정리된 말로 남긴다 (오래 가는 대화의 work 칸이 끝없이 커지지 않게) */
export const WORK_FROM_MAX = 30
/** 작업 하나에 잇는 맡은 대화의 수 */
export const WORK_CHATS_MAX = 20

/** 그 작업의 원본 (있으면 화면은 요약과 링크만 둔다): spec = 대화의 작업 폴더 기준 파일 경로, task = 프로젝트의 작업 노트 id, feedback = 피드백 키, pr = PR 번호, todo = 할 일 한 줄 (명세 133 PR 4) */
const WorkLinksKept = z.object({
  spec: z.string().trim().min(1).max(300).optional(),
  task: z.string().trim().min(1).max(200).optional(),
  feedback: z.string().trim().min(1).max(200).optional(),
  pr: z.number().int().positive().optional(),
  todo: z.string().trim().min(1).max(200).optional(),
})
/** 도구가 받는 모양 (모르는 칸은 거절한다) */
export const WorkLinks = WorkLinksKept.strict()
export type WorkLinks = z.infer<typeof WorkLinks>

// ---------- PR과 명세를 잇는 줄 (명세 133 PR 4) ----------

// 읽는 함수의 정본은 spec-doc.mjs다: 설치 없이 도는 `pnpm agent:dev-status`도 같은 줄을 읽는다
export { sameSpec, SPEC_PATH, SPEC_UNIT_MAX, specLinkOf, type SpecLink } from '../spec-doc.mjs'
export const specLine = (l: SpecLink): string => `명세: ${l.spec}${l.unit ? ` · ${l.unit}` : ''}`
/** 설명의 명세 줄을 이것 하나로 맞춘다. 이미 같은 줄이 있으면 그대로. 맡은 기록에 단위가 없으면 에이전트가 그 명세에 적은 단위를 지우지 않는다 */
export function withSpecLine(body: string, l: SpecLink): string {
  const now = specLinkOf(body)
  if (now && now.spec === l.spec && (now.unit === l.unit || !l.unit)) return body
  const rest = body.split(/\r?\n/).filter((one) => !specLinkOf(one)).join('\n').trim()
  return rest ? `${specLine(l)}\n\n${rest}` : specLine(l)
}

/** 작업이 나온 말: at = 그 말의 시각(대화 글의 at), text = 원문 */
export const WorkSaid = z.object({ at: z.string(), text: z.string() }).strict()
export type WorkSaid = z.infer<typeof WorkSaid>
/** 저장된 모양 (WorkItem · WorkNote와 그 안)은 strict가 아니다: 뒤 버전이 칸을 더한 기록을 옛 버전이 열어도 목록이 읽힌다 (모르는 칸은 읽을 때 버린다) */
const WorkSaidKept = z.object({ at: z.string(), text: z.string() })

/**
 * 작업 하나. brief = 요청 요약, now = 지금 하는 일, change = 바꿀 것, done = 완료 조건, areas = 건드릴 영역, place = 둔 곳(브랜치 · 폴더).
 * checked = 에이전트가 이 작업을 마지막으로 확인한 때, seen = 그때 원본(spec · task)의 지문 (그 뒤에 원본이 바뀌었는지 견준다),
 * chats = 맡은 대화 (title은 이을 때의 이름: 그 대화를 지운 뒤에도 무엇이었는지 보이게),
 * told = 맡은 대화가 모두 끝난 뒤에 에이전트가 단계나 지금을 적어 열어 둔 때의 표시 (서버 endedMark. 지금 표시와 같으면 다시 알리지 않는다),
 * rank = 순위 (보통이면 없음), rankSet = 사용자가 정한 순위
 */
export const WorkItem = z.object({
  id: z.string(),
  title: z.string(),
  stage: z.enum(WORK_STAGES),
  brief: z.string().optional(),
  now: z.string().optional(),
  change: z.string().optional(),
  done: z.string().optional(),
  areas: z.string().optional(),
  place: z.string().optional(),
  from: z.array(WorkSaidKept),
  links: WorkLinksKept.optional(),
  chats: z.array(z.object({ id: z.string(), title: z.string() })).optional(),
  checked: z.string(),
  seen: z.object({ spec: z.string().optional(), task: z.string().optional() }).optional(),
  told: z.string().optional(),
  rank: z.enum(WORK_RANKS).optional().catch(undefined),
  rankSet: z.boolean().optional(),
})
export type WorkItem= z.infer<typeof WorkItem>

/**
 * 대화 기록의 work 칸. since = 이 대화에서 작업 설명을 쓰기 시작한 때 (그 전의 말은 세지 않는다),
 * order = 사용자가 정한 차례(작업 id), orderTold = 그 차례와 사용자가 정한 순위를 에이전트에게 알렸는지,
 * skipped = 「작업 아님」으로 적은 말의 시각, checked = 에이전트가 마지막으로 확인한 때 (「바뀐 것 없음」 포함), next = 다음 작업 id의 번호,
 * app = 앱이 쓴 글의 시각 (이어 하기 · 다시 켠 뒤의 카드 답 · 주 대화의 첫 점검 · CI 실패 · 충돌 · 피드백 다시 처리: 내 말로 세지 않는다),
 * asks = 에이전트가 「사용자의 답을 기다린다」고 적은 때 (카드 없이 글로만 물은 대화. 그 뒤에 새 말이 오면 풀린다)
 */
export const WorkNote = z.object({
  since: z.string(),
  items: z.array(WorkItem),
  order: z.array(z.string()).optional(),
  orderTold: z.boolean().optional(),
  skipped: z.array(z.string()),
  checked: z.string().optional(),
  next: z.number().int().optional(),
  app: z.array(z.string()).optional(),
  asks: z.string().optional(),
})
export type WorkNote = z.infer<typeof WorkNote>

const line = (max: number) => z.string().trim().max(max)
/** work_note가 더하거나 고치는 작업. id가 없으면 새 작업이다 (title · stage가 있어야 한다). 고칠 때는 보낸 칸만 바뀐다. from = 그 작업이 나온 말의 표시(m-… · new) */
export const WorkItemIn = z.object({
  id: z.string().trim().min(1).max(20).optional(),
  title: line(80).min(1).optional(),
  stage: z.enum(WORK_STAGES).optional(),
  brief: line(300).optional(),
  now: line(200).optional(),
  change: line(600).optional(),
  done: line(600).optional(),
  areas: line(300).optional(),
  place: line(200).optional(),
  from: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  links: WorkLinks.optional(),
  rank: z.enum(WORK_RANKS).optional(),
  /** 맡은 대화의 id 모두 (보낸 목록으로 바꾼다. 빈 목록이면 잇지 않는다) */
  chats: z.array(z.string().trim().min(1).max(60)).max(WORK_CHATS_MAX).optional(),
}).strict()
export type WorkItemIn = z.infer<typeof WorkItemIn>

/** POST /api/agent-chats/:id/work · /api/agent-central/work (work_note). skip = 「작업 아님」인 말의 표시, unchanged = 바뀐 것 없음을 확인, asks = 카드 없이 사용자의 답을 기다리며 차례를 끝낸다 */
export const WorkNoteBody = z.object({
  items: z.array(WorkItemIn).max(20).optional(),
  skip: z.array(z.string().trim().min(1).max(40)).max(50).optional(),
  unchanged: z.boolean().optional(),
  asks: z.boolean().optional(),
}).strict()
export type WorkNoteBody = z.infer<typeof WorkNoteBody>

/** work_note의 답: text = 에이전트가 읽는 지금 목록과 남은 것 */
export const WorkNoted = z.object({ text: z.string(), stale: z.number() }).strict()
export type WorkNoted = z.infer<typeof WorkNoted>

/** POST /api/agent-chats/:id/work-order: 사용자가 정한 차례(작업 id) 또는 한 작업의 순위. 둘 다 사용자의 화면만 부른다 */
export const WorkOrderBody = z.union([
  z.object({ order: z.array(z.string().min(1).max(20)).max(WORK_ITEMS_MAX) }).strict(),
  z.object({ id: z.string().min(1).max(20), rank: z.enum(WORK_RANKS) }).strict(),
])
export type WorkOrderBody = z.infer<typeof WorkOrderBody>

/** 걸린 최신 검사: source = 확인한 뒤에 명세 · 작업 노트가 바뀜, stage = 적힌 단계와 PR 상태가 다름, chat = 적힌 단계와 맡은 대화의 상태가 다름 */
export const WORK_STALE = ['source', 'stage', 'chat'] as const

/** 화면의 작업 한 줄. sourced = 원본(명세 · 작업 노트 · 피드백 · 할 일 · PR)이 따로 있어 요약과 링크만 둔다, stale = 걸린 검사와 그 까닭 한 줄, chats = 맡은 대화 (id는 지금 그 일을 가진 대화: 한도로 넘겼으면 넘겨받은 대화. gone = 지워짐). 그 대화의 상태는 ChatBoard.kids에 있다 */
export const WorkRow = z.object({
  id: z.string(),
  title: z.string(),
  stage: z.enum(WORK_SHOWN_STAGES),
  brief: z.string().optional(),
  now: z.string().optional(),
  change: z.string().optional(),
  done: z.string().optional(),
  areas: z.string().optional(),
  place: z.string().optional(),
  said: z.array(WorkSaid),
  spec: z.string().optional(),
  task: z.object({ rid: z.string(), id: z.string() }).strict().optional(),
  feedback: z.string().optional(),
  todo: z.string().optional(),
  pr: z.object({ number: z.number(), url: z.string().optional() }).strict().optional(),
  sourced: z.literal(true).optional(),
  chats: z.array(z.object({ id: z.string(), title: z.string(), gone: z.literal(true).optional() }).strict()).optional(),
  stale: z.array(z.object({ kind: z.enum(WORK_STALE), why: z.string() }).strict()).optional(),
  rank: z.enum(WORK_RANKS).optional(),
}).strict()
export type WorkRow = z.infer<typeof WorkRow>

/**
 * 작업 현황의 「작업 설명」 절 (화면을 읽을 때 서버가 계산한다).
 * rows = 순위대로, 같은 순위 안에서는 차례대로(사용자가 정한 차례가 먼저,대화를 잇지 않은 맡긴 작업은 빼고), loose = 어느 작업에도 들지 않은 내 말(「정리 전」), turns = 설명을 확인하지 않고 끝난 차례 수,
 * stale = 「반영 전 n」의 n (0이면 최신), checked = 마지막으로 확인한 때, ordered = 사용자가 차례를 정함, readonly = 다른 컴퓨터의 대화,
 * pending = loose의 끝에서 이 수만큼은 지금 도는 차례의 말이다 (그 차례가 아직 끝나지 않아 stale에 넣지 않는다)
 */
export const WorkBoard = z.object({
  rows: z.array(WorkRow),
  loose: z.array(WorkSaid),
  turns: z.number(),
  stale: z.number(),
  pending: z.number().optional(),
  checked: z.string().optional(),
  ordered: z.literal(true).optional(),
  readonly: z.literal(true).optional(),
}).strict()
export type WorkBoard = z.infer<typeof WorkBoard>
