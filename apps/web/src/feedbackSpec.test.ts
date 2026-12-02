import { describe, expect, it } from 'vitest'
import type { FeedbackItem } from './api'
import { draftEdit, draftOf, editChanges, editOf, editProblem, isLegacy, pendingEdits, reportView, versionOf } from './feedbackSpec'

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
    const d = draftOf(v, '2026-10-04T16:20')
    expect(editOf(d.orig, d)).toEqual({})
    expect(editOf(d.orig, { ...d, done: [...d.done, '  ', '새 조건'], keep: '파일 형식\n\n칸 모양\n' })).toEqual({
      done_when: ['한 번만 읽는다.', '0.3초 안에 열린다.', '새 조건'],
      scope: { change: ['읽기 캐시'], keep: ['파일 형식', '칸 모양'] },
    })
    expect(editOf(d.orig, { ...d, title: '  ' })).toEqual({})
  })

  it('처리와 같은 분에 고친 것도 겹친다 (서버의 새 판 시각과 같은 기준)', () => {
    const e = base({ comments: [{ at: '2026-10-04T16:20', note: '보고서를 고침 — 제목', edit: { title: '같은 분' } }] })
    expect(pendingEdits(e).map((c) => c.at)).toEqual(['2026-10-04T16:20'])
    expect(reportView(e).title).toBe('같은 분')
  })

  it('옛 판에서 시작한 초안을 새 판 위에 저장하면 손댄 칸만 보내고, 새 판에서도 바뀐 칸은 충돌', () => {
    const old = base()
    const d = draftOf(reportView(old), '2026-10-04T16:20')
    // 사용자는 범위와 정한 것만 고쳤다
    const mine = { ...d, keep: '파일 형식\n칸 모양', decided: '서버에만 캐시' }
    // 같은 판이면 그대로
    expect(draftEdit(mine, reportView(old))).toEqual({ edit: { scope: { change: ['읽기 캐시'], keep: ['파일 형식', '칸 모양'] }, decided: '서버에만 캐시' }, conflicts: [] })
    // 그 사이 에이전트가 새 판에서 제목 · 완료 조건을 바꿨다: 손대지 않은 그 칸은 옛 값으로 되돌리지 않는다
    const next = base({ status: { ...old.status!, handled_at: '2026-10-04T17:00', understood: '0.3초 안에 연다', done_when: [{ text: '0.3초 안에 열린다.' }], revised: [{ at: '2026-10-04T16:50' }] } })
    expect(draftEdit(mine, reportView(next))).toEqual({ edit: { scope: { change: ['읽기 캐시'], keep: ['파일 형식', '칸 모양'] }, decided: '서버에만 캐시' }, conflicts: [] })
    // 새 판이 범위도 바꿨으면 범위는 충돌로 막고, 나머지는 보낸다
    const clash = base({ status: { ...next.status!, scope: { change: ['읽기 캐시', '쓰기'], keep: ['파일 형식'] } } })
    expect(draftEdit(mine, reportView(clash))).toEqual({ edit: { decided: '서버에만 캐시' }, conflicts: ['scope'] })
    // 새 판이 이미 같은 값이면 보내지 않고 충돌도 아니다
    const same = base({ status: { ...next.status!, scope: { change: ['읽기 캐시'], keep: ['파일 형식', '칸 모양'] } } })
    expect(draftEdit(mine, reportView(same))).toEqual({ edit: { decided: '서버에만 캐시' }, conflicts: [] })
  })

  it('같은 판이어도 다른 탭 · 컴퓨터가 그 사이 고친 칸은 덮지 않는다 (12/2 재검토)', () => {
    const old = base()
    const d = draftOf(reportView(old), '2026-10-04T16:20')
    const mine = { ...d, title: '내 제목', decided: '서버에만 캐시' }
    const other = base({ comments: [{ at: '2026-10-04T16:40', note: '보고서를 고침 — 제목', edit: { title: '다른 곳의 제목' } }] })
    expect(draftEdit(mine, reportView(other))).toEqual({ edit: { decided: '서버에만 캐시' }, conflicts: ['title'] })
  })

  it('지금 판을 부른 고침은 답이 없고 같은 분이어도 다시 겹치지 않는다 (12/2 재검토)', () => {
    const e = base({
      status: { ...base().status!, handled_at: '2026-10-04T16:50', understood: '반영한 제목', revised: [{ at: '2026-10-04T16:50', understood: '기록 칸을 빨리 연다' }] },
      comments: [{ at: '2026-10-04T16:50', note: '보고서를 고침 — 제목', edit: { title: '반영한 제목' } }],
    })
    expect(pendingEdits(e)).toEqual([])
    expect(reportView(e).mine.size).toBe(0)
  })

  it('빈 완료 조건 · 빈 범위는 보내지 않는다', () => {
    expect(editProblem({ done_when: [] })).toBe('done_when')
    expect(editProblem({ scope: { change: [], keep: [] } })).toBe('scope')
    expect(editProblem({ decided: '' })).toBeNull()
  })
})
