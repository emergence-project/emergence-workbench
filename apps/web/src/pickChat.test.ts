import { LIBRARY_RID } from '@rw/core'
import { describe, expect, it } from 'vitest'
import { ANYWHERE } from './agentPanelOpen'
import { APP_RID, CENTRAL_RID, DEBATE_RID, type ChatRow } from './api'
import { pagePickRid } from './PagePick'
import { chatChoices, chatPlace, chatsNear } from './pickChat'
import { parseRoute } from './router'

const row = (id: string, rid: string, updated: string, more: Partial<ChatRow> = {}) => ({ id, rid, title: id, updated, ...more }) as ChatRow

describe('고른 글을 첨부할 대화 (12/26)', () => {
  it('화면마다 그 화면의 에이전트 칸과 프로젝트의 대화', () => {
    expect(chatPlace({ page: 'project', rid: 'p' } as never, 'p')).toEqual({ panel: 'p', rid: 'p' })
    // 프로젝트에서 연 개념노트의 글은 옆 칸에 있는 그 프로젝트의 대화로, 지식에서 연 것은 지식의 대화로 간다
    expect(chatPlace({ page: 'concept', rid: 'p', id: 'c' }, LIBRARY_RID)).toEqual({ panel: 'p', rid: 'p' })
    expect(chatPlace({ page: 'library' } as never, LIBRARY_RID)).toEqual({ panel: LIBRARY_RID, rid: LIBRARY_RID })
    // 에이전트 화면은 대화가 가운데라 칸이 없다
    expect(chatPlace({ page: 'agent', id: 'a' } as never, 'p')).toEqual({ panel: null, rid: 'p' })
    expect(chatPlace({ page: 'tasks' } as never, 'p')).toEqual({ panel: ANYWHERE, rid: 'p' })
    // 앱 문서의 글 한 장은 앱 고치기 대화의 칸, 피드백처럼 자기 칸이 없는 화면은 모든 곳의 칸
    expect(chatPlace({ page: 'about', part: 'agents' }, APP_RID)).toEqual({ panel: APP_RID, rid: APP_RID })
    expect(chatPlace({ page: 'feedback' }, APP_RID)).toEqual({ panel: ANYWHERE, rid: APP_RID })
  })
  it('지금 열린 대화가 먼저, 나머지는 같은 프로젝트의 것만 최근 차례', () => {
    const rows = [row('a', 'p', '2026-12-01T00:00'), row('b', 'p', '2026-12-03T00:00'), row('other', 'q', '2026-12-05T00:00'), row('c', 'p', '2026-12-02T00:00')]
    expect(chatChoices(rows, 'p', 'a').list.map((c) => c.id)).toEqual(['a', 'b', 'c'])
    expect(chatChoices(rows, 'p', null)).toMatchObject({ open: undefined, list: [{ id: 'b' }, { id: 'c' }, { id: 'a' }] })
  })
  it('프로젝트 밖 화면에서는 중앙 먼저, 그다음 다른 곳의 최근 대화. 토론은 뺀다', () => {
    const rows = [row('old', 'p', '1'), row('new', 'q', '5'), row('central', CENTRAL_RID, '2'), row('debate', DEBATE_RID, '9')]
    expect(chatChoices(rows, CENTRAL_RID, null).list.map((c) => c.id)).toEqual(['central', 'new', 'old'])
    expect(chatChoices(rows, CENTRAL_RID, 'old').list.map((c) => c.id)).toEqual(['old', 'central', 'new'])
  })
  it('공부 주제와 초안은 옆 칸에 있는 지식의 대화로, 공부 첫 화면은 중앙으로', () => {
    const topic = parseRoute('#/library/study/topic')
    expect(pagePickRid(topic, false)).toBe(LIBRARY_RID)
    expect(chatPlace(topic, pagePickRid(topic, false))).toEqual({ panel: LIBRARY_RID, rid: LIBRARY_RID })
    expect(pagePickRid(parseRoute('#/library/study/_new/a'), false)).toBe(LIBRARY_RID)
    expect(pagePickRid(parseRoute('#/library/study'), false)).toBe(CENTRAL_RID)
  })
  it('관련도가 먼저, 같으면 최근 차례: 열린 것 → 보는 것을 다룬 것 → 이 곳 → 중앙 → 다른 곳', () => {
    const rows = [row('far', 'p', '9'), row('central', CENTRAL_RID, '8'), row('lib-old', LIBRARY_RID, '2'), row('lib-new', LIBRARY_RID, '7'), row('talk', LIBRARY_RID, '1'), row('open', LIBRARY_RID, '0'), row('debate', DEBATE_RID, '9')]
    expect(chatChoices(rows, LIBRARY_RID, 'open', { near: new Set(['talk']), wide: true }).list.map((c) => c.id)).toEqual(['open', 'talk', 'lib-new', 'lib-old', 'central', 'far'])
  })
  it('보는 것을 다룬 대화: 고친 노트, 건넨 작업물, 맡은 작업, 공부 주제', () => {
    const rows = [row('edited', 'p', '1', { changed: ['notes/a/note.md'] }), row('other', 'p', '2', { changed: ['notes/b/note.md'] }), row('concept', LIBRARY_RID, '3', { changed: ['concepts/c.md'] }), row('talk', LIBRARY_RID, '4', { changed: [] })]
    const near = (...a: Parameters<typeof chatsNear>) => [...chatsNear(...a)]
    expect(near({ page: 'part', rid: 'p', file: 'notes/a/note.md' }, rows)).toEqual(['edited'])
    expect(near({ page: 'concept', rid: 'p', id: 'c' }, rows)).toEqual(['concept'])
    expect(near({ page: 'output', rid: 'p', id: 'o' }, rows, { output: { chat: 'other', versions: [] } })).toEqual(['other'])
    expect(near({ page: 'task', rid: 'p', task: 't' } as never, rows, { held: 'edited' })).toEqual(['edited'])
    const talks = [{ chat: 'talk', rid: LIBRARY_RID, book: 'topic', title: 't', busy: false, asks: false }, { chat: 'x', rid: LIBRARY_RID, title: 'new', busy: false, asks: false }]
    expect(near({ page: 'study', book: 'topic' }, rows, { talks })).toEqual(['talk'])
    expect(near({ page: 'home' } as never, rows, { talks })).toEqual([])
  })
  it('말을 받을 수 없는 대화(보관 · 다른 컴퓨터 · 끝낸 주 대화)는 열려 있어도 뺀다', () => {
    const rows = [row('a', 'p', '1', { archived: true }), row('b', 'p', '2', { machine: 'm' }), row('c', 'p', '3', { oldMain: true }), row('d', 'p', '4')]
    expect(chatChoices(rows, 'p', 'a')).toMatchObject({ open: undefined, list: [{ id: 'd' }] })
  })
})
