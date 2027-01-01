// 작업 설명 (명세 127 PR 2): 최신 검사 넷(C5) · 사용자가 정한 차례(C6) · 원본은 하나 · 맡긴 작업 · 에이전트가 읽는 글
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { WORK_ITEMS_MAX, WorkNoteBody, type WorkNote } from '@rw/core/contract/agentWork'
import { afterEach, describe, expect, it } from 'vitest'
import { applyWorkNote, boardWork, newNote, noteOf, refOf, setRank, tracksWork, workTell, type WorkHost } from './agentWork.js'
import { WORK_BRIEF, WORK_TELL_HEAD, WORK_TOOL } from './agentWorkText.js'
import { WORK_INPUT } from './mcpWork.js'
import { z } from 'zod'

const T = (min: number) => new Date(Date.UTC(2026, 11, 24, 0, min)).toISOString()
const SINCE = T(0)
const user = (min: number, text: string, o: Partial<Extract<ChatItem, { kind: 'user' }>> = {}): ChatItem => ({ kind: 'user', at: T(min), text, ...o })
const said = (min: number, text = '답'): ChatItem => ({ kind: 'text', at: T(min), text })
const edit = (min: number): ChatItem => ({ kind: 'edit', at: T(min), file: 'a.ts', parts: [], added: 1, removed: 0 })
const host = (items: ChatItem[], o: Partial<WorkHost> = {}): WorkHost & { work: WorkNote } => ({ rid: 'chiral', state: 'idle', items, work: newNote(SINCE), ...o }) as WorkHost & { work: WorkNote }
const note = (c: WorkHost & { work: WorkNote }, b: WorkNoteBody, min: number, dir?: string) => applyWorkNote(c, c.work, WorkNoteBody.parse(b), { dir }, T(min))
const board = (c: WorkHost, dir?: string) => boardWork(c, { dir })!

describe('작업 설명의 최신 검사 (C5)', () => {
  const dirs: string[] = []
  const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-work-')); dirs.push(d); return d }
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

  it('검사 1: 어느 작업에도 들지 않은 내 말은 「정리 전」이고, 작업에 잇거나 「작업 아님」으로 적으면 걸리지 않는다', () => {
    const c = host([user(1, '표를 고쳐 줘'), said(2), user(3, '응')])
    expect(board(c)).toMatchObject({ stale: 2, loose: [{ at: T(1), text: '표를 고쳐 줘' }, { at: T(3), text: '응' }] })
    note(c, { items: [{ title: '표 고치기', stage: 'doing', brief: '표의 열을 맞춘다', from: [refOf(T(1))] }], skip: ['new'] }, 4)
    const b = board(c)
    expect(b).toMatchObject({ stale: 0, loose: [], turns: 0, checked: T(4) })
    expect(b.rows).toMatchObject([{ id: 'w1', title: '표 고치기', stage: 'doing', said: [{ at: T(1), text: '표를 고쳐 줘' }] }])
  })

  it('검사 1: 이 기능 전에 한 말 · 앱이 보낸 알림 · 보고 부탁 · 입력란 명령은 세지 않는다', () => {
    const before: ChatItem = { kind: 'user', at: '2026-12-23T23:00:00.000Z', text: '예전 말' }
    const c = host([before, said(0), user(1, '자동 알림', { auto: true }), user(2, '보고를 부탁합니다', { nudge: true }), user(3, '/compact'), user(4, '이어서', { resumed: true })])
    expect(board(c)).toMatchObject({ stale: 0, loose: [], turns: 0 })
    // 그 전의 말은 표시로도 가리키지 못한다
    expect(() => note(c, { items: [{ title: 'x', stage: 'todo', from: [refOf(before.at)] }] }, 5)).toThrow(/No such message|그런 말이 없습니다/)
  })

  it('검사 2: 확인한 뒤에 명세나 작업 노트가 바뀐 작업은 걸리고, 다시 확인하면 걸리지 않는다', () => {
    const dir = tmp()
    fs.mkdirSync(path.join(dir, 'workbench', 'tasks'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'spec.md'), '처음')
    fs.writeFileSync(path.join(dir, 'workbench', 'tasks', 't1.md'), '노트')
    const c = host([user(1, '명세대로 해 줘')])
    note(c, { items: [{ title: '명세 일', stage: 'doing', from: ['new'], links: { spec: 'spec.md' } }, { title: '노트 일', stage: 'todo', links: { task: 't1' } }] }, 2, dir)
    expect(board(c, dir).stale).toBe(0)
    fs.writeFileSync(path.join(dir, 'spec.md'), '바뀜')
    expect(board(c, dir)).toMatchObject({ stale: 1, rows: [{ id: 'w1', stale: [{ kind: 'source' }] }, { id: 'w2' }] })
    expect(board(c, dir).rows[1]!.stale).toBeUndefined()
    fs.writeFileSync(path.join(dir, 'workbench', 'tasks', 't1.md'), '노트 고침')
    expect(board(c, dir).stale).toBe(2)
    // 「바뀐 것 없음」은 모든 작업을 다시 확인한 것이다
    note(c, { unchanged: true }, 3, dir)
    expect(board(c, dir).stale).toBe(0)
    // 작업 폴더 밖의 파일은 읽지 않는다
    note(c, { items: [{ id: 'w1', links: { spec: '../spec.md' } }] }, 4, dir)
    expect(c.work.items[0]!.seen).toBeUndefined()
  })

  it('검사 3: 적힌 단계와 이 대화의 PR 상태가 다르면 걸린다. 다른 PR은 앱이 상태를 몰라 보지 않는다', () => {
    const pr = { number: 12, url: 'https://github.com/o/r/pull/12' }
    const c = host([user(1, '고쳐 줘')], { pr })
    note(c, { items: [{ title: '고치기', stage: 'doing', from: ['new'], links: { pr: 12 } }] }, 2)
    expect(board(c).stale).toBe(0)
    expect(board(c).rows[0]).toMatchObject({ pr, sourced: true })
    c.merged = 'abc1234'
    expect(board(c)).toMatchObject({ stale: 1, rows: [{ stale: [{ kind: 'stage' }] }] })
    note(c, { items: [{ id: 'w1', stage: 'done' }] }, 3)
    expect(board(c).stale).toBe(0)
    delete c.merged
    expect(board(c).rows[0]!.stale).toMatchObject([{ kind: 'stage' }]) // 끝남이라 적었는데 아직 합쳐지지 않음
    note(c, { items: [{ id: 'w1', stage: 'todo' }] }, 4)
    expect(board(c).rows[0]!.stale).toMatchObject([{ kind: 'stage' }]) // 시작 전이라 적었는데 PR이 열려 있음
    note(c, { items: [{ id: 'w1', stage: 'doing', links: { pr: 99 } }] }, 5)
    expect(board(c)).toMatchObject({ stale: 0, rows: [{ pr: { number: 99, url: 'https://github.com/o/r/pull/99' } }] })
  })

  it('검사 4: 새 말에 답하거나 파일을 고치고도 설명을 확인하지 않고 끝난 차례는 걸리고, 확인하면 걸리지 않는다', () => {
    // 앱이 깨운 차례에 파일을 고침
    const c = host([user(1, '검사 실패 알림', { auto: true }), edit(2)])
    expect(board(c)).toMatchObject({ stale: 1, turns: 1, loose: [] })
    // 도는 차례는 아직 끝나지 않았다
    expect(board({ ...c, state: 'running' }).turns).toBe(0)
    note(c, { unchanged: true }, 3)
    expect(board(c)).toMatchObject({ stale: 0, turns: 0 })
    // 새 말에 답한 차례: 그 말이 정리 전이면 한 번만 센다
    c.items = [...c.items, user(4, '이것도 해 줘'), said(5)]
    expect(board(c)).toMatchObject({ stale: 1, turns: 0, loose: [{ text: '이것도 해 줘' }] })
    // 아무것도 하지 않은 차례(알림만 받고 끝남)는 걸리지 않는다
    const quiet = host([user(1, '알림', { auto: true }), said(2)])
    expect(board(quiet).stale).toBe(0)
    // 확인한 뒤의 차례는 다시 걸린다
    note(c, { skip: ['new'] }, 6)
    c.items = [...c.items, user(7, '알림', { auto: true }), edit(8)]
    expect(board(c)).toMatchObject({ stale: 1, turns: 1 })
  })
})

describe('작업 설명', () => {
  it('사용자가 정한 차례는 에이전트가 목록을 고친 뒤에도 남는다 (C6)', () => {
    const c = host([user(1, '셋을 해 줘')])
    note(c, { items: [{ title: '가', stage: 'todo', from: ['new'] }, { title: '나', stage: 'todo' }, { title: '다', stage: 'todo' }] }, 2)
    c.work.order = ['w3', 'w1', 'w2']
    const reply = note(c, { items: [{ id: 'w1', stage: 'doing', now: '읽는 중' }, { title: '라', stage: 'todo' }] }, 3)
    expect(c.work.order).toEqual(['w3', 'w1', 'w2'])
    expect(board(c).rows.map((r) => r.id)).toEqual(['w3', 'w1', 'w2', 'w4']) // 새 작업은 정한 차례 뒤
    expect(board(c).ordered).toBe(true)
    expect(reply).toContain('in the order the user set')
    expect(reply.indexOf('w3')).toBeLessThan(reply.indexOf('w1'))
    // 도구는 차례를 받지 않는다
    expect(WorkNoteBody.safeParse({ order: ['w1'] }).success).toBe(false)
    expect(Object.keys(WORK_INPUT)).toEqual(['items', 'skip', 'unchanged', 'asks'])
  })

  it('순위대로 놓고, 같은 순위 안에서는 사용자가 정한 차례다. 사용자가 바꾼 순위는 에이전트가 덮지 못한다', () => {
    const c = host([user(1, '넷을 해 줘')])
    note(c, { items: [{ title: '가', stage: 'todo', from: ['new'], rank: 'later' }, { title: '나', stage: 'todo' }, { title: '다', stage: 'todo', rank: 'urgent' }, { title: '라', stage: 'todo', rank: 'normal' }] }, 2)
    expect(board(c).rows.map((r) => [r.id, r.rank])).toEqual([['w3', 'urgent'], ['w2', undefined], ['w4', undefined], ['w1', 'later']])
    c.work.order = ['w1', 'w4', 'w2', 'w3']
    expect(board(c).rows.map((r) => r.id)).toEqual(['w3', 'w4', 'w2', 'w1'])
    // 사용자가 정하지 않은 순위는 에이전트가 바꾼다
    note(c, { items: [{ id: 'w1', rank: 'normal' }] }, 3)
    expect(board(c).rows.map((r) => r.id)).toEqual(['w3', 'w1', 'w4', 'w2'])
    Object.assign(c.work.items.find((x) => x.id === 'w2')!, { rank: 'urgent', rankSet: true })
    const reply = note(c, { items: [{ id: 'w2', rank: 'later', now: '읽는 중' }] }, 4)
    expect(reply).toContain('w2: the user set its rank (urgent), so it stays')
    expect(reply).toContain('나 (urgent, set by the user)')
    expect(board(c).rows[0]).toMatchObject({ id: 'w2', rank: 'urgent', now: '읽는 중' })
    // 사용자가 「보통」으로 되돌린 것도 지킨다
    const w3 = c.work.items.find((x) => x.id === 'w3')!
    setRank(w3, 'normal'); w3.rankSet = true
    note(c, { items: [{ id: 'w3', rank: 'urgent' }] }, 5)
    expect(w3.rank).toBeUndefined()
    // 다른 컴퓨터에 올릴 때는 순위대로 놓되 칸은 뺀다 (옛 버전이 절 전체를 못 읽지 않게)
    const shared = boardWork(c, { share: true })!.rows
    expect(shared[0]!.id).toBe('w2')
    expect(shared.some((r) => 'rank' in r)).toBe(false)
  })

  it('순위가 없는 옛 목록은 그대로 읽히고, 모르는 순위는 보통으로 읽는다', () => {
    const c = host([user(1, '해 줘')])
    note(c, { items: [{ title: '가', stage: 'todo', from: ['new'] }, { title: '나', stage: 'doing' }] }, 2)
    expect(board(c).rows.map((r) => r.id)).toEqual(['w1', 'w2'])
    const raw = { ...c.work, items: c.work.items.map((x) => ({ ...x, rank: 'someday' })) }
    expect(noteOf({ work: raw })!.items.map((x) => x.rank)).toEqual([undefined, undefined])
  })

  it('원본은 하나: 명세 · 작업 노트 · 피드백 · PR이 있으면 요약과 링크만 둔다', () => {
    const c = host([user(1, '해 줘')])
    note(c, { items: [{ title: '가', stage: 'doing', from: ['new'], change: '표의 열', done: '시험 통과', areas: 'a.ts' }] }, 2)
    expect(board(c).rows[0]).toMatchObject({ change: '표의 열', done: '시험 통과', areas: 'a.ts' })
    expect(board(c).rows[0]!.sourced).toBeUndefined()
    const reply = note(c, { items: [{ id: 'w1', links: { feedback: 'f1', task: 't1' } }] }, 3)
    expect(reply).toContain('the source holds them')
    const row = board(c).rows[0]!
    expect(row).toMatchObject({ sourced: true, feedback: 'f1', task: { rid: 'chiral', id: 't1' } })
    expect(row.change ?? row.done ?? row.areas).toBeUndefined()
    expect(c.work.items[0]!.change).toBeUndefined()
  })

  it('맡긴 작업은 목록에서 빠지고, 그 작업이 나온 말은 정리된 것으로 남는다', () => {
    const c = host([user(1, '이건 다른 대화에 맡겨')])
    note(c, { items: [{ title: '맡길 일', stage: 'todo', from: ['new'] }] }, 2)
    note(c, { items: [{ id: 'w1', stage: 'handed' }] }, 3)
    expect(board(c)).toMatchObject({ rows: [], loose: [], stale: 0 })
  })

  it('끝난 작업이 쌓이면 오래된 것부터 빼고, 그 말은 다시 「정리 전」이 되지 않는다', () => {
    const c = host([user(1, '처음 일')])
    note(c, { items: [{ title: '처음', stage: 'done', from: ['new'] }] }, 2)
    for (let i = 0; i < WORK_ITEMS_MAX; i += 20) note(c, { items: Array.from({ length: 20 }, (_, k) => ({ title: `일 ${i + k}`, stage: 'todo' as const })) }, 3)
    expect(c.work.items).toHaveLength(WORK_ITEMS_MAX)
    expect(c.work.items.some((x) => x.title === '처음')).toBe(false)
    expect(board(c).loose).toEqual([])
    expect(() => note(c, { items: [{ title: '하나 더', stage: 'todo' }] }, 4)).toThrow()
  })

  it('없는 작업 · 없는 말 · 빈 부름 · 제목 없는 새 작업은 거절한다', () => {
    const c = host([user(1, '해 줘')])
    expect(() => note(c, {}, 2)).toThrow()
    expect(() => note(c, { items: [{ id: 'w9', stage: 'done' }] }, 2)).toThrow(/w9/)
    expect(() => note(c, { items: [{ stage: 'todo' }] }, 2)).toThrow()
    expect(() => note(c, { skip: ['m-zzz'] }, 2)).toThrow(/m-zzz/)
  })

  it('작업 설명을 두지 않는 대화 · 칸이 없는 옛 기록 · 모양이 틀린 칸은 절이 없다', () => {
    expect(boardWork({ rid: 'chiral', state: 'idle', items: [user(1, '말')] })).toBeUndefined()
    expect(boardWork({ rid: 'chiral', state: 'idle', items: [], work: { items: 'x' } })).toBeUndefined()
    expect(noteOf({ work: { items: 'x' } })).toBeUndefined()
    expect(tracksWork({ rid: 'chiral', asked: { kind: 'review' } })).toBe(false)
    expect(tracksWork({ rid: '_app', screen: true })).toBe(false)
    expect(boardWork({ ...host([user(1, '말')]), asked: {} })).toBeUndefined()
  })

  it('다음에 보내는 말 뒤에 붙일 짧은 목록: 걸린 것과, 사용자가 바꾼 차례를 한 번', () => {
    const c = host([user(1, '표를 고쳐 줘'), said(2)])
    // 에이전트가 work_note를 한 번도 부르지 않은 대화에는 붙이지 않는다 (도구가 없는 실행기에 되풀이하지 않게)
    expect(workTell(c, c.work)).toBeUndefined()
    c.work.checked = T(0)
    const tell = workTell(c, c.work)!
    expect(tell.startsWith(WORK_TELL_HEAD)).toBe(true)
    expect(tell).toContain(`${refOf(T(1))} "표를 고쳐 줘"`)
    expect(tell).toContain('work_note')
    note(c, { items: [{ title: '표', stage: 'doing', from: ['new'] }, { title: '글', stage: 'todo' }] }, 3)
    expect(workTell(c, c.work)).toBeUndefined()
    c.work.order = ['w2', 'w1']
    expect(workTell(c, c.work)).toContain('w2 "글" → w1 "표"')
    c.work.orderTold = true
    expect(workTell(c, c.work)).toBeUndefined()
  })

  it('도구 한 번에 드는 글의 길이 (PR 설명의 추정값이 여기서 나온다): 늘 드는 글은 도구 설명과 안내 한 줄', () => {
    const schema = JSON.stringify(z.toJSONSchema(z.object(WORK_INPUT)))
    const always = WORK_TOOL.description.length + schema.length + WORK_BRIEF.length
    // 글자 수를 4로 나눈 추정으로 900토큰 아래 (늘 드는 것). 길어지면 이 시험이 알린다
    expect(always / 4).toBeLessThan(900)
    // 12/24에 잰 값: 도구 설명 771자 · 입력 모양(JSON Schema) 2,087자 · 안내 한 줄 469자. 한 번 부르는 인자는 18자(바뀐 것 없음)에서 100자쯤(작업 하나 고침)
    expect(WORK_BRIEF).toContain('work_note')
  })
})
