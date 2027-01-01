// 대화 백업 (명세 186 PR 1): 빠진 글 · 카드의 답 · 비밀 가리기 · 잃지 않기 · 수와 크기
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { appendOlder, olderFile } from './agentChatOlder.js'
import { MAX_ITEMS } from './agentChatsStored.js'
import { otherMachineChats, SharedChats, SHARE_ROOT, shareItems } from './agentShare.js'
import { packFile } from './agentTidy.js'
import { machineName } from './backup.js'
import { DELETED_DIR, goneChats, writeChats } from './chatBackup.js'

const at = '2027-01-01T00:00:00.000Z'
const tmps: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-backup-')); tmps.push(d); return d }
afterEach(() => { for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

const text = (i: number | string): ChatItem => ({ kind: 'text', at, text: `글 ${i}` })
const range = (n: number) => Array.from({ length: n }, (_, i) => text(i))
const seed = (dir: string, id: string, items: ChatItem[], more: object = {}) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({
  id, rid: 'p', title: `대화 ${id}`, agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium',
  claims: [], changed: [], todos: [], created: at, updated: at, items, ...more }))
/** 보관하며 줄을 압축해 둔 대화 (agentTidy.ts pack과 같은 꼴) */
const seedPacked = (dir: string, id: string, items: ChatItem[], more: object = {}) => {
  seed(dir, id, [], { archived: true, packed: items.length, ...more })
  fs.writeFileSync(packFile(dir, id), zlib.gzipSync(JSON.stringify(items)))
}
const open = (dir: string) => new SharedChats({ dir, runner: async function* () { /* 돌리지 않는다 */ }, limit: 1, readable: () => [], extraDirs: () => [], notify: () => {}, project: () => ({ repo: dir, title: 'p' }) })
const ask = (more: Partial<Extract<ChatItem, { kind: 'ask' }>>): ChatItem => ({ kind: 'ask', at, id: 'a1', tool: 'x', summary: 's', answer: 'allow', ...more })
const mine = (copy: string) => path.join(copy, SHARE_ROOT, 'mini')

describe('올릴 대화', () => {
  it('400줄이 넘는 대화도, 보관해 압축한 대화도 처음부터 끝까지 올린다', async () => {
    const dir = tmp(), n = MAX_ITEMS + 30
    seed(dir, 'c1', range(n)); seedPacked(dir, 'c2', range(n).slice(30), { trimmed: 30, olderFrom: 0 })
    appendOlder(olderFile(dir, 'c2'), range(30), 0)
    const chats = open(dir)
    chats.rename('c1', '하나') // 쓸 때 앞줄이 잘린다
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'c2.json'), 'utf8')).packed).toBe(MAX_ITEMS)
    const up = await chats.upload()
    for (const id of ['c1', 'c2']) {
      const older = up.older![id]!.trim().split('\n').map((l) => JSON.parse(l).it.text)
      expect([...older, ...JSON.parse(up.files[id]!).items.map((x: { text: string }) => x.text)]).toEqual(range(n).map((x) => (x.kind === 'text' ? x.text : '')))
    }
  })

  it('물음 · 계획 · 시안 카드에 한 답을 글로 올리고, 답하지 않은 카드와 명령의 허락 카드는 올리지 않는다', () => {
    const questions = [{ question: '어느 쪽?', options: [{ label: '가' }, { label: '나' }] }]
    const out = shareItems([
      ask({ questions, picked: { '어느 쪽?': '나' }, answeredAt: '2027-01-01T01:00:00.000Z' }),
      ask({ plan: '계획 글', answer: 'deny', note: '더 짧게' }),
      ask({ mockup: { files: ['a.png'], options: ['ㄱ안', 'ㄴ안'], q: '모양?' }, choice: 1 }),
      ask({ questions, answer: undefined }), ask({ plan: '지난 계획', expired: true }), ask({ summary: 'rm -rf x' }),
      { kind: 'step', at, tool: 'Read', summary: 'a.md' },
    ])
    expect(out.map((x) => (x.kind === 'text' ? [x.at, x.text] : x.kind))).toEqual([
      ['2027-01-01T01:00:00.000Z', '[물음에 한 답]\n어느 쪽? → 나'],
      [at, '[계획에 한 답]\n계획 글\n→ 진행하지 않음 · 더 짧게'],
      [at, '[시안에 한 답]\n모양? → ㄴ안'],
    ])
  })

  it('열쇠 · 토큰 · 달력 주소는 제목 · 본문 · 앞줄 · 카드의 답 어디에 있어도 올라가지 않고, 이 컴퓨터의 원본은 그대로다', async () => {
    const dir = tmp(), key = 'ghp_abcdefghijklmnopqrstuvwxyz0123', ics = 'https://example.com/private-0123456789abcdef0123/basic.ics'
    const secret = `${key} ${ics}`
    seed(dir, 'c1', [text(secret), ...range(MAX_ITEMS), { kind: 'user', at, text: secret }, ask({ plan: secret })], { title: secret })
    const chats = open(dir)
    chats.archive('c1', true); chats.archive('c1', false)
    const up = await chats.upload()
    expect(up.older!.c1).toContain('<secret>')
    const all = JSON.stringify(up)
    expect(all).not.toContain(key); expect(all).not.toContain(ics)
    expect(JSON.stringify([chats.get('c1').items, await chats.olderItems('c1'), chats.get('c1').title])).toContain(secret)
  })
})

describe('새 컴퓨터에서 읽기 (PR 2)', () => {
  const ids = (c: SharedChats) => c.listAll().map((r) => r.id).sort()
  /** 옛 컴퓨터가 백업한 사본과, 그것을 받은 이름이 machine인 빈 새 컴퓨터 */
  const moved = async (old: SharedChats, machine = machineName()) => {
    const copy = tmp(), dir = tmp()
    writeChats(copy, machine, await old.upload())
    const now = open(dir)
    now.shareDir = copy
    return { copy, dir, now }
  }

  it('이름이 같든 다르든 옛 대화가 보이고, 긴 대화의 앞부분까지 차례대로 읽고 찾는다', async () => {
    const dir = tmp(), n = MAX_ITEMS + 30
    seed(dir, 'c1', [{ kind: 'user', at, text: '맨 처음 말' }, { kind: 'user', at, text: '중앙의 말', relayed: true }, ...range(n)]); seed(dir, 'c2', range(2))
    const old = open(dir)
    old.rename('c1', '긴 대화')
    for (const machine of [machineName(), 'old-mini']) {
      const { now } = await moved(old, machine)
      expect(ids(now)).toEqual(['c1', 'c2'])
      const c = now.getAny('c1'), past = await now.olderItems('c1')
      expect(c).toMatchObject({ machine, archived: true, older: 32, trimmed: 32 })
      expect([...past, ...c.items].map((i) => (i.kind === 'text' ? i.text : ''))).toEqual(['', '', ...range(n).map((i) => (i.kind === 'text' ? i.text : ''))])
      expect(past.slice(0, 2)).toMatchObject([{ text: '맨 처음 말' }, { text: '중앙의 말', relayed: true }])
      expect(now.getAny('c2').older).toBeUndefined()
      expect((await now.findSaid('맨 처음')).map((h) => h.id)).toEqual(['c1'])
      await expect(now.olderItems('none')).rejects.toThrow('대화가 없음')
      expect(now.continueHere('c1').machine).toBeUndefined()
    }
  })

  it('이름이 같은 새 컴퓨터가 백업해도 옛 대화가 남아 보이고, 이 컴퓨터의 대화는 두 번 보이지 않는다', async () => {
    const dir = tmp()
    seed(dir, 'c1', range(2))
    const { copy, dir: mineDir, now } = await moved(open(dir))
    seed(mineDir, 'n1', range(1))
    const again = open(mineDir)
    again.shareDir = copy
    writeChats(copy, machineName(), await again.upload())
    expect(ids(again)).toEqual(['c1', 'n1'])
    expect(again.getAny('n1').machine).toBeUndefined()
    expect([...again.lostIds()]).toEqual(['c1'])
    // 지우면 맞추기가 _deleted/로 옮기기 전에도 되살아나지 않는다
    again.remove('n1')
    expect(fs.existsSync(path.join(copy, SHARE_ROOT, machineName(), 'n1.json'))).toBe(true)
    expect(ids(again)).toEqual(['c1'])
    expect(now.list()).toEqual([])
  })

  it('컴퓨터의 이름을 바꾼 적이 있어 같은 대화가 두 폴더에 있으면, 늦게 쓴 것 하나만 보인다', async () => {
    const later = '2027-01-02T00:00:00.000Z'
    for (const [mineAt, oldAt, from] of [[later, at, machineName()], [at, later, 'old-name'], [at, at, 'old-name']] as const) {
      const a = tmp(), b = tmp()
      seed(a, 'c1', [text('이 이름')], { updated: mineAt }); seed(b, 'c1', [text('옛 이름')], { updated: oldAt })
      const { copy, dir, now } = await moved(open(a))
      writeChats(copy, 'old-name', await open(b).upload())
      expect(now.listAll().map((r) => [r.id, r.machine])).toEqual([['c1', from]])
      expect(now.getAny('c1')).toMatchObject({ machine: from, items: [{ text: from === 'old-name' ? '글 옛 이름' : '글 이 이름' }] })
      expect(await now.findSaid('글')).toHaveLength(1)
      // 서버가 이 이름의 것을 골랐어도 목록에서 빠지지 않는다
      expect([...now.lostIds()]).toEqual(['c1'])
      // 이 컴퓨터에서 지운 대화는 옛 이름의 폴더에서도 되살아나지 않는다
      seed(dir, 'c1', [text('여기')])
      const here = open(dir)
      here.shareDir = copy
      here.remove('c1')
      expect(here.listAll()).toEqual([])
    }
  })

  it('이름이 같은 옛 컴퓨터의 대화에는 보관을 청하지 않고 까닭을 답한다 (청을 받을 컴퓨터가 없다)', async () => {
    const dir = tmp()
    seed(dir, 'c1', range(2))
    const { now } = await moved(open(dir))
    expect(() => now.archiveOrAsk('c1', '끝남')).toThrow('읽기만')
    expect((await now.upload()).files).toEqual({})
  })
})

describe('백업에서 잃지 않기', () => {
  it('압축해 둔 줄을 읽지 못하면 그 대화는 올리지 않아, 전에 올린 것이 남는다', async () => {
    const dir = tmp(), copy = tmp()
    seedPacked(dir, 'c1', range(3)); seed(dir, 'c2', range(3))
    const chats = open(dir)
    writeChats(copy, 'mini', await chats.upload())
    const before = fs.readFileSync(path.join(mine(copy), 'c1.json'), 'utf8')
    expect(JSON.parse(before).items).toHaveLength(3)
    for (const broken of ['broken', zlib.gzipSync('{}')]) {
      fs.writeFileSync(packFile(dir, 'c1'), broken)
      const up = await chats.upload()
      expect(Object.keys(up.files)).toEqual(['c2'])
      expect(writeChats(copy, 'mini', up).count).toBe(2)
      expect(fs.readFileSync(path.join(mine(copy), 'c1.json'), 'utf8')).toBe(before)
    }
  })

  it('사용자가 지운 대화는 백업에 남고, 다른 컴퓨터의 목록에는 나오지 않는다', async () => {
    const dir = tmp(), copy = tmp()
    seed(dir, 'c1', range(MAX_ITEMS + 1)); seed(dir, 'c2', range(1))
    const chats = open(dir)
    chats.rename('c1', '지울 대화')
    writeChats(copy, 'mini', await chats.upload())
    chats.remove('c1')
    expect(goneChats(dir)).toEqual(['c1'])
    expect(writeChats(copy, 'mini', await open(dir).upload())).toMatchObject({ count: 1, skipped: [] })
    expect(fs.readdirSync(path.join(mine(copy), DELETED_DIR)).sort()).toEqual(['c1.json', 'c1.older.jsonl'])
    expect(otherMachineChats(copy, 'book').map((c) => c.row.id)).toEqual(['c2'])
  })

  it('저장 공간을 정리하며 뺀 대화도 지운 것으로 적고, 다시 넣은 대화는 _deleted/로 옮기지 않는다', async () => {
    const dir = tmp(), copy = tmp(), here = () => fs.readdirSync(mine(copy)).sort(), sync = async () => { const up = await chats.upload(); writeChats(copy, 'mini', up); return up.gone }
    for (const id of ['c1', 'c2', 'c3']) seedPacked(dir, id, range(2), { packedConfirm: false })
    const chats = open(dir)
    await sync()
    const undo = chats.unlist('c1')
    expect(undo).toBeTypeOf('function'); expect(chats.unlist('c2')).toBeTypeOf('function'); expect(chats.unlist('c3')).toBeTypeOf('function')
    expect(goneChats(dir)).toEqual(['c1', 'c2', 'c3'])
    // 맞추기 전에 다시 넣었다: 정리를 되돌린 것(c1)과 휴지통에서 되살린 것(c2)
    undo!(); expect(chats.takeBack('c2')).toBe(true)
    expect(await sync()).toEqual(['c3'])
    expect(here()).toEqual([DELETED_DIR, 'c1.json', 'c2.json'])
    expect(fs.readdirSync(path.join(mine(copy), DELETED_DIR))).toEqual(['c3.json'])
    // 맞춘 뒤에 되살려도 목록으로 돌아온다
    expect(chats.takeBack('c3')).toBe(true)
    expect(await sync()).toEqual([])
    expect(here()).toEqual([DELETED_DIR, 'c1.json', 'c2.json', 'c3.json'])
  })

  it('파일 한도를 넘는 대화는 올리지 않고 알리며, 전에 올린 것을 둔다', () => {
    const copy = tmp()
    writeChats(copy, 'mini', { files: { a: '1', b: '2' } })
    expect(writeChats(copy, 'mini', { files: { a: '가나다', b: '3' } }, 8)).toEqual({ count: 2, bytes: 2, skipped: ['a'] })
    expect(fs.readFileSync(path.join(mine(copy), 'a.json'), 'utf8')).toBe('1')
    expect(fs.readFileSync(path.join(mine(copy), 'b.json'), 'utf8')).toBe('3')
  })

  it('저장소의 폴더가 바깥을 가리키는 링크여도 바깥에 쓰지 않는다', () => {
    const copy = tmp(), outside = tmp()
    fs.symlinkSync(outside, path.join(copy, SHARE_ROOT))
    writeChats(copy, 'mini', { files: { a: '1' } })
    expect(fs.readdirSync(outside)).toEqual([])
    expect(fs.existsSync(path.join(mine(copy), 'a.json'))).toBe(true)
  })
})
