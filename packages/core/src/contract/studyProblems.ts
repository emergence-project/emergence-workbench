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
/** 순서 문제의 줄은 고르기의 선택지보다 많을 수 있다 */
export const STUDY_ORDER_MAX = 8
/** 선택지만으로 가를 수 없는 템플릿. 없으면 선택지가 있을 때 고르기, 없을 때 짧은 답이다 (studyAnswer.ts의 kindOfStudy) */
export const StudyProblemKind = z.enum(['ox', 'blank', 'order'])
/**
 * answer: 고르기는 맞는 번호(1부터)이고 맞는 것이 여럿이면 「1,3」, O/X는 O나 X, 빈칸은 들어갈 말, 짧은 답은 모범 답이다. 순서는 적지 않는다: choices를 맞는 차례로 적고 앱이 섞어 보인다.
 * material = 답 위의 자료 칸(그림 · 코드 · 식 · 표), 노트 본문과 같은 글이다. 빈칸 문제는 여기에 빈칸 ___ 하나를 둔다. chapter = 목차에서의 차례(0부터)
 */
export const StudyProblemIn = ScreenQuizAsk.extend({
  kind: StudyProblemKind.optional(), material: text(4000).optional(), choices: z.array(text(400)).min(2).max(STUDY_ORDER_MAX).optional(), answer: text(2000).optional(),
  chapter: z.number().int().min(0).optional(), sources: z.array(text(1000)).max(6).optional(),
}).strict()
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
/** POST /study/:id/try: 풀었거나 떠올려 본 결과 하나. fix = 방금 적은 결과를 바로잡는다 (빈칸의 「맞은 것으로」) */
export const StudyTryBody = z.object({ kind: z.enum(['problem', 'note']), id: z.string().min(1), right: z.boolean(), fix: z.literal(true).optional() }).strict()
export type StudyTryBody = z.infer<typeof StudyTryBody>

export const StudySet = z.object({ id: z.string(), title: z.string(), by: StudyBy }).strict()
export type StudySet = z.infer<typeof StudySet>
/** answer는 순서 문제에도 있다(「1,2,3」). right = 마지막 결과, on = 그날, wrong = 틀린 횟수, next = 다시 나올 날. 풀지 않았으면 셋이 없다 */
export const StudyProblem = z.object({
  id: z.string(), set: z.string(), chapter: z.number().int().min(0).optional(), kind: StudyProblemKind.optional(), q: z.string(), material: z.string().optional(), choices: z.array(z.string()).optional(), answer: z.string(), why: z.string().optional(), sources: z.array(z.string()),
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
