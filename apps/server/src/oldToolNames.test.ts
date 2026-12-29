// 옛 도구 이름 (12/27 「대상_동작」으로 맞춤, packages/core/src/tool-names.ts): 목록에는 새 이름만 나오고, 옛 이름은 같은 도구로 돌며 허락 판정도 새 이름과 같다
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { currentTool, OLD_TOOL_NAMES, toolCode, toolLabel } from '@rw/core'
import { describeStep, judge, type PolicyCtx } from './agentPolicy.js'
import { criticalCard } from './critical.js'
import { createMcpServer } from './mcp.js'
import { mcpToolKinds } from './mcpToolKinds.js'

const W = 'mcp__workbench__'
const pairs = Object.entries(OLD_TOOL_NAMES)

const base: PolicyCtx = { rid: 'p', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined }
const contexts: Record<string, PolicyCtx> = {
  edit: base,
  ask: { ...base, mode: 'ask' },
  auto: { ...base, mode: 'auto' },
  plan: { ...base, mode: 'plan' },
  read: { ...base, write: 'read' },
  note: { ...base, scope: { kind: 'note', target: 'notes/a.md' } },
  claimed: { ...base, claimedBy: () => '다른 대화' },
  all: { ...base, scope: { kind: 'all' } },
  library: { ...base, rid: '_library' },
  central: { ...base, rid: '_central', write: 'read', scope: { kind: 'all' } },
  app: { ...base, rid: '_app', scope: { kind: 'app' } },
}
const inputs: Record<string, unknown>[] = [{}, { file: 'notes/a.md' }, { file: 'notes/b.md' }, { project: 'other', file: 'notes/a.md' }, { project: 'p', id: 'x', name: 'n' }]

describe('옛 도구 이름', () => {
  it('새 이름은 모두 등록된 도구이고, 옛 이름은 하나도 등록돼 있지 않다', () => {
    const kinds = mcpToolKinds()
    expect(pairs.filter(([was, now]) => kinds.has(was) || !kinds.has(now))).toEqual([])
    expect(new Set(pairs.map(([, now]) => now)).size).toBe(pairs.length)
  })

  it('허락 판정이 새 이름과 같다 (모든 이름 × 대화 종류 × 입력)', () => {
    for (const [was, now] of pairs) for (const [kind, ctx] of Object.entries(contexts)) for (const input of inputs) {
      const at = `${was} · ${kind} · ${JSON.stringify(input)}`
      expect(judge(ctx, W + was, input), at).toEqual(judge(ctx, W + now, input))
      expect(describeStep(ctx, W + was, input), at).toEqual(describeStep(ctx, W + now, input))
    }
  })

  it('옛 이름의 노트 · 개념노트 고치기도 범위 밖, 다른 대화가 잡은 파일, 읽기만 하는 대화에서 막힌다', () => {
    expect(judge(contexts.note!, `${W}edit_note`, { file: 'notes/b.md' }).kind).toBe('deny')
    expect(judge(contexts.claimed!, `${W}edit_note`, { file: 'notes/a.md' }).kind).toBe('deny')
    expect(judge(contexts.read!, `${W}edit_note`, { file: 'notes/a.md' }).kind).toBe('deny')
    for (const n of ['edit_concept', 'new_concept']) expect(judge(base, W + n, {}).kind, n).toBe('deny')
  })

  it('다른 MCP 서버의 같은 이름은 바꾸지 않는다', () => {
    expect(currentTool('mcp__other__read_note')).toBe('mcp__other__read_note')
    expect(currentTool('read_note')).toBe('read_note')
    expect(judge(base, 'mcp__other__read_note', {}).kind).toBe('ask')
  })

  it('옛 이름으로 저장된 대화와 카드도 같은 화면 이름과 같은 크리티컬 까닭을 쓴다', () => {
    for (const [was, now] of pairs) {
      expect(toolLabel(was), was).toEqual(toolLabel(now))
      expect(toolCode(W + was)).toBe(now)
    }
    for (const n of ['edit_note', 'new_note', 'edit_concept', 'new_concept', 'list_edit_reviews']) {
      const card = (tool: string) => criticalCard({ tool, summary: `${tool} · a` }, 'p')
      expect(card(n), n).toEqual(card(OLD_TOOL_NAMES[n]!))
    }
  })

  it('MCP 서버: 목록에는 새 이름만 나오고, 옛 이름으로 부르면 새 이름의 도구가 돈다. 꺼진 도구는 옛 이름으로도 꺼져 있다', async () => {
    const asked: string[] = []
    const answer = (async (u: string | URL | Request) => { asked.push(String(u)); return new Response('{"error":"no"}', { status: 404 }) }) as typeof fetch
    const open = async (o: Parameters<typeof createMcpServer>[0]) => {
      const [x, y] = InMemoryTransport.createLinkedPair()
      await createMcpServer({ baseUrl: 'http://127.0.0.1:1', account: '', fetch: answer, ...o }).connect(x)
      const c = new Client({ name: 'test', version: '0' })
      await c.connect(y)
      return c
    }
    const c = await open({})
    const names = (await c.listTools()).tools.map((x) => x.name)
    expect(names).toContain('note_read')
    expect(names.filter((n) => Object.hasOwn(OLD_TOOL_NAMES, n))).toEqual([])
    const args = { project: 'p', file: 'notes/a.md' }
    const now = await c.callTool({ name: 'note_read', arguments: args }), urls = asked.splice(0)
    expect(urls.length).toBeGreaterThan(0)
    expect(await c.callTool({ name: 'read_note', arguments: args })).toEqual(now)
    expect(asked).toEqual(urls)
    // 노트 도구를 끈 대화
    asked.length = 0
    const off = await open({ chat: 'x', notesOff: true })
    const said = await off.callTool({ name: 'edit_note', arguments: { ...args, edits: [], baseHash: 'x' } }).then((r) => JSON.stringify(r), (e: unknown) => String(e))
    expect(said).toMatch(/disabled/)
    expect(asked).toEqual([])
  })
})
