/**
 * 확정 카드 「확정할까요?」 (명세 95, 12/23 사용자 승인): 프로젝트 대화가 confirm_ask로 연다. 사용자만 답한다.
 * 누르면 브랜치가 있는 컴퓨터의 앱이 올리기 · PR · 합치기를 한다. 대화는 GitHub 로그인을 받지 않는다. 서버는 apps/server/src/agentConfirmCard.ts(카드) · repoConfirm.ts(일)
 */
import { z } from 'zod'
import type { HeavyTarget } from '../ask-heavy.js'

/** 확정한 뒤 GitHub 검사를 기다리는 시간 (분) */
export const CONFIRM_WAIT_MIN = 60

/** POST /api/agent-chats/:id/confirm (confirm_ask). 저장소와 받는 브랜치는 받지 않는다: 서버가 그 대화의 프로젝트와 GitHub의 기본 브랜치로 정한다 */
export const ConfirmAskBody = z.object({
  branch: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(200),
  items: z.array(z.object({ text: z.string().trim().min(1).max(500), commits: z.array(z.string().trim().regex(/^[0-9a-fA-F]{7,40}$/)).min(1).max(50) }).strict()).min(1).max(30),
  only: z.literal('push').optional(),
}).strict()
export type ConfirmAskBody = z.infer<typeof ConfirmAskBody>
/** opened = 새로 연 카드. replaced = 같은 브랜치의 답하지 않은 옛 카드를 거둠 */
export const ConfirmAsked = z.object({ card: z.string(), repo: z.string(), branch: z.string(), base: z.string(), public: z.boolean(), loose: z.number(), replaced: z.boolean() }).strict()
export type ConfirmAsked = z.infer<typeof ConfirmAsked>

/**
 * 카드. answer가 없으면 기다리는 중이고 아무것도 올라가지 않았다.
 * - head = 카드를 열 때의 끝 커밋: 이 커밋만 올리고 합친다. loose = 어느 설명에도 없는 커밋(shas는 앞의 몇 개). open = 이 브랜치에 이미 열린 PR 번호(그 PR의 제목 · 설명은 고치지 않는다)
 * - confirm 확정(올리기 · PR · 합치기) · pr PR까지만 · drop 하지 않기 · say 할 말(note) · withdrawn 같은 브랜치의 새 카드가 대신함
 * - only: 'push' = 「브랜치만 올릴까요?」 카드 (12/31 피드백): 답은 push 올리기 · drop · say뿐이고, PR을 열거나 합치지 않는다. 칸이 없는 카드는 push를 받지 않는다
 *   opens = 그 카드의 브랜치에서 나가는 열린 PR 모두 (받는 브랜치가 무엇이든). 처음 꼴의 카드에는 open 하나만 있다: confirmOpens로 읽는다
 * - state는 confirm · pr · push에만: pushing 올리는 중 · checks 검사 기다림 · merged 확정함 · pr PR까지 올림 · pushed 브랜치 올림 · stopped 멈춤(why = 까닭)
 * - typed = 공개 저장소에서 사용자가 친 문장, told = 결과를 대화에 전함
 */
export const ConfirmCard = z.object({
  kind: z.literal('confirm'), at: z.string(), id: z.string(),
  repo: z.object({ slug: z.string(), name: z.string(), public: z.boolean() }).strict(), machine: z.string(),
  branch: z.string(), base: z.string(), head: z.string(), title: z.string(),
  items: z.array(z.object({ text: z.string(), commits: z.array(z.string()) }).strict()), loose: z.object({ n: z.number(), shas: z.array(z.string()) }).strict().optional(), files: z.number(), open: z.number().optional(),
  only: z.literal('push').optional(), opens: z.array(z.number()).optional(),
  answer: z.enum(['confirm', 'pr', 'push', 'drop', 'say', 'withdrawn']).optional(), answeredAt: z.string().optional(), typed: z.string().optional(), note: z.string().optional(),
  state: z.enum(['pushing', 'checks', 'merged', 'pr', 'pushed', 'stopped']).optional(), why: z.string().optional(),
  pr: z.object({ number: z.number(), url: z.string(), at: z.string() }).strict().optional(), told: z.literal(true).optional(),
}).strict()
export type ConfirmCard = z.infer<typeof ConfirmCard>

/** POST /api/agent-chats/:id/confirm-card: 카드의 답 (사용자만). typed = 공개 저장소에서 친 문장 */
export const ConfirmAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['confirm', 'pr', 'push', 'drop', 'say']), typed: z.string().max(500).optional(), note: z.string().trim().min(1).max(4000).optional() }).strict()
export type ConfirmAnswerBody = z.infer<typeof ConfirmAnswerBody>

/** 공개 저장소에서 칠 문장의 대상: 「사용자는 <소유자/저장소>에 공개로 올리기를 허용합니다」. 같은 이름의 남의 저장소와 헷갈리지 않게 소유자까지 */
export const confirmTarget = (slug: string): HeavyTarget => ({ ko: `${slug}에 공개로 올리기`, en: `publishing to the public repository ${slug}` })
/** 사용자의 답이 앱의 일(올리기 · PR · 합치기)을 시작하는가 */
export const confirmStarts = (a: ConfirmCard['answer']): a is 'confirm' | 'pr' | 'push' => a === 'confirm' || a === 'pr' || a === 'push'
/** 카드가 보이는 열린 PR의 번호 */
export const confirmOpens = (it: Pick<ConfirmCard, 'open' | 'opens'>): number[] => it.opens ?? (it.open ? [it.open] : [])
/** 확정한 일이 아직 도는 카드 */
export const confirmRuns = (it: Pick<ConfirmCard, 'state'>): boolean => it.state === 'pushing' || it.state === 'checks'
