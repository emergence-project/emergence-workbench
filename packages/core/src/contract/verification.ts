/** 기계 검증 확장의 API 계약 (명세 123). 서버 plugins/verification · 화면 plugins/verification */
import { z } from 'zod'
import { DocBlock } from './docs.js'
import { BLOCK_STATES } from '../plugins/verification/index.js'

export const VerificationBlock = DocBlock.extend({
  state: z.enum(BLOCK_STATES),
  /** 이 블록이 쓰는 다른 블록 (노트의 Uses 줄에 적힌 그대로) */
  refs: z.array(z.string()),
  /** 블록의 글이나 상태가 마지막으로 바뀐 때 (ms) */
  at: z.number(),
  /** 이 상태를 읽은 작업의 주장. 맡긴 적이 없으면 없다 */
  claim: z.object({ task: z.string(), id: z.string() }).strict().optional(),
}).strict()
/** GET /researches/:rid/verification: 프로젝트의 블록 모두. 목록은 저장하지 않고 노트와 작업에서 만든다 */
export const VerificationList = z.object({
  blocks: z.array(VerificationBlock),
  /** 태그와 이름이 같은 개념노트의 제목 · 다른 이름 (한국어 이름으로도 찾는다). 그런 개념노트가 없는 태그는 없다 */
  tagNames: z.record(z.string(), z.array(z.string())),
}).strict()

export type VerificationBlock = z.infer<typeof VerificationBlock>
export type VerificationList = z.infer<typeof VerificationList>
