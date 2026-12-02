/**
 * 차례 끝 컨텍스트 항목별 몫 (12/2 사용자 결정, 시안 J 안 a): Claude Code의 get_context_usage 답과 /context의 context_usage를 대화에 남길 모양으로.
 * - 차례가 끝나면 실행기(agentRunner.ts)가 contextUsageOf(q)를 한 번 부른다. detail: 'summary'는 마지막 응답의 usage와 어림으로 답해 토큰 세기 API를 부르지 않는다.
 * - SDK에 그 물음이 없거나, 던지거나, 늦으면 undefined: 화면은 지금까지처럼 쓴 양 / 창만 보이고, 차례는 그대로 끝난다.
 * - 두 모양을 받는다: 제어 응답(camelCase: totalTokens · rawMaxTokens · mcpTools …)과 /context 결과(snake_case: total_tokens · raw_max_tokens · mcp_tools …).
 * - 항목은 이름이 아니라 kind로 가른다(used · free · buffer · deferred). 화면 이름과 색을 고르려고만 영어 이름을 열쇠로 옮기고, 모르는 이름은 other.
 */
import { CONTEXT_KINDS, type ChatItem, type ContextBreakdown, type ContextEntry, type ContextKey, type ContextPart } from '@rw/core/contract/agentChats'

type Json = Record<string, unknown>
const isRec = (x: unknown): x is Json => !!x && typeof x === 'object' && !Array.isArray(x)
const rec = (x: unknown): Json => (isRec(x) ? x : {})
const list = (x: unknown): Json[] => (Array.isArray(x) ? x.map(rec) : [])
const num = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
const str = (x: unknown): string => (typeof x === 'string' ? x : '')
/** 둘 중 있는 칸 (camelCase · snake_case) */
const pick = (o: Json, a: string, b: string): unknown => (a in o ? o[a] : o[b])

/** 펼침 목록은 앞의 이만큼만 (대화 파일이 부풀지 않게) */
const LIST_MAX = 50
/** 묻고 기다리는 시간: 넘으면 항목별 몫 없이 차례를 끝낸다 */
export const CONTEXT_USAGE_TIMEOUT = 5_000

/** Claude Code의 영어 줄 이름 → 열쇠 ("MCP tools (deferred)"처럼 뒤에 붙은 괄호는 뗀다. Claude Code 2.1.291 · 2.1.322 문자열) */
export function keyOf(name: string, kind: string): ContextKey {
  if (kind === 'free') return 'free'
  if (kind === 'buffer') return 'buffer'
  const n = name.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase()
  const map: Record<string, ContextKey> = {
    messages: 'messages', 'system prompt': 'system-prompt', 'system tools': 'system-tools', 'mcp tools': 'mcp-tools',
    'mcp server instructions': 'mcp-instructions', skills: 'skills', 'custom agents': 'agents', 'memory files': 'memory',
    'autocompact buffer': 'buffer', 'compact buffer': 'buffer', 'free space': 'free',
  }
  return map[n] ?? 'other'
}

const KINDS = new Set<string>(CONTEXT_KINDS)
const isKind = (k: string): k is ContextPart['kind'] => KINDS.has(k)
const top = (xs: ContextEntry[]): ContextEntry[] => xs.sort((a, b) => b.tokens - a.tokens).slice(0, LIST_MAX)
/** 파일 경로는 남기지 않고 이름만 (대화 파일 · 화면에 이 컴퓨터의 경로를 두지 않는다) */
const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).at(-1) ?? p

/** 제어 응답이나 /context의 context_usage → 대화에 남길 모양. 쓸 수 없는 값이면 undefined */
export function breakdownOf(raw: unknown, at: string): ContextBreakdown | undefined {
  const o = rec(raw)
  const total = num(pick(o, 'totalTokens', 'total_tokens'))
  const window = num(pick(o, 'rawMaxTokens', 'raw_max_tokens')) ?? num(o.maxTokens)
  if (total === undefined || !window) return undefined
  const parts: ContextPart[] = []
  for (const c of list(o.categories)) {
    const tokens = num(c.tokens)
    const kind = str(c.kind) || (c.isDeferred ? 'deferred' : '')
    if (tokens === undefined || !isKind(kind)) continue
    const key = keyOf(str(c.name), kind)
    parts.push({ key, kind, tokens, ...(key === 'other' && str(c.name) && { name: str(c.name).slice(0, 60) }) })
  }
  if (!parts.length) return undefined
  // MCP 도구는 서버별로 묶는다
  const servers = new Map<string, ContextEntry>()
  for (const t of list(pick(o, 'mcpTools', 'mcp_tools'))) {
    const name = str(pick(t, 'serverName', 'server_name')) || '?'
    const s = servers.get(name) ?? { name, tokens: 0, count: 0 }
    s.tokens += num(t.tokens) ?? 0
    s.count = (s.count ?? 0) + 1
    servers.set(name, s)
  }
  const skillsRaw = o.skills
  // 제어 응답은 { skillFrontmatter: [...] }, /context는 배열
  const skillRows = Array.isArray(skillsRaw) ? list(skillsRaw) : list(rec(skillsRaw).skillFrontmatter)
  const entries = (rows: Json[], name: (r: Json) => string): ContextEntry[] => top(rows.map((r) => ({ name: name(r).slice(0, 80), tokens: num(r.tokens) ?? 0 })).filter((e) => e.name))
  const skills = entries(skillRows, (r) => str(r.name))
  const agents = entries(list(o.agents), (r) => str(pick(r, 'agentType', 'agent_type')))
  const memory = entries(list(pick(o, 'memoryFiles', 'memory_files')), (r) => baseName(str(r.path)))
  const mcp = top([...servers.values()])
  const threshold = num(o.autoCompactThreshold)
  return {
    at, total, window, ...(threshold !== undefined && { threshold }), parts,
    ...(mcp.length && { mcp }), ...(skills.length && { skills }), ...(agents.length && { agents }), ...(memory.length && { memory }),
  }
}

/** 실행기가 쓰는 Query의 한 조각 (테스트는 가짜) */
export type ContextUsageSource = { getContextUsage?: (o: { detail: 'summary' }) => Promise<unknown> }

/** 차례 끝에 한 번 묻는다. 없거나 던지거나 늦으면 undefined (던지지 않는다) */
export async function contextUsageOf(q: ContextUsageSource, at: string, timeout = CONTEXT_USAGE_TIMEOUT): Promise<ContextBreakdown | undefined> {
  let timer: NodeJS.Timeout | undefined
  try {
    if (typeof q.getContextUsage !== 'function') return undefined
    const answer = await Promise.race([
      q.getContextUsage({ detail: 'summary' }),
      new Promise<undefined>((ok) => { timer = setTimeout(() => ok(undefined), timeout) }),
    ])
    return breakdownOf(answer, at)
  } catch { return undefined } finally { clearTimeout(timer) }
}

/** 항목별 몫은 대화의 마지막 것만 남긴다 (화면은 마지막 것만 읽고, 차례마다 남기면 대화 파일이 부푼다) */
export function dropOlderBreakdowns(items: ChatItem[]): void {
  let last = true
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind !== 'result' || !it.breakdown) continue
    if (last) { last = false; continue }
    delete it.breakdown
  }
}
