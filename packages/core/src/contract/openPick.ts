/**
 * chat_open으로 여는 대화에 사용자가 지시한 에이전트 · 모델 · 노력 (12/28). 비우면 설정의 기본.
 * 모델은 화면의 이름으로도 적을 수 있어 여기서는 글로만 받고, 서버(openPick.ts)가 그 컴퓨터의 목록과 견줘 확인한다
 */
import { z } from 'zod'

export const OPEN_PICK = {
  agent: z.string().trim().min(1).max(60).optional(),
  model: z.string().trim().min(1).max(80).optional(),
  effort: z.string().trim().min(1).max(20).optional(),
}
export type OpenPick = { [K in keyof typeof OPEN_PICK]?: string | undefined }
