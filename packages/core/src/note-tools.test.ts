import { describe, expect, it } from 'vitest'
import { DEBATE_RID } from './contract/agentChats'
import { canEditNote, canTakeComment } from './note-tools'

describe('댓글을 받을 대화', () => {
  const note = { kind: 'note' as const, rid: 'p', file: 'n.md' }, concept = { kind: 'concept' as const, id: 'c' }
  it('다른 곳의 대화와 읽기만 하는 대화는 노트를 고치지 못한다', () => {
    expect(canEditNote({ rid: 'p', write: 'notes', scope: { kind: 'project' } }, note)).toBe(true)
    expect(canEditNote({ rid: 'q', write: 'notes', scope: { kind: 'project', also: ['p'] } }, note)).toBe(true)
    expect(canEditNote({ rid: 'q', write: 'notes', scope: { kind: 'project' } }, note)).toBe(false)
    expect(canEditNote({ rid: 'p', write: 'read', scope: { kind: 'project' } }, note)).toBe(false)
    expect(canEditNote({ rid: '_app', write: 'notes', scope: { kind: 'app' } }, note)).toBe(false)
  })
  it('개념노트는 지식 대화만 고친다', () => {
    expect(canEditNote({ rid: '_library', write: 'notes', scope: { kind: 'project' } }, concept)).toBe(true)
    expect(canEditNote({ rid: 'p', write: 'notes', scope: { kind: 'project' } }, concept)).toBe(false)
  })
  it('보관한 대화 · 다른 컴퓨터의 대화 · 중앙 · 토론은 받지 않는다', () => {
    expect(canTakeComment({ rid: 'p', archived: false })).toBe(true)
    expect(canTakeComment({ rid: '_app', archived: false })).toBe(true)
    expect(canTakeComment({ rid: 'p', archived: true })).toBe(false)
    expect(canTakeComment({ rid: 'p', archived: false, machine: 'other' })).toBe(false)
    for (const rid of ['_central', DEBATE_RID]) expect(canTakeComment({ rid, archived: false })).toBe(false)
  })
})
