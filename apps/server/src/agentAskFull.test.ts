// 답할 카드의 명령 전문 (12/23 피드백 14:01): 300자에서 잘린 명령을 화면에는 끝까지 건네고, 저장된 카드는 그대로 둔다. 명령은 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { cutCommand, fullSummary, wireItem } from './agentAskFull.js'
import { AgentChats, type RunEvent, type RunInput } from './agentChats.js'

const long = `rm notes/a.md\n${'echo 0123456789\n'.repeat(40)}rm notes/last.md`
const cut = `${long.slice(0, 300)}…`

describe('잘린 명령 채우기', () => {
  it('열쇠의 명령이 요약과 같은 글로 시작할 때만 채운다 (줄바꿈 그대로)', () => {
    for (const k of ['delete', 'outside', 'unread', 'secret', 'Bash']) expect(fullSummary(cut, `${k}:${long}`), k).toBe(long)
    expect(fullSummary('ls', 'outside:ls')).toBe('ls')
    expect(fullSummary('echo …', 'outside:echo …')).toBe('echo …')
    expect(fullSummary(cut, 'outside:다른 명령')).toBe(cut)
    // 실행 카드의 열쇠에는 명령이 없다 (cutCommand가 따로 적는다)
    expect(fullSummary(cut, 'run:python3')).toBe(cut)
    expect(fullSummary(cut, undefined)).toBe(cut)
  })
  it('답한 카드는 그대로 둔다', () => {
    const card = { kind: 'ask' as const, at: '2026-12-23T00:00:00Z', id: 'a', tool: 'Bash', summary: cut }
    const meta = { a: { key: `delete:${long}` } }
    expect(wireItem(card, meta)).toMatchObject({ summary: long })
    expect(wireItem({ ...card, answer: 'allow' as const }, meta)).toMatchObject({ summary: cut })
    expect(card.summary).toBe(cut)
  })
  it('열쇠에 명령이 없는 실행 카드만 명령을 따로 적는다', () => {
    for (const k of ['run:python3', 'edit', 'read', 'web']) expect(cutCommand(cut, k, { command: long }), k).toBe(long)
    expect(cutCommand(cut, `delete:${long}`, { command: long })).toBeUndefined()
    expect(cutCommand('ls', 'run:ls', { command: 'ls' })).toBeUndefined()
    expect(cutCommand('다른 요약…', 'run:python3', { command: long })).toBeUndefined()
    expect(cutCommand('notes/a.md', 'edit', {})).toBeUndefined()
    const card = { kind: 'ask' as const, at: '2026-12-23T00:00:00Z', id: 'a', tool: 'Bash', summary: cut }
    expect(wireItem(card, { a: { key: 'run:python3', cmd: long } })).toMatchObject({ summary: long })
  })
  const run = `python3 code/run.py ${'--degree 5 '.repeat(40)}--last`
  it.each([['삭제', long, /^delete:/, false], ['실행', run, /^run:/, true]])('대화를 읽으면 답할 %s 카드에 명령이 끝까지 있고, 저장된 파일에는 잘린 요약이 남는다. 답하면 짧은 요약으로 돌아간다', async (_, long, key, apart) => {
    const cut = `${long.slice(0, 300)}…`
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ask-full-'))
    const runner = async function* (input: RunInput): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's' }
      const d = await input.canUseTool('Bash', { command: long })
      yield { type: 'text', text: d.allow ? 'ran' : 'declined' }
      yield { type: 'result', ok: true }
    }
    const chats = new AgentChats({ dir, runner, limit: 1, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const c = chats.create({ rid: 'p', text: 'go' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('waiting'))
    const card = () => chats.get(c.id).items.find((i) => i.kind === 'ask')!
    expect(card()).toMatchObject({ summary: long })
    await vi.waitFor(() => {
      const stored = JSON.parse(fs.readFileSync(path.join(dir, `${c.id}.json`), 'utf8'))
      expect(stored.items.find((i: { kind: string }) => i.kind === 'ask').summary).toBe(cut)
      const [meta] = Object.values(stored.askMeta as Record<string, { key: string; cmd?: string }>)
      expect(meta?.key).toMatch(key)
      expect(meta?.cmd).toBe(apart ? long : undefined)
    })
    chats.answer(c.id, (card() as { id: string }).id, 'deny')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(card()).toMatchObject({ summary: cut, answer: 'deny' })
    chats.stopAll()
    await new Promise((ok) => setTimeout(ok, 50))
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
