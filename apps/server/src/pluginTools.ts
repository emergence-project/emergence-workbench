/**
 * 플러그인이 등록하는 에이전트 도구의 목록 (설정 › 기능의 상세 화면, 2026-11-28 사용자 결정 "기능 화면에서 관련 정보를 본다").
 * 이름표에 도구를 따로 적지 않는다: 플러그인의 등록 함수를 빈 입구에 한 번 돌려 이름 · 설명 · 읽기 표시를 읽는다.
 * 도구를 부르지 않고 서버 · 설정을 읽지 않는다. 플러그인마다 한 번 만들고 쥔다.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { McpReply, ServerPlugin } from './plugins/index.js'

export interface PluginTool { name: string; summary: string; readOnly: boolean }

const cache = new WeakMap<ServerPlugin, PluginTool[]>()
const never = async (): Promise<McpReply> => ({ ok: false, error: { content: [{ type: 'text', text: 'not connected' }] } })
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'
/** 설명의 첫 문장만 (도구 설명은 에이전트에게 주는 긴 글이다) */
const firstSentence = (s: string) => { const one = s.replace(/\s+/g, ' ').trim(); const m = /^(.+?[.!?])(\s|$)/.exec(one); const cut = m?.[1] ?? one; return cut.length > 160 ? `${cut.slice(0, 159)}…` : cut }

export function pluginTools(p: ServerPlugin | undefined): PluginTool[] {
  if (!p?.mcp) return []
  const had = cache.get(p)
  if (had) return had
  const server = new McpServer({ name: 'plugin-tools', version: '0' })
  p.mcp.register(server, {
    project: z.string(), read: never, write: never,
    ro: { readOnlyHint: true, openWorldHint: false },
    writeOnce: { readOnlyHint: false, openWorldHint: false, destructiveHint: false, idempotentHint: false },
  })
  const registered: unknown = Reflect.get(server, '_registeredTools')
  const out: PluginTool[] = []
  if (isRecord(registered)) {
    for (const [name, tool] of Object.entries(registered)) {
      if (!isRecord(tool)) continue
      const { description, annotations } = tool
      // 표시가 없으면 고치는 도구로 본다 (허락 판정과 같은 쪽)
      out.push({ name, summary: typeof description === 'string' ? firstSentence(description) : '', readOnly: isRecord(annotations) && annotations.readOnlyHint === true })
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name))
  cache.set(p, out)
  return out
}
