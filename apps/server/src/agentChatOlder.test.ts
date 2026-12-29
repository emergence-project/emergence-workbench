import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { appendOlder, olderFile, readOlder } from './agentChatOlder.js'
import { MAX_ITEMS } from './agentChatsStored.js'
import { SharedChats } from './agentShare.js'
import { buildApp } from './app.js'
import { compactions } from './centralFresh.js'

// 12/26 사용자 승인: 긴 대화에서 잘린 앞부분도 펼쳐 본다. 앞으로 잘리는 줄부터 저장하고, 이미 지운 줄은 되살리지 못한다
const at = '2026-12-26T00:00:00.000Z'
const tmps: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-older-')); tmps.push(d); return d }
afterEach(() => { vi.restoreAllMocks(); for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

const text = (i: number): ChatItem => ({ kind: 'text', at, text: `글 ${i}` })
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => text(from + i))
const seed = (dir: string, items: ChatItem[], more: object = {}) => fs.writeFileSync(path.join(dir, 'c1.json'), JSON.stringify({
  id: 'c1', rid: 'p', title: '긴 대화', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium',
  claims: [], changed: [], todos: [], created: at, updated: at, items, ...more }))
const open = (dir: string) => new SharedChats({ dir, runner: async function* () { /* 돌리지 않는다 */ }, limit: 1, readable: () => [], extraDirs: () => [], notify: () => {}, project: () => ({ repo: dir, title: 'p' }) })
const words = (items: ChatItem[]) => items.map((x) => (x.kind === 'text' ? x.text : x.kind))

describe('긴 대화에서 잘린 앞줄', () => {
  it('잘리는 줄을 저장해 차례대로 돌려주고, 앱을 다시 켜도 이어서 쌓는다', async () => {
    const dir = tmp(); seed(dir, range(0, MAX_ITEMS + 3))
    let chats = open(dir); chats.rename('c1', '이름 하나')
    expect(chats.get('c1')).toMatchObject({ trimmed: 3, older: 3 })
    expect(words(await chats.olderItems('c1'))).toEqual(['글 0', '글 1', '글 2'])
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'c1.json'), 'utf8'))
    fs.writeFileSync(path.join(dir, 'c1.json'), JSON.stringify({ ...c, items: [...c.items, text(MAX_ITEMS + 3)] }))
    chats = open(dir); chats.rename('c1', '이름 둘')
    expect(words(await chats.olderItems('c1'))).toEqual(['글 0', '글 1', '글 2', '글 3'])
    expect(chats.get('c1').items).toHaveLength(MAX_ITEMS)
    expect(await chats.findSaid('글 2')).toEqual([{ id: 'c1', text: expect.stringMatching(/^글 2/) }])
  })

  // 12/28 피드백 「요약 횟수」: 마지막 400줄 안에서만 세어, 압축해도 오래된 것이 빠져 수가 그대로였다
  const compact: ChatItem = { kind: 'compact', at, auto: true, before: 9, after: 1 }
  const total = (c: { items: ChatItem[]; cutCompacts?: number }) => compactions(c).count
  it('압축이 앞줄과 함께 잘려도 횟수가 줄지 않고, 다시 켜도 같다', () => {
    const dir = tmp(); seed(dir, [compact, text(0), compact, ...range(1, MAX_ITEMS), compact])
    let chats = open(dir)
    expect(total(chats.get('c1'))).toBe(3)
    chats.rename('c1', '하나')
    expect(chats.get('c1')).toMatchObject({ trimmed: 3, cutCompacts: 2 })
    expect(total(chats.get('c1'))).toBe(3)
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'c1.json'), 'utf8'))
    fs.writeFileSync(path.join(dir, 'c1.json'), JSON.stringify({ ...c, items: [...c.items, text(1), compact] }))
    chats = open(dir); chats.rename('c1', '둘')
    expect(chats.get('c1').cutCompacts).toBe(2)
    expect(total(chats.get('c1'))).toBe(4)
  })

  it('횟수를 적기 전에 잘린 대화는 켤 때 저장한 앞줄에서 한 번 세어 적는다 (두 번 덧붙인 줄은 한 번)', () => {
    const dir = tmp(); seed(dir, [compact, text(3)], { trimmed: 43, olderFrom: 40 })
    appendOlder(olderFile(dir, 'c1'), [compact, { kind: 'text', at, text: '"kind":"compact"' }, compact], 40); appendOlder(olderFile(dir, 'c1'), [compact], 42)
    expect(total(open(dir).get('c1'))).toBe(3)
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'c1.json'), 'utf8')).cutCompacts).toBe(2)
    fs.rmSync(olderFile(dir, 'c1'))
    expect(total(open(dir).get('c1'))).toBe(3) // 적어 둔 수를 쓰고 다시 읽지 않는다
  })

  it('전에 지운 줄은 저장한 수에 세지 않는다', async () => {
    const dir = tmp(); seed(dir, range(0, MAX_ITEMS + 2), { trimmed: 40 })
    const chats = open(dir)
    expect(chats.get('c1').older).toBeUndefined()
    chats.rename('c1', '새 이름')
    expect(chats.get('c1')).toMatchObject({ trimmed: 42, older: 2 })
    expect(await chats.olderItems('c1')).toHaveLength(2)
  })

  it('저장하지 못하면 자르지 않고, 다음에 쓸 때 다시 한다', async () => {
    const dir = tmp(); seed(dir, range(0, MAX_ITEMS + 2)); fs.mkdirSync(olderFile(dir, 'c1'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined), chats = open(dir)
    chats.rename('c1', '하나'); chats.rename('c1', '둘')
    expect(chats.get('c1').items).toHaveLength(MAX_ITEMS + 2)
    expect(words(chats.get('c1').items).slice(0, 2)).toEqual(['글 0', '글 1'])
    expect(chats.get('c1').trimmed).toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
    fs.rmdirSync(olderFile(dir, 'c1')); chats.rename('c1', '셋')
    expect(words(await chats.olderItems('c1'))).toEqual(['글 0', '글 1'])
  })

  it('같은 줄을 두 번 덧붙였거나 반쪽으로 끊긴 줄이 있어도 읽고, 되돌리기 점은 뺀다', async () => {
    const file = olderFile(tmp(), 'c1')
    appendOlder(file, [text(0), text(1)], 0)
    fs.appendFileSync(file, '\n{"n":2,"it":{"ki')
    appendOlder(file, [text(1), { kind: 'user', at, text: '말', point: 'x' }], 1)
    const items = await readOlder(file)
    expect(words(items)).toEqual(['글 0', '글 1', 'user'])
    expect(JSON.stringify(items)).not.toContain('point')
    expect(await readOlder(olderFile(tmp(), 'none'))).toEqual([])
  })

  it('대화를 지우면 함께 지운다', () => {
    const dir = tmp(); seed(dir, range(0, MAX_ITEMS + 2))
    const chats = open(dir); chats.rename('c1', '새 이름')
    expect(fs.existsSync(olderFile(dir, 'c1'))).toBe(true)
    chats.remove('c1')
    expect(fs.readdirSync(dir).filter((f) => f.startsWith('c1'))).toEqual([])
  })

  it('화면만 부른다', async () => {
    const configDir = tmp(), dir = path.join(configDir, 'agent-chats'); fs.mkdirSync(dir); seed(dir, [text(9)], { trimmed: 1, olderFrom: 0 }); appendOlder(olderFile(dir, 'c1'), [text(0)], 0)
    const app = buildApp({ configDir }), url = '/api/agent-chats/c1/older'
    expect((await app.inject({ url })).json()).toEqual({ items: [text(0)] })
    expect((await app.inject({ url, headers: { 'x-rw-agent': 'claude-code' } })).statusCode).toBe(403)
    expect((await app.inject({ url: '/api/agent-chats/none/older' })).statusCode).toBe(404)
    await app.close()
  })
})
