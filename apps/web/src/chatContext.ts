/**
 * 「이 대화」 › 모델 · 컨텍스트가 그리는 값 (12/2 사용자 결정, 시안 J 안 a): 차례 끝 기록에서 쓴 양 · 압축 창 · 자동 압축까지 · 항목별 몫을 뽑는다.
 * - 항목별 몫(breakdown)은 Claude 대화의 차례 끝에 서버가 Claude Code에 물어 남긴 것(서버 agentContextUsage.ts). 있으면 그 어림값 그대로.
 * - 없으면(이 기능 전 차례, 물음 실패, Codex · Gemini) 차례 끝의 쓴 양과 압축 창(압축 선 + 버퍼)만. Codex · Gemini는 그 에이전트가 알려 준 창.
 */
import type { ChatItem, ContextBreakdown, ContextKey } from './api'
import { compactWindowOf } from './agentTokens'
import { t } from './i18n'

type Result = Extract<ChatItem, { kind: 'result' }>

/** 목록 차례 (사용자 결정 12/2: 메시지 · 시스템 프롬프트 · 시스템 도구 · MCP 도구 · Skills · MCP 서버 지침 · 커스텀 에이전트 · 메모리 파일 · 자동 압축 버퍼 · 여유 공간) */
export const LIST_ORDER: readonly ContextKey[] = ['messages', 'system-prompt', 'system-tools', 'mcp-tools', 'skills', 'mcp-instructions', 'agents', 'memory', 'other', 'buffer', 'free']
/** 막대 차례: 압축해도 남는 몫 → 메시지 → 여유 → 끝에 버퍼 (버퍼에 닿으면 압축) */
export const BAR_ORDER: readonly ContextKey[] = ['system-prompt', 'system-tools', 'mcp-tools', 'skills', 'mcp-instructions', 'agents', 'memory', 'other', 'messages', 'free', 'buffer']

export interface CtxRow { key: ContextKey; tokens: number; name?: string }
export interface CtxView {
  /** 쓴 양 · 압축 창(Codex · Gemini는 그 창) · 비율(0–1, 넘칠 수 있음) */
  used: number; window: number; share: number
  /** 자동 압축이 시작되는 양 (Claude만) */
  compactAt?: number
  /** 창 안 항목 (0인 줄은 뺌) · 창 밖 「필요할 때 불러옴」 줄 · 항목별 몫 전체 (없으면 쓴 양만 안다) */
  rows?: CtxRow[]
  deferred?: CtxRow[]
  breakdown?: ContextBreakdown
}

/** 대화의 마지막 차례 끝 값. 항목별 몫이 쓴 양보다 오래됐으면(그 뒤 차례에 물음이 실패) 쓰지 않는다 */
export function contextView(items: readonly ChatItem[]): CtxView | undefined {
  let ctx: Result | undefined, bd: Result | undefined
  for (let i = items.length - 1; i >= 0 && !(ctx && bd); i--) {
    const it = items[i]!
    if (it.kind !== 'result') continue
    if (!ctx && it.context) ctx = it
    if (!bd && it.breakdown) bd = it
  }
  const b = bd?.breakdown
  if (b && (!ctx || items.indexOf(bd!) >= items.indexOf(ctx))) {
    const sum = (k: string) => b.parts.filter((p) => p.kind === k).reduce((s, p) => s + p.tokens, 0)
    const buffer = sum('buffer')
    const compactAt = b.threshold ?? (buffer ? b.window - buffer : bd!.context?.compactAt)
    const order = (rows: CtxRow[]) => rows.sort((x, y) => LIST_ORDER.indexOf(x.key) - LIST_ORDER.indexOf(y.key))
    const row = (p: ContextBreakdown['parts'][number]): CtxRow => ({ key: p.key, tokens: p.tokens, ...(p.name && { name: p.name }) })
    return {
      used: b.total, window: b.window, share: b.total / b.window,
      ...(compactAt !== undefined && { compactAt }),
      rows: order(b.parts.filter((p) => p.kind !== 'deferred' && p.tokens > 0).map(row)),
      deferred: order(b.parts.filter((p) => p.kind === 'deferred' && p.tokens > 0).map(row)),
      breakdown: b,
    }
  }
  if (!ctx?.context) return undefined
  const c = ctx.context
  const window = compactWindowOf(c)
  return { used: c.used, window, share: c.used / window, ...(c.compactAt && { compactAt: c.compactAt }) }
}

/** 막대 칸: 항목별 몫이 있으면 항목마다, 없으면 쓴 양 하나 (+ Claude면 끝에 버퍼). 너비는 창의 비율(%) */
export function barSegments(v: CtxView): { key: ContextKey | 'used'; pct: number }[] {
  const pct = (n: number) => Math.max(0, Math.min(100, (n / v.window) * 100))
  if (v.rows) return BAR_ORDER.flatMap((k) => { const n = v.rows!.filter((r) => r.key === k).reduce((s, r) => s + r.tokens, 0); return n > 0 ? [{ key: k, pct: pct(n) }] : [] })
  const buffer = v.compactAt ? v.window - v.compactAt : 0
  return [{ key: 'used', pct: pct(v.used) }, ...(buffer > 0 ? [{ key: 'buffer' as const, pct: pct(buffer) }] : [])]
}

/** 비율 한 줄: 37.6% (0.1% 아래도 0.1%로, 0은 없음) */
export const pctName = (tokens: number, window: number): string => `${Math.max(0.1, Math.round((tokens / window) * 1000) / 10).toFixed(1)}%`

/** 항목 이름 (Claude Code의 영어 이름을 화면 말로. 모르는 줄은 받은 이름) */
export function partName(r: CtxRow): string {
  switch (r.key) {
    case 'messages': return t('메시지', 'Messages')
    case 'system-prompt': return t('시스템 프롬프트', 'System prompt')
    case 'system-tools': return t('시스템 도구', 'System tools')
    case 'mcp-tools': return t('MCP 도구', 'MCP tools')
    case 'mcp-instructions': return t('MCP 서버 지침', 'MCP server instructions')
    case 'skills': return 'Skills'
    case 'agents': return t('커스텀 에이전트', 'Custom agents')
    case 'memory': return t('메모리 파일', 'Memory files')
    case 'buffer': return t('자동 압축 버퍼', 'Autocompact buffer')
    case 'free': return t('여유 공간', 'Free space')
    default: return r.name ?? t('그 밖', 'Other')
  }
}
