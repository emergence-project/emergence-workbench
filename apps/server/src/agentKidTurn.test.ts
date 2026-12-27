// 사용자가 하위 대화에 직접 쓴 말로 시작된 차례의 끝은 중앙을 깨우지 않는다 (12/28 사용자 결정). 깨워야 하는 경우마다 시험 하나
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import { centralTodo, quietEnd, turnFromOf } from './agentKidTurn.js'
import { reportNudge } from './agentPrompts.js'
import type { AgentRunner, RunEvent, RunInput, Stored } from './agentChats.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'

const REPORT = '## 보고\n- 결론: 답했습니다\n- 남은 일: 없음'

describe('차례를 시작한 쪽에 따라 중앙을 깨우기', () => {
  const dirs: string[] = [], seen: RunInput[] = []
  let release: (() => void) | undefined
  let head = 'h1'
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    const p = input.prompt
    if (p.includes('[hold]')) await new Promise<void>((r) => { release = r; input.signal.addEventListener('abort', () => r(), { once: true }) })
    if (input.signal.aborted) return
    if (p.includes('[fail]')) { yield { type: 'result', ok: false, error: 'API Error' }; return }
    if (p.includes('[commit]')) head = 'h2'
    if (p.includes('[bash-commit]')) yield { type: 'tool', tool: 'Bash', input: { command: 'git commit -qm x' } }
    if (p.includes('[todo]')) yield { type: 'text', text: '## 보고\n- 결론: 끝\n- 남은 일: 다른 대화에 알리기' }
    else if (p.includes('[bare]') || p.startsWith(reportNudge().slice(0, 40))) yield { type: 'text', text: '보고 절 없는 답' }
    else yield { type: 'text', text: REPORT }
    yield { type: 'result', ok: true }
  }
  const open = (dir: string) => {
    const app: AppWork = { ...sampleAppWork(path.join(dir, 'wt')), snapshot: async () => ({ tree: 't', head }) }
    const chats = new CentralChats({ dir, runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app })
    chats.wakeMs = 5
    chats.memory = async () => ({ free: 0.9, total: 32 * 1024 ** 3 })
    return chats
  }
  const wakes = () => seen.filter((s) => s.central).map((s) => s.prompt)
  const rest = () => new Promise((r) => setTimeout(r, 60))
  /** 중앙이 연 하위 대화의 첫 차례가 끝나 중앙이 한 번 깨어난 뒤 (중앙의 말 2번) */
  const make = async (role: 'project' | 'app' = 'project') => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-kidturn-'))
    dirs.push(dir)
    const chats = open(dir), c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const kid = await chats.openKid(role === 'app' ? { role, title: '일', task: '해' } : { role, project: 'chiral', title: '일', task: '해' })
    await vi.waitFor(() => { expect(wakes()).toHaveLength(2); expect(chats.get(c.id).state).toBe('idle') })
    const typed = async (text: string, state = 'idle') => {
      chats.send(kid.id, { text, typed: true } as Parameters<typeof chats.send>[1])
      await vi.waitFor(() => expect(chats.get(kid.id).state).toBe(state))
      await rest()
    }
    return { chats, c, kid, typed, dir }
  }
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; release = undefined; head = 'h1' })

  it('사용자가 직접 쓴 말로 시작된 차례의 끝은 깨우지 않고, 사용자가 중앙에 말할 때 함께 싣는다', async () => {
    const { chats, c, kid, typed } = await make()
    await typed('이건 왜 그래?')
    expect(wakes()).toHaveLength(2)
    chats.talk('어때?')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(wakes().at(-1)).toMatch(new RegExp(`- ${kid.id}[^]*ended its turn[^]*\\[The user writes:\\]\n어때\\?$`))
    chats.stopAll()
  })

  it('조용한 끝은 다른 깨우기에 함께 실린다', async () => {
    const { chats, typed } = await make()
    await typed('이건 왜 그래?')
    const other = await chats.openKid({ role: 'project', project: 'chiral', title: '다른 일', task: '해' })
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    expect(wakes()[2]).toContain('"일"')
    expect(wakes()[2]).toContain(other.id)
    chats.stopAll()
  })

  it('조용한 끝은 앱이 다시 켜져도 남고, 그것만으로는 깨우지 않는다', async () => {
    const { chats, kid, typed, dir } = await make()
    await typed('이건 왜 그래?')
    chats.stopAll()
    const again = open(dir)
    again.resumeRestarted()
    await rest()
    expect(wakes()).toHaveLength(2)
    again.talk('어때?')
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    expect(wakes()[2]).toMatch(new RegExp(`- ${kid.id}[^]*ended its turn`))
    again.stopAll()
  })

  it('중앙이 보낸 말로 시작된 차례는 깨운다', async () => {
    const { chats, kid } = await make()
    chats.sendKid(kid.id, '더 해')
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    chats.stopAll()
  })

  it.each(['사용자 먼저', '중앙 먼저'])('중앙과 사용자의 말이 섞인 차례는 깨운다 (%s)', async (order) => {
    const { chats, kid } = await make()
    const user = (text: string) => chats.send(kid.id, { text, typed: true } as Parameters<typeof chats.send>[1])
    if (order === '사용자 먼저') user('[hold] 해'); else chats.sendKid(kid.id, '[hold] 해')
    await vi.waitFor(() => expect(release).toBeDefined())
    if (order === '사용자 먼저') chats.sendKid(kid.id, '이것도'); else user('이것도')
    release!()
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    chats.stopAll()
  })

  it('앱이 시작한 차례는 깨운다', async () => {
    const { chats, kid, typed } = await make()
    await typed('이건 왜 그래?')
    chats.resume(kid.id, true) // 「이어 하기」: 화면에서 눌렀어도 글은 앱의 것
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    chats.stopAll()
  })

  it('오류로 멈춘 차례는 깨운다', async () => {
    const { chats, typed } = await make()
    await typed('[fail]', 'error')
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    chats.stopAll()
  })

  it('보고에 남은 일이 적힌 차례는 깨운다', async () => {
    const { chats, typed } = await make()
    await typed('[todo]')
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    expect(wakes()[2]).toContain('다른 대화에 알리기')
    chats.stopAll()
  })

  it('앱 고치기: 새 커밋이 생긴 차례는 깨우고, 없으면 깨우지 않는다', async () => {
    const { chats, typed } = await make('app')
    await typed('이건 왜 그래?')
    expect(wakes()).toHaveLength(2)
    await typed('[commit]')
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    chats.stopAll()
  })

  it('프로젝트 대화: 명령으로 커밋한 차례는 깨운다', async () => {
    const { chats, typed } = await make()
    await typed('[bash-commit]')
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    chats.stopAll()
  })

  it('누가 시작했는지 모르는 말(표시 없음)로 시작된 차례는 깨운다', async () => {
    const { chats, kid } = await make()
    chats.send(kid.id, { text: '해' })
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    chats.stopAll()
  })

  it('보고를 다시 부탁한 차례는 원래 시작한 쪽을 따른다', async () => {
    const { chats, kid, typed } = await make()
    await typed('[bare]')
    await vi.waitFor(() => { expect(chats.get(kid.id).items.filter((i) => i.kind === 'user' && i.nudge)).toHaveLength(1); expect(chats.get(kid.id).state).toBe('idle') })
    await rest()
    expect(wakes()).toHaveLength(2)
    chats.sendKid(kid.id, '[bare]')
    await vi.waitFor(() => expect(wakes()).toHaveLength(3))
    expect(wakes()[2]).toContain('report missing')
    chats.stopAll()
  })

  it('아직 보내지 않은 중앙의 차례 끝을 뒤의 조용한 끝이 덮지 않는다', async () => {
    const { chats, kid, typed } = await make()
    chats.wakeMs = 60_000
    chats.sendKid(kid.id, '더 해')
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    await typed('이건 왜 그래?')
    expect(chats.flushWakes()).toBe(true)
    chats.stopAll()
  })
})

describe('판정 (순수 함수)', () => {
  const at = '2026-12-28T00:00:00.000Z', later = '2026-12-28T00:01:00.000Z'
  const chat = (o: Partial<Stored> = {}) => ({ rid: 'chiral', state: 'idle', items: [{ kind: 'user', at, text: 'x' }], turnFrom: { user: true, at }, ...o }) as Stored
  const step = (summary: string): Stored['items'] => [{ kind: 'user', at, text: 'x' }, { kind: 'step', at: later, tool: 'Bash', summary }]

  it('탈 없이 끝난 사용자의 차례만 조용하다. 모르는 차례 · 새 PR · 다시 올림 · 오류 · 한도 · 잘린 앞은 아니다', () => {
    expect(quietEnd(chat())).toBe(true)
    expect(quietEnd(chat({ turnFrom: undefined }))).toBe(false)
    expect(quietEnd(chat({ pr: { number: 7, url: 'u' } }))).toBe(false)
    expect(quietEnd(chat({ pr: { number: 7, url: 'u' }, ciSince: later, turnFrom: { user: true, at, pr: 7, ci: at } }))).toBe(false)
    expect(quietEnd(chat({ items: [{ kind: 'user', at, text: 'x' }, { kind: 'error', at: later, text: 'limit' }] }))).toBe(false)
    expect(quietEnd(chat({ jobs: [{ id: 'l', state: 'running', limit: {} }] as unknown as NonNullable<Stored['jobs']> }))).toBe(false)
    expect(quietEnd(chat({ items: [{ kind: 'text', at: later, text: 'x' }] }))).toBe(false)
    expect(quietEnd(chat({ rid: '_app' }))).toBe(false) // 커밋을 견줄 수 없음
  })

  it('사용자가 멈춘 차례는 조용하고, 그 밖의 멈춤은 깨운다', () => {
    expect(quietEnd(chat({ state: 'stopped', stoppedBy: 'user' }))).toBe(true)
    expect(quietEnd(chat({ state: 'stopped' }))).toBe(false)
  })

  it('프로젝트의 커밋: 커밋 명령 · 잘린 명령 · 노트 고침은 커밋으로 보고, 읽는 명령은 아니다', () => {
    expect(quietEnd(chat({ items: step('git log --oneline') }))).toBe(true)
    expect(quietEnd(chat({ items: step('git -C . commit -m x') }))).toBe(false)
    expect(quietEnd(chat({ items: step('python long…') }))).toBe(false)
    expect(quietEnd(chat({ items: [{ kind: 'user', at, text: 'x' }, { kind: 'edit', at: later, file: 'n.md', parts: [], added: 1, removed: 0 }] }))).toBe(false)
  })

  it('앞의 일이 남아 있으면 새 차례로 치지 않는다', () => {
    const typed = { typed: true } as const
    expect(turnFromOf(chat({ turnFrom: undefined }), typed, false).user).toBe(true)
    for (const o of [{ state: 'running' }, { pending: [{ prompt: 'x' }] }, { reportLater: true }] satisfies Partial<Stored>[])
      expect(turnFromOf(chat({ ...o, turnFrom: { user: false, at } }), typed, false).user).toBe(false)
    expect(turnFromOf(chat({ turnFrom: undefined }), typed, true).user).toBe(false)
    expect(turnFromOf(chat({ state: 'running' }), typed, false)).toEqual({ user: true, at })
  })

  it('보고에서 중앙이 할 일 찾기', () => {
    for (const r of [undefined, '- 결론: 끝', '- 남은 일: 없음', '- **남은 일.** 없음', '- **남은 일:** 없음.\n- 불편했던 점: 느림', '- 남은 일:\n  - 없음']) expect(centralTodo(r), r).toBe(false)
    for (const r of ['- 남은 일: PR 합치기', '- 남은 일:\n  - 알리기', '- **남은 일.** 알리기', '- 남은 일: 없음. 중앙이 합치면 됨', '- 결론: 중앙에 물음', '- Next: tell the user', `- 결론: ${'가'.repeat(2000)}`]) expect(centralTodo(r), r).toBe(true)
  })
})
