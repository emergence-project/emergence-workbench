// 사용자가 작업을 점검하며 정하는 것의 계약 (명세 180): 유형과 물음의 답. 판정은 contract/tasks.ts의 VerdictBody다.
import { z } from 'zod'
import { QUESTION_STATES, TASK_TYPES, taskTypes } from './tasks.js'

/** 유형을 정한다. was = 고치기 시작할 때 본 유형 */
export const TypesBody = z.object({ types: taskTypes, was: z.array(z.enum(TASK_TYPES)) }).strict()
/** 물음에 답한다. open = 처리를 거두어 다시 기다리게. was = 화면이 본 처리: 그사이 달라졌으면 409다. answer는 answered에 꼭 있어야 하고 more(어떤 근거가 필요한지)에는 적어도 된다 */
export const AnswerQuestionBody = z.object({
  state: z.enum([...QUESTION_STATES, 'open']), answer: z.string().trim().max(5000).optional(),
  was: z.object({ state: z.enum(QUESTION_STATES).optional(), answer: z.string().optional() }).strict(),
}).strict().refine((b) => (b.state === 'answered' ? !!b.answer : b.state === 'more' || !b.answer), { message: 'answer is required for answered, and only answered and more take one', path: ['answer'] })

export type TypesBody = z.input<typeof TypesBody>
export type AnswerQuestionBody = z.input<typeof AnswerQuestionBody>
