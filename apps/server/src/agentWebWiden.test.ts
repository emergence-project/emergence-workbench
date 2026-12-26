// 도는 차례에 「자동」으로 바꾸거나 웹 보기 카드의 「늘」을 누르면 그 자리에서 공개 사이트를 더 묻지 않는다 (12/27 피드백 「인터넷 보는 것은 문제 없지 않아?」)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it, vi } from 'vitest'
import { autoOf } from '@rw/core'
import { AgentChats, type AgentRunner } from './agentChats.js'

type Mode = 'ask' | 'plan' | 'edit' | 'auto'
/** 차례 하나를 연 채로 두고, 시험이 도구를 하나씩 부른다 */
async function open(mode: Mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-web-'))
  let use: Parameters<AgentRunner>[0]['canUseTool'] | undefined, end = () => {}
  const runner: AgentRunner = async function* (input) {
    use = input.canUseTool
    yield { type: 'session', id: 's' }
    await new Promise<void>((r) => { end = r })
    yield { type: 'result', ok: true }
  }
  const chats = new AgentChats({ dir, runner, limit: 1, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
  const { id } = chats.create({ rid: 'p', text: '찾아 줘', mode, write: 'notes' })
  await vi.waitFor(() => expect(use).toBeDefined())
  const asks = () => chats.get(id).items.flatMap((i) => (i.kind === 'ask' ? [i] : []))
  return {
    chats, id, asks,
    /** 부른 뒤 카드가 떴으면 answer로 답한다. 카드가 떴는지 돌려준다 */
    call: async (tool: string, input: Record<string, unknown>, answer: 'allow' | 'always' | 'deny' = 'deny') => {
      const before = asks().length
      let settled = false
      const got = use!(tool, input).finally(() => { settled = true })
      await vi.waitFor(() => expect(settled || asks().length > before).toBe(true))
      const card = asks()[before]
      if (card) chats.answer(id, card.id, answer)
      const { allow } = await got
      return { asked: !!card, allow }
    },
    net: (host: string) => ['SandboxNetworkAccess', { host }] as const,
    done: async () => { end(); await vi.waitFor(() => expect(chats.get(id).state).toBe('idle')); chats.stopAll() },
  }
}
const passed = { asked: false, allow: true }

it('편집 자동으로 연 차례를 도중에 「자동」으로 바꾸면 공개 사이트 · 웹 검색을 바로 묻지 않는다', async () => {
  const h = await open('edit')
  expect(await h.call(...h.net('arxiv.org'))).toEqual({ asked: true, allow: false })
  h.chats.settings(h.id, { mode: 'auto' })
  expect(await h.call(...h.net('arxiv.org'))).toEqual(passed)
  expect(await h.call('WebSearch', { query: 'x' })).toEqual(passed)
  await h.done()
})

it('접속 카드의 「늘」은 「웹 보기」를 켠다: 다른 공개 사이트도 묻지 않고, 「자동」으로 바꿔도 다시 묻지 않는다', async () => {
  const h = await open('edit')
  expect(await h.call(...h.net('github.com'), 'always')).toEqual({ asked: true, allow: true })
  expect(autoOf(h.chats.get(h.id))).toEqual({ read: true, run: false, web: true })
  expect(await h.call(...h.net('arxiv.org'))).toEqual(passed)
  h.chats.settings(h.id, { mode: 'auto' })
  expect(await h.call(...h.net('pypi.org'))).toEqual(passed)
  await h.done()
})

it('내부 네트워크의 다른 기기는 「자동」으로 바꾼 뒤에도 묻고, 이 컴퓨터는 카드 없이 막는다', async () => {
  const h = await open('edit')
  h.chats.settings(h.id, { mode: 'auto' })
  expect(await h.call(...h.net('192.168.77.2'), 'allow')).toEqual({ asked: true, allow: true })
  expect(await h.call(...h.net('192.168.77.2'))).toEqual({ asked: true, allow: false })
  expect(await h.call(...h.net('localhost'))).toEqual({ asked: false, allow: false })
  await h.done()
})

it('페이지 읽기도 이 컴퓨터 · 내부 네트워크는 매번 묻는다: 「자동」으로 연 대화, 접속 카드의 「늘」 뒤', async () => {
  const auto = await open('auto'), edit = await open('edit')
  expect(await edit.call(...edit.net('github.com'), 'always')).toEqual({ asked: true, allow: true })
  for (const h of [auto, edit]) {
    expect(await h.call('WebFetch', { url: 'https://arxiv.org/abs/1' })).toEqual(passed)
    for (const url of ['http://192.168.77.2/', 'http://printer.local./', 'http://localhost:5174/', 'http://2130706433/', 'http://[::1]/', 'http://router/']) {
      expect(await h.call('WebFetch', { url }, 'allow'), url).toEqual({ asked: true, allow: true })
      expect(await h.call('WebFetch', { url }), url).toEqual({ asked: true, allow: false })
    }
    expect(h.asks().at(-1)).toMatchObject({ does: 'outside', once: true })
    await h.done()
  }
})

it('계획 먼저로 연 차례도 「자동」으로 바꾸면 공개 사이트를 바로 묻지 않는다', async () => {
  const h = await open('plan')
  expect((await h.call(...h.net('arxiv.org'))).asked).toBe(true)
  h.chats.settings(h.id, { mode: 'auto' })
  expect(await h.call(...h.net('arxiv.org'))).toEqual(passed)
  await h.done()
})

it('좁히면 도는 차례에서도 바로 묻는다: 자동 → 편집 자동, 「웹 보기」만 끔', async () => {
  const h = await open('auto')
  expect(await h.call(...h.net('arxiv.org'))).toEqual(passed)
  h.chats.settings(h.id, { auto: { read: true, run: true, web: false } })
  expect((await h.call(...h.net('arxiv.org'))).asked).toBe(true)
  h.chats.settings(h.id, { mode: 'auto' })
  expect(await h.call(...h.net('arxiv.org'))).toEqual(passed)
  h.chats.settings(h.id, { mode: 'edit' })
  expect((await h.call(...h.net('arxiv.org'))).asked).toBe(true)
  await h.done()
})

it('묻기로 연 차례를 「자동」으로 바꾼 뒤 읽기 카드의 「늘」을 눌러도 「웹 보기」는 꺼지지 않는다', async () => {
  const h = await open('ask')
  h.chats.settings(h.id, { mode: 'auto' })
  expect((await h.call('Bash', { command: 'ls' }, 'always')).asked).toBe(true)
  expect(await h.call(...h.net('arxiv.org'))).toEqual(passed)
  await h.done()
})
