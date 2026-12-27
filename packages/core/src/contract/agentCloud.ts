/** 앱 고치기 대화를 클라우드에서 돌리기 (명세 154): 대화에 적는 것 · 고를 수 있는 클라우드 · 연결. 서버는 agentCloud.ts · cloudLink.ts */
import { z } from 'zod'

export const CLOUDS = ['claude', 'codex', 'antigravity'] as const
export type CloudKind = (typeof CLOUDS)[number]

/**
 * 대화가 클라우드에 맡긴 일의 지금.
 * sending 보내는 중 · unsure 답을 받지 못해 보냈는지 모름(다시 보내지 않는다) · working 일하는 중 · ready PR이 옴 ·
 * local 이 컴퓨터의 에이전트가 이어 받음 · dropped 결과를 받지 않기로 함 · failed 보내지 못함 · merged 앱 밖에서 합쳐짐
 */
export const CLOUD_STATES = ['sending', 'unsure', 'working', 'ready', 'local', 'dropped', 'failed', 'merged'] as const
export const ChatCloud = z.object({
  kind: z.enum(CLOUDS),
  state: z.enum(CLOUD_STATES),
  /** 보낸 때 */
  since: z.string(),
  /** 클라우드에서 보는 주소 */
  url: z.string().optional(),
}).strict()
export type ChatCloud = z.infer<typeof ChatCloud>

/** 고를 수 있는 클라우드 하나. ready 맡길 수 있음 · connect 먼저 연결 · off 아직 맡길 수 없음. left = 그 계정의 이번 주 남은 한도(%) */
export const CloudChoice = z.object({ kind: z.enum(CLOUDS), state: z.enum(['ready', 'connect', 'off']), account: z.string().optional(), left: z.number().optional() }).strict()
export type CloudChoice = z.infer<typeof CloudChoice>
export const CloudChoices = z.object({ clouds: z.array(CloudChoice) }).strict()
export type CloudChoices = z.infer<typeof CloudChoices>

/** 연결: 정기 작업의 API 트리거 주소와 토큰, 그 작업을 만든 계정. 토큰은 돌려주지 않는다 */
export const CloudLinkBody = z.object({ url: z.string().trim().max(300), token: z.string().trim().min(10).max(500), account: z.string().min(1).max(40) }).strict()
export type CloudLinkBody = z.infer<typeof CloudLinkBody>

/** 대화의 클라우드 카드. start = 줄 선 대화를 클라우드로, drop = 결과 받지 않기, check = 이 컴퓨터의 에이전트가 확인하고 합치기 */
export const CloudCardBody = z.discriminatedUnion('answer', [
  z.object({ answer: z.literal('start'), kind: z.enum(CLOUDS) }).strict(),
  z.object({ answer: z.literal('drop') }).strict(),
  z.object({ answer: z.literal('check') }).strict(),
])
export type CloudCardBody = z.infer<typeof CloudCardBody>
