/**
 * 명세를 맡은 에이전트와 맡기 (명세 133 PR 4, 서버 agentTake.ts · routes/appSpecs.ts).
 * 맡은 표시는 열린 PR 하나뿐이다: PR 설명의 `명세: <경로> · <단위>` 줄(contract/agentWork.ts specLinkOf). 앱 안팎과 다른 컴퓨터가 같은 것을 본다.
 */
import { z } from 'zod'
import { AgentId } from './agentChatsItems.js'
import { ChatSettings, ChatOne } from './agentChats.js'
import { SPEC_PATH, SPEC_UNIT_MAX } from './agentWork.js'

/** PR이 이만큼 바뀌지 않고 그 대화도 돌지 않으면 「이어받기」를 보인다 */
export const STALLED_DAYS = 3

/**
 * 그 PR을 맡은 이: chat = 앱 안 대화(machine이 있으면 다른 컴퓨터의 것이고, 도는지는 알 수 없다), outside = 앱 밖.
 * live = 지금 일하는 중 (이 컴퓨터의 대화만)
 */
export const SpecHolder = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('chat'), id: z.string(), title: z.string(), state: z.string(), live: z.boolean(), machine: z.string().optional() }).strict(),
  z.object({ kind: z.literal('outside') }).strict(),
])
export type SpecHolder = z.infer<typeof SpecHolder>

/** 열린 PR 하나가 맡은 명세 하나. by: line = PR의 명세 줄, files = 줄이 없어 고친 명세 파일로 이음(단위를 모른다) */
export const SpecClaim = z.object({
  spec: z.string(),
  unit: z.string().optional(),
  by: z.enum(['line', 'files']),
  pr: z.number().int(),
  url: z.string(),
  title: z.string(),
  branch: z.string(),
  draft: z.boolean(),
  /** 바뀐 파일이 아직 없다: 맡기만 한 PR */
  empty: z.boolean(),
  updated: z.string(),
  stalled: z.boolean(),
  holder: SpecHolder,
}).strict()
export type SpecClaim = z.infer<typeof SpecClaim>

/** GET /api/agent-work/specs. at = 열린 PR을 마지막으로 읽은 때, error = 지금 GitHub을 읽지 못한 까닭(앞서 읽은 것을 그대로 준다). 앱 저장소가 없는 앱은 비어 있다 */
export const SpecClaims = z.object({ claims: z.array(SpecClaim), at: z.string().nullable(), error: z.string().nullable() }).strict()
export type SpecClaims = z.infer<typeof SpecClaims>

/**
 * POST /api/agent-work/specs/take (화면의 사용자만): 명세를 맡은 앱 고치기 대화를 연다.
 * branch가 없으면 새 브랜치와 초안 PR을 열고, 있으면 그 브랜치에서 이어받는다(PR이 열려 있으면 새 PR을 열지 않는다).
 */
export const SpecTakeBody = z.object({
  spec: z.string().trim().max(300).regex(SPEC_PATH),
  unit: z.string().trim().min(1).max(SPEC_UNIT_MAX).regex(/^[^\r\n`]+$/).optional(),
  branch: z.string().trim().min(1).max(200).optional(),
  /** 함께 보낼 말. 없으면 앱이 「이 명세를 맡아 주세요」로 연다 */
  text: z.string().trim().min(1).max(20_000).optional(),
  agent: AgentId.optional(),
  ...ChatSettings.shape,
}).strict()
export type SpecTakeBody = z.infer<typeof SpecTakeBody>
/** opened = false면 이미 맡은 대화가 있어 그 대화를 돌려준 것이다 (새 대화도 새 PR도 없다) */
export const SpecTaken = z.object({ chat: ChatOne.shape.chat, opened: z.boolean() }).strict()
export type SpecTaken = z.infer<typeof SpecTaken>
