/**
 * 에이전트가 앱의 부품으로 조립한 카드 (명세 176): screen_show로 연다. 한 장씩 넘겨 보고, 장마다 자료 하나 · 글 · 근거가 있다.
 * 에이전트는 넣을 것만 고르고 배치 · 색 · 크기는 앱이 정한다. 답을 기다리지 않는다. 서버는 apps/server/src/agentScreenCard.ts, 화면은 apps/web/src/AgentScreenCard.tsx.
 */
import { z } from 'zod'

export const SCREEN_PAGES_MAX = 20
const text = (max: number) => z.string().trim().min(1).max(max)

export const SCREEN_CHOICES_MAX = 5
/**
 * 문제: choices가 있으면 고르기이고 answer는 맞는 선택지의 번호(1부터), 없으면 짧은 답이고 answer는 모범 답이다.
 * 정답 · 해설 · 근거는 사용자가 답한 뒤에만 화면에 그린다
 */
export const ScreenQuizAsk = z.object({
  q: text(1000),
  choices: z.array(text(400)).min(2).max(SCREEN_CHOICES_MAX).optional(),
  answer: text(2000),
  why: text(3000).optional(),
}).strict()
export type ScreenQuizAsk = z.infer<typeof ScreenQuizAsk>

/** 에이전트가 보내는 한 장. strict라 모르는 부품은 거절된다 */
export const ScreenPageAsk = z.object({
  title: text(120).optional(),
  /** 있는 작업물 · 그림 · PDF의 경로. 「#3」을 붙이면 그 슬라이드나 쪽 */
  show: text(1000).optional(),
  text: text(4000).optional(),
  quiz: ScreenQuizAsk.optional(),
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
/** mine = 사용자의 답(고르기면 번호), ok = 맞았는가 (고르기는 앱이, 짧은 답은 사용자가 정한다) */
export const ScreenQuiz = ScreenQuizAsk.extend({ mine: z.string().optional(), ok: z.boolean().optional() }).strict()
export type ScreenQuiz = z.infer<typeof ScreenQuiz>
/** 공부 주제에 더한 문제로 가는 문 (명세 181 PR 4): 에이전트가 적지 않고 앱이 놓는다. 문제는 그 주제의 문제 화면에서 푼다. n = 그 묶음의 문제 수 */
export const ScreenSolve = z.object({ topic: z.string(), name: z.string(), set: z.string(), n: z.number().int().min(1) }).strict()
export type ScreenSolve = z.infer<typeof ScreenSolve>
export const ScreenPage = ScreenPageAsk.extend({ show: ScreenShow.optional(), quiz: ScreenQuiz.optional(), solve: ScreenSolve.optional() }).strict()
export type ScreenPage = z.infer<typeof ScreenPage>

/** 대화의 줄 하나 */
export const ScreenCard = z.object({ kind: z.literal('screen'), at: z.string(), id: z.string(), rid: z.string(), title: z.string(), pages: z.array(ScreenPage) }).strict()
export type ScreenCard = z.infer<typeof ScreenCard>

/** 사용자가 문제에 답한다 (mine), 짧은 답을 모범 답과 견주어 맞음 · 틀림을 정한다 (ok). page는 0부터 */
export const ScreenAnswerBody = z.union([
  z.object({ card: z.string(), page: z.number().int().min(0), mine: text(4000) }).strict(),
  z.object({ card: z.string(), page: z.number().int().min(0), ok: z.boolean() }).strict(),
])
export type ScreenAnswerBody = z.infer<typeof ScreenAnswerBody>
