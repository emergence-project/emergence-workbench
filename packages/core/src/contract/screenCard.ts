/**
 * 에이전트가 앱의 부품으로 조립한 카드 (명세 176): screen_show로 연다. 한 장씩 넘겨 보고, 장마다 자료 하나 · 글 · 근거가 있다.
 * 에이전트는 넣을 것만 고르고 배치 · 색 · 크기는 앱이 정한다. 답을 기다리지 않는다. 서버는 apps/server/src/agentScreenCard.ts, 화면은 apps/web/src/AgentScreenCard.tsx.
 */
import { z } from 'zod'

export const SCREEN_PAGES_MAX = 20
const text = (max: number) => z.string().trim().min(1).max(max)

/** 에이전트가 보내는 한 장. strict라 모르는 부품은 거절된다 */
export const ScreenPageAsk = z.object({
  title: text(120).optional(),
  /** 있는 작업물 · 그림 · PDF의 경로. 「#3」을 붙이면 그 슬라이드나 쪽 */
  show: text(1000).optional(),
  text: text(4000).optional(),
  /** 근거: 저장소 파일 경로 · [[개념노트]] · [@문헌] */
  from: z.array(text(1000)).max(6).optional(),
}).strict()
export type ScreenPageAsk = z.infer<typeof ScreenPageAsk>

export const ScreenAskBody = z.object({ title: text(120), pages: z.array(ScreenPageAsk).min(1).max(SCREEN_PAGES_MAX) }).strict()
export type ScreenAskBody = z.infer<typeof ScreenAskBody>
export const ScreenShown = z.object({ card: z.string(), title: z.string(), pages: z.number() }).strict()
export type ScreenShown = z.infer<typeof ScreenShown>

/** 서버가 찾은 자료. output이 있으면 작업물이고 그 지금 판을 보인다. at = 몇째 슬라이드 · 쪽 */
export const ScreenShow = z.object({ path: z.string(), output: z.string().optional(), at: z.number().int().min(1).optional() }).strict()
export type ScreenShow = z.infer<typeof ScreenShow>
export const ScreenPage = ScreenPageAsk.extend({ show: ScreenShow.optional() }).strict()
export type ScreenPage = z.infer<typeof ScreenPage>

/** 대화의 줄 하나 */
export const ScreenCard = z.object({ kind: z.literal('screen'), at: z.string(), id: z.string(), rid: z.string(), title: z.string(), pages: z.array(ScreenPage) }).strict()
export type ScreenCard = z.infer<typeof ScreenCard>
