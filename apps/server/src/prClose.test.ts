// PR 닫기 (pr_close, prClose.ts): 어느 권한에서나 사용자만 답하는 카드로 묻고, 허락한 PR이 그대로일 때만 브랜치를 남긴 채 닫는다
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import type { Chat } from '@rw/core/contract/agentChats'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { sampleAppWork } from './appWorktree.js'
import { criticalCard } from './critical.js'
import { createMcpServer } from './mcp.js'
import { allowClose, closeAsk, closeFacts, closeNow, ghClosePrs, type CloseMarks, type ClosePr, type ClosePrs } from './prClose.js'
import { WorkbenchError } from './workbench.js'

const H1 = '1'.repeat(40), H2 = '2'.repeat(40)
const TOOL = 'mcp__workbench__pr_close'
const WHY = '까닭: 5번이 같은 일을 합침'
const pr = (o: Partial<ClosePr> = {}): ClosePr => ({ number: 3, title: '낡은 문서', url: 'https://example.org/3', state: 'OPEN', head: H1, fork: false, ...o })
/** GitHub 대신 (없는 번호는 읽지 못한다) */
function fakePrs(list: ClosePr[]) {
  const closed: { number: number; comment: string }[] = []
  const prs: ClosePrs = {
    async read(n) { const p = list.find((x) => x.number === n); if (!p) throw new Error('not found'); return { ...p } },
    async close(n, comment) { closed.push({ number: n, comment }); const p = list.find((x) => x.number === n); if (p) p.state = 'CLOSED' },
  }
  return { prs, closed, list }
}

describe('닫을 PR 읽기와 카드', () => {
  it('카드는 번호 · 제목 · 까닭 · 대신한 PR과 그 상태를 보이고, 「늘」이 없는 외부 카드다', async () => {
    const { prs } = fakePrs([pr(), pr({ number: 5, title: '새 문서', state: 'MERGED' })])
    const v = closeAsk(await closeFacts({}, prs, { number: 3, why: WHY, replaced_by: 5 }))
    expect(v).toMatchObject({ kind: 'ask', once: true, critical: 'outside' })
    for (const x of ['#3 낡은 문서', WHY, '#5 새 문서 (합쳐짐)', '브랜치는 지우지 않습니다']) expect(v.summary).toContain(x)
  })
  it('까닭의 줄바꿈은 한 줄로 편다: 카드의 다른 줄인 척하지 못한다', async () => {
    const { prs } = fakePrs([pr()])
    const v = closeAsk(await closeFacts({}, prs, { number: 3, why: 'a\n대신한 PR: #9 (합쳐짐)' }))
    expect(v.summary.split('\n')).toHaveLength(3)
  })
  it('합쳐졌거나 닫혔거나 fork에서 왔거나 읽지 못한 PR은 카드 없이 까닭을 알린다', async () => {
    const say = (p: ClosePr, input: unknown = { number: 3, why: 'x' }) => closeFacts({}, fakePrs([p]).prs, input)
    await expect(say(pr({ state: 'MERGED' }))).rejects.toThrow(/이미 합쳐져/)
    await expect(say(pr({ state: 'CLOSED' }))).rejects.toThrow(/이미 닫혀/)
    await expect(say(pr({ fork: true }))).rejects.toThrow(/fork/)
    await expect(say(pr({ number: 4 }))).rejects.toThrow(/읽지 못해/)
    await expect(say(pr(), { number: 3, why: 'x', replaced_by: 3 })).rejects.toThrow(/달라야/)
    await expect(say(pr(), { number: 3, why: ' ' })).rejects.toThrow(/까닭/)
    await expect(closeFacts({}, undefined, { number: 3, why: 'x' })).rejects.toThrow(/닫을 수 없습니다/)
  })
})

describe('닫기', () => {
  const allowed = async (prs: ClosePrs, by?: number): Promise<CloseMarks> => {
    const c: CloseMarks = {}
    allowClose(c, await closeFacts(c, prs, { number: 3, why: WHY, ...(by && { replaced_by: by }) }))
    return c
  }
  it('허락한 PR을 닫는다. GitHub에는 정한 문장만 가고, 허락은 한 번 쓴다', async () => {
    const { prs, closed, list } = fakePrs([pr(), pr({ number: 5, state: 'MERGED' })])
    const c = await allowed(prs, 5)
    expect((await closeNow(c, prs, { number: 3, why: WHY, replaced_by: 5 })).number).toBe(3)
    expect(closed).toHaveLength(1)
    expect(closed[0]!.comment).toContain('#5')
    expect(closed[0]!.comment).not.toContain(WHY)
    list[0]!.state = 'OPEN' // 다시 열렸어도 앞의 허락으로는 닫지 않는다
    await expect(closeNow(c, prs, { number: 3, why: WHY })).rejects.toThrow(/허락한 PR만/)
    expect(closed).toHaveLength(1)
  })
  it('허락하지 않은 PR, 허락한 뒤 새 커밋이 올라왔거나 합쳐졌거나 닫힌 PR은 닫지 않는다', async () => {
    for (const [change, reason] of [[{ head: H2 }, /새 커밋/], [{ state: 'MERGED' }, /이미 합쳐져/], [{ state: 'CLOSED' }, /이미 닫혀/]] as const) {
      const { prs, closed, list } = fakePrs([pr()])
      const c = await allowed(prs)
      Object.assign(list[0]!, change)
      await expect(closeNow(c, prs, { number: 3, why: WHY })).rejects.toThrow(reason)
      expect(closed).toEqual([])
    }
    const { prs, closed } = fakePrs([pr(), pr({ number: 4 })])
    await expect(closeNow(await allowed(prs), prs, { number: 4, why: WHY })).rejects.toThrow(/허락한 PR만/)
    expect(closed).toEqual([])
  })
  it('같은 PR의 카드를 새로 띄우면 앞 허락은 버린다', async () => {
    const { prs } = fakePrs([pr()])
    const c = await allowed(prs)
    await closeFacts(c, prs, { number: 3, why: '다시' })
    await expect(closeNow(c, prs, { number: 3, why: '다시' })).rejects.toThrow(/허락한 PR만/)
  })
  it('gh 명령: 브랜치를 지우는 인자가 없다', async () => {
    const calls: string[][] = []
    const gh = ghClosePrs('/repo', async (_dir, args) => { calls.push(args); return JSON.stringify({ number: 3, title: 't', url: 'u', state: 'OPEN', headRefOid: H1, isCrossRepository: false }) })
    expect(await gh.read(3)).toMatchObject({ number: 3, head: H1, fork: false })
    await gh.close(3, '문장')
    expect(calls[1]).toEqual(['pr', 'close', '3', '--comment', '문장'])
  })
})

describe('판정', () => {
  const base: PolicyCtx = { rid: '_central', write: 'read', mode: 'auto', planOk: false, scope: { kind: 'all' }, repo: '/w/app', readable: [], claimedBy: () => undefined }
  const app: PolicyCtx = { ...base, rid: '_app', write: 'notes', scope: { kind: 'app' } }
  const facts = { pr: pr(), why: WHY }
  const input = { number: 3, why: WHY }
  it('중앙 대화와 앱 고치기 대화: 「자동」이어도 묻고 「늘」이 없다', () => {
    for (const ctx of [base, app]) for (const mode of ['auto', 'edit', 'ask'] as const) {
      expect(judge({ ...ctx, mode, prClose: () => facts }, TOOL, input), `${ctx.rid} ${mode}`).toMatchObject({ kind: 'ask', once: true, critical: 'outside' })
    }
  })
  it('닫을 PR을 받지 못한 대화(프로젝트 대화)와 읽기만인 앱 고치기 대화에서는 막는다', () => {
    expect(judge({ ...base, rid: 'p', write: 'notes' }, TOOL, input).kind).toBe('deny')
    expect(judge(app, TOOL, input).kind).toBe('deny')
    expect(judge({ ...app, write: 'read', prClose: () => facts }, TOOL, input).kind).toBe('deny')
  })
})

describe('MCP 도구', () => {
  it('앱 고치기 대화와 중앙에만 있고, 저마다 자기 길을 부른다', async () => {
    const use = async (o: Parameters<typeof createMcpServer>[0]) => {
      const urls: string[] = []
      const f: typeof fetch = async (input) => { urls.push(new URL(String(input)).pathname); return new Response(JSON.stringify({ number: 3, title: '낡은 문서', url: 'u' }), { status: 200, headers: { 'content-type': 'application/json' } }) }
      const [a, b] = InMemoryTransport.createLinkedPair()
      await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, ...o }).connect(a)
      const c = new Client({ name: 'test', version: '0' })
      await c.connect(b)
      const has = (await c.listTools()).tools.some((x) => x.name === 'pr_close')
      if (!has) return { has, urls: [], out: '' }
      const out = JSON.stringify(await c.callTool({ name: 'pr_close', arguments: { number: 3, why: WHY } }))
      return { has, urls, out }
    }
    const app = await use({ appChat: 'c-1' })
    expect(app.urls).toEqual(['/api/agent-chats/c-1/pr-close'])
    expect(app.out).toContain('Closed pull request #3')
    expect((await use({ central: true })).urls).toEqual(['/api/agent-central/pr-close'])
    expect((await use({ chat: 'c-1' })).has).toBe(false)
    expect((await use({ outside: true })).has).toBe(false)
  })
})

describe('doc_pr_retry: 앱 문서의 막힌 PR 다시 시도 (12/28)', () => {
  const RETRY = 'mcp__workbench__doc_pr_retry'
  it('앱 고치기 대화와 중앙에만 있고, 결과를 그대로 알린다', async () => {
    const use = async (o: Parameters<typeof createMcpServer>[0], body: object) => {
      const sent: string[] = []
      const f: typeof fetch = async (input) => { sent.push(new URL(String(input)).pathname); return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }) }
      const [a, b] = InMemoryTransport.createLinkedPair()
      await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, ...o }).connect(a)
      const c = new Client({ name: 'test', version: '0' })
      await c.connect(b)
      if (!(await c.listTools()).tools.some((x) => x.name === 'doc_pr_retry')) return null
      return { sent, out: JSON.stringify(await c.callTool({ name: 'doc_pr_retry', arguments: { number: 3 } })) }
    }
    const row = { number: 3, title: '보기', state: 'waiting', error: null, rerun: true }
    for (const [o, url] of [[{ appChat: 'c-1' }, '/api/agent-chats/c-1/doc-pr-retry'], [{ central: true }, '/api/agent-central/doc-pr-retry']] as const) {
      const r = await use(o, row)
      expect(r?.sent).toEqual([url]); expect(r?.out).toContain('running again')
    }
    expect((await use({ central: true }, { ...row, state: 'blocked', error: 'run too old', rerun: false }))?.out).toContain('still blocked: run too old')
    for (const o of [{ chat: 'c-1' }, { outside: true }]) expect(await use(o, row)).toBeNull()
  })
  it('묻지 않고 부르고, 읽기만인 대화와 연구 대화에서는 막는다', () => {
    const base: PolicyCtx = { rid: '_central', write: 'read', mode: 'auto', planOk: false, scope: { kind: 'all' }, repo: '/w/app', readable: [], claimedBy: () => undefined }
    const app: PolicyCtx = { ...base, rid: '_app', write: 'notes', scope: { kind: 'app' } }
    for (const ctx of [base, app]) expect(judge(ctx, RETRY, { number: 3 }).kind).toBe('allow')
    expect(judge({ ...app, write: 'read' }, RETRY, { number: 3 }).kind).toBe('deny')
    expect(judge({ ...app, mode: 'plan' }, RETRY, { number: 3 }).kind).toBe('deny')
    expect(judge({ ...app, scope: { kind: 'app', app: 'other' } }, RETRY, { number: 3 }).kind).toBe('deny')
    for (const write of ['notes', 'read'] as const) expect(judge({ ...base, rid: 'p', write }, RETRY, { number: 3 }).kind).toBe('deny')
  })
})

describe('spec_ask: 명세의 물음을 개인 저장소에 적기 (12/31)', () => {
  it('앱 고치기 대화에만 있고, 명세에 넣을 한 줄을 돌려준다', async () => {
    const use = async (o: Parameters<typeof createMcpServer>[0]) => {
      const sent: string[] = []
      const f: typeof fetch = async (input) => { sent.push(new URL(String(input)).pathname); return new Response(JSON.stringify({ line: '- Q1. 답 기다림', shared: true }), { status: 200, headers: { 'content-type': 'application/json' } }) }
      const [a, b] = InMemoryTransport.createLinkedPair()
      await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, ...o }).connect(a)
      const c = new Client({ name: 'test', version: '0' })
      await c.connect(b)
      if (!(await c.listTools()).tools.some((x) => x.name === 'spec_ask')) return null
      return { sent, out: JSON.stringify(await c.callTool({ name: 'spec_ask', arguments: { path: '.agents/specs/200-x.md', id: 'Q1', question: '무엇?' } })) }
    }
    const r = await use({ appChat: 'c-1' })
    expect(r?.sent).toEqual(['/api/agent-chats/c-1/spec-ask']); expect(r?.out).toContain('- Q1. 답 기다림')
    for (const o of [{ central: true }, { chat: 'c-1' }, { outside: true }]) expect(await use(o)).toBeNull()
  })
  it('자동 권한에서 묻지 않고 부른다', () => {
    const app: PolicyCtx = { rid: '_app', write: 'notes', mode: 'auto', planOk: false, scope: { kind: 'app' }, repo: '/w/app', readable: [], claimedBy: () => undefined }
    expect(judge(app, 'mcp__workbench__spec_ask', {}).kind).toBe('allow')
  })
})

describe('대화에서', () => {
  const dirs: string[] = []
  const seen: RunInput[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0 })
  // [close] = pr_close를 부른다. 허락되면 도구처럼 서버의 닫기를 부른다
  // again = 앞서 쓰던 폴더로 다시 연다 (앱을 다시 켠 것처럼)
  const make = async (list: ClosePr[], again?: string) => {
    const dir = again ?? fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-pr-close-'))
    if (!again) dirs.push(dir)
    const f = fakePrs(list)
    const input = { number: 3, why: WHY }
    const fake: AgentRunner = async function* (run): AsyncIterable<RunEvent> {
      seen.push(run)
      yield { type: 'session', id: `s${seen.length}` }
      if (run.prompt.includes('[close]') || run.prompt.includes('The app restarted while')) {
        const d = await run.canUseTool(TOOL, input)
        yield { type: 'text', text: d.allow ? 'allowed' : `declined: ${d.message}` }
      } else if (run.prompt.includes('[edit]')) {
        const d = await run.canUseTool('Edit', { file_path: `${run.cwd}/.agents/goals/x.md`, old_string: 'a', new_string: 'b' })
        yield { type: 'text', text: d.allow ? 'edited' : 'edit declined' }
      } else yield { type: 'text', text: '네' }
      yield { type: 'result', ok: true }
    }
    const chats = new CentralChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')), apps: { other: sampleAppWork(path.join(dir, 'other')) }, settings: () => DEFAULT_AGENT_SETTINGS })
    chats.closePrs = f.prs
    chats.wakeMs = 5
    chats.memory = async () => ({ free: 0.9, total: 32 * 1024 ** 3 })
    const central = again ? chats.list().find((x) => x.rid === '_central')! : chats.talk('시작')
    const idle = (id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    await idle(central.id)
    const texts = (id: string) => chats.get(id).items.flatMap((i) => (i.kind === 'text' ? [i.text] : []))
    const ask = async (id: string) => {
      await vi.waitFor(() => expect(chats.get(id).state).toBe('waiting'))
      const a = chats.get(id).items.filter((i): i is Extract<Chat['items'][number], { kind: 'ask' }> => i.kind === 'ask' && !i.answer).at(-1)
      if (!a) throw new Error('no card')
      return a
    }
    /** 저장된 대화를 바로 바꾼다 (다른 앱 · 프로젝트 대화로) */
    const change = (id: string, o: Partial<Chat>) => { Object.assign((chats as unknown as { chats: Map<string, Chat> }).chats.get(id)!, o) }
    return { ...f, dir, chats, central, idle, texts, ask, input, change }
  }

  it('카드를 둔 채 앱을 다시 켜면, 그 카드의 답으로 넘어가지 않고 지금의 PR로 다시 묻는다', async () => {
    const one = await make([pr()])
    const kid = await one.chats.openKid({ role: 'app', title: '정리', task: '정리해' })
    await one.idle(kid.id)
    one.chats.send(kid.id, { text: '[close]' })
    const old = await one.ask(kid.id)
    one.chats.stopAll()
    await vi.waitFor(() => expect(one.chats.get(kid.id).state).not.toBe('waiting'))
    await new Promise((ok) => setTimeout(ok, 50))
    const two = await make([pr({ head: H2 })], one.dir)
    two.chats.answer(kid.id, old.id, 'allow')
    const fresh = await two.ask(kid.id)
    expect(fresh.id).not.toBe(old.id)
    await expect(two.chats.prClose(kid.id, two.input)).rejects.toThrow(/허락한 PR만/)
    two.chats.answer(kid.id, fresh.id, 'allow')
    await vi.waitFor(() => expect(two.texts(kid.id)).toContain('allowed'))
    await two.idle(kid.id)
    await two.chats.prClose(kid.id, two.input)
    expect(two.closed).toHaveLength(1)
    two.chats.stopAll()
  })

  // 보호 경로의 「PR을 합칠 때까지」(#1893)와 PR 닫기의 한 번 허락은 서로의 범위를 넓히지 않는다
  it('보호 경로를 이어 허락해도 PR 닫기는 묻고, PR 닫기에 「늘」로 답해도 기억하지 않으며 보호 경로는 따로 묻는다', async () => {
    const { chats, idle, ask, texts, input, change } = await make([pr()])
    const kid = await chats.openKid({ role: 'app', title: '정리', task: '정리해' })
    await idle(kid.id)
    const keys = () => (chats as unknown as { chats: Map<string, { alwaysKeys?: { key: string }[]; closeOk?: unknown[] }> }).chats.get(kid.id)!
    // PR 닫기를 「늘」로 허락해도 열쇠가 남지 않고, 보호 경로는 여전히 묻는다
    chats.send(kid.id, { text: '[close]' })
    const close = await ask(kid.id)
    expect(close).not.toHaveProperty('untilMerge')
    chats.answer(kid.id, close.id, 'always')
    await vi.waitFor(() => expect(texts(kid.id)).toContain('allowed'))
    await idle(kid.id)
    expect(keys().alwaysKeys ?? []).toEqual([])
    expect(keys().closeOk).toHaveLength(1)
    chats.send(kid.id, { text: '[edit]' })
    const edit = await ask(kid.id)
    expect(edit).toMatchObject({ tool: 'Edit', untilMerge: true })
    // 보호 경로를 이어 허락하면 그 열쇠만 남고, PR 닫기는 다시 묻는다. 앞의 닫기 허락도 새 카드가 버린다
    chats.answer(kid.id, edit.id, 'always')
    await vi.waitFor(() => expect(texts(kid.id)).toContain('edited'))
    await idle(kid.id)
    expect(keys().alwaysKeys?.map((a) => a.key)).toEqual(['protected:.agents/goals/x.md'])
    // 닫기 카드의 열쇠가 어쩌다 남아 있어도 그것으로 지나가지 않는다
    change(kid.id, { alwaysKeys: [...keys().alwaysKeys!, { key: `pr_close:3:${H1}`, label: 'x' }] } as Partial<Chat>)
    chats.send(kid.id, { text: '[close]' })
    const again = await ask(kid.id)
    expect(again.tool).toBe('pr_close')
    await expect(chats.prClose(kid.id, input)).rejects.toThrow(/허락한 PR만/)
    chats.answer(kid.id, again.id, 'deny')
    await idle(kid.id)
    chats.stopAll()
  })

  it.each<[string, Partial<Chat>]>([['다른 앱을 고치는 대화', { scope: { kind: 'app', app: 'other' } }], ['프로젝트 대화', { rid: 'p', scope: { kind: 'all' } }]])('%s는 카드 없이 막는다', async (_, o) => {
    const { chats, idle, texts, change, closed } = await make([pr()])
    const kid = await chats.openKid({ role: 'app', title: '정리', task: '정리해' })
    await idle(kid.id)
    change(kid.id, o)
    chats.send(kid.id, { text: '[close]' })
    await vi.waitFor(() => expect(texts(kid.id).some((x) => x.startsWith('declined'))).toBe(true))
    expect(chats.get(kid.id).items.some((i) => i.kind === 'ask')).toBe(false)
    expect(closed).toEqual([])
    chats.stopAll()
  })

  it('doc_pr_retry: 서버가 부르는 대화를 확인한다. 이 앱을 고치는 대화와 중앙만 되고, 거절하면 다시 시도하지 않는다', async () => {
    const { chats, central, idle, change } = await make([pr()])
    const kid = await chats.openKid({ role: 'app', title: '정리', task: '정리해' })
    await idle(kid.id)
    await expect(chats.docRetry(kid.id, 3)).rejects.toThrow('PR을 열지 않습니다') // 앱 문서를 쓰지 않는 앱
    const tried: number[] = []
    chats.retryDocPr = async (number) => { tried.push(number); return { number, title: '보기', state: 'waiting', error: null, rerun: true } }
    expect(await chats.docRetry(kid.id, 3)).toMatchObject({ number: 3, rerun: true }); expect(await chats.docRetryCentral(4)).toMatchObject({ number: 4 })
    expect(tried.splice(0)).toEqual([3, 4])
    const ok: Partial<Chat> = { rid: '_app', scope: { kind: 'app' }, write: 'notes', mode: 'edit', archived: false }
    const refused: [string, Partial<Chat>][] = [['연구 대화', { rid: 'p', scope: { kind: 'all' } }], ['다른 앱', { scope: { kind: 'app', app: 'other' } }], ['읽기만', { write: 'read' }], ['계획 모드', { mode: 'plan' }], ['보관', { archived: true }]]
    // spec_ask도 부르는 대화를 같은 조건으로 본다 (12/31)
    const asked: string[] = [], ask = { path: '.agents/specs/200-x.md', id: 'Q1', question: '무엇?' }
    chats.specTalks = { ask: (b) => { asked.push(b.id); return { line: `- ${b.id}. 답 기다림`, shared: true } }, entry: () => undefined }
    for (const [name, o] of refused) {
      change(kid.id, { ...ok, ...o }); await expect(chats.docRetry(kid.id, 3), name).rejects.toThrow(WorkbenchError)
      expect(() => chats.specAsk(kid.id, ask), name).toThrow(WorkbenchError)
    }
    expect(asked).toEqual([]); change(kid.id, ok); expect(chats.specAsk(kid.id, ask).line).toBe('- Q1. 답 기다림')
    expect(() => chats.specAsk(central.id, ask)).toThrow(WorkbenchError)
    await expect(chats.docRetry('none', 3)).rejects.toThrow(WorkbenchError)
    await expect(chats.docRetry(central.id, 3)).rejects.toThrow(WorkbenchError) // 중앙은 자기 길로만
    change(central.id, { mode: 'plan' }); await expect(chats.docRetryCentral(3)).rejects.toThrow('계획을 승인하기 전')
    expect(tried).toEqual([])
    change(kid.id, { ...ok, mode: 'plan', planOk: true } as Partial<Chat>); await chats.docRetry(kid.id, 5); expect(tried).toEqual([5])
    chats.stopAll()
  })

  it('앱 고치기 대화: 카드가 뜨고, 중앙은 대신 답하지 못하고, 거절하면 열린 채 남고, 허락하면 닫힌다', async () => {
    const { chats, idle, ask, texts, closed, list, input } = await make([pr()])
    const kid = await chats.openKid({ role: 'app', title: '정리', task: '정리해' })
    await idle(kid.id)
    chats.send(kid.id, { text: '[close]' })
    const a = await ask(kid.id)
    expect(a).toMatchObject({ tool: 'pr_close', once: true, critical: 'outside' })
    expect(criticalCard(a, '_app')?.ko).toBe('PR 닫기')
    expect(() => chats.answerKid({ id: kid.id, ask: a.id, answer: 'allow' })).toThrow(/PR 닫기/)
    chats.answer(kid.id, a.id, 'deny')
    await vi.waitFor(() => expect(texts(kid.id).some((x) => x.startsWith('declined'))).toBe(true))
    await idle(kid.id)
    await expect(chats.prClose(kid.id, input)).rejects.toThrow(/허락한 PR만/)
    expect(list[0]!.state).toBe('OPEN')
    chats.send(kid.id, { text: '[close]' })
    chats.answer(kid.id, (await ask(kid.id)).id, 'always') // 「늘」로 답해도 이 한 번만
    await vi.waitFor(() => expect(texts(kid.id)).toContain('allowed'))
    await idle(kid.id)
    expect((await chats.prClose(kid.id, input)).number).toBe(3)
    expect(closed).toHaveLength(1)
    list[0]!.state = 'OPEN'
    chats.send(kid.id, { text: '[close]' })
    await ask(kid.id) // 다시 묻는다
    chats.stopAll()
  })

  it('중앙 대화: 같은 카드로 묻고, 허락은 그 대화의 닫기에만 쓰인다', async () => {
    const { chats, central, idle, ask, texts, closed, input } = await make([pr()])
    chats.send(central.id, { text: '[close]' })
    chats.answer(central.id, (await ask(central.id)).id, 'allow')
    await vi.waitFor(() => expect(texts(central.id)).toContain('allowed'))
    await idle(central.id)
    const kid = await chats.openKid({ role: 'app', title: '정리', task: '정리해' })
    await expect(chats.prClose(kid.id, input)).rejects.toThrow(/허락한 PR만/)
    expect((await chats.prCloseCentral(input)).number).toBe(3)
    expect(closed).toHaveLength(1)
    chats.stopAll()
  })

  it('닫을 수 없는 PR이면 카드 없이 까닭을 에이전트와 대화에 알린다', async () => {
    const { chats, central, idle, texts, closed } = await make([pr({ state: 'MERGED' })])
    chats.send(central.id, { text: '[close]' })
    await vi.waitFor(() => expect(texts(central.id).some((x) => x.includes('이미 합쳐져'))).toBe(true))
    await idle(central.id)
    const items = chats.get(central.id).items
    expect(items.some((i) => i.kind === 'ask')).toBe(false)
    expect(items.some((i) => i.kind === 'blocked' && i.tool === 'pr_close' && i.reason.includes('이미 합쳐져'))).toBe(true)
    expect(closed).toEqual([])
    chats.stopAll()
  })
})
