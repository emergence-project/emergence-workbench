import { describe, expect, it } from 'vitest'
import type { FeedbackItem } from './api'
import { draftOf, editChanges, editOf, isLegacy, pendingEdits, reportView, versionOf } from './feedbackSpec'

const base = (over: Partial<FeedbackItem> = {}): FeedbackItem => ({
  date: '2026-10-04', time: '16:00', kind: '수정', target: '기록 칸', text: '기록 칸이 느리다', n: 1, key: 'k',
  status: {
    state: '확인 필요', understood: '기록 칸을 빨리 연다', handled_at: '2026-10-04T16:20',
    done_when: [{ text: '한 번만 읽는다.', pr: true }, { text: '0.3초 안에 열린다.' }],
    scope: { change: ['읽기 캐시'], keep: ['파일 형식'] },
  },
  ...over,
})

describe('보고서 명세 (12/2 PR1b)', () => {
  it('판 번호는 이전 판 수 + 1, 옛 양식은 완료 조건 · 범위가 없는 기록', () => {
    expect(versionOf(undefined)).toBe(0)
    expect(versionOf(base().status)).toBe(1)
    expect(versionOf({ ...base().status!, revised: [{ at: 'a' }, { at: 'b' }] })).toBe(3)
    expect(isLegacy(base().status)).toBe(false)
    expect(isLegacy({ state: '확인 필요', note: '옛' })).toBe(true)
    expect(isLegacy(undefined)).toBe(false)
  })

  it('지금 판 뒤에 고친 것만 겹친다: 글이 같은 줄은 통과 표시를 잇고, 고친 칸은 「내가 고침」', () => {
    const e = base({
      comments: [
        { at: '2026-10-04T16:00', note: '판 앞의 고침', edit: { title: '옛 고침' } },
        { at: '2026-10-04T16:30', note: '보고서를 고침 — 완료 조건 · 정한 것', edit: { done_when: ['한 번만 읽는다.', '1초 안에 새 글을 보인다.'], decided: '서버에만 캐시' } },
      ],
    })
    expect(pendingEdits(e).map((c) => c.at)).toEqual(['2026-10-04T16:30'])
    const v = reportView(e)
    expect(v.title).toBe('기록 칸을 빨리 연다')
    expect(v.done).toEqual([{ text: '한 번만 읽는다.', pr: true }, { text: '1초 안에 새 글을 보인다.', mine: true }])
    expect(v.decided).toEqual({ text: '서버에만 캐시', at: '2026-10-04T16:30' })
    expect([...v.mine].sort()).toEqual(['decided', 'done_when'])
    // 에이전트가 그 코멘트에 답하면(다음 판을 썼거나 받지 않음) 겹치지 않는다
    const answered = base({ comments: e.comments, status: { ...e.status!, replies: [{ at: '2026-10-04T16:40', to: '2026-10-04T16:30', note: '받음' }] } })
    expect(reportView(answered).mine.size).toBe(0)
  })

  it('고친 것의 전후: 완료 조건은 줄마다, 앞서 고친 것을 겹친 판과 견준다', () => {
    const e = base({
      comments: [
        { at: '2026-10-04T16:30', note: 'a', edit: { done_when: ['한 번만 읽는다.', '0.2초 안에 열린다.'] } },
        { at: '2026-10-04T16:40', note: 'b', edit: { done_when: ['한 번만 읽는다.'], scope: { change: ['읽기 캐시'], keep: [] }, title: '빨리 연다' } },
      ],
    })
    expect(editChanges(e, e.comments![0]!)).toEqual([{ field: 'done_when', n: 2, from: '0.3초 안에 열린다.', to: '0.2초 안에 열린다.' }])
    expect(editChanges(e, e.comments![1]!)).toEqual([
      { field: 'title', from: '기록 칸을 빨리 연다', to: '빨리 연다' },
      { field: 'done_when', n: 2, from: '0.2초 안에 열린다.', to: '' },
      { field: 'scope', from: '읽기 캐시 | 파일 형식', to: '읽기 캐시 | —' },
    ])
  })

  it('고치는 글에서 바뀐 칸만 보낸다 (범위는 한 줄에 하나, 빈 줄은 뺀다)', () => {
    const v = reportView(base())
    const d = draftOf(v)
    expect(editOf(v, d)).toEqual({})
    expect(editOf(v, { ...d, done: [...d.done, '  ', '새 조건'], keep: '파일 형식\n\n칸 모양\n' })).toEqual({
      done_when: ['한 번만 읽는다.', '0.3초 안에 열린다.', '새 조건'],
      scope: { change: ['읽기 캐시'], keep: ['파일 형식', '칸 모양'] },
    })
    expect(editOf(v, { ...d, title: '  ' })).toEqual({})
  })
})
