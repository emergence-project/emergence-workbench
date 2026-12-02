/**
 * 차례 끝 컨텍스트 항목별 몫 (12/2 사용자 결정 「이 대화」 › 모델 · 컨텍스트를 Claude Code의 컨텍스트 절처럼, 시안 J 안 a).
 * Claude 대화만: 차례가 끝나면 서버가 Claude Code에 get_context_usage(summary)를 한 번 물어 차례 끝 항목(result)에 붙인다.
 * 사용자가 /context를 보내면 오는 구조 값(context_usage)도 같은 모양으로 옮긴다 (서버 agentContextUsage.ts).
 * Codex · Gemini는 ACP가 쓴 양 · 창만 알려 이 값이 없다.
 */
import { z } from 'zod'

/** 항목 종류. Claude Code가 영어 이름으로 주는 줄을 이 열쇠로 옮긴다. 모르는 이름은 other(이름을 그대로 둔다) */
export const CONTEXT_KEYS = ['messages', 'system-prompt', 'system-tools', 'mcp-tools', 'mcp-instructions', 'skills', 'agents', 'memory', 'buffer', 'free', 'other'] as const
export type ContextKey = (typeof CONTEXT_KEYS)[number]
/** used = 창 안에서 쓰는 몫, free = 남은 몫, buffer = 압축에 남겨 두는 몫, deferred = 필요할 때 불러오는 도구(창 밖, 합에 들지 않음) */
export const CONTEXT_KINDS = ['used', 'free', 'buffer', 'deferred'] as const

export const ContextPart = z.object({ key: z.enum(CONTEXT_KEYS), kind: z.enum(CONTEXT_KINDS), tokens: z.number(), name: z.string().optional() }).strict()
export type ContextPart = z.infer<typeof ContextPart>
/** 펼침 목록의 한 줄: MCP 서버(도구 수 · 토큰) · Skill · 커스텀 에이전트 · 메모리 파일(파일 이름만) */
export const ContextEntry = z.object({ name: z.string(), tokens: z.number(), count: z.number().optional() }).strict()
export type ContextEntry = z.infer<typeof ContextEntry>

/**
 * at = 물은 때, total = Claude Code가 어림한 쓴 양, window = 그 양을 재는 창(자동 압축 창), threshold = 자동 압축이 시작되는 양(있으면).
 * mcp는 서버별로 묶는다(count = 도구 수). 목록은 길어도 앞의 50줄만
 */
export const ContextBreakdown = z.object({
  at: z.string(),
  total: z.number(),
  window: z.number(),
  threshold: z.number().optional(),
  parts: z.array(ContextPart),
  mcp: z.array(ContextEntry).optional(),
  skills: z.array(ContextEntry).optional(),
  agents: z.array(ContextEntry).optional(),
  memory: z.array(ContextEntry).optional(),
}).strict()
export type ContextBreakdown = z.infer<typeof ContextBreakdown>
