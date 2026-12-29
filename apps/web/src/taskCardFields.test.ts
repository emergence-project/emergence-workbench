// 작업 제안 카드를 같은 제목의 새 카드가 대신할 때 사용자의 글을 잇는 규칙 (PR 1754 검토). 카드의 줄기는 서버가 적는다(apps/server/src/agentTaskCard.test.ts). 화면에서의 순서는 scripts/shots/input-drafts.mjs의 task-card-*
import { describe, expect, it } from 'vitest'
import { carryEdit, draftOf, editOf } from './taskCardFields'

describe('새 카드가 대신한 작업 카드', () => {
  it('고친 칸은 그대로 두고, 손대지 않은 칸은 새 카드의 값으로 잇는다', () => {
    const from = editOf({ title: '색칠', task: '옛 내용', why: '옛 이유', refs: ['a.md'] })
    const next = editOf({ title: '색칠', task: '새 내용', why: '새 이유', end: '새 조건', refs: ['b.md'] })
    expect(draftOf(carryEdit(from, { ...from, title: '내 제목', why: '' }, next))).toEqual({ title: '내 제목', task: '새 내용', end: '새 조건', refs: ['b.md'] })
    expect(carryEdit(from, { ...from, refs: { list: [], typed: '적던' } }, next).refs).toEqual({ list: [], typed: '적던' })
    expect(carryEdit(from, from, next)).toEqual(next)
  })
})
