/** 기계 검증 확장의 API 계약 (명세 123). 서버 plugins/verification · 화면 plugins/verification */
import { z } from 'zod'
import { DocBlock, DocBlockLabelBody } from './docs.js'
import { TaskStart } from './tasks.js'
import { BLOCK_STATES } from '../plugins/verification/index.js'

export const VerificationBlock = DocBlock.extend({
  state: z.enum(BLOCK_STATES),
  /** 이 블록이 쓰는 다른 블록 (노트의 Uses 줄에 적힌 그대로) */
  refs: z.array(z.string()),
  /** 블록의 글이나 상태가 마지막으로 바뀐 때 (ms) */
  at: z.number(),
  /** 이 상태를 읽은 작업의 주장. 맡긴 적이 없으면 없다 */
  claim: z.object({
    task: z.string(), id: z.string(),
    /** 그 작업을 닫았다 */
    closed: z.literal(true).optional(),
  }).strict().optional(),
}).strict()
/** GET /researches/:rid/verification: 프로젝트의 블록 모두. 목록은 저장하지 않고 노트와 작업에서 만든다 */
export const VerificationList = z.object({
  blocks: z.array(VerificationBlock),
  /** 태그와 이름이 같은 개념노트의 제목 · 다른 이름 (한국어 이름으로도 찾는다). 그런 개념노트가 없는 태그는 없다 */
  tagNames: z.record(z.string(), z.array(z.string())),
}).strict()
/** POST /researches/:rid/verification/hand-over: 화면이 본 블록 하나를 새 작업의 주장으로 만들어 새 대화에 맡긴다. note = 사용자가 덧붙인 말. 돌려주는 것은 만든 작업(TaskOne) */
export const HandBlockBody = z.object({ block: DocBlockLabelBody, note: z.string().max(4000).optional(), start: TaskStart }).strict()
/** GET /researches/:rid/verification/approved: 승인한 뒤 바뀐 블록(주장의 블록과 그 뜻이 기대는 블록)마다 승인한 때의 글 */
export const ApprovedQuery = z.object({ task: z.string().min(1), claim: z.string().min(1) }).strict()
export const ApprovedTexts = z.object({
  /** body는 노트의 git 이력에서 찾은 글. 커밋한 적이 없으면 없다 */
  blocks: z.array(z.object({ label: z.string(), body: z.string().optional() }).strict()),
}).strict()

export type ApprovedTexts = z.infer<typeof ApprovedTexts>
export type HandBlockBody = z.input<typeof HandBlockBody>
export type VerificationBlock = z.infer<typeof VerificationBlock>
export type VerificationList = z.infer<typeof VerificationList>
