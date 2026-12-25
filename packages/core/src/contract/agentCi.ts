/** 대화가 올린 PR의 CI (「이 대화」 기본정보의 CI 줄, 12/23 피드백) */
import { z } from 'zod'

/** since = 마지막으로 올린 시각, failed = 떨어진 검사 (link = 그 검사의 GitHub 기록) */
export const ChatChecks = z.object({
  state: z.enum(['pending', 'failed', 'passed']),
  since: z.string().optional(),
  failed: z.array(z.object({ name: z.string(), link: z.string().optional() }).strict()).optional(),
}).strict()
export type ChatChecks = z.infer<typeof ChatChecks>
