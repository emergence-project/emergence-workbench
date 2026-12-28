// 입력란의 /compact (12/2 피드백 19:24): 중앙에서 /compact가 압축되지 않고 글로 갔다(앱이 하위 대화 요약 · 안내를 앞에 붙였다).
// 명령은 어느 Claude 대화에서든 글 그대로 홀로 한 차례로 가고, Codex · Gemini 대화는 받지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { AgentChats, type AgentRunner, type RunEvent, type RunInput } from './agentChats.js'
import { CentralChats } from './agentCentral.js'
import { refuseCommand, turnOf } from './agentPrompts.js'
import { compactions } from './centralFresh.js'
import { sampleAppWork } from './appWorktree.js'

const dirs: string[] = []
const tmp = (name: string) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), name)); dirs.push(d); return d }
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

/** 열어 두는 가짜 에이전트: 받은 지시마다 한 차례. /compact면 실제 SDK처럼 압축 경계를 낸다. 「wait」는 gate가 풀릴 때까지 차례를 붙든다 */
function liveRunner(seen: RunInput[], prompts: string[], gates: (() => void)[]): AgentRunner {
  return async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    const turn = async function* (prompt: string): AsyncIterable<RunEvent> {
      prompts.push(prompt)
      if (prompt === '/compact') yield { type: 'compact', auto: false, before: 120_000, after: 8_000 }
      else if (prompt.endsWith('wait')) await new Promise<void>((r) => { gates.push(r); input.signal.addEventListener('abort', () => r(), { once: true }) })
      else yield { type: 'text', text: `got ${prompt.split('\n').at(-1)}` }
      yield { type: 'result', ok: true }
    }
    yield* turn(input.prompt)
    if (!input.inbox) return
    for await (const x of input.inbox) yield* turn(x.prompt)
  }
}

describe('줄 선 지시의 차례 (turnOf)', () => {
  it('명령은 홀로, 그 앞의 지시들은 함께, 명령이 없으면 모두', () => {
    const img = { type: 'image/png' as const, data: 'aGk=' }
    expect(turnOf([{ prompt: 'a', images: [img] }, { prompt: 'b', typed: true }])).toEqual({ prompt: 'a\n\nb', images: [img], typed: true, rest: [] })
    expect(turnOf([{ prompt: '/compact' }, { prompt: 'b' }])).toMatchObject({ prompt: '/compact', rest: [{ prompt: 'b' }] })
    expect(turnOf([{ prompt: 'a' }, { prompt: '/context' }, { prompt: 'b' }])).toMatchObject({ prompt: 'a', rest: [{ prompt: '/context' }, { prompt: 'b' }] })
    expect(turnOf([{ prompt: '/compactly' }, { prompt: 'b' }]).rest).toEqual([])
  })
  it('기록에 단 글(apart)도 홀로 한 차례 (12/28)', () => {
    const one = { prompt: 'm1', apart: true as const }, two = { prompt: 'm2', apart: true as const }
    expect(turnOf([one, two, { prompt: 'b' }])).toMatchObject({ prompt: 'm1', rest: [two, { prompt: 'b' }] })
    expect(turnOf([{ prompt: 'a' }, { prompt: 'b' }, one])).toMatchObject({ prompt: 'a\n\nb', rest: [one] })
  })
  it('Codex · Gemini 대화에 입력란이 보낸 /compact · /context는 까닭과 함께 거절한다', () => {
    expect(() => refuseCommand('codex', ' /compact ')).toThrow(/Claude/)
    expect(() => refuseCommand('gemini', '/context')).toThrow(/Claude/)
    expect(() => refuseCommand('claude-code', '/compact')).not.toThrow()
    expect(() => refuseCommand('codex', '/compactly')).not.toThrow()
  })
})

describe('프로젝트 대화의 /compact', () => {
  it('일하는 중에 보내도 그 차례에 섞지 않고 다음 차례에 홀로 넘긴다', async () => {
    const dir = tmp('rw-compact-')
    const seen: RunInput[] = [], prompts: string[] = [], gates: (() => void)[] = []
    const chats = new AgentChats({ dir, runner: liveRunner(seen, prompts, gates), limit: 3, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const c = chats.create({ rid: 'p', text: 'wait' })
    await vi.waitFor(() => expect(gates).toHaveLength(1))
    chats.send(c.id, { text: '/compact', images: [{ type: 'image/png', data: 'aGk=' }] })
    chats.send(c.id, { text: '이어서' })
    // 줄 선 지시 둘(「다음에 보냄」): 명령은 그 차례에 넘기지 않았다
    expect(chats.get(c.id).items.filter((i) => i.kind === 'user' && i.queued)).toHaveLength(2)
    expect(prompts).toEqual(['wait'])
    gates[0]!()
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    await vi.waitFor(() => expect(prompts).toEqual(['wait', '/compact', '이어서']))
    // 명령은 그림 없이 글 그대로
    expect(seen.find((s) => s.prompt === '/compact')!.images).toBeUndefined()
    expect(compactions(chats.get(c.id).items).count).toBe(1)
    chats.stopAll()
  })
})

describe('중앙 대화의 /compact', () => {
  const make = (seen: RunInput[], prompts: string[]) => {
    const dir = tmp('rw-central-compact-')
    return new CentralChats({ dir, runner: liveRunner(seen, prompts, []), limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')), settings: () => DEFAULT_AGENT_SETTINGS })
  }

  it('하위 대화 요약 · 안내를 앞에 붙이지 않고 /compact 그대로 넘겨, 압축되고 「압축 n번」에 센다 (입력란 · 「지금 압축」 모두 이 길)', async () => {
    const seen: RunInput[] = [], prompts: string[] = []
    const chats = make(seen, prompts)
    // 중앙이 아직 없으면 압축할 것이 없다: 중앙을 열지 않는다
    expect(() => chats.talk('/compact')).toThrow(/앞 내용|earlier/)
    expect(seen).toHaveLength(0)
    const c = chats.talk('안녕')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(prompts[0]).not.toBe('안녕') // 첫 말에는 안내 · 요약이 붙는다
    chats.send(c.id, { text: ' /compact ' })
    await vi.waitFor(() => expect(prompts.at(-1)).toBe('/compact'))
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(compactions(chats.get(c.id).items).count).toBe(1)
    expect(chats.get(c.id).items.filter((i) => i.kind === 'user').at(-1)).toMatchObject({ text: ' /compact ' })
    // 다음 사용자 말에는 요약이 다시 붙는다
    chats.talk('다음')
    await vi.waitFor(() => expect(prompts.at(-1)?.endsWith('다음')).toBe(true))
    expect(prompts.at(-1)).not.toBe('다음')
    chats.stopAll()
  })
})
