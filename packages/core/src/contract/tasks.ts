/**
 * 맡긴 일 API의 계약 (workbench/tasks/*.md, 서버 routes/tasks.ts · 화면 api/tasks.ts).
 * 서버는 요청 몸을 이 정의로 검사하고, 테스트는 응답이 이 정의와 정확히 맞는지 본다. 화면은 타입만 가져간다.
 * 파일 형식은 docs/agent-delegated-work.md, 여기는 앱 서버와 화면 사이의 모양이다.
 */
import { z } from 'zod'

// ---------- 응답 ----------

export const TASK_STATES = ['working', 'proposed', 'result', 'done', 'paused', 'stopped'] as const
export const VERDICTS = ['approve', 'send-back', 'pause', 'discard'] as const

const TaskAsk = z.object({ q: z.string(), options: z.array(z.string()) }).strict()
const TaskIssue = z.object({ text: z.string(), impact: z.string().optional(), next: z.number().optional() }).strict()
/** near · gap · rests · first = 주제 탐색 후보의 네 칸 (형식 2, 명세 102 절 1 · 5): 가까운 연구 · 빈자리 · 기대는 주장 id · 첫 걸음 */
const TaskNext = z.object({
  task: z.string(), endCondition: z.string().optional(), started: z.string().optional(), dropped: z.boolean().optional(),
  near: z.string().optional(), gap: z.string().optional(), rests: z.array(z.string()).optional(), first: z.string().optional(),
}).strict()
const TaskAnswer = z.object({ n: z.number(), answer: z.string(), note: z.string().optional(), at: z.string() }).strict()
const TaskJudgment = z.object({ at: z.string(), verdict: z.enum(VERDICTS), note: z.string().optional(), seconds: z.number().optional() }).strict()

export const TaskDiagnostic = z.object({
  file: z.string(),
  /** format = 이 앱이 모르는 작업 형식 (명세 105) */
  code: z.enum(['filename', 'frontmatter', 'yaml', 'schema', 'read', 'format']),
  message: z.string(),
  line: z.number(),
  column: z.number().optional(),
}).strict()

/**
 * 읽기 전용 작업 (명세 105): 모르는 형식(format)이거나 머리말에 오류(invalid)가 있어 앱이 내용을 풀지 않고, 그 파일에 쓰지 않는다.
 * errors = 오류 위치(파일 · 줄 · 이유). 이 표시가 있는 작업은 제목(읽을 수 있을 때)과 id · file · hash · mtime만 파일에서 온 값이다.
 * 나머지 칸은 비어 있고 state는 자리만 채운 `stopped`라 읽지 않는다.
 */
export const TaskReadOnly = z.object({ reason: z.enum(['format', 'invalid']), errors: z.array(TaskDiagnostic) }).strict()

// ---------- 형식 2 (명세 106, 설계는 명세 102 절 1 · 2 · 7) ----------
// 파일의 칸 이름은 줄표로 잇고(judged-at), 이 계약은 낙타 꼴이다(judgedAt).

/** 근거 종류의 저장값: 계산(실행 id) · 문헌 · 추론 · 사용자 판단 */
export const EVIDENCE_KINDS = ['run', 'lit', 'reason', 'user'] as const
/** 1절(사용자 구역)을 누가 채웠나: none = 비어 있음(에이전트가 한 번 채울 수 있음) · agent = 에이전트 제안 · 미확인 · user = 사용자가 확인해 잠김 */
export const PLAN_BY = ['none', 'agent', 'user'] as const
/** 사용자가 작업을 닫은 꼴: 멈춤 · 버림 · 이대로 끝냄 */
export const CLOSED_KINDS = ['pause', 'drop', 'done'] as const
/** 판정이 이력으로 내려간 까닭: 재보고 · 새 주장으로 바뀜 · 사용자가 판정을 바꿈 */
export const HISTORY_BY = ['rereport', 'replaced', 'rejudge'] as const
/** 주장 id: 서버가 C-01부터 매기고 다시 쓰지 않는다 */
export const CLAIM_ID = /^C-\d{2,}$/

export const ClaimEvidence = z.object({ kind: z.enum(EVIDENCE_KINDS), ref: z.string().optional(), note: z.string().optional() }).strict()
export const ClaimHistory = z.object({
  verdict: z.enum(VERDICTS), reason: z.string().optional(), at: z.string(), sentAt: z.string().optional(), endedAt: z.string(), by: z.enum(HISTORY_BY),
}).strict()
/** 판정 때의 지문 (명세 102 절 6). 이 조각은 읽고 그대로 둔다. 적고 견주는 것은 명세 107이다 */
export const ClaimMark = z.object({ version: z.number(), at: z.string().optional(), items: z.array(z.record(z.string(), z.unknown())) }).strict()
export const Claim = z.object({
  id: z.string().regex(CLAIM_ID),
  statement: z.string(),
  evidence: z.array(ClaimEvidence),
  condition: z.string().optional(),
  /** 「안 됨」(부정 결과) 표시 하나. 「없다」 주장은 칸이 없다 */
  negative: z.boolean().optional(),
  /** 사용자가 판정할 것 */
  question: z.string().optional(),
  /** 「주장으로 남기기」의 출처 */
  from: z.object({ chat: z.string(), turn: z.number().optional() }).strict().optional(),
  verdict: z.enum(VERDICTS).optional(),
  /** 판정의 한 줄 이유 · 「의견 보내기」의 의견 글 */
  reason: z.string().optional(),
  judgedAt: z.string().optional(),
  /** 「의견 보내기」의 의견을 담당 대화에 넣은 시각. send-back인데 없으면 「의견 전달 못 함」 */
  sentAt: z.string().optional(),
  mark: ClaimMark.optional(),
  history: z.array(ClaimHistory),
  /** 이 주장을 대신한 새 주장 id */
  replacedBy: z.string().optional(),
}).strict()

/** 대표 상태 여덟 (명세 102 절 7의 차례): 닫음 · 재확인 필요 · 판정 대기 · 의견 전달 못 함 · 끝낼 조건 확인 대기 · 에이전트 차례 · 멈춘 주장 있음/모두 폐기됨 · 끝남 */
export const TASK_STATUS_TOPS = ['closed', 'recheck', 'judge', 'undelivered', 'confirm', 'agent', 'held', 'done'] as const
/** 「내 차례 사유」의 종류. plan-confirm · end-confirm은 대표 상태 「끝낼 조건 확인 대기」의 두 사유다 */
export const TASK_TURN_REASONS = ['recheck', 'judge', 'undelivered', 'plan-confirm', 'end-confirm'] as const
/** 대표 상태의 덧말 */
export const TASK_STATUS_NOTES = ['pause', 'drop', 'done', 'rereport', 'first-report', 'paused-claims', 'all-discarded'] as const
/** 주의 태그 (차례 아님): 지문을 비교하지 못한 주장 · 닫은 작업의 근거 변경 */
export const TASK_CAUTIONS = ['mark-unable', 'closed-changed'] as const
export const TaskStatus = z.object({
  top: z.enum(TASK_STATUS_TOPS),
  note: z.enum(TASK_STATUS_NOTES).optional(),
  /** 내 차례 사유 목록. 닫은 작업은 비어 있다 */
  reasons: z.array(z.object({ kind: z.enum(TASK_TURN_REASONS), count: z.number(), claims: z.array(z.string()).optional() }).strict()),
  /** 사용자 차례인가 (reasons가 하나라도 있음) */
  mine: z.boolean(),
  cautions: z.array(z.object({ kind: z.enum(TASK_CAUTIONS), claims: z.array(z.string()) }).strict()),
}).strict()

/** 본문의 다섯 절 (머리 줄을 뺀 글). plan = 1절(사용자 구역) · summary = 2절 요약 · process = 3절 · issues = 4절 남은 문제 · opinion = 5절(사용자 구역) */
export const TaskSections = z.object({ plan: z.string(), summary: z.string(), process: z.string(), issues: z.string(), opinion: z.string() }).strict()
export const TaskV2 = z.object({
  planBy: z.enum(PLAN_BY),
  planConfirmedAt: z.string().optional(),
  endConfirmedAt: z.string().optional(),
  closed: z.object({ kind: z.enum(CLOSED_KINDS), at: z.string(), note: z.string().optional() }).strict().optional(),
  /** 담당 대화 id. 앱 밖 에이전트 · add_task 인계로 생긴 작업은 없다 */
  chat: z.string().optional(),
  /** 절이 없거나 겹치거나 순서가 다르면 없다. 그때 sectionsError가 까닭이고 서버는 본문을 쓰지 않는다 */
  sections: TaskSections.optional(),
  sectionsError: z.string().optional(),
  claims: z.array(Claim),
  /** 저장하지 않고 읽을 때마다 계산한다 */
  status: TaskStatus,
}).strict()

export const Task = z.object({
  /** 파일 이름 (날짜-이름) */
  id: z.string(),
  /** 저장소 기준 경로 */
  file: z.string(),
  title: z.string(),
  topic: z.string().optional(),
  /** 우선순위 (10/13 W1): 1 먼저 · 2 보통 · 3 나중. 없으면 보통 */
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  agent: z.string(),
  created: z.string(),
  state: z.enum(TASK_STATES),
  task: z.string(),
  endCondition: z.string().optional(),
  references: z.array(z.string()),
  avoid: z.string().optional(),
  resultAt: z.string().optional(),
  conclusion: z.string().optional(),
  /** 지금 상태 한 줄 (10/30, 오르카의 체크포인트): 에이전트가 일하는 도중 고비마다 덮어쓴다. 결과를 보고하면 지운다 */
  checkpoint: z.string().optional(),
  checkpointAt: z.string().optional(),
  endCheck: z.enum(['pass', 'fail', 'unknown']).optional(),
  asks: z.array(TaskAsk),
  issues: z.array(TaskIssue),
  next: z.array(TaskNext),
  outputs: z.array(z.string()),
  check: z.object({ machine: z.string().optional(), repro: z.string().optional(), human: z.string().optional() }).strict(),
  proposal: z.object({ endCondition: z.array(z.string()), reason: z.string().optional() }).strict().optional(),
  answers: z.array(TaskAnswer),
  judged: z.array(TaskJudgment),
  /** 머리말 뒤 보고서 본문 */
  body: z.string(),
  hash: z.string(),
  mtime: z.number(),
  /** 있으면 읽기 전용: 화면은 쓰기 단추를 숨기고, 서버는 이 작업의 모든 쓰기를 거절한다 */
  readOnly: TaskReadOnly.optional(),
  /**
   * 형식 2 작업 (명세 106): 내용은 v2에 있다. 옛 칸은 옛 화면이 깨지지 않게 채운 자리 값이다:
   * state = 계산한 대표 상태를 옛 상태로 옮긴 값(파일에는 없다), task = 1절 글, 그 밖의 옛 칸(conclusion · asks · issues · answers · judged · check)은 빈다.
   */
  format: z.literal(2).optional(),
  v2: TaskV2.optional(),
}).strict()

/** GET /tasks. rules = 규칙 문서 경로 (에이전트에게 줄 말에 넣는다) */
export const TaskScan = z.object({ tasks: z.array(Task), diagnostics: z.array(TaskDiagnostic), rules: z.string() }).strict()
/** GET /tasks/:id, POST judge · answer */
export const TaskOne = z.object({ task: Task }).strict()
/** POST /tasks (맡기기) */
export const TaskCreated = z.object({ task: Task, rules: z.string() }).strict()
/** POST next: start면 새로 맡긴 일(started)도 */
export const TaskNextDone = z.object({ task: Task, started: Task.optional() }).strict()

// ---------- 요청 ----------
// 모양(글인지, 목록인지)만 여기서 본다. 빈 제목, 주제 id 모양, 상태에 따른 규칙은 서버 tasks.ts가 본다.

const optionalText = z.string().nullish()
/** 1부터 세는 번호. 숫자 글("2")도 받는다 */
const ordinal = z.union([z.number().int().positive(), z.string().regex(/^\d+$/).transform(Number)])
const baseHash = z.string().min(1, 'baseHash (the hash received when reading) is required')

export const NewTaskBody = z.object({
  title: z.string(),
  task: z.string(),
  endCondition: optionalText,
  topic: optionalText,
  agent: optionalText,
  references: z.array(z.string()).optional(),
  avoid: optionalText,
  /** 파일 이름에 쓸 영어 낱말 (12/2 피드백: 한국어 제목은 이름을 만들지 못해 <날짜>-task로만 정해졌다). 없으면 제목에서, 제목에 영문이 없으면 task-<짧은 해시> */
  slug: optionalText,
})
export const JudgeBody = z.object({
  verdict: z.enum(VERDICTS),
  note: z.string().optional(),
  /** 판단에 쓴 시간 (화면이 잰다) */
  seconds: z.number().nonnegative().optional(),
  /** 종결 조건 제안을 고쳐서 승인할 때 */
  endCondition: z.string().optional(),
  baseHash,
})
export const AnswerBody = z.object({ n: ordinal, answer: z.string(), note: z.string().optional(), baseHash })
export const NextBody = z.object({ i: ordinal, action: z.enum(['start', 'drop', 'restore']), edit: NewTaskBody.partial().optional(), baseHash })
/**
 * 에이전트의 보고 (10/21, 파일을 직접 고치지 않고 MCP report_task로): 종결 조건 제안(proposal) 또는 결과(result).
 * 칸 이름은 docs/agent-delegated-work.md 2.2. 본문 두 절(요약과 결론 · 근거)은 summary · evidence로
 */
export const ReportBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('proposal'), endCondition: z.array(z.string()).min(1), reason: z.string().optional(), baseHash }),
  z.object({
    kind: z.literal('result'),
    conclusion: z.string(),
    endCheck: z.enum(['pass', 'fail', 'unknown']),
    summary: z.string(),
    evidence: z.string(),
    ask: z.array(z.union([z.string(), TaskAsk])).max(3).optional(),
    issues: z.array(TaskIssue).optional(),
    next: z.array(z.object({ task: z.string(), endCondition: z.string().optional() })).optional(),
    outputs: z.array(z.string()).optional(),
    checkMachine: z.string().optional(),
    baseHash,
  }),
])

/** POST checkpoint: 지금 상태 한 줄 (MCP checkpoint_task). 첫 줄 = 방금 한 일 · 자리 · 다음 */
export const CheckpointBody = z.object({ text: z.string().trim().min(1).max(300), baseHash }).strict()

export type TaskState = (typeof TASK_STATES)[number]
export type Verdict = (typeof VERDICTS)[number]
export type TaskAsk = z.infer<typeof TaskAsk>
export type TaskIssue = z.infer<typeof TaskIssue>
export type TaskNext = z.infer<typeof TaskNext>
export type TaskAnswer = z.infer<typeof TaskAnswer>
export type TaskJudgment = z.infer<typeof TaskJudgment>
export type Task = z.infer<typeof Task>
export type ClaimEvidence = z.infer<typeof ClaimEvidence>
export type ClaimHistory = z.infer<typeof ClaimHistory>
export type ClaimMark = z.infer<typeof ClaimMark>
export type Claim = z.infer<typeof Claim>
export type TaskStatus = z.infer<typeof TaskStatus>
export type TaskSections = z.infer<typeof TaskSections>
export type TaskV2 = z.infer<typeof TaskV2>
export type PlanBy = (typeof PLAN_BY)[number]
export type TaskDiagnostic = z.infer<typeof TaskDiagnostic>
export type TaskReadOnly = z.infer<typeof TaskReadOnly>
export type TaskScan = z.infer<typeof TaskScan>
export type TaskOne = z.infer<typeof TaskOne>
export type TaskCreated = z.infer<typeof TaskCreated>
export type TaskNextDone = z.infer<typeof TaskNextDone>
/** 보내는 쪽(화면) 모양. 서버가 받은 뒤의 모양은 z.output */
export type NewTaskBody = z.input<typeof NewTaskBody>
export type JudgeBody = z.input<typeof JudgeBody>
export type AnswerBody = z.input<typeof AnswerBody>
export type NextBody = z.input<typeof NextBody>
export type CheckpointBody = z.input<typeof CheckpointBody>
