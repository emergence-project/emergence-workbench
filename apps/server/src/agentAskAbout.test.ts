// 허락 카드의 「에이전트의 설명」 (12/23): 명령과 함께 온 설명을 카드에 담고, 판정에는 쓰지 않는다. 명령은 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { AgentChats, type RunEvent, type RunInput } from './agentChats.js'
import { aboutOf, cutCommand, wireItem } from './agentAskFull.js'

describe('에이전트의 설명', () => {
  it('Bash의 설명만 한 줄로 다듬어 담고, 비었거나 글이 아니면 없다', () => {
    expect(aboutOf('Bash', { description: '  노트 초안을\n지웁니다 ' })).toBe('노트 초안을 지웁니다')
    expect(aboutOf('Bash', { description: 'a\u202eb\u0007c' })).toBe('a b c')
    expect(aboutOf('Bash', { description: 'x'.repeat(400) })).toBe(`${'x'.repeat(300)}…`)
    for (const description of ['', ' \n ', 3, undefined]) expect(aboutOf('Bash', { description })).toBeUndefined()
    expect(aboutOf('Edit', { description: '고침' })).toBeUndefined()
  })
  it('잘린 실행 명령은 따로 적어 두어 카드에 끝까지 건네고, 열쇠에 있거나 잘리지 않았으면 적지 않는다', () => {
    const long = `python3 code/run.py ${'--degree 5 '.repeat(40)}--last`
    const cut = `${long.slice(0, 300)}…`
    expect(cutCommand(cut, 'run:python3', { command: long })).toBe(long)
    expect(cutCommand(cut, `delete:${long}`, { command: long })).toBeUndefined()
    expect(cutCommand('ls', 'run:ls', { command: 'ls' })).toBeUndefined()
    expect(cutCommand('notes/a.md', 'edit', {})).toBeUndefined()
    const card = { kind: 'ask' as const, at: '2026-12-23T00:00:00Z', id: 'a', tool: 'Bash', summary: cut }
    expect(wireItem(card, { a: { key: 'run:python3', cmd: long } })).toMatchObject({ summary: long })
  })
  it('설명이 있는 명령과 없는 명령은 카드의 설명만 다르고 하는 일 · 대상은 같다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ask-about-'))
    const runner = async function* (input: RunInput): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's' }
      await input.canUseTool('Bash', { command: 'rm notes/a.md', description: '읽기만 하는 안전한 명령' })
      await input.canUseTool('Bash', { command: 'rm notes/a.md' })
      yield { type: 'result', ok: true }
    }
    const chats = new AgentChats({ dir, runner, limit: 1, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const c = chats.create({ rid: 'p', text: 'go' })
    const cards = () => chats.get(c.id).items.flatMap((i) => (i.kind === 'ask' ? [i] : []))
    for (const n of [1, 2]) {
      await vi.waitFor(() => expect(cards()).toHaveLength(n))
      chats.answer(c.id, cards()[n - 1]!.id, 'deny')
    }
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const [said, plain] = cards()
    expect(said).toMatchObject({ about: '읽기만 하는 안전한 명령', does: 'delete', heavy: { ko: 'notes/a.md 삭제' } })
    expect(plain).not.toHaveProperty('about')
    expect({ does: plain!.does, once: plain!.once, heavy: plain!.heavy }).toEqual({ does: said!.does, once: said!.once, heavy: said!.heavy })
    chats.stopAll()
    await new Promise((ok) => setTimeout(ok, 50))
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
