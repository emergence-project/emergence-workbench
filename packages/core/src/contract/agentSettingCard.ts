/**
 * 설정 제안 카드 「설정을 변경할까요?」 (명세 139, 시안 setting-propose-card-3 사용자 승인): 중앙 대화가 setting_propose로 연다. 사용자만 답한다.
 * 저장은 사용자가 「승인」을 누른 뒤 화면이 설정 화면과 같은 요청으로 한다. 설정의 목록은 ../setting-list.ts,
 * 서버는 apps/server/src/agentSettingCard.ts, 화면은 apps/web/src/AgentSettingCard.tsx
 */
import { z } from 'zod'

const Words = z.object({ ko: z.string(), en: z.string() }).strict()
/** 값과 그때 보인 이름: 나중에 계정이 없어져도 카드가 무엇을 바꿨는지 보인다 */
export const SettingValue = z.object({ value: z.string(), label: Words }).strict()
export type SettingValue = z.infer<typeof SettingValue>

/** GET /api/agent-central/settings (settings_read). 비밀 값 · 이메일 · 로그인 주소는 싣지 않는다. choices가 없으면 화면만 여는 설정이고, choices만 있으면 지금 값은 사용자의 화면이 안다 */
export const SettingRows = z.object({
  settings: z.array(z.object({
    key: z.string(), name: z.string(), place: z.string(), effect: z.string(), now: z.string().optional(), /** 지금 값을 읽지 못함 */ unread: z.literal(true).optional(),
    choices: z.array(z.object({ value: z.string(), label: z.string(), note: z.string().optional(), warns: z.array(z.string()), screen: z.literal(true).optional() }).strict()).optional(),
  }).strict()),
}).strict()
export type SettingRows = z.infer<typeof SettingRows>

/** POST /api/agent-central/setting (setting_propose). 화면만 여는 설정이면 value를 받지 않는다 */
export const SettingAskBody = z.object({ setting: z.string().trim().min(1).max(100), value: z.string().trim().min(1).max(500).optional(), why: z.string().trim().min(1).max(300) }).strict()
export type SettingAskBody = z.infer<typeof SettingAskBody>
/** screen = 「설정 열기」만 있는 카드. replaced = 같은 설정의 답하지 않은 옛 카드를 거둠 */
export const SettingAsked = z.object({ card: z.string(), name: z.string(), screen: z.boolean(), replaced: z.boolean() }).strict()
export type SettingAsked = z.infer<typeof SettingAsked>

/** POST /api/agent-chats/:id/setting-card. changed = 화면이 이미 저장함(before = 바꾸기 바로 전의 값), opened = 설정 화면을 엶 */
export const SettingAnswerBody = z.object({ card: z.string().min(1).max(100), answer: z.enum(['changed', 'opened', 'drop']), before: SettingValue.optional() }).strict()
export type SettingAnswerBody = z.infer<typeof SettingAnswerBody>

/**
 * 카드. answer가 없으면 기다리는 중이고 아무것도 바뀌지 않았다.
 * now · next = 제안할 때의 값과 바꿀 값 (화면만 여는 설정에는 없다) · warns = 그때의 위험 · screen = 「승인」 없이 「설정 열기」만
 * changed 변경함 · opened 설정 화면을 엶 · dropped 거절 · withdrawn 같은 설정의 새 카드가 대신함. told = 답을 대화에 전함
 */
export const SettingCard = z.object({
  kind: z.literal('setting'), at: z.string(), id: z.string(), setting: z.string(), name: Words,
  now: SettingValue.optional(), next: SettingValue.optional(), warns: z.array(Words), screen: z.literal(true).optional(), why: z.string(),
  answer: z.enum(['changed', 'opened', 'dropped', 'withdrawn']).optional(), answeredAt: z.string().optional(), told: z.literal(true).optional(),
}).strict()
export type SettingCard = z.infer<typeof SettingCard>
