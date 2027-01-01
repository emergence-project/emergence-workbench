/**
 * 앱 MCP 도구의 성격 표 (2026-11-28 사용자 결정 "허락 판정이 등록 표시를 읽게").
 * 도구는 등록할 때 annotations.readOnlyHint로 읽기만 하는지 고치는지 밝힌다 (mcp.ts와 mcp*.ts, 플러그인의 mcp.register).
 * 허락 판정(agentPolicy.ts)은 손으로 적은 이름 목록 대신 이 표를 읽는다: 도구를 만들 때 성격을 한 번만 적으면 된다.
 * 표에 없는 이름과 표시가 없는 도구는 연구를 고치는 도구로 본다 (모르면 막는 쪽으로 틀린다).
 */
import { createMcpServer } from './mcp.js'
import { NOT_RESEARCH_WRITES, registeredTools, type ToolKind } from './mcpResearchWrites.js'
import { SERVER_PLUGINS } from './plugins/index.js'

export { NOT_RESEARCH_WRITES, type ToolKind } from './mcpResearchWrites.js'

/** 대화 종류마다 나오는 도구가 달라, 모든 종류의 입구를 한 번씩 만들어 모은다 (도구를 부르지는 않는다) */
const VARIANTS = [{}, { outside: true }, { appChat: 'kinds' }, { appChat: 'kinds', screen: true }, { central: true }, { chat: 'kinds', naming: true, main: true, commits: true }, { chat: 'kinds', library: true }, { chat: 'kinds', asked: 'review' }, { chat: 'kinds', converts: true, proposals: true }, { chat: 'kinds', asked: 'proposals', proposals: true }] as const

let table: ReadonlyMap<string, ToolKind> | undefined

/** 등록된 모든 앱 MCP 도구(모든 플러그인 포함)의 이름 → 성격 */
export function mcpToolKinds(): ReadonlyMap<string, ToolKind> {
  if (table) return table
  const kinds = new Map<string, ToolKind>()
  for (const v of VARIANTS) {
    const server = createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', plugins: SERVER_PLUGINS, groupRoom: true, ...v })
    for (const { name, kind } of registeredTools(server)) {
      // 같은 이름이 입구마다 다른 성격이면 고치는 쪽으로
      if (kinds.get(name) !== 'write' && kinds.get(name) !== 'unmarked') kinds.set(name, kind)
    }
  }
  if (kinds.size === 0) throw new Error('MCP SDK: no registered tools found')
  table = kinds
  return kinds
}

/** 연구(노트 · 기록 · 맡긴 일 · 흐름 · 개념노트)를 고치는 앱 MCP 도구인가. 모르는 이름은 그렇다고 본다 */
export function isResearchWrite(name: string): boolean {
  const kind = mcpToolKinds().get(name)
  if (kind === 'read') return false
  return !NOT_RESEARCH_WRITES.has(name)
}
