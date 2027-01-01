// Claude가 쓰고 Codex가 검토 (11/9): 검토 카드 · 저절로 검토 · 검토에 넘기는 글 · 로그인한 계정
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, normalizeAgentSettings, type AgentSettings } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { AgentChats, type AgentRunner, type RunEvent } from './agentChats.js'
import { claudeAccount, claudeLogin, codexAccount, jwtClaims } from './agentAccounts.js'
import { reportsSince } from './agentCentralDigest.js'
import { reviewPrompt } from './agentPrompts.js'

const box = vi.hoisted(() => ({ on: false }))
vi.mock('./gitBox.js', async (orig) => { const real = await orig<typeof import('./gitBox.js')>(); return { ...real, inGitBox: (dir: string) => box.on || real.inGitBox(dir) } })

const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  yield { type: 'session', id: 's1' }
  if (input.prompt.startsWith('fix')) {
    const edit = { project: 'p', file: 'workbench/notes/a/note.md', edits: [{ old: 'R(θ)', new: 'R(-θ)', reason: '부호' }] }
    yield { type: 'tool', tool: 'mcp__workbench__note_edit', input: edit }
    await input.canUseTool('mcp__workbench__note_edit', edit)
  }
  yield { type: 'text', text: '고쳤습니다' }
  yield { type: 'result', ok: true }
}

function setup(review: AgentSettings['review'], ask: (o: { prompt: string; cwd: string }) => Promise<string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-review-'))
  const settings = { ...DEFAULT_AGENT_SETTINGS, review }
  const chats = new AgentChats({ dir, runner, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => settings, review: ask })
  return { dir, chats }
}

describe('Codex 검토', () => {
  it('누르면 검토 카드가 붙고, 읽는 동안 또 누르면 막는다', async () => {
    let done: ((v: string) => void) | undefined
    const ask = vi.fn((_o: { prompt: string; cwd: string }) => new Promise<string>((r) => { done = r }))
    const { dir, chats } = setup('off', ask)
    const c = chats.create({ rid: 'p', text: '설명해 줘' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(chats.get(c.id).items.some((i) => i.kind === 'review')).toBe(false) // 끔이면 저절로 붙지 않는다
    chats.review(c.id)
    expect(() => chats.review(c.id)).toThrow(/이미 검토/)
    expect(ask.mock.calls[0]![0].prompt).toContain('First request: 설명해 줘')
    done!('고칠 것: 식 (3.2)의 부호 (note.md 88행)\n볼 것: 각주 번호')
    await vi.waitFor(() => expect(chats.get(c.id).items.at(-1)).toMatchObject({ kind: 'review', by: 'codex', edits: 0, text: expect.stringContaining('고칠 것') }))
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('여러 에이전트 동시 검토: 고른 에이전트마다 카드가 따로 붙고, 각자 같은 글만 읽는다 (11/23)', async () => {
    let done: ((v: string) => void) | undefined
    const ask = vi.fn((_o: { prompt: string; cwd: string }) => new Promise<string>((r) => { done = r }))
    const seen: { prompt: string; write: string }[] = []
    const gemini: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      seen.push({ prompt: input.prompt, write: input.write })
      yield { type: 'text', text: '볼 것: 그림 3의 축 이름' }
      yield { type: 'result', ok: true }
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-review-'))
    const chats = new AgentChats({ dir, runner, others: { gemini }, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, review: ask })
    const c = chats.create({ rid: 'p', text: '설명해 줘' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.review(c.id, false, ['codex', 'gemini'])
    await vi.waitFor(() => expect(chats.get(c.id).items.find((i) => i.kind === 'review' && i.by === 'gemini')).toMatchObject({ text: '볼 것: 그림 3의 축 이름' }))
    expect(seen).toEqual([{ prompt: ask.mock.calls[0]![0].prompt, write: 'read' }]) // 같은 글, 읽기만
    expect(() => chats.review(c.id, false, ['codex'])).toThrow(/이미 검토/) // Codex는 아직 읽는 중
    chats.review(c.id, false, ['codex', 'gemini']) // 읽는 중인 Codex는 건너뛰고 Gemini만 다시
    expect(ask).toHaveBeenCalledTimes(1)
    done!('고칠 것 없음')
    await vi.waitFor(() => expect(chats.get(c.id).items.filter((i) => i.kind === 'review' && i.text !== undefined)).toHaveLength(3))
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('저절로 검토: 파일을 고친 차례가 끝날 때만, 실패는 카드의 오류로', async () => {
    const ask = vi.fn(async () => { throw new Error('Codex 로그인이 풀렸습니다') })
    const { dir, chats } = setup('edits', ask)
    const c = chats.create({ rid: 'p', text: 'fix 부호' })
    await vi.waitFor(() => expect(chats.get(c.id).items.at(-1)).toMatchObject({ kind: 'review', auto: true, edits: 1, error: 'Codex 로그인이 풀렸습니다' }))
    expect(ask).toHaveBeenCalledTimes(1)
    chats.send(c.id, { text: '고마워' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(ask).toHaveBeenCalledTimes(1) // 고치지 않은 차례는 건너뛴다
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('저절로 검토: 뒤에서 돌던 명령이 끝나 새 말 없이 다시 쉬어도 한 번만. 그 사이 더 고쳤으면 그것을 검토한다', async () => {
    const ask = vi.fn(async () => '고칠 것 없음'), gates: (() => void)[] = []
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-review-'))
    const fix = { project: 'p', file: 'workbench/notes/a/note.md', edits: [{ old: 'R(θ)', new: 'R(-θ)', reason: '부호' }] }
    const late: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's1' }
      for (const edits of [true, false, true]) {
        if (edits) await input.canUseTool('mcp__workbench__note_edit', fix)
        yield { type: 'text', text: '했습니다' }
        yield { type: 'result', ok: true }
        await new Promise<void>((r) => { gates.push(r) })
      }
    }
    const chats = new AgentChats({ dir, runner: late, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, review: 'edits' }), review: ask })
    const c = chats.create({ rid: 'p', text: '고쳐 줘' })
    const turn = async (n: number) => { await vi.waitFor(() => expect(gates).toHaveLength(n)); await vi.waitFor(() => expect(chats.get(c.id).items.every((i) => i.kind !== 'review' || i.text !== undefined)).toBe(true)) }
    await turn(1); expect(ask).toHaveBeenCalledTimes(1)
    gates[0]!(); await turn(2); expect(ask).toHaveBeenCalledTimes(1)
    gates[1]!(); await turn(3); expect(ask).toHaveBeenCalledTimes(2)
    gates[2]!(); chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('저절로 검토의 검토자는 하는 일이 검토 · 둘 다인 에이전트, 없으면 검토 카드 없이 사용자 차례로 (12/1)', async () => {
    const ask = vi.fn(async () => '고칠 것 없음')
    const gemini: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'text', text: '볼 것: 축' }; yield { type: 'result', ok: true } }
    const run = async (per: Partial<AgentSettings['per']>) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-review-'))
      const settings = { ...DEFAULT_AGENT_SETTINGS, review: 'edits' as const, per: { ...DEFAULT_AGENT_SETTINGS.per, ...per } }
      const chats = new AgentChats({ dir, runner, others: { gemini }, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => settings, review: ask })
      const c = chats.create({ rid: 'p', text: 'fix 부호' })
      await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
      await vi.waitFor(() => expect(chats.get(c.id).items.filter((i) => i.kind === 'review').every((i) => i.kind === 'review' && (i.text !== undefined || i.error))).toBe(true))
      const by = chats.get(c.id).items.flatMap((i) => (i.kind === 'review' ? [i.by] : []))
      chats.stopAll()
      fs.rmSync(dir, { recursive: true, force: true })
      return by
    }
    expect(await run({ codex: { trust: 'ask', role: 'write' }, gemini: { trust: 'ask', role: 'both' } })).toEqual(['gemini'])
    expect(await run({ codex: { trust: 'ask', role: 'review' }, gemini: { trust: 'ask', role: 'write' } })).toEqual(['codex'])
    expect(await run({ codex: { trust: 'ask', role: 'write' }, gemini: { trust: 'ask', role: 'write' } })).toEqual([])
  })

  it('검토에 넘기는 글: 지난 검토 뒤에 고친 곳만, 요청 첫째 · 마지막과 마지막 답', () => {
    const edit = (old: string): ChatItem => ({ kind: 'edit', at: '', file: 'n.md', parts: [{ old, new: `${old}!` }], added: 1, removed: 1 })
    const items: ChatItem[] = [
      { kind: 'user', at: '', text: '첫 요청' }, edit('a'), { kind: 'text', at: '', text: '답 1' },
      { kind: 'review', at: '', by: 'codex', edits: 1, text: '고칠 것 없음' },
      { kind: 'user', at: '', text: '둘째 요청' }, edit('b'), { kind: 'text', at: '', text: '답 2' },
    ]
    const { prompt, edits } = reviewPrompt({ title: 'T', items, agent: 'claude-code' })
    expect(edits).toBe(1)
    expect(prompt).toContain('+ b!')
    expect(prompt).not.toContain('+ a!')
    expect(prompt).toContain('Latest request: 둘째 요청')
    expect(prompt).toContain("Claude's latest answer: 답 2")
  })
})

describe('어느 에이전트의 대화에서나 검토 (명세 168)', () => {
  const says = (text: string, seen: string[] = []): AgentRunner => async function* (input): AsyncIterable<RunEvent> { seen.push(input.cwd); yield { type: 'text', text }; yield { type: 'result', ok: true } }
  const open = async (agent: 'claude-code' | 'codex' | `x-${string}`, more: Partial<ConstructorParameters<typeof AgentChats>[0]> = {}, text = '설명해 줘') => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-review-'))
    const chats = new AgentChats({ dir, runner: Object.assign((i: Parameters<AgentRunner>[0]) => runner(i), { side: async () => '볼 것: 가정' }), others: { codex: runner, gemini: says('고칠 것 없음') }, otherFor: (a) => (a === 'x-Antigravity' ? says('고칠 것: 부호') : undefined), limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, review: async () => '고칠 것 없음', groupRoom: () => false, ...more })
    const c = chats.create({ rid: 'p', text, agent, write: 'notes', mode: 'edit' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const reviews = () => chats.get(c.id).items.flatMap((i) => (i.kind === 'review' ? [i] : []))
    const done = () => vi.waitFor(() => { expect(reviews().length).toBeGreaterThan(0); expect(reviews().every((r) => r.text !== undefined || r.error)).toBe(true) })
    return { id: c.id, chats, reviews, done, end: () => { chats.stopAll(); fs.rmSync(dir, { recursive: true, force: true }) } }
  }

  it('C1 · C12 일한 에이전트를 뺀 Claude · Codex · Gemini · 더한 에이전트가 검토한다 (토론이 꺼져 있어도)', async () => {
    const all = ['claude-code', 'codex', 'gemini', 'x-Antigravity'] as const
    for (const worker of ['claude-code', 'codex', 'x-Antigravity'] as const) {
      const o = await open(worker)
      expect(() => o.chats.review(o.id, false, [worker])).toThrow(/다른 에이전트에게/)
      expect(() => o.chats.review(o.id, false, ['x-Gone'])).toThrow(/Gone 검토를 쓸 수 없습니다/)
      o.chats.review(o.id, false, all)
      await o.done()
      expect(o.reviews().map((r) => r.by)).toEqual(all.filter((a) => a !== worker))
      expect(o.reviews().every((r) => r.text)).toBe(true)
      o.end()
    }
  })

  it('Claude에게는 기본 모델로, 파일을 열 수 없다고 알리고 받은 글만 준다. 글은 일한 에이전트의 이름을 쓴다', async () => {
    const side = vi.fn(async (_o: { prompt: string; model?: string }) => '고칠 것 없음')
    const o = await open('codex', { runner: Object.assign((i: Parameters<AgentRunner>[0]) => runner(i), { side }) })
    o.chats.review(o.id, false, ['claude-code'])
    await o.done()
    expect(side.mock.calls[0]![0].model).toBe('default')
    expect(side.mock.calls[0]![0].prompt).toContain('You cannot open files')
    expect(side.mock.calls[0]![0].prompt).toContain("Codex's latest answer: 고쳤습니다")
    o.end()
  })

  it('C2 답이 늦거나, 비었거나, 거절로 끝나면 카드의 오류다', async () => {
    const refused: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'text', text: '고칠 것 없음' }; yield { type: 'result', ok: false, error: '거절' } }
    const o = await open('claude-code', { review: () => new Promise<string>(() => {}), others: { gemini: refused }, otherFor: () => says('  ') })
    o.chats.reviewMs = 30
    o.chats.review(o.id, false, ['codex', 'gemini', 'x-Empty'])
    await o.done()
    const by = Object.fromEntries(o.reviews().map((r) => [r.by, r]))
    expect(by.codex!.error).toMatch(/Codex의 답이 .*멈췄습니다/)
    expect(by.gemini!.error).toContain('거절')
    expect(by['x-Empty']!.error).toBe('검토가 비었습니다')
    expect(o.reviews().every((r) => r.text === undefined)).toBe(true)
    o.end()
  })

  it('실패한 검토는 고친 곳을 본 것으로 치지 않는다: 다음 검토가 그 고친 곳을 다시 본다', () => {
    const items: ChatItem[] = [{ kind: 'user', at: '', text: '요청' }, { kind: 'edit', at: '', file: 'n.md', parts: [{ old: 'a', new: 'b' }], added: 1, removed: 1 }, { kind: 'review', at: '', by: 'codex', edits: 1, error: '늦음' }]
    expect(reviewPrompt({ title: 'T', items, agent: 'claude-code' }).edits).toBe(1)
  })

  it('지난 검토는 검토자마다 센다: Codex가 본 뒤 처음 맡은 Claude도 고친 곳을 받는다', () => {
    const items: ChatItem[] = [{ kind: 'user', at: '', text: '요청' }, { kind: 'edit', at: '', file: 'n.md', parts: [{ old: 'a', new: 'b' }], added: 1, removed: 1 }, { kind: 'review', at: '', by: 'codex', edits: 1, text: '고칠 것 없음' }]
    expect(reviewPrompt({ title: 'T', items, agent: 'gemini' }, { by: 'claude-code' }).edits).toBe(1)
    expect(reviewPrompt({ title: 'T', items, agent: 'gemini' }, { by: 'codex' }).edits).toBe(0)
  })

  it('C3 격리에 든 폴더: Gemini와 더한 에이전트는 띄우지 않고 까닭을 남긴다. Codex와 Claude는 검토한다', async () => {
    const seen: string[] = []
    const o = await open('claude-code', { others: { gemini: says('x', seen) }, otherFor: () => says('x', seen) })
    box.on = true
    try {
      expect(() => o.chats.review(o.id, false, ['gemini', 'x-Antigravity'])).toThrow(/격리에 든 작업 폴더는 Gemini · Antigravity가/)
      expect(o.reviews()).toEqual([])
      o.chats.review(o.id, false, ['gemini', 'x-Antigravity', 'codex'])
      await o.done()
      expect(o.reviews().map((r) => [r.by, !!r.error])).toEqual([['gemini', true], ['x-Antigravity', true], ['codex', false]])
      expect(seen).toEqual([])
    } finally { box.on = false }
    o.end()
  })

  it('격리된 대화: Gemini와 더한 에이전트는 그 폴더가 아니라 앱의 폴더에서 받은 글만 읽고, 카드에 표시한다 (12/29 사용자 결정)', async () => {
    const seen: string[] = [], prompts: string[] = []
    const ask: AgentRunner = async function* (input): AsyncIterable<RunEvent> { seen.push(input.cwd); prompts.push(input.prompt); yield { type: 'text', text: '고칠 것 없음' }; yield { type: 'result', ok: true } }
    const codex: { cwd?: string } = {}
    const o = await open('claude-code', { others: { gemini: ask }, otherFor: () => ask, review: async (x) => { codex.cwd = x.cwd; return '고칠 것 없음' } }), here = seen.length
    const deps = o.chats['deps'], home = deps.project('p').repo
    deps.project = (rid) => ({ repo: rid === 'p' ? home : '/central', title: rid })
    o.chats['chats'].get(o.id)!.isolated = true
    o.chats.review(o.id, false, ['gemini', 'x-Antigravity', 'codex'])
    await o.done()
    expect(seen.slice(here)).toEqual(['/central', '/central'])
    expect(prompts.at(-1)).toContain('You cannot open files')
    expect(codex.cwd).toBe(home)
    expect(o.reviews().map((r) => [r.by, r.textOnly])).toEqual([['gemini', true], ['x-Antigravity', true], ['codex', undefined]])
    o.end()
  })

  it('C11 하위 대화의 보고: 지난 검토 뒤에 온 마지막 보고만, 최근 것 먼저. 많으면 짧게 잘라 모두 싣고, 일하는 중인 대화는 뺀다', () => {
    const kid = (title: string, at: string, text: string) => ({ title, state: 'idle' as const, items: [{ kind: 'user', at: '1', text: '일' }, { kind: 'text', at, text }] satisfies ChatItem[] })
    const kids = [kid('가', '3', '글\n## 보고\n부호를 고침'), kid('나', '5', '경계를 확인함'), kid('다', '2', '옛 보고')]
    expect(reportsSince(kids, '2')).toEqual([{ title: '나', text: '경계를 확인함' }, { title: '가', text: '부호를 고침' }])
    expect(reportsSince([{ ...kids[0]!, state: 'running' }])).toEqual([])
    // 보고 뒤에 앱이 덧붙인 글이 있어도 보고의 때로 센다
    expect(reportsSince([{ ...kids[0]!, items: [...kids[0]!.items, { kind: 'text', at: '9', text: '합쳐짐' }] }], '4')).toEqual([])
    // 지난 검토 앞에 쓰였어도 그 차례가 뒤에 끝났으면 그 검토는 보지 못한 보고다: 차례가 끝난 때로 센다
    const late = (end: string) => reportsSince([{ ...kids[0]!, items: [...kids[0]!.items, { kind: 'result', at: end, ok: true }] }], '4')
    expect(late('5')).toEqual([{ title: '가', text: '부호를 고침' }]); expect(late('4')).toEqual([])
    const many = reportsSince(Array.from({ length: 20 }, (_, i) => kid(`k${i}`, String(i + 1), '가'.repeat(3000))))
    expect(many).toHaveLength(20)
    expect(many.reduce((n, r) => n + r.text.length, 0)).toBeLessThan(10_100)
    const review: ChatItem = { kind: 'review', at: '2', by: 'codex', edits: 0, text: '고칠 것 없음' }
    const { prompt, reports } = reviewPrompt({ title: 'T', items: [{ kind: 'user', at: '1', text: '요청' }, review], agent: 'claude-code' }, { by: 'codex', kids: (since) => reportsSince(kids, since) })
    expect(reports).toBe(2)
    expect(prompt).toContain('Report of "가":\n부호를 고침')
    expect(prompt).not.toContain('옛 보고')
  })

  it('자동 검토: 고른 목록(reviewBy)에서 일한 에이전트를 뺀다. 일한 에이전트뿐이면 검토하지 않는다', async () => {
    const run = async (reviewBy: AgentSettings['reviewBy'], geminiKey = true) => {
      const o = await open('codex', { geminiForNew: () => geminiKey, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, review: 'edits', ...(reviewBy && { reviewBy }) }) }, 'fix 부호')
      await vi.waitFor(() => expect(o.reviews().every((r) => r.text !== undefined || r.error)).toBe(true))
      const by = o.reviews().map((r) => r.by)
      o.end()
      return by
    }
    expect(await run(['claude-code', 'codex'])).toEqual(['claude-code'])
    expect(await run(['codex'])).toEqual([])
    expect(await run([])).toEqual([])
    expect(await run(undefined)).toEqual(['gemini'])
    // API 키 없는 Gemini CLI에는 새 검토를 맡기지 않는다 (12/30)
    expect(await run(['gemini', 'claude-code'], false)).toEqual(['claude-code'])
    expect(await run(undefined, false)).toEqual([])
  })

  it('reviewBy는 아는 꼴만 남기고, null이면 지워 옛 값(role)을 따른다', () => {
    const s = normalizeAgentSettings({ reviewBy: ['codex', 'codex', 'x-Antigravity', 'x-', 'other', 3] })
    expect(s.reviewBy).toEqual(['codex', 'x-Antigravity'])
    expect(normalizeAgentSettings({ minutes: 20 }, s).reviewBy).toEqual(['codex', 'x-Antigravity'])
    expect(normalizeAgentSettings({ reviewBy: null }, s).reviewBy).toBeUndefined()
    expect(normalizeAgentSettings({ reviewBy: [] }, s).reviewBy).toEqual([])
  })
})

describe('에이전트마다 설정', () => {
  it('계획은 Claude만, 검토는 Codex · Gemini (11/23), auto: null은 기본값으로', () => {
    const s = normalizeAgentSettings({ per: { codex: { trust: 'plan', role: 'review', auto: { read: true, run: true, web: false } }, gemini: { role: 'review' }, 'claude-code': { role: 'review', trust: 'plan' } }, review: 'edits' })
    expect(s.per.codex).toEqual({ trust: 'ask', role: 'review', auto: { read: true, run: true, web: false } })
    expect(s.per.gemini.role).toBe('review')
    expect(normalizeAgentSettings({}).per.gemini.role).toBe('both')
    expect(s.per['claude-code']).toEqual({ trust: 'plan', role: 'write' })
    expect(s.review).toBe('edits')
    expect(normalizeAgentSettings({ per: { codex: { auto: null } } }, s).per.codex).toEqual({ trust: 'ask', role: 'review' })
    expect(normalizeAgentSettings({ review: 'x' }, s).review).toBe('edits')
  })
})

describe('로그인한 계정', () => {
  it('Claude는 .claude.json과 자격 파일에서, Codex는 id_token에서 이메일과 요금제만', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-acct-'))
    const saved = { c: process.env.CLAUDE_CONFIG_DIR, x: process.env.CODEX_HOME }
    delete process.env.CLAUDE_CONFIG_DIR; delete process.env.CODEX_HOME
    expect(claudeAccount(home)).toEqual({})
    expect(codexAccount(home)).toEqual({})
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'me@example.com' } }))
    fs.mkdirSync(path.join(home, '.claude'))
    fs.writeFileSync(path.join(home, '.claude', '.credentials.json'), JSON.stringify({ claudeAiOauth: { subscriptionType: 'max', accessToken: 'secret' } }))
    expect(claudeAccount(home)).toEqual({ email: 'me@example.com', plan: 'Max' })
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
    const token = `${b64({ alg: 'none' })}.${b64({ email: 'other@example.com', 'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' } })}.sig`
    fs.mkdirSync(path.join(home, '.codex'))
    fs.writeFileSync(path.join(home, '.codex', 'auth.json'), JSON.stringify({ tokens: { id_token: token } }))
    expect(codexAccount(home)).toEqual({ email: 'other@example.com', plan: 'Plus' })
    expect(jwtClaims('not-a-jwt')).toEqual({})
    if (saved.c !== undefined) process.env.CLAUDE_CONFIG_DIR = saved.c
    if (saved.x !== undefined) process.env.CODEX_HOME = saved.x
    fs.rmSync(home, { recursive: true, force: true })
  })
  it('Claude 로그인: 로그인한 계정이 있으면 true, 어디에도 없으면 false, 앱이 볼 수 없는 방식(환경 · 설정의 열쇠)이면 모름 (명세 85)', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-claude-login-'))
    expect(claudeLogin([false, true], { home, env: {} })).toEqual({ login: true })
    expect(claudeLogin([false], { home, env: {} })).toEqual({ login: false })
    expect(claudeLogin([false], { home, env: { CLAUDE_CODE_OAUTH_TOKEN: 'x' } })).toEqual({})
    expect(claudeLogin([false], { home, env: { CLAUDE_CODE_USE_BEDROCK: '1' } })).toEqual({})
    fs.mkdirSync(path.join(home, '.claude'))
    fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify({ env: { FOO: '1' } }))
    expect(claudeLogin([false], { home, env: {} })).toEqual({ login: false })
    fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify({ apiKeyHelper: '/bin/key' }))
    expect(claudeLogin([false], { home, env: {} })).toEqual({})
    fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify({ env: { CLAUDE_CODE_USE_VERTEX: '1' } }))
    expect(claudeLogin([false], { home, env: {} })).toEqual({})
  })
})
