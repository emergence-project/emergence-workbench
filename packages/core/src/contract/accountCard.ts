/**
 * 돈이 드는 계정으로 바꾸자는 카드 (명세 140 「고침」 12/26): 에이전트가 account_propose로 연다. 사용자만 답한다.
 * 서버는 apps/server/src/agentAccountCard.ts, 화면은 apps/web/src/AgentAccountCard.tsx
 */
import { z } from 'zod'

/** 카드에 보이는 에이전트 설명의 최대 글자. 넘으면 서버가 자른다 */
export const ACCOUNT_WHY_MAX = 300

/** POST /api/agent-chats/:id/account-ask · /api/agent-central/account-ask. account = 계정의 id나 이름. chat = 제안할 대화: 중앙만 다른 대화를 적는다 */
export const AccountAskBody = z.object({ account: z.string().trim().min(1).max(100), why: z.string().trim().min(1).max(4000), chat: z.string().min(1).max(200).optional() }).strict()
export type AccountAskBody = z.infer<typeof AccountAskBody>
/** card가 있으면 카드를 열었다. 없으면 say에 까닭이 있다 (에이전트에게 주는 영어) */
export const AccountAsked = z.object({ card: z.string().optional(), say: z.string() }).strict()
export type AccountAsked = z.infer<typeof AccountAsked>

const CardAccount = z.object({ id: z.string(), name: z.string(), plan: z.string().optional() }).strict()

/**
 * 카드. why만 에이전트의 글이고 나머지는 서버가 정한다. cost = 돈이 드는 이유, usd = 이번 달 추정(달러, 콘솔 계정만).
 * plan = 요금제 (이름과 다를 때). later = 일하는 중에 눌러, 이 차례가 끝나면 바꿀 계정. picked = 제안과 다른 계정을 사용자가 골라 바꾼 것. fail = 기다렸다가 바꾸지 못한 까닭 (카드는 다시 열린다)
 * answer: switched 바꿈 · refused 거절 · withdrawn 새 제안이나 일을 이은 대화 때문에 닫음. 없으면 기다리는 중. told = 거절을 대화에 전했다
 */
export const AccountCard = z.object({
  kind: z.literal('account'), at: z.string(), id: z.string(), why: z.string(),
  from: CardAccount,
  to: z.object({ id: z.string(), name: z.string(), plan: z.string().optional(), cost: z.string(), usd: z.number().optional() }).strict(),
  answer: z.enum(['switched', 'refused', 'withdrawn']).optional(), note: z.string().optional(), answeredAt: z.string().optional(), told: z.literal(true).optional(),
  later: CardAccount.optional(), picked: CardAccount.optional(), fail: z.string().optional(),
}).strict()
export type AccountCard = z.infer<typeof AccountCard>

/** POST /api/agent-chats/:id/account-card: 카드의 답 (사용자의 화면만). note = 거절 이유. account = 제안과 다른 계정으로 바꿀 때 그 id. cancel = 차례가 끝나면 바꾸기로 한 것을 거둔다 */
export const AccountAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['switch', 'refuse', 'cancel']), account: z.string().min(1).max(100).optional(), note: z.string().trim().max(2000).optional() }).strict()
export type AccountAnswerBody = z.infer<typeof AccountAnswerBody>
