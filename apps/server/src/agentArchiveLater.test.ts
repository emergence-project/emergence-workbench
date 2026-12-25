// 일하는 중인 대화를 「끝나면 보관」으로 고르기 (할 일 101)
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'

describe('끝나면 보관', () => {
  const dirs: string[] = [], made: CentralChats[] = [], seen: RunInput[] = []
  let release: (() => void) | undefined
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('[hold]')) await new Promise<void>((r) => { release = r; input.signal.addEventListener('abort', () => r()) })
    yield { type: 'text', text: input.prompt.includes('[ask]') ? '둘 가운데 어느 쪽으로 할까요?' : '끝' }
    yield input.prompt.includes('[fail]') ? { type: 'result', ok: false, error: 'API Error: 500' } : { type: 'result', ok: true }
  }
  const make = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-later-'))) => {
    if (!dirs.includes(dir)) dirs.push(dir)
    const chats: CentralChats = new CentralChats({ dir, runner: fake, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
    chats.wakeMs = 5; chats.talkMs = 5
    made.push(chats)
    return { chats, dir }
  }
  const idle = (chats: CentralChats, id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  const open = async (chats: CentralChats, text = '계산') => { const c = chats.create({ rid: 'chiral', text, title: text }); if (!text.includes('[')) await idle(chats, c.id); return c.id }
  afterEach(() => { release?.(); for (const c of made.splice(0)) c.stopAll(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; release = undefined })

  it('일하는 대화는 멈추지 않고 표시만 하고, 일이 끝난 뒤에 보관한다', async () => {
    const { chats } = make(), id = await open(chats, '[hold] 계산')
    await vi.waitFor(() => expect(release).toBeDefined())
    expect(() => chats.archive(id, true)).toThrow()
    expect(chats.archiveWhenDone(id, true)).toMatchObject({ state: 'running', archived: false, archiveLater: true })
    chats.tickArchiveLater()
    expect(chats.get(id)).toMatchObject({ state: 'running', archived: false })
    release!(); await idle(chats, id)
    chats.tickArchiveLater()
    expect(chats.get(id).archived).toBe(true)
    expect(chats.get(id).archiveLater).toBeUndefined()
    // 꺼내면 다시 넣지 않는다
    chats.archive(id, false); chats.tickArchiveLater()
    expect(chats.get(id).archived).toBe(false)
  })

  it('이미 끝난 대화는 바로 보관하고, 표시는 지울 수 있다', async () => {
    const { chats } = make(), done = await open(chats)
    expect(chats.archiveWhenDone(done, true).archived).toBe(true)
    const id = await open(chats, '[hold] 계산')
    await vi.waitFor(() => expect(release).toBeDefined())
    chats.archiveWhenDone(id, true)
    expect(chats.archiveWhenDone(id, false).archiveLater).toBeUndefined()
    release!(); await idle(chats, id)
    chats.tickArchiveLater()
    expect(chats.get(id).archived).toBe(false)
  })

  it('에이전트가 묻고 끝났거나 오류로 멈췄거나 확인 예약이 남았으면 보관하지 않고, 사용자가 멈추면 표시를 지운다', async () => {
    const { chats } = make()
    for (const [text, state] of [['[hold] [ask]', 'idle'], ['[hold] [fail]', 'error']] as const) {
      release = undefined
      const id = await open(chats, text)
      await vi.waitFor(() => expect(release).toBeDefined())
      chats.archiveWhenDone(id, true)
      release!(); await vi.waitFor(() => expect(chats.get(id).state).toBe(state))
      chats.tickArchiveLater()
      expect(chats.get(id)).toMatchObject({ archived: false, archiveLater: true })
    }
    const alarm = await open(chats)
    chats.setAlarm(alarm, { minutes: 10, check: '가' })
    expect(chats.archiveWhenDone(alarm, true)).toMatchObject({ archived: false, archiveLater: true })
    chats.tickArchiveLater()
    expect(chats.get(alarm).archived).toBe(false)
    release = undefined
    const id = await open(chats, '[hold]')
    await vi.waitFor(() => expect(release).toBeDefined())
    chats.archiveWhenDone(id, true)
    chats.stop(id, 'user')
    await vi.waitFor(() => expect(chats.get(id).state).toBe('stopped'))
    expect(chats.get(id).archiveLater).toBeUndefined()
  })
})
