import { LIBRARY_RID } from '@rw/core'
import { describe, expect, it } from 'vitest'
import { ANYWHERE } from './agentPanelOpen'
import type { ChatRow } from './api'
import { chatChoices, chatPlace } from './pickChat'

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
  })
  it('지금 열린 대화가 먼저, 나머지는 같은 프로젝트의 것만 최근 차례', () => {
    const rows = [row('a', 'p', '2026-12-01T00:00'), row('b', 'p', '2026-12-03T00:00'), row('other', 'q', '2026-12-05T00:00'), row('c', 'p', '2026-12-02T00:00')]
    expect(chatChoices(rows, 'p', 'a').list.map((c) => c.id)).toEqual(['a', 'b', 'c'])
    expect(chatChoices(rows, 'p', null)).toMatchObject({ open: undefined, list: [{ id: 'b' }, { id: 'c' }, { id: 'a' }] })
  })
  it('말을 받을 수 없는 대화(보관 · 다른 컴퓨터 · 끝낸 주 대화)는 열려 있어도 뺀다', () => {
    const rows = [row('a', 'p', '1', { archived: true }), row('b', 'p', '2', { machine: 'm' }), row('c', 'p', '3', { oldMain: true }), row('d', 'p', '4')]
    expect(chatChoices(rows, 'p', 'a')).toMatchObject({ open: undefined, list: [{ id: 'd' }] })
  })
})
