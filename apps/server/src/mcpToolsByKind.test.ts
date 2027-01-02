import fs from 'node:fs'
import path from 'node:path'
// 대화 종류마다 필요한 도구만 받는다 (12/5 지침 하네스 ④): 목록은 판정 · 소개와 어긋나지 않는다
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentChats.js'
import { createMcpServer } from './mcp.js'
import { mcpToolKinds } from './mcpToolKinds.js'
import { SERVER_PLUGINS } from './plugins/index.js'

type Opts = NonNullable<Parameters<typeof createMcpServer>[0]>
const toolsOf = async (o: Opts) => {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', plugins: SERVER_PLUGINS, groupRoom: true, ...o }).connect(a)
  const c = new Client({ name: 'test', version: '0' })
  await c.connect(b)
  return { c, names: (await c.listTools()).tools.map((x) => x.name) }
}
// prClose = 실행기가 판정 앞에 읽어 주는 닫을 PR (pr_close는 이것이 있으면 카드로 묻는다). prComment도 같다
const appCtx: PolicyCtx = { prComment: () => ({ pr: { number: 3, title: 't', url: 'u', state: 'OPEN', head: 'a', fork: false }, body: 'b' }),prClose: () => ({ pr: { number: 3, title: 't', url: 'u', state: 'OPEN', head: 'a', fork: false }, why: 'w' }), rid: '_app', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'app' }, repo: '/w/x', readable: [], claimedBy: () => undefined }
const centralCtx: PolicyCtx = { ...appCtx, rid: '_central', write: 'read', scope: { kind: 'all' } }
/** 소개의 줄 머리 → 그 대화의 입구 */
const KINDS: Record<string, Opts> = {
  '앱 밖 개발': { outside: true },
  '앱 고치기 · 피드백': { appChat: 'c-1', chat: 'c-1' },
  중앙: { central: true },
  프로젝트: { chat: 'c-1' },
}

describe('대화 종류마다 받는 도구', () => {
  it.each([['앱 고치기 · 피드백', appCtx], ['중앙', centralCtx]] as const)('%s: 판정이 늘 막는 도구는 목록에 없다', async (kind, ctx) => {
    const { c, names } = await toolsOf(KINDS[kind]!)
    expect(names.filter((n) => judge(ctx, `mcp__workbench__${n}`, {}).kind === 'deny')).toEqual([])
    expect(names).toContain('note_read')
    expect(names).not.toContain('note_edit')
    // 목록에 없는 도구를 불러도 거절한다
    expect(await c.callTool({ name: 'journal_add', arguments: { project: 'p', text: 'x' } }).then((r) => !!r.isError, () => true)).toBe(true)
  })

  it('개발 현황은 앱을 고치는 대화만 받고, 묻지 않고 부른다 (명세 133)', async () => {
    for (const [kind, o] of Object.entries(KINDS)) expect((await toolsOf(o)).names.includes('dev_status'), kind).toBe(kind === '앱 고치기 · 피드백')
    expect(judge(appCtx, 'mcp__workbench__dev_status', {}).kind).toBe('allow')
  })

  it('앱 이력은 앱을 고치는 대화와 중앙만 받고, 묻지 않고 부른다', async () => {
    for (const [kind, o] of Object.entries(KINDS)) expect((await toolsOf(o)).names.includes('history_read'), kind).toBe(kind === '앱 고치기 · 피드백' || kind === '중앙')
    for (const ctx of [appCtx, centralCtx]) expect(judge(ctx, 'mcp__workbench__history_read', {}).kind).toBe('allow')
  })

  it('연구를 고치는 대화와 앱 밖 입구는 연구 쓰기 도구를 그대로 받고, 판정의 표에도 남는다', async () => {
    for (const o of [KINDS['프로젝트']!, KINDS['앱 밖 개발']!]) expect((await toolsOf(o)).names).toEqual(expect.arrayContaining(['note_edit', 'record_add', 'journal_add']))
    expect(mcpToolKinds().get('note_edit')).toBe('write')
  })

  it('소개 「대화 종류마다 받는 도구」에 적힌 도구는 그 종류의 목록에 있다', async () => {
    const file = path.join(path.dirname(new URL(import.meta.url).pathname), '../../../docs/about/agents/agent-guides.md')
    const part = /^- \*\*대화 종류마다 받는 도구.*\n(?: {2}- .*\n)+/m.exec(fs.readFileSync(file, 'utf8'))?.[0] ?? ''
    const [head = '', ...lines] = part.trim().split('\n')
    const written = (s: string) => [...s.matchAll(/`([a-z]+(?:_[a-z]+)*(?:_\*)?)`/g)].map((m) => m[1]!)
    expect(written(head).length).toBeGreaterThan(0)
    for (const [kind, o] of Object.entries(KINDS)) {
      const line = lines.find((l) => l.startsWith(`  - ${kind}:`))
      expect(line, kind).toBeTruthy()
      const { names } = await toolsOf(o)
      const missing = [...written(head), ...written(line ?? '')].filter((w) => (w.endsWith('*') ? !names.some((n) => n.startsWith(w.slice(0, -1))) : !names.includes(w)))
      expect(missing, kind).toEqual([])
    }
  })
})
