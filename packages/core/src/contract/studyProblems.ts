/**
 * 공부 주제의 문제와 복습 (명세 181 PR 4): 라이브러리 study/<id>.problems.yaml. 서버는 apps/server/src/studyProblems.ts, 화면은 apps/web/src/StudyProblems.tsx.
 * 정답과 풀이는 함께 가지만 화면은 답한 뒤에만 그린다 (C13).
 */
import { z } from 'zod'
import { ScreenQuizAsk } from './screenCard.js'

const text = (max: number) => z.string().trim().min(1).max(max)
export const STUDY_PROBLEMS_MAX = 50

/** 문제를 낸 쪽. 파일에 적는 값이다 */
export const StudyBy = z.enum(['사용자', '에이전트'])
/** 고르기면 answer는 맞는 선택지의 번호(1부터), 아니면 모범 답이다 (명세 176의 문제와 같다). chapter = 목차에서의 차례(0부터) */
export const StudyProblemIn = ScreenQuizAsk.extend({ chapter: z.number().int().min(0).optional(), sources: z.array(text(1000)).max(6).optional() }).strict()
export type StudyProblemIn = z.infer<typeof StudyProblemIn>
/** 있는 묶음의 id 또는 새 묶음의 이름. 같은 쪽이 낸 같은 이름의 묶음이 있으면 거기에 더한다 */
const SetIn = z.union([z.object({ id: z.string().min(1) }).strict(), z.object({ title: text(120) }).strict()])
/** POST /study/:id/problems. chat = 에이전트가 더하면 풀러 가는 카드를 놓을 대화 */
export const AddStudyProblemsBody = z.object({ set: SetIn, problems: z.array(StudyProblemIn).min(1).max(STUDY_PROBLEMS_MAX), chat: z.string().min(1).optional() }).strict()
export type AddStudyProblemsBody = z.infer<typeof AddStudyProblemsBody>
/** PUT /study/:id/problems/:problem: 문제의 칸 모두. 푼 기록과 앱이 모르는 칸은 그대로다 */
export const SaveStudyProblemBody = z.object({ set: SetIn, problem: StudyProblemIn }).strict()
export type SaveStudyProblemBody = z.infer<typeof SaveStudyProblemBody>
/** PUT /study/:id/sets/:set */
export const SaveStudySetBody = z.object({ title: text(120) }).strict()
/** POST /study/:id/try: 풀었거나 떠올려 본 결과 하나 */
export const StudyTryBody = z.object({ kind: z.enum(['problem', 'note']), id: z.string().min(1), right: z.boolean() }).strict()
export type StudyTryBody = z.infer<typeof StudyTryBody>

export const StudySet = z.object({ id: z.string(), title: z.string(), by: StudyBy }).strict()
export type StudySet = z.infer<typeof StudySet>
/** right = 마지막 결과, on = 그날, wrong = 틀린 횟수, next = 다시 나올 날. 풀지 않았으면 셋이 없다 */
export const StudyProblem = z.object({
  id: z.string(), set: z.string(), chapter: z.number().int().min(0).optional(), q: z.string(), choices: z.array(z.string()).optional(), answer: z.string(), why: z.string().optional(), sources: z.array(z.string()),
  right: z.boolean().optional(), on: z.string().optional(), wrong: z.number().int().min(0), next: z.string().optional(),
}).strict()
export type StudyProblem = z.infer<typeof StudyProblem>
/** 오늘 복습할 것 하나. last = 마지막으로 공부한 날, missed = 그때 틀리거나 잊음, hit = 오늘 맞히면 며칠 뒤에 나오나. cue = 노트가 든 장의 첫 학습 목표 */
export const StudyDueItem = z.object({ kind: z.enum(['problem', 'note']), id: z.string(), title: z.string(), chapter: z.number().int().min(0).optional(), last: z.string().optional(), missed: z.boolean(), hit: z.number().int().min(0), cue: z.string().optional() }).strict()
export type StudyDueItem = z.infer<typeof StudyDueItem>
/** GET /study/:id/problems */
export const StudyProblems = z.object({ sets: z.array(StudySet), problems: z.array(StudyProblem), review: z.array(StudyDueItem) }).strict()
export type StudyProblems = z.infer<typeof StudyProblems>
/** 더한 것: 묶음과 문제의 수. door = 대화에 풀러 가는 카드를 놓았다 */
export const StudyProblemsAdded = z.object({ set: StudySet, added: z.number().int(), problems: StudyProblems, door: z.literal(true).optional() }).strict()
/** 결과를 적은 뒤: next = 다시 나올 날 */
export const StudyTried = z.object({ next: z.string(), problems: StudyProblems }).strict()
