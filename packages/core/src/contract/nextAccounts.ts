// 이어서 할 계정 (명세 137 PR 1): 구독 한도에 걸리거나 정한 만큼 쓰면 맡긴 일을 잇는 계정의 차례.
// 쓴 만큼 돈을 내는 계정(콘솔 · API 키 · 추가 사용량 · 크레딧)은 넣지 않는다. 종류를 확인하지 못한 계정도 넣지 않는다
import { z } from 'zod'

/** 「여기까지 쓰기」의 처음 값과 범위 (%): 5시간 한도와 이번 주 한도 가운데 높은 쪽으로 본다 */
export const NEXT_UP_TO = 80
export const NEXT_MIN = 50
export const NEXT_MAX = 100

/** Gemini는 넣지 않는다: 구글 계정 로그인으로 다른 프로그램이 쓰는 것을 약관이 막고, 앱의 Gemini 대화는 API 키로 돈다 */
export const NextAccount = z.object({
  kind: z.enum(['claude', 'codex']),
  /** 계정 id (contract/claudeAccounts.ts, default = 이 컴퓨터) */
  id: z.string().min(1).max(40),
  upTo: z.number().int().min(NEXT_MIN).max(NEXT_MAX),
}).strict()
/** why = 지금 이 계정으로 넘기지 않는 이유. 없으면 쓸 수 있다 */
export const NextRow = NextAccount.extend({ name: z.string(), email: z.string().optional(), plan: z.string().optional(), used: z.number().optional(), why: z.string().optional() }).strict()
export const NextChoice = z.object({ kind: NextAccount.shape.kind, id: z.string(), name: z.string(), email: z.string().optional(), plan: z.string().optional(), why: z.string().optional() }).strict()
export const NextAccounts = z.object({
  list: z.array(NextRow),
  /** 목록에 없는 계정. why가 있으면 넣지 못한다 */
  choices: z.array(NextChoice),
}).strict()
export const NextAccountsBody = z.object({ list: z.array(NextAccount).max(20) }).strict()
/** POST /agent-central/move (chat_move): 중앙이 한도를 기다리는 대화를 다른 계정으로 옮긴다. account = 계정 id, 없으면 사용자가 정한 차례의 첫 계정 */
export const CentralMoveBody = z.object({ id: z.string(), account: z.string().min(1).max(60).optional() }).strict()
export const CentralMoved = z.object({ title: z.string(), account: z.string() }).strict()

export type NextAccount = z.infer<typeof NextAccount>
export type NextRow = z.infer<typeof NextRow>
export type NextChoice = z.infer<typeof NextChoice>
export type NextAccounts = z.infer<typeof NextAccounts>
