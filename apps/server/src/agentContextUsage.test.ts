// 차례 끝 항목별 몫 (12/2): get_context_usage 답 · /context의 context_usage를 대화에 남길 모양으로 옮기기
import { describe, expect, it } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { ContextBreakdown } from '@rw/core/contract/agentChats'
import { breakdownOf, contextUsageOf, dropOlderBreakdowns, keyOf } from './agentContextUsage.js'

const AT = '2026-12-02T17:48:00.000Z'
/** 제어 응답 모양 (sdk.d.ts SDKControlGetContextUsageResponse, camelCase) */
const control = {
  totalTokens: 86_000, maxTokens: 150_000, rawMaxTokens: 150_000, percentage: 57, autoCompactThreshold: 117_000, isAutoCompactEnabled: true, model: 'claude-opus-5-5', gridRows: [],
  categories: [
    { name: 'System prompt', tokens: 9_200, color: 'promptBorder', kind: 'used' },
    { name: 'System tools', tokens: 9_600, color: 'inactive', kind: 'used' },
    { name: 'MCP tools', tokens: 6_200, color: 'cyan', kind: 'used' },
    { name: 'MCP tools (deferred)', tokens: 41_000, color: 'cyan', kind: 'deferred', isDeferred: true },
    { name: 'Memory files', tokens: 0, color: 'claude', kind: 'used' },
    { name: 'Messages', tokens: 56_000, color: 'purple', kind: 'used' },
    { name: 'Slash commands', tokens: 120, color: 'x', kind: 'used' },
    { name: 'Autocompact buffer', tokens: 33_000, color: 'inactive', kind: 'buffer' },
    { name: 'Free space', tokens: 31_000, color: 'inactive', kind: 'free' },
    { name: 'Broken', tokens: 'many', kind: 'used' },
    { name: 'Strange', tokens: 5, kind: 'weird' },
  ],
  mcpTools: [
    { name: 'mcp__workbench__about', serverName: 'workbench', tokens: 100, isLoaded: true },
    { name: 'mcp__workbench__rules', serverName: 'workbench', tokens: 200, isLoaded: true },
    { name: 'mcp__calendar__list', serverName: 'calendar', tokens: 800, isLoaded: false },
  ],
  memoryFiles: [{ path: '/somewhere/deep/CLAUDE.md', type: 'Project', tokens: 300 }],
  agents: [{ agentType: 'Explore', source: 'flagSettings', tokens: 300 }],
  skills: { totalSkills: 2, includedSkills: 2, tokens: 2400, skillFrontmatter: [{ name: 'pdf', source: 'plugin', tokens: 1600 }, { name: 'docx', source: 'plugin', tokens: 800 }] },
  apiUsage: null,
}

describe('breakdownOf', () => {
  it('제어 응답을 열쇠 · 종류 · 서버별 MCP · 이름만 남긴 메모리 파일로', () => {
    const b = breakdownOf(control, AT)!
    expect(ContextBreakdown.parse(b)).toEqual(b)
    expect(b).toMatchObject({ at: AT, total: 86_000, window: 150_000, threshold: 117_000 })
    expect(b.parts).toContainEqual({ key: 'messages', kind: 'used', tokens: 56_000 })
    expect(b.parts).toContainEqual({ key: 'mcp-tools', kind: 'deferred', tokens: 41_000 })
    expect(b.parts).toContainEqual({ key: 'buffer', kind: 'buffer', tokens: 33_000 })
    expect(b.parts).toContainEqual({ key: 'other', kind: 'used', tokens: 120, name: 'Slash commands' })
    // 숫자가 아닌 줄 · 모르는 종류는 버린다
    expect(b.parts.some((p) => p.name === 'Broken' || p.name === 'Strange')).toBe(false)
    expect(b.mcp).toEqual([{ name: 'calendar', tokens: 800, count: 1 }, { name: 'workbench', tokens: 300, count: 2 }])
    expect(b.skills).toEqual([{ name: 'pdf', tokens: 1600 }, { name: 'docx', tokens: 800 }])
    expect(b.agents).toEqual([{ name: 'Explore', tokens: 300 }])
    expect(b.memory).toEqual([{ name: 'CLAUDE.md', tokens: 300 }])
  })
  it('/context의 context_usage(snake_case)도 같은 모양으로', () => {
    const b = breakdownOf({
      model: 'opus', total_tokens: 40_000, raw_max_tokens: 150_000, percentage: 27,
      categories: [{ name: 'Messages', tokens: 20_000, kind: 'used' }, { name: 'Compact buffer', tokens: 33_000, kind: 'buffer' }],
      mcp_tools: [{ name: 'a', server_name: 'workbench', tokens: 50 }], memory_files: [], agents: [{ agent_type: 'Explore', source: 'x', tokens: 10 }], skills: [{ name: 'pdf', source: 'plugin', tokens: 7 }],
    }, AT)!
    expect(b).toEqual({ at: AT, total: 40_000, window: 150_000, parts: [{ key: 'messages', kind: 'used', tokens: 20_000 }, { key: 'buffer', kind: 'buffer', tokens: 33_000 }], mcp: [{ name: 'workbench', tokens: 50, count: 1 }], skills: [{ name: 'pdf', tokens: 7 }], agents: [{ name: 'Explore', tokens: 10 }] })
  })
  it('쓸 수 없는 답은 undefined', () => {
    expect(breakdownOf(undefined, AT)).toBeUndefined()
    expect(breakdownOf('nonsense', AT)).toBeUndefined()
    expect(breakdownOf({ totalTokens: 1, rawMaxTokens: 0, categories: [] }, AT)).toBeUndefined()
    expect(breakdownOf({ totalTokens: 1, rawMaxTokens: 10, categories: [] }, AT)).toBeUndefined()
  })
  it('이름은 괄호를 떼고 옮기고, free · buffer는 kind가 앞선다', () => {
    expect(keyOf('System tools (deferred)', 'deferred')).toBe('system-tools')
    expect(keyOf('MCP server instructions', 'used')).toBe('mcp-instructions')
    expect(keyOf('Custom agents', 'used')).toBe('agents')
    expect(keyOf('Anything', 'free')).toBe('free')
    expect(keyOf('Anything', 'used')).toBe('other')
  })
})

describe('contextUsageOf', () => {
  it('물음이 없거나 던지거나 늦으면 undefined (던지지 않는다)', async () => {
    await expect(contextUsageOf({}, AT)).resolves.toBeUndefined()
    await expect(contextUsageOf({ getContextUsage: async () => { throw new Error('nope') } }, AT)).resolves.toBeUndefined()
    await expect(contextUsageOf({ getContextUsage: () => { throw new Error('sync') } }, AT)).resolves.toBeUndefined()
    await expect(contextUsageOf({ getContextUsage: () => new Promise(() => {}) }, AT, 20)).resolves.toBeUndefined()
  })
  it('summary로 묻고 옮긴 값을 돌려준다', async () => {
    let asked: unknown
    await expect(contextUsageOf({ getContextUsage: async (o) => { asked = o; return control } }, AT)).resolves.toMatchObject({ total: 86_000 })
    expect(asked).toEqual({ detail: 'summary' })
  })
})

describe('dropOlderBreakdowns', () => {
  it('대화의 마지막 항목별 몫만 남긴다', () => {
    const b = breakdownOf(control, AT)!
    const items: ChatItem[] = [
      { kind: 'result', at: AT, ok: true, breakdown: b },
      { kind: 'text', at: AT, text: 'x' },
      { kind: 'result', at: AT, ok: true, breakdown: b },
    ]
    dropOlderBreakdowns(items)
    expect(items[0]).not.toHaveProperty('breakdown')
    expect(items[2]).toHaveProperty('breakdown')
  })
})
