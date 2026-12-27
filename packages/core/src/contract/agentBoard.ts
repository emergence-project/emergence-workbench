/**
 * 작업 현황 (12/23 피드백 「작업 현황이 제대로 작동을 안하는거 같은데」, 명세 127): 한 대화가 관리하는 대화를 화면에 한 줄씩 보이는 데 쓰는 것.
 * 서버는 apps/server/src/agentBoard.ts, 화면은 apps/web/src/centralBoard.ts.
 * 중앙 에이전트가 읽는 목록(GET /api/agent-central, chat_list)과 따로 둔다: 화면에 줄을 더해도 중앙에게 주는 글과 중앙을 깨우는 일이 바뀌지 않게
 */
import { z } from 'zod'
import { CentralKid } from './agentChats.js'
import { WorkBoard } from './agentWork.js'

export const BoardKid = CentralKid.omit({ bundle: true, summary: true, report: true, reported: true }).extend({
  /** 요청 요약: 있는 글에서 (피드백 본문, 없으면 맡긴 글의 첫 줄) */
  brief: z.string().optional(),
  /** 지금 하는 일 한 줄: 기다리는 카드 → 사용량 한도 → 오류 → PR 검사 → 마지막 에이전트 글 */
  now: z.string().optional(),
  /** 사용량 한도로 멈춤 */
  limited: z.literal(true).optional(),
  /** 사용자의 답을 기다림 (중앙이 답하는 허락은 아니다). 질문 카드는 wait · ask 없이 이것만 있다: 화면이 「답하기 ›」로 그 대화에 보낸다 */
  turn: z.literal(true).optional(),
  /** 에이전트가 묻고 차례를 끝냄 */
  asks: z.literal(true).optional(),
  /** 이 대화가 맡긴 것이 아니라 앱이 연 피드백 대화 (중앙의 작업 현황에만. 끝나면 「오늘 완료」에만 보인다) */
  loose: z.literal(true).optional(),
  /** 프로젝트 대화의 작업 노트 id */
  task: z.string().optional(),
}).strict()
export type BoardKid = z.infer<typeof BoardKid>

/** GET /api/agent-chats/:id/board. held = 중앙에서 자리를 기다리는 앱 고치기 (at = 맡긴 때), work = 그 대화의 작업 설명 (명세 127 PR 2, agentWork.ts. 쓰기 전인 대화는 없음) */
export const ChatBoard = z.object({
  kids: z.array(BoardKid),
  held: z.array(z.object({ title: z.string(), brief: z.string().optional(), at: z.string().optional() }).strict()).optional(),
  work: WorkBoard.optional(),
}).strict()
export type ChatBoard = z.infer<typeof ChatBoard>
