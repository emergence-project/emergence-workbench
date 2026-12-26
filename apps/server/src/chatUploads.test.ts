// 입력란에 올린 파일 (12/26): 그 대화의 폴더로 옮기고, 에이전트가 읽을 사본의 경로로 바꾼다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CHAT_FILE_MAX, type Attach } from '@rw/core/contract/agentChats'
import { ChatUploads, uploadName } from './chatUploads.js'

const CHAT = '2026-12-26-ab12cd34'
let tmp: string, dir: string, up: ChatUploads
const at = (c: string) => path.join(tmp, 'temp', c)
const place = { make: (c: string) => { fs.mkdirSync(at(c), { recursive: true }); return at(c) }, at }
beforeEach(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-uploads-')); dir = path.join(tmp, 'agent-uploads'); up = new ChatUploads(dir, place) })
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }) })
const attach = (ref: string, label = 'a.pdf'): Attach => ({ kind: 'upload', ref, label, text: 'PDF · 1 KB' })

describe('ChatUploads', () => {
  it('보낼 때 그 대화의 것으로 옮기고, 첨부와 글의 ref를 사본의 경로로 바꾼다', () => {
    const f = up.add('논문 초안.pdf', Buffer.from('%PDF'))
    const got = up.take(CHAT, { text: '읽어 줘', attach: [attach(f.ref), { kind: 'note', ref: 'notes/a.md', label: 'a' }] }, `- ${f.ref}`)
    const ref = got.m.attach?.[0]?.ref ?? ''
    expect(ref.startsWith(`${at(CHAT)}/`)).toBe(true)
    expect(path.basename(ref)).toBe('논문 초안.pdf')
    expect(fs.readFileSync(ref, 'utf8')).toBe('%PDF')
    expect(got.prompt).toBe(`- ${ref}`)
    expect(got.m.attach?.[1]?.ref).toBe('notes/a.md')
    expect(fs.readdirSync(path.join(dir, 'new'))).toEqual([])
    // 줄 서 있던 말을 다시 보내도(이미 바꾼 경로) 그대로
    expect(up.take(CHAT, got.m).m).toEqual(got.m)
  })

  it('비워진 사본은 원본에서 다시 만들고, 사본을 둘 수 없으면 원본을 읽는다', () => {
    const { m } = up.take(CHAT, { attach: [attach(up.add('a.csv', Buffer.from('1,2')).ref)] })
    fs.rmSync(path.join(tmp, 'temp'), { recursive: true })
    expect(up.folder(CHAT)).toBe(at(CHAT))
    expect(fs.readFileSync(m.attach?.[0]?.ref ?? '', 'utf8')).toBe('1,2')
    expect(new ChatUploads(dir, { make: () => undefined, at }).folder(CHAT)).toBe(path.join(dir, CHAT))
    expect(up.folder('2026-12-26-other000')).toBeUndefined()
  })

  it('다른 대화의 파일과 없는 파일은 붙지 않는다', () => {
    const { m } = up.take(CHAT, { attach: [attach(up.add('a.pdf', Buffer.from('x')).ref)] })
    expect(() => up.take('2026-12-26-other000', m)).toThrow(/a\.pdf/)
    for (const ref of ['upload:0123456789abcdef/none.pdf', '/etc/passwd', 'upload:../../x', 'upload:0123456789abcdef/..']) expect(() => up.take(CHAT, { attach: [attach(ref)] })).toThrow(/a\.pdf/)
    expect(() => up.folder('../x')).toThrow()
    expect(() => up.folder('new')).toThrow()
  })

  it('빈 파일과 50MB가 넘는 파일은 받지 않는다', () => {
    expect(() => up.add('a.txt', Buffer.alloc(0))).toThrow()
    expect(() => up.add('a.bin', Buffer.alloc(CHAT_FILE_MAX + 1))).toThrow(/50MB/)
  })

  it('대화를 지우면 그 대화의 원본과 사본만 지운다', () => {
    const other = '2026-12-26-other000'
    for (const c of [CHAT, other]) up.take(c, { attach: [attach(up.add('a.pdf', Buffer.from('x')).ref)] })
    up.remove(CHAT)
    expect([fs.existsSync(path.join(dir, CHAT)), fs.existsSync(at(CHAT)), fs.existsSync(path.join(dir, other)), fs.existsSync(at(other))]).toEqual([false, false, true, true])
  })
})

it('uploadName: 폴더와 앞의 점을 빼고, 긴 이름은 확장자를 남겨 줄인다', () => {
  expect(uploadName('../../etc/a b.pdf')).toBe('a b.pdf')
  expect(uploadName('. .env')).toBe('env')
  expect(uploadName('..')).toBe('file')
  const long = uploadName(`${'가'.repeat(200)}.pdf`)
  expect(long.endsWith('.pdf')).toBe(true)
  expect(Buffer.byteLength(long)).toBeLessThanOrEqual(184)
})
