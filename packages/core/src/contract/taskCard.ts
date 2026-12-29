/**
 * 작업 제안 카드 「작업을 만들까요?」 (12/26 피드백 19:15, 시안 task-propose-final 사용자 승인): 프로젝트의 주 대화가 task_propose로 연다. 사용자만 답한다.
 * 카드 하나가 작업 하나다. 「만들기」는 작업 파일만 만들고 대화를 열지 않는다. 서버는 apps/server/src/agentTaskCard.ts, 화면은 apps/web/src/AgentTaskCard.tsx.
 */
import { z } from 'zod'

/** 물을 수 있는 칸 (카드와 「수정」 창에 보이는 차례). 제목은 에이전트가 꼭 적는다 */
export const TASK_CARD_ASKABLE = ['task', 'why', 'end', 'refs', 'sofar', 'limits', 'output'] as const
export type TaskCardField = (typeof TASK_CARD_ASKABLE)[number]
/** 카드 하나의 물음 수 (12/26 사용자 승인) */
export const TASK_CARD_ASKS_MAX = 2

const text = (max: number) => z.string().trim().max(max)
/** 작업 하나의 칸. 글은 자유로운 Markdown이고 빈 칸은 문서에 들어가지 않는다. strict라 다른 칸은 거절된다 */
export const TaskDraft = z.object({
  title: text(1000).min(1), task: text(20_000).min(1),
  why: text(4000).optional(), end: text(4000).optional(), refs: z.array(text(1000).min(1)).max(50).optional(),
  sofar: text(8000).optional(), limits: text(4000).optional(), output: text(4000).optional(),
}).strict()
export type TaskDraft = z.infer<typeof TaskDraft>

export const TaskCardAsk = z.object({ field: z.enum(TASK_CARD_ASKABLE), q: text(300).min(1) }).strict()
export type TaskCardAsk = z.infer<typeof TaskCardAsk>

/** POST /api/agent-chats/:id/task (task_propose). 프로젝트는 받지 않는다: 서버가 그 대화의 프로젝트로 정한다. slug = 파일 이름에 쓸 영어 낱말 */
export const TaskAskBody = z.object({ draft: TaskDraft, asks: z.array(TaskCardAsk).optional(), slug: z.string().trim().max(100).optional() }).strict()
export type TaskAskBody = z.infer<typeof TaskAskBody>
/** replaced = 같은 제목의 답하지 않은 옛 카드를 거둠, open = 지금 답을 기다리는 작업 카드 수 */
export const TaskAsked = z.object({ card: z.string(), title: z.string(), replaced: z.boolean(), open: z.number() }).strict()
export type TaskAsked = z.infer<typeof TaskAsked>

/** 사용자의 답. create의 draft = 「수정」 창에서 고친 값 전부 (없으면 카드에 보인 그대로) */
export const TaskCardAnswerBody = z.discriminatedUnion('answer', [
  z.object({ card: z.string().min(1), answer: z.literal('create'), draft: TaskDraft.optional() }).strict(),
  z.object({ card: z.string().min(1), answer: z.literal('drop') }).strict(),
])
export type TaskCardAnswerBody = z.infer<typeof TaskCardAnswerBody>

/**
 * 카드. answer가 없으면 기다리는 중이고 작업은 없다.
 * created 만듦(task = 작업 번호, title = 만든 제목, edited = 고쳐서 만듦) · dropped 만들지 않음 · withdrawn 같은 제목의 새 카드가 대신함. told = 답을 대화에 전함
 * root = 답하지 않은 옛 카드를 대신했으면 그 줄기의 첫 카드 번호. 거둔 카드는 긴 대화에서 바로 잘리므로 카드에 적어 둔다
 */
export const TaskCard = z.object({
  kind: z.literal('newtask'), at: z.string(), id: z.string(), rid: z.string(), project: z.string(),
  draft: TaskDraft, asks: z.array(TaskCardAsk).optional(), slug: z.string().optional(), root: z.string().optional(),
  answer: z.enum(['created', 'dropped', 'withdrawn']).optional(), answeredAt: z.string().optional(),
  task: z.string().optional(), title: z.string().optional(), edited: z.literal(true).optional(), told: z.literal(true).optional(),
}).strict()
export type TaskCard = z.infer<typeof TaskCard>
