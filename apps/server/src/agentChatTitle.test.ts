import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { cleanTitle, nameByAgent, needsTitle, TITLE_BRIEF, TITLE_MAX, TITLE_TOOL, type TitleBy } from './agentChatTitle.js'
import { createMcpServer } from './mcp.js'
import { isResearchWrite } from './mcpToolKinds.js'
import { callsOf } from './agentAcp.js'

describe('대화 제목 짓기 (12/2)', () => {
  it('다듬기: 빈칸 하나로, 감싼 따옴표 · 끝 물음표 · 마침표를 빼고 상한까지', () => {
    expect(cleanTitle('  「맥 간   피드백 수 불일치?」 ')).toBe('맥 간 피드백 수 불일치')
    expect(cleanTitle('"표 그리기 오류."')).toBe('표 그리기 오류')
    expect(cleanTitle('?!')).toBe('')
    expect([...cleanTitle('가'.repeat(50))]).toHaveLength(TITLE_MAX)
  })

  it('첫 줄 제목일 때 한 번만 짓고, 사용자가 바꾼 제목 · 앱이 준 제목은 덮지 않는다', () => {
    const c: { title: string; titleBy?: TitleBy } = { title: '맥미니와 맥북의 피드백 숫자가 달라.', titleBy: 'line' }
    expect(needsTitle(c)).toBe(true)
    expect(nameByAgent(c, '맥 간 피드백 수 불일치')).toBe(true)
    expect(c).toEqual({ title: '맥 간 피드백 수 불일치', titleBy: 'agent' })
    expect(nameByAgent(c, '다른 제목')).toBe(false)
    const mine: { title: string; titleBy?: TitleBy } = { title: '내 제목', titleBy: 'user' }
    expect(nameByAgent(mine, '에이전트 제목')).toBe(false)
    const given: { title: string; titleBy?: TitleBy } = { title: '피드백 처리' }
    expect(nameByAgent(given, '에이전트 제목')).toBe(false)
    expect(nameByAgent({ title: 'x', titleBy: 'line' }, ' ? ')).toBe(false)
  })

  it('피드백 대화는 앞머리 「피드백 · 」을 남기고 짓는다 (12/23)', () => {
    const fb = (title: string, titleBy: TitleBy = 'line') => ({ title, titleBy, feedback: 'k' })
    const c = fb('피드백 · 이거 제목이 이렇게 장황하게 적히는 이유가 뭐야? (대화에서')
    expect(nameByAgent(c, '작업물 크게 보기')).toBe(true)
    expect(c).toMatchObject({ title: '피드백 · 작업물 크게 보기', titleBy: 'agent' })
    expect(nameByAgent(c, '다른 제목')).toBe(false)
    // 에이전트가 앞머리를 함께 보내도 두 번 붙지 않는다
    const en = fb('Feedback · Why is this title so long')
    nameByAgent(en, '「Feedback · Short titles」')
    expect(en.title).toBe('Feedback · Short titles')
    const mine = fb('내 제목', 'user')
    expect(nameByAgent(mine, '작업물 크게 보기')).toBe(false)
    expect(mine.title).toBe('내 제목')
  })

  it('안내는 도구 이름과 규칙(말끝 · 프로젝트 이름 · 날짜 없음)을 담는다', () => {
    expect(TITLE_BRIEF).toContain(TITLE_TOOL)
    expect(TITLE_BRIEF).toMatch(/no question mark/)
    expect(TITLE_BRIEF).toMatch(/no project name, no date/)
    expect(TITLE_BRIEF).toMatch(/app feedback item.*keeps the prefix/)
  })

  const tools = async (o: { chat?: string; naming?: boolean; central?: boolean }) => {
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', account: '', ...o }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    return { c, names: (await c.listTools()).tools.map((t) => t.name) }
  }

  it('도구는 아직 첫 줄 제목인 대화에만 나오고, 묻지 않고 허락되는 쪽이다 (연구 쓰기가 아님)', async () => {
    expect((await tools({ chat: 'c-1', naming: true })).names).toContain(TITLE_TOOL)
    expect((await tools({ chat: 'c-1' })).names).not.toContain(TITLE_TOOL)
    expect((await tools({ central: true, naming: true })).names).not.toContain(TITLE_TOOL)
    expect(isResearchWrite(TITLE_TOOL)).toBe(false)
    // Codex · Gemini가 허락을 물어도 앱 도구로 알아본다
    expect(callsOf({ kind: 'other', title: 'workbench.chat_title', rawInput: { arguments: { title: 'x' } } })[0]).toMatchObject({ tool: `mcp__workbench__${TITLE_TOOL}`, mcp: true })
  })

  it('도구의 답: 지었으면 그 제목, 그대로면 다시 부르지 말라고', async () => {
    const reply = (title: string) => (async () => new Response(JSON.stringify({ chat: { title } }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch
    const call = async (kept: string, asked: string) => {
      const [a, b] = InMemoryTransport.createLinkedPair()
      await createMcpServer({ baseUrl: 'http://127.0.0.1:1', account: '', fetch: reply(kept), chat: 'c-1', naming: true }).connect(a)
      const c = new Client({ name: 'test', version: '0' })
      await c.connect(b)
      return ((await c.callTool({ name: TITLE_TOOL, arguments: { title: asked } })).content as { text: string }[])[0]!.text
    }
    expect(await call('맥 간 피드백 수 불일치', '「맥 간 피드백 수 불일치?」')).toContain('Named this conversation')
    expect(await call('내 제목', '맥 간 피드백 수 불일치')).toContain(`Do not call ${TITLE_TOOL} again`)
  })
})
