// 저장 공간 정리가 대화의 파일과 꾸러미를 지워도 되는지의 조건 (명세 93 C4)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { CLOUD_STATES } from '@rw/core/contract/agentCloud'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentChats, type AgentRunner } from './agentChats.js'
import type { Stored } from './agentChatsStored.js'
import { canShelve, chatBusy } from './chatShelf.js'

const AT = '2026-11-01T00:00:00.000Z', FREE = { session: false, queued: false }
const chat = (over: Partial<Stored> = {}): Stored => ({
  id: 'c', rid: 'p', title: '대화', agent: 'claude-code', scope: { kind: 'project' }, write: 'read', state: 'idle', mode: 'edit', model: 'default', effort: 'medium',
  claims: [], items: [], created: AT, updated: AT, changed: [], todos: [], archived: true, packed: 1, packedConfirm: false, ...over,
})
const pr = { number: 1, url: 'https://example.com/1' }
const cloud = (state: (typeof CLOUD_STATES)[number]): Partial<Stored> => ({ cloud: { kind: 'claude', state, since: AT } })

describe('휴지통으로 보내도 되는 대화', () => {
  it('보관하며 압축했고 남은 일이 없는 대화만', () => {
    expect(canShelve(chat(), FREE)).toBe(true)
    expect(canShelve(chat({ pr, merged: 'abc', tasks: 0, state: 'stopped' }), FREE)).toBe(true)
  })
  it.each<[string, Partial<Stored>]>([
    ['보관하지 않음', { archived: false }], ['압축하지 않음', { packed: undefined }], ['주 대화', { main: true }], ['중앙 대화', { rid: CENTRAL_RID }],
    ['도는 중', { state: 'running' }], ['답을 기다림', { state: 'waiting' }], ['대기 중', { state: 'queued' }], ['뒤에서 도는 일', { tasks: 1 }],
    ['작업 폴더', { worktree: '/w' }], ['합치지 않은 PR', { pr }], ['저장하지 못함', { unsaved: { at: AT, why: 'EACCES' } }],
    ['도는 확정 카드', { packedConfirm: true }], ['확정 카드가 도는지 모름', { packedConfirm: undefined }],
  ])('보내지 않는다: %s', (_name, over) => { expect(canShelve(chat(over), FREE)).toBe(false) })
  it('에이전트가 열려 있거나 대기열에 있으면 보내지 않는다', () => {
    expect(canShelve(chat(), { session: true, queued: false })).toBe(false)
    expect(canShelve(chat(), { session: false, queued: true })).toBe(false)
  })
  it('클라우드의 결과를 기다리는 대화는 보내지 않는다', () => {
    expect(CLOUD_STATES.filter((s) => !canShelve(chat(cloud(s)), FREE))).toEqual(['sending', 'unsure', 'working', 'ready'])
  })
})

it('꾸러미를 쓰는 대화: 돌거나 · 기다리거나 · 뒤에서 도는 일이 있거나 · 에이전트가 열려 있거나 · 대기열에 있다', () => {
  expect(chatBusy(chat(), FREE)).toBe(false)
  for (const over of [{ state: 'running' }, { state: 'waiting' }, { state: 'queued' }, { tasks: 2 }] satisfies Partial<Stored>[]) expect(chatBusy(chat(over), FREE), JSON.stringify(over)).toBe(true)
  expect(chatBusy(chat(), { session: true, queued: false })).toBe(true)
  expect(chatBusy(chat(), { session: false, queued: true })).toBe(true)
})

// 조건에 대화 목록의 실제 값이 들어가는가 (agentChatsView.ts)
describe('대화 목록과 이어짐', () => {
  let dir: string, chats: AgentChats, go = () => {}
  const file = (id: string) => path.join(dir, `${id}.json`)
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-shelf-'))
    fs.writeFileSync(file('c'), JSON.stringify(chat()))
    fs.writeFileSync(path.join(dir, 'c.items.json.gz'), zlib.gzipSync(JSON.stringify([{ kind: 'text', at: AT, text: '보관한 말' }])))
    const runner: AgentRunner = async function* () { await new Promise<void>((r) => { go = r }); yield { type: 'text', text: '끝' }; yield { type: 'result', ok: true } }
    chats = new AgentChats({ dir, runner, limit: 1, project: (rid) => ({ repo: path.join(dir, rid), title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
  })
  afterEach(() => { go(); chats.stopAll(); fs.rmSync(dir, { recursive: true, force: true }) })
  const inside = <T>(name: 'sessions' | 'queue'): T => Reflect.get(chats, name) as T

  it.each<[string, () => () => void]>([
    ['에이전트가 열림', () => { const s = inside<Map<string, unknown>>('sessions'); s.set('c', {}); return () => { s.delete('c') } }],
    ['대기열에 있음', () => { const q = inside<{ id: string; prompt: string }[]>('queue'); q.push({ id: 'c', prompt: '' }); return () => { q.pop() } }],
  ])('본 뒤에 쓰기 시작한 대화는 내주지 않고, 그 폴더의 꾸러미는 쓰는 중이다: %s', (_name, begin) => {
    expect(chats.shelved()).toMatchObject([{ id: 'c', files: [file('c'), path.join(dir, 'c.items.json.gz')] }])
    expect(chats.busyFolders()).toEqual([])
    const end = begin()
    try {
      expect(chats.shelved()).toEqual([])
      expect(chats.unlist('c')).toBeUndefined()
      expect(chats.busyFolders()).toEqual([path.join(dir, 'p')])
    } finally { end() }
    const undo = chats.unlist('c')!
    expect(chats.shelved()).toEqual([])
    undo()
    expect(chats.shelved()).toHaveLength(1)
  })
  it('도는 대화와 줄 선 대화의 작업 폴더는 쓰는 중이고, 끝나면 풀린다', async () => {
    chats.create({ rid: 'one', text: '하나' }); chats.create({ rid: 'two', text: '둘' })
    expect(chats.busyFolders().sort()).toEqual([path.join(dir, 'one'), path.join(dir, 'two')])
    await vi.waitFor(() => { go(); expect(chats.busyFolders()).toEqual([]) })
  })
})
