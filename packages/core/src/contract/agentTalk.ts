/**
 * 대화끼리 말하기 (명세 111, 12/23 사용자 승인): 같은 프로젝트의 대화가 다른 대화에 부탁하고 · 답하고 · 알린다.
 * 부탁은 받는 대화를 깨우고 그 답은 부탁한 대화를 깨운다. 알림은 깨우지 않는다. 서버는 apps/server/src/agentTalk.ts
 */
import { z } from 'zod'
import { OPEN_PICK } from './openPick.js'

/** 사용자 말 하나에 대화끼리 쓰는 차례. 부탁 하나는 두 차례(받는 쪽 · 답받는 쪽)를 쓴다 */
export const TALK_TURNS = 10
/** 부탁의 기한 (분): 보낸 때부터. 받는 쪽이 일하는 중이라 모아 둔 시간도 센다 */
export const TALK_WAIT_MIN = 30

/** 전한 말의 출처. what: ask 부탁 · answer 부탁의 답 · tell 알림 · open 주 대화가 연 대화의 첫 지시. late = 기한 뒤나 두 번째 답 (에이전트에게 넘기지 않고 보이기만) */
export const TalkFrom = z.object({ id: z.string(), title: z.string(), what: z.enum(['ask', 'answer', 'tell', 'open']), late: z.literal(true).optional() }).strict()
export type TalkFrom = z.infer<typeof TalkFrom>

/**
 * 보낸 쪽 대화의 한 줄. state는 부탁에만: wait 답을 기다림 · answered 답이 옴 · none 답 없음(기한이 지남), gone은 모든 말에(받을 대화 없음).
 * why = 받을 수 없는 까닭.
 * HELP_RESULTS는 중앙에 보낸 요청(central_help)의 결과 (12/18 피드백 「중앙대화 요청」): read 읽었지만 아직 맡기지 않음 · held 맡음(앱 고치기 자리를 기다림) · taken 맡음 · done 끝남 · declined 맡지 않음 · archived 맡은 대화를 결과 없이 보관함.
 * 이때 to = 일을 맡은 대화(없으면 중앙), text = 결과나 까닭 한 줄(없으면 빈 글)
 */
export const HELP_RESULTS = ['read', 'held', 'taken', 'done', 'declined', 'archived'] as const
export type HelpResult = (typeof HELP_RESULTS)[number]
/**
 * 주 대화가 연 하위 대화의 검토가 끝남 (what: review, 명세 168). 검토자마다 「고칠 것」과 「볼 것」의 수, failed = 검토하지 못함, odd = 정한 꼴의 글이 아니라 세지 못함.
 * 이때 to = 검토받은 하위 대화, text = 빈 글. 검토 글은 그 대화의 카드에 있다
 */
export const ReviewCount = z.object({ by: z.string(), fix: z.number().int(), look: z.number().int(), failed: z.literal(true).optional(), odd: z.literal(true).optional() }).strict()
export type ReviewCount = z.infer<typeof ReviewCount>
export const TalkLine = z.object({
  kind: z.literal('talk'), at: z.string(), id: z.string(), to: z.object({ id: z.string(), title: z.string() }).strict(),
  what: z.enum(['ask', 'answer', 'tell', 'open', 'review', ...HELP_RESULTS]), text: z.string(), reviews: z.array(ReviewCount).optional(),
  state: z.enum(['wait', 'answered', 'none', 'gone']).optional(), why: z.enum(['archived', 'missing', 'unopened']).optional(),
}).strict()
export type TalkLine = z.infer<typeof TalkLine>

/** POST /api/agent-central/request-close (중앙의 request_close): id = 요청한 대화 */
export const RequestCloseBody = z.object({ id: z.string().trim().min(1), result: z.enum(['done', 'declined']), text: z.string().trim().min(1).max(2000) }).strict()
export type RequestCloseBody = z.infer<typeof RequestCloseBody>
/** left = 줄을 남김. 보관한 대화에는 남기지 않는다 */
export const RequestClosed = z.object({ title: z.string(), left: z.boolean() }).strict()
export type RequestClosed = z.infer<typeof RequestClosed>

/** 그 프로젝트의 기록 하나 */
const RecordRef = z.object({ target: z.string().trim().min(1).max(200), id: z.string().trim().min(1).max(100) }).strict()

/** 예산을 다 써 보내지 못한 말. to가 없으면 주 대화가 열려던 새 대화. taskId = 그 대화에 넘기려던 작업, work = 그 대화를 이을 작업 목록의 줄, record = 넘기려던 기록, agent · model · effort = 그 대화에 지시한 것 */
export const TalkBlocked = z.object({ from: z.string(), to: z.string().optional(), title: z.string(), text: z.string(), taskId: z.string().optional(), work: z.string().optional(), record: RecordRef.optional(),...OPEN_PICK }).strict()
export type TalkBlocked = z.infer<typeof TalkBlocked>

/** 예산을 다 썼을 때 사용자가 말을 시작한 대화에 뜨는 카드. 사용자만 답한다. more = 10차례 더 · stop = 여기서 멈춤 · spoke = 답하지 않고 그 대화에 새로 말함 */
export const TurnsCard = z.object({ kind: z.literal('turns'), at: z.string(), id: z.string(), blocked: z.array(TalkBlocked), answer: z.enum(['more', 'stop', 'spoke']).optional(), answeredAt: z.string().optional() }).strict()
export type TurnsCard = z.infer<typeof TurnsCard>

/** POST /api/agent-chats/:id/talk (chat_message) */
export const TalkBody = z.object({ kind: z.enum(['ask', 'tell']), to: z.string().trim().min(1), text: z.string().trim().min(1).max(8000), replyTo: z.string().trim().min(1).optional() }).strict()
export type TalkBody = z.infer<typeof TalkBody>
/** 전한 결과. sent = 보냄(ask = 부탁의 id) · late = 늦은 답이라 저장만 · gone = 받을 대화 없음 · limit = 예산을 다 씀 */
export const Talked = z.object({ result: z.enum(['sent', 'late', 'gone', 'limit']), ask: z.string().optional(), why: z.enum(['archived', 'missing', 'unopened']).optional(), to: z.string() }).strict()
export type Talked = z.infer<typeof Talked>

/**
 * POST /api/agent-chats/:id/kids (주 대화의 chat_open). 프로젝트는 받지 않는다: 다른 칸이 와도 읽지 않고 그 대화의 프로젝트로 연다.
 * taskId = 맡은 대화가 없는 작업을 넘긴다 (12/26): 연 대화가 그 작업을 맡는다. 이때 title은 비우면 작업 제목이고, task는 덧붙일 말이라 비워도 된다.
 * work = 이 대화의 작업 목록에서 맡기는 줄의 id (12/27): 앱이 연 대화를 그 줄에 잇는다
 * record = 이 차례에 답을 받은 기록을 넘긴다 (2027-01-01): 연 대화가 그 기록에 답하고, 거기에 이어 쓴 말도 받는다
 */
export const KidOpenBody = z.object({ title: z.string().trim().min(1).max(60).optional(), task: z.string().trim().max(20000).optional(), taskId: z.string().trim().min(1).optional(), work: z.string().trim().min(1).max(20).optional(), record: RecordRef.optional(),...OPEN_PICK })
  .refine((b) => !!b.taskId || (!!b.title && !!b.task), 'title and task are required unless taskId names an existing task')
export type KidOpenBody = z.infer<typeof KidOpenBody>
export const KidOpened = z.object({ result: z.enum(['opened', 'limit']), id: z.string().optional(), title: z.string() }).strict()
export type KidOpened = z.infer<typeof KidOpened>

/** POST /api/agent-chats/:id/turns: 카드의 답 (사용자만) */
export const TurnsAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['more', 'stop']) }).strict()
export type TurnsAnswerBody = z.infer<typeof TurnsAnswerBody>
