// 작업 설명 (명세 127 PR 2)의 가장자리: 줄 선 말 · 도는 차례의 말 · 앱이 쓴 글 · 한 작업의 말 수 · 큰 원본 파일 · 다른 버전이 쓴 칸 · 안내의 겹침 (12/24 독립 검토에서 나온 것)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CENTRAL_RID, type ChatItem } from '@rw/core/contract/agentChats'
import { WORK_FROM_MAX, WorkNoteBody, type WorkNote } from '@rw/core/contract/agentWork'
import { afterEach, describe, expect, it } from 'vitest'
import { briefFor } from './agentPrompts.js'
import { applyWorkNote, boardWork, newNote, noteOf, refOf, SOURCE_READ_MAX, sourceHash, workTell, type WorkHost } from './agentWork.js'
import { WORK_BRIEF } from './agentWorkText.js'
import { CENTRAL_BRIEF } from './centralBrief.js'

const T = (min: number) => new Date(Date.UTC(2026, 11, 24, 0, min)).toISOString()
const user = (min: number, text: string, o: Partial<Extract<ChatItem, { kind: 'user' }>> = {}): ChatItem => ({ kind: 'user', at: T(min), text, ...o })
const said = (min: number, text = '답'): ChatItem => ({ kind: 'text', at: T(min), text })
const host = (items: ChatItem[], o: Partial<WorkHost> = {}): WorkHost & { work: WorkNote } => ({ rid: 'chiral', state: 'idle', items, work: newNote(T(0)), ...o }) as WorkHost & { work: WorkNote }
const note = (c: WorkHost & { work: WorkNote }, b: WorkNoteBody, min: number, dir?: string) => applyWorkNote(c, c.work, WorkNoteBody.parse(b), { dir }, T(min))
const board = (c: WorkHost) => boardWork(c)!

describe('작업 설명의 가장자리', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

  it('줄 선 말은 에이전트가 아직 읽지 않았다: "new"가 가져가지 않고, 「작업 아님」으로도 사라지지 않는다', () => {
    const c = host([user(1, '표를 고쳐 줘'), said(2), user(3, '다음 말', { queued: true })], { state: 'running' })
    const reply = note(c, { skip: ['new'] }, 4)
    expect(c.work.skipped).toEqual([T(1)])
    expect(board(c).loose).toEqual([{ at: T(3), text: '다음 말' }])
    // 에이전트가 읽는 답에도 읽지 않은 말은 걸린 것으로 나오지 않는다
    expect(reply).toContain('up to date')
    note(c, { items: [{ title: '표', stage: 'doing', from: ['new'] }] }, 5)
    expect(c.work.items[0]!.from).toEqual([])
    expect(board(c).loose).toEqual([{ at: T(3), text: '다음 말' }])
    // 줄에서 넘어가 읽힌 뒤에는 가져간다
    delete (c.items[2] as { queued?: boolean }).queued
    note(c, { items: [{ id: 'w1', from: ['new'] }] }, 6)
    expect(c.work.items[0]!.from).toEqual([{ at: T(3), text: '다음 말' }])
  })

  it('검사 1: 지금 도는 차례의 새 말은 「정리 전」으로 보이되 「반영 전」으로 세지 않고, 그 차례가 끝나면 센다', () => {
    const c = host([user(1, '옛 말'), said(2), user(3, '새 말'), user(4, '섞인 말', { mid: true }), user(5, '줄 선 말', { queued: true })], { state: 'running' })
    // 앞 차례에서 정리하지 않은 말 하나만 걸린다
    expect(board(c)).toMatchObject({ stale: 1, pending: 3, loose: [{ text: '옛 말' }, { text: '새 말' }, { text: '섞인 말' }, { text: '줄 선 말' }] })
    expect(board({ ...c, state: 'waiting' })).toMatchObject({ stale: 1, pending: 3 })
    const ended = board({ ...c, state: 'idle' })
    expect(ended.stale).toBe(4)
    expect(ended.pending).toBeUndefined()
    // 줄 섰다가 함께 넘어가 한 차례를 연 말 둘은 둘 다 그 차례의 말이다
    const two = host([user(1, '옛 말'), said(2), user(3, '하나'), user(4, '둘')], { state: 'running' })
    expect(board(two)).toMatchObject({ stale: 1, pending: 2 })
  })

  it('앱이 쓴 글(이어 하기 · 다시 켠 뒤의 카드 답 · 주 대화의 첫 점검)은 내 말로 세지 않는다', () => {
    const c = host([user(1, '이어서 해 주세요.'), said(2), user(3, '진짜 말')])
    c.work.app = [T(1)]
    expect(board(c)).toMatchObject({ stale: 1, loose: [{ text: '진짜 말' }], turns: 0 })
    // 표시로도 가리키지 못한다
    expect(() => note(c, { skip: [refOf(T(1))] }, 4)).toThrow()
  })

  it('한 작업에 잇는 말은 마지막 몇 개만 두고, 뺀 말은 다시 「정리 전」이 되지 않는다', () => {
    const items = Array.from({ length: WORK_FROM_MAX + 5 }, (_, i) => user(i + 1, `말 ${i + 1}`))
    const c = host(items)
    note(c, { items: [{ title: '긴 일', stage: 'doing', from: ['new'] }] }, 100)
    expect(c.work.items[0]!.from).toHaveLength(WORK_FROM_MAX)
    expect(c.work.items[0]!.from.at(-1)!.text).toBe(`말 ${WORK_FROM_MAX + 5}`)
    expect(c.work.skipped).toHaveLength(5)
    expect(board(c)).toMatchObject({ stale: 0, loose: [] })
  })

  it('원본의 지문: 큰 파일은 통째로 읽지 않고 크기와 고친 때로, 폴더는 없음으로 본다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-work-edge-'))
    dirs.push(dir)
    fs.writeFileSync(path.join(dir, 'small.md'), '명세')
    fs.writeFileSync(path.join(dir, 'big.bin'), Buffer.alloc(SOURCE_READ_MAX + 1))
    fs.mkdirSync(path.join(dir, 'folder'))
    expect(sourceHash(dir, 'small.md')).toMatch(/^[0-9a-f]{16}$/)
    expect(sourceHash(dir, 'big.bin')).toMatch(new RegExp(`^${SOURCE_READ_MAX + 1}:`))
    expect(sourceHash(dir, 'folder')).toBeUndefined()
    expect(sourceHash(dir, 'none.md')).toBeUndefined()
  })

  it('뒤 버전이 칸을 더한 work도 읽힌다 (작업 목록과 사용자가 정한 차례가 남는다). 모양이 틀린 칸은 읽지 않는다', () => {
    const later = { since: T(0), items: [{ id: 'w1', title: '표', stage: 'doing', from: [{ at: T(1), text: '말', lang: 'ko' }], checked: T(2), links: { spec: 'a.md', issue: 3 }, seen: { spec: 'x', other: 'y' }, owner: 'me' }], order: ['w1'], skipped: [], future: { a: 1 } }
    const w = noteOf({ work: later })!
    expect(w).toMatchObject({ order: ['w1'], items: [{ id: 'w1', title: '표', from: [{ at: T(1), text: '말' }], links: { spec: 'a.md' } }] })
    expect(noteOf({ work: { since: T(0), items: [{ id: 'w1' }], skipped: [] } })).toBeUndefined()
    // 도구가 받는 모양은 모르는 칸을 거절한다
    expect(WorkNoteBody.safeParse({ items: [{ title: 'x', stage: 'todo', links: { issue: 3 } }] }).success).toBe(false)
  })

  it('work_note를 한 번도 부르지 않은 대화에는 알림을 붙이지 않는다 (화면이 그렇게 말한다)', () => {
    const c = host([user(1, '표를 고쳐 줘'), said(2)])
    expect(workTell(c, c.work)).toBeUndefined()
  })

  it('중앙은 여는 안내에서 work_note 안내를 한 번만 받는다', () => {
    expect(CENTRAL_BRIEF).not.toContain(WORK_BRIEF)
    // 맡긴 일도 목록에 두고 맡은 대화를 잇는다 (12/27: 옛 안내는 「stage handed」로 목록에서 뺐다)
    expect(CENTRAL_BRIEF).toContain('pass the item\'s id as work to chat_open')
    expect(CENTRAL_BRIEF).not.toContain('stage handed')
    const brief = briefFor({ rid: CENTRAL_RID, title: '중앙', scope: { kind: 'all' }, write: 'read', mode: 'edit', others: [], agent: 'claude-code', parent: false, boxed: false })
    expect(brief.split(WORK_BRIEF)).toHaveLength(2)
  })
})
