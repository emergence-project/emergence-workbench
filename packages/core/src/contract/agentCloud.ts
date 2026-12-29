/** 앱 고치기 대화를 클라우드에서 돌리기 (명세 154): 대화에 적는 것 · 고를 수 있는 클라우드 · 보낼 명령. 서버는 agentCloud.ts · cloudLink.ts */
import { z } from 'zod'

export const CLOUDS = ['claude', 'codex', 'antigravity'] as const
export type CloudKind = (typeof CLOUDS)[number]

/**
 * 대화가 클라우드에 맡긴 일의 지금.
 * tidy 올리기 전에 이 컴퓨터의 에이전트가 하던 일을 정리하는 중(명세 167) · enter 터미널에 넣은 명령의 Enter를 기다림(아직 보내지 않았다) · working 일하는 중 · ready PR이 옴 ·
 * local 이 컴퓨터의 에이전트가 이어 받음 · dropped 결과를 받지 않기로 함 · merged 앱 밖에서 합쳐짐
 */
export const CLOUD_STATES = ['tidy', 'enter', 'working', 'ready', 'local', 'dropped', 'merged'] as const
/** 일하는 동안의 소식: 초안 PR 설명의 「진행」 칸에서 읽은 한 줄씩 (바깥에서 온 글이라 글자 그대로만 보인다) */
export const CloudNews = z.object({ done: z.string().optional(), next: z.string().optional(), ask: z.string().optional() }).strict()
export type CloudNews = z.infer<typeof CloudNews>
export const ChatCloud = z.object({
  kind: z.enum(CLOUDS),
  state: z.enum(CLOUD_STATES),
  /** 보낸 때 */
  since: z.string(),
  /** 클라우드에서 보는 주소 */
  url: z.string().optional(),
  /** 초안 PR로 일하는 동안만 있다. 하던 대화를 올릴 때는 Enter를 기다리는 동안에도 정리한 것이 있다 (명세 167) */
  news: CloudNews.optional(),
}).strict()
export type ChatCloud = z.infer<typeof ChatCloud>

/** 고를 수 있는 클라우드 하나. ready 맡길 수 있음 · off 맡길 수 없음(why = 그 까닭). left = 이 컴퓨터의 기본 로그인의 이번 주 남은 한도(%) */
export const CloudChoice = z.object({ kind: z.enum(CLOUDS), state: z.enum(['ready', 'off']), why: z.string().optional(), left: z.number().optional() }).strict()
export type CloudChoice = z.infer<typeof CloudChoice>
export const CloudChoices = z.object({ clouds: z.array(CloudChoice) }).strict()
export type CloudChoices = z.infer<typeof CloudChoices>

/** Enter를 기다리는 대화가 보낼 것: 터미널에 넣을 명령과, 그 명령이 읽어 보내는 글 */
export const CloudSend = z.object({ command: z.string(), text: z.string() }).strict()
export type CloudSend = z.infer<typeof CloudSend>

/** 대화의 클라우드 카드. start = 줄 선 대화나 하던 대화를 클라우드로, here = 정리하는 중이거나 Enter를 누르기 전에 이 컴퓨터에서 하기, drop = 결과 받지 않기, check = 이 컴퓨터의 에이전트가 확인하고 합치기 */
export const CloudCardBody = z.discriminatedUnion('answer', [
  z.object({ answer: z.literal('start'), kind: z.enum(CLOUDS) }).strict(),
  z.object({ answer: z.literal('here') }).strict(),
  z.object({ answer: z.literal('drop') }).strict(),
  z.object({ answer: z.literal('check') }).strict(),
])
export type CloudCardBody = z.infer<typeof CloudCardBody>
