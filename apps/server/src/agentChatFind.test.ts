import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { findChats, findLine, snippet } from './agentChatFind.js'
import { SHARE_ROOT, SharedChats } from './agentShare.js'
import { buildApp } from './app.js'

// 12/26 사용자 승인: 대화 목록의 찾기가 제목뿐 아니라 대화 내용과 보관함까지 본다
const at = '2026-12-26T00:00:00.000Z'
const text = (t: string): ChatItem => ({ kind: 'text', at, text: t })
const tmps: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-find-')); tmps.push(d); return d }
afterEach(() => { for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

describe('대화의 글에서 찾기', () => {
  it('사용자와 에이전트의 말에서만 찾고, 가장 나중 말의 앞뒤를 보인다', () => {
    const items: ChatItem[] = [text('방전 규칙 하나'), { kind: 'user', at, text: '방전 규칙 둘' }, { kind: 'user', at, text: '방전 규칙 셋', auto: true }, { kind: 'text', at, text: '방전 규칙 넷', sub: true }, { kind: 'step', at, tool: 'Read', summary: '방전 규칙 다섯' }]
    expect(findLine(items, '방전 규칙')).toBe('방전 규칙 둘')
    expect(findLine([text('Kempe Chain')], 'kempe chain')).toBe('Kempe Chain')
    expect(findLine(items, '없는 말')).toBeUndefined()
  })
  it('긴 글은 찾은 말 둘레만 한 줄로', () => {
    const long = `${'가'.repeat(200)}\n찾을 말\n${'나'.repeat(200)}`
    const s = snippet(long, long.indexOf('찾을 말'), 4)
    expect(s).toMatch(/^… 가+ 찾을 말 나+ …$/)
    expect(s.length).toBeLessThan(140)
  })
  it('보관하며 압축한 대화도 찾고, 깨진 파일은 건너뛴다', async () => {
    const dir = tmp(), ok = path.join(dir, 'a.gz'), bad = path.join(dir, 'b.gz')
    fs.writeFileSync(ok, zlib.gzipSync(JSON.stringify([text('목록 색칠'), { kind: 'text' }, null])))
    fs.writeFileSync(bad, 'x')
    expect(await findChats('목록', [{ id: 'bad', items: [], packed: bad }, { id: 'ok', items: [], packed: ok }])).toEqual([{ id: 'ok', text: '목록 색칠' }])
    expect(await findChats('  ', [{ id: 'ok', items: [text(' ')] }])).toEqual([])
  })
  it('대화 사이마다 다른 일에 차례를 넘기고, 그만두면 멈춘다', async () => {
    const chats = Array.from({ length: 50 }, (_, i) => ({ id: `c${i}`, items: [text('같은 말')] }))
    let turns = 0, on = true
    const tick = () => { turns++; if (on) setImmediate(tick) }
    setImmediate(tick)
    expect(await findChats('같은', chats)).toHaveLength(50)
    on = false
    expect(turns).toBeGreaterThan(40)
    let asked = 0
    expect((await findChats('같은', chats, () => ++asked > 3)).map((h) => h.id)).toEqual(['c0', 'c1', 'c2'])
  })
  it('다른 컴퓨터의 대화까지 찾고, 이 컴퓨터만 보라면 뺀다', async () => {
    const share = tmp(), dir = path.join(share, SHARE_ROOT, 'other-mac')
    fs.mkdirSync(dir, { recursive: true })
    const row = { id: 'f1', rid: 'p', title: '제목', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium', claims: [], changed: [], added: 0, removed: 0, archived: false, created: at, updated: at }
    fs.writeFileSync(path.join(dir, 'f1.json'), JSON.stringify({ row, items: [text('다른 맥에서 한 말')] }))
    const chats = new SharedChats({ dir: tmp(), runner: async function* () { /* 돌리지 않는다 */ }, limit: 1, readable: () => [], extraDirs: () => [], notify: () => {}, project: () => ({ repo: dir, title: 'p' }) })
    chats.shareDir = share
    expect(await chats.findSaid('다른 맥')).toEqual([{ id: 'f1', text: '다른 맥에서 한 말' }])
    expect(await chats.findSaid('다른 맥', { here: true })).toEqual([])
  })
  it('화면만 부른다: 에이전트의 요청과 빈 말은 거절한다', async () => {
    const app = buildApp({ configDir: tmp() }), url = '/api/agent-chats/find?q='
    expect((await app.inject({ url: `${url}x` })).json()).toEqual({ hits: [] })
    expect((await app.inject({ url: `${url}x`, headers: { 'x-rw-agent': 'claude-code' } })).statusCode).toBe(403)
    expect((await app.inject({ url: `${url}%20` })).statusCode).toBe(400)
    await app.close()
  })
})
