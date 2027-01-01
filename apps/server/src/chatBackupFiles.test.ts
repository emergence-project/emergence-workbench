// 대화에 붙인 그림과 파일의 백업 (명세 186 PR 5, C11): 10MB 이하만 한 번 올리고, 다른 컴퓨터에서 보고 이어 간다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ChatItem, ImageIn } from '@rw/core/contract/agentChats'
import { appendOlder, olderFile } from './agentChatOlder.js'
import { userItem } from './agentChatsBase.js'
import { SharedChats, SHARE_ROOT, shareItems } from './agentShare.js'
import { machineName } from './backup.js'
import { DELETED_DIR, writeChats } from './chatBackup.js'
import { BACKUP_FILE_MAX, ChatUploads } from './chatUploads.js'

const at = '2027-01-01T00:00:00.000Z', ID = '2027-01-01-aaaa1111'
const tmps: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-chat-files-')); tmps.push(d); return d }
afterEach(() => { for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

const img = (body: string, name?: string, type: ImageIn['type'] = 'image/png'): ImageIn => ({ type, data: Buffer.from(body).toString('base64'), ...(name && { name }) })
const uploadsIn = (dir: string) => new ChatUploads(path.join(dir, 'up'), { make: () => undefined, at: (c) => path.join(dir, 'copies', c) })
const open = (dir: string, uploads?: ChatUploads) => new SharedChats({ dir, ...(uploads && { uploads }), runner: async function* () { /* 돌리지 않는다 */ }, limit: 1, readable: () => [], extraDirs: () => [], notify: () => {}, project: () => ({ repo: dir, title: 'p' }) })
const seed = (dir: string, items: ChatItem[], more: object = {}) => fs.writeFileSync(path.join(dir, `${ID}.json`), JSON.stringify({
  id: ID, rid: 'p', title: '대화', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium',
  claims: [], changed: [], todos: [], created: at, updated: at, items, ...more }))
/** 그림 둘과 파일 둘(하나는 10MB 초과)을 붙인 대화와, 그것을 백업한 개인 저장소 사본 */
async function backedUp(machine = 'old-mini') {
  const dir = tmp(), copy = tmp(), up = uploadsIn(dir)
  const small = up.add('표.csv', Buffer.from('1,2')), big = up.add('큰 자료.bin', Buffer.alloc(BACKUP_FILE_MAX + 1))
  const sent = up.take(ID, { text: '견주어 줘', images: [img('첫 그림', '격자 64.png'), img('둘째 그림', undefined, 'image/jpeg')], attach: [small, big].map((f) => ({ kind: 'upload' as const, ref: f.ref, label: f.name })) }).m
  const first = up.take(ID, { text: '앞부분', images: [img('앞 그림', '앞.png')] }).m
  appendOlder(olderFile(dir, ID), [userItem(first)], 0)
  seed(dir, [userItem(sent)], { trimmed: 1, olderFrom: 0 })
  const chats = open(dir, up), write = async () => writeChats(copy, machine, await chats.upload())
  return { dir, copy, up, chats, write, stored: await write(), files: path.join(copy, SHARE_ROOT, machine, `${ID}.files`) }
}
const list = (dir: string) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name.normalize('NFC')).sort()
const user = (it: ChatItem | undefined) => { if (it?.kind !== 'user') throw new Error('사용자 줄이 아니다'); return it }

describe('붙인 그림과 파일의 백업', () => {
  it('10MB 이하인 그림과 파일을 긴 대화의 앞부분 것까지 올리고, 더 큰 것은 이름만 남긴다. 다시 맞춰도 한 번만 쓴다', async () => {
    const { write, stored, files, copy } = await backedUp()
    expect(list(files)).toEqual(['picture.jpeg', 'picture.png', 'picture.png', '표.csv'])
    const json = fs.readFileSync(path.join(copy, SHARE_ROOT, 'old-mini', `${ID}.json`), 'utf8')
    expect(json).toContain('큰 자료.bin')
    expect(stored).toMatchObject({ count: 1, skipped: [] })
    expect(stored.bytes).toBeGreaterThan(Buffer.byteLength(json) + Buffer.byteLength('첫 그림둘째 그림앞 그림1,2') - 1)
    const one = path.join(files, fs.readdirSync(files)[0]!), before = fs.statSync(path.join(one, fs.readdirSync(one)[0]!)).mtimeMs
    expect(await write()).toEqual(stored)
    expect(fs.statSync(path.join(one, fs.readdirSync(one)[0]!)).mtimeMs).toBe(before)
  })

  it('새 컴퓨터에서 이름이 같든 다르든 그림이 보이고, 이어 간 새 대화에도 그림과 파일이 있다', async () => {
    for (const machine of ['old-mini', machineName()]) {
      const { copy } = await backedUp(machine), dir = tmp(), up = uploadsIn(dir), now = open(dir, up)
      now.shareDir = copy
      const it = user(now.getAny(ID).items[0]), past = user((await now.olderItems(ID))[0])
      expect(it).toMatchObject({ images: 2, imageNames: ['격자 64.png', ''], attach: [{ label: '표.csv' }, { label: '큰 자료.bin' }] })
      const read = (ref: string, id: string) => { const f = now.shownFile(ref, id); return f && fs.readFileSync(f, 'utf8') }
      expect(it.pics!.map((p) => read(p, ID))).toEqual(['첫 그림', '둘째 그림'])
      expect(read(past.pics![0]!, ID)).toBe('앞 그림')
      // 그림이 아닌 파일과 폴더 밖은 이 길로 내주지 않는다
      for (const ref of [`upload:${it.attach![0]!.ref.split('/').slice(-2).join('/')}`, 'upload:../../x/picture.png', 'upload:0123456789abcdef/picture.png']) expect(now.shownFile(ref, ID), ref).toBeUndefined()
      const next = now.continueHere(ID)
      expect(user(next.items[0]).pics!.map((p) => read(p, next.id))).toEqual(['첫 그림', '둘째 그림'])
      expect(list(up.folder(next.id))).toEqual(['picture.jpeg', 'picture.png', 'picture.png', '표.csv'])
    }
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('읽지 못하는 파일은 그것만 빠지고, 대화의 글과 나머지는 올라간다', async () => {
    const { dir, copy, chats } = await backedUp(), own = path.join(dir, 'up', ID)
    const [folder, file] = ['첫 그림', '둘째 그림'].map((body) => fs.readdirSync(own).map((d) => path.join(own, d)).find((d) => fs.readdirSync(d).some((f) => f.startsWith('picture') && fs.readFileSync(path.join(d, f), 'utf8') === body))!)
    const inner = path.join(file!, fs.readdirSync(file!)[0]!)
    fs.chmodSync(folder!, 0); fs.chmodSync(inner, 0)
    try {
      expect(writeChats(copy, 'again', await chats.upload())).toMatchObject({ count: 1, skipped: [] })
      expect(list(path.join(copy, SHARE_ROOT, 'again', `${ID}.files`))).toEqual(['picture.png', '표.csv'])
    } finally { fs.chmodSync(folder!, 0o700); fs.chmodSync(inner, 0o600) }
  })

  it('지운 대화의 파일도 백업에 남는다', async () => {
    const { copy, chats, write, files } = await backedUp('mini')
    chats.remove(ID)
    expect(await write()).toMatchObject({ count: 0, bytes: 0 })
    expect(fs.existsSync(files)).toBe(false)
    expect(list(path.join(copy, SHARE_ROOT, 'mini', DELETED_DIR, `${ID}.files`))).toHaveLength(4)
  })

  it('백업의 폴더가 바깥을 가리키는 링크면 그 파일을 내주지 않는다', async () => {
    const { copy, files } = await backedUp(), outside = tmp(), dir = tmp(), now = open(dir, uploadsIn(dir))
    now.shareDir = copy
    const ref = user(now.getAny(ID).items[0]).pics![0]!, [, id, name] = /:(.*)\/(.*)/.exec(ref)!
    fs.writeFileSync(path.join(outside, name!), '바깥')
    fs.rmSync(path.join(files, id!), { recursive: true }); fs.symlinkSync(outside, path.join(files, id!))
    expect(now.shownFile(ref, ID)).toBeUndefined()
    expect(list(path.join(dir, 'up', now.continueHere(ID).id))).not.toContain('바깥')
  })
})

describe('붙인 그림의 줄', () => {
  it('올린 사본에는 새 칸이 없어 옛 버전도 그 줄을 읽고, 파일을 남기지 않던 그림은 이름을 올린다', () => {
    const [a, b] = shareItems([
      { kind: 'user', at, text: 'x', images: 1, imageNames: ['a.png'], pics: ['upload:0123456789abcdef/picture.png'] },
      { kind: 'user', at, text: 'y', images: 1, imageNames: ['b.png'] },
    ])
    expect(a).toEqual({ kind: 'user', at, text: 'x', attach: [{ kind: 'upload', ref: 'upload:0123456789abcdef/picture.png', label: 'a.png', crop: 'upload:0123456789abcdef/picture.png' }] })
    expect(b).toEqual({ kind: 'user', at, text: 'y', images: 1, imageNames: ['b.png'] })
  })

  it('같은 그림을 다시 보내도 파일은 하나이고, 남기지 못해도 보내기는 막지 않는다', () => {
    const dir = tmp(), up = uploadsIn(dir), send = () => up.take<{ images: ImageIn[]; pics?: string[] }>(ID, { images: [img('같은 그림')] }).m
    expect(send().pics).toEqual(send().pics)
    expect(list(path.join(dir, 'up', ID))).toEqual(['picture.png'])
    fs.rmSync(path.join(dir, 'up'), { recursive: true }); fs.writeFileSync(path.join(dir, 'up'), '폴더가 아니다')
    expect(send()).not.toHaveProperty('pics')
  })
})
