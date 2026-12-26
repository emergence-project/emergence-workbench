// 작업 제안 카드를 같은 제목의 새 카드가 대신할 때 사용자의 글을 잇는 규칙 (PR 1754 검토). 화면에서의 순서는 scripts/shots/input-drafts.mjs의 task-card-*
import { describe, expect, it } from 'vitest'
import type { ChatItem } from './api'
import { taskCardAfter, taskCardRoot, type TaskCardItem } from './AgentTaskCard'
import { carryEdit, draftOf, editOf } from './taskCardFields'

describe('새 카드가 대신한 작업 카드', () => {
  it('고친 칸은 그대로 두고, 손대지 않은 칸은 새 카드의 값으로 잇는다', () => {
    const from = editOf({ title: '색칠', task: '옛 내용', why: '옛 이유', refs: ['a.md'] })
    const next = editOf({ title: '색칠', task: '새 내용', why: '새 이유', end: '새 조건', refs: ['b.md'] })
    expect(draftOf(carryEdit(from, { ...from, title: '내 제목', why: '' }, next))).toEqual({ title: '내 제목', task: '새 내용', end: '새 조건', refs: ['b.md'] })
    expect(carryEdit(from, { ...from, refs: { list: [], typed: '적던' } }, next).refs).toEqual({ list: [], typed: '적던' })
    expect(carryEdit(from, from, next)).toEqual(next)
  })
  it('같은 제목의 기다리는 카드로 이어진다. 답한 카드는 잇지 않는다', () => {
    const card = (id: string, title: string, answer?: TaskCardItem['answer']): ChatItem => ({ kind: 'newtask', at: '', id, rid: 'r', project: 'p', draft: { title, task: 't' }, ...(answer && { answer }) })
    const items = [card('a', '색칠', 'withdrawn'), card('b', '그림'), card('c', '색칠', 'withdrawn'), card('d', '색칠'), card('e', '표', 'created'), card('f', '표')]
    expect(['a', 'b', 'c', 'e', null].map((id) => taskCardAfter(items, id))).toEqual(['d', undefined, 'd', undefined, undefined])
    // 대신한 카드가 이미 답을 받았으면 그 뒤의 같은 제목 카드로 이어지지 않는다
    const later = [card('a', '색칠', 'withdrawn'), card('b', '색칠', 'created'), card('c', '색칠', 'withdrawn'), card('d', '색칠')]
    expect(later.map((x) => x.kind === 'newtask' && taskCardRoot(later, x))).toEqual(['a', 'a', 'c', 'c'])
    expect(['a', 'c'].map((id) => taskCardAfter(later, id))).toEqual([undefined, 'd'])
  })
})
