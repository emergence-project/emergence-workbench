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
const TaskNext = z.object({ task: z.string(), endCondition: z.string().optional(), started: z.string().optional(), dropped: z.boolean().optional() }).strict()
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
