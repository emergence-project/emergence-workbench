import { describe, expect, it } from 'vitest'
import { briefLines, doneUpdates, findSpans, historyRows } from './AboutHistorySide'
import { commitTitle, placeLine } from './NoteHistory'
import { fixTarget, fixText } from './AboutFix'
import type { AboutPart } from './aboutContent'

describe('소개 이력 표 (11/20 시안 2절)', () => {
  const part: AboutPart = { id: 'p', title: 'P', sub: '', sections: [
    { title: '가', items: [], prs: [100, 200, 300], ask: '맞나요?' },
    { title: '나', items: [], prs: [200] },
  ] }
  const checks = {
    enabled: true, exists: true,
    sections: { 'p/1': { checked: 200, at: '2026-11-01' }, 'p/2': { checked: 100, at: '2026-10-01' } },
    prDates: { 100: '2026-10-01', 200: '2026-11-01', 300: '2026-11-10' }, prTitles: { 300: '셋째' },
  }
  it('(절, 업데이트)마다 한 줄, 최근이 위. 확인한 줄은 그 날, 확인 전 줄에는 todo, 물음은 그 절의 가장 최근 확인 전 줄에', () => {
    const rows = historyRows(part, checks)
    expect(rows.map((r) => `${r.sec}#${r.n}`)).toEqual(['0#300', '0#200', '1#200', '0#100'])
    expect(rows[0]).toMatchObject({ title: '셋째', todo: true, ask: '맞나요?' })
    expect(rows[1]).toMatchObject({ ok: '2026-11-01', todo: false })
    expect(rows[2]).toMatchObject({ todo: true })
    expect(rows[2]!.ok).toBeUndefined()
  })
  it('확인한 것: 업데이트마다 한 줄, 지난달까지는 달마다, 확인 전 줄은 넣지 않는다 (12/22 피드백 18:14)', () => {
    const row = (n: number, sec: number, date: string, ok?: string) => ({ n, sec, date, title: `제목 ${n}`, todo: ok === undefined, ...(ok !== undefined && { ok }) })
    const got = doneUpdates([
      row(9, 0, '2026-12-22', '2026-12-22'), row(9, 1, '2026-12-22', '2026-12-22'), row(8, 0, '2026-12-21'),
      row(7, 0, '2026-11-30', '2026-12-01'), row(6, 0, '2026-11-02', '2026-11-03'), row(5, 0, '2026-10-01', ''), row(4, 0, '', '2026-10-01'),
    ], '2026-12')
    expect(got.recent.map((u) => [u.n, u.rows.length])).toEqual([[9, 2], [4, 1]])
    expect(got.months.map((m) => [m.month, m.list.map((u) => u.n)])).toEqual([['2026-11', [7, 6]], ['2026-10', [5]]])
    expect(got.count).toBe(5)
    // 한 업데이트의 절 하나만 확인했으면 확인한 절만
    expect(doneUpdates([row(3, 0, '2026-12-01', '2026-12-02'), row(3, 1, '2026-12-01')], '2026-12').recent[0]!.rows).toHaveLength(1)
    expect(doneUpdates([row(8, 0, '2026-12-21')], '2026-12')).toEqual({ recent: [], months: [], count: 0 })
  })
  it('기록 파일이 없으면 확인 전을 세지 않는다', () => {
    expect(historyRows(part, { ...checks, exists: false, sections: {} }).every((r) => !r.todo && !r.ask)).toBe(true)
  })
  it('바꾼 문장 찾기: 빈칸을 빼고 맞춘다', () => {
    const flat = '확인은절하나씩합니다.줄마다맞아요를누릅니다.'
    expect(findSpans(flat, ['줄마다 맞아요 를 누릅니다.', '없는 문장입니다.'])).toEqual([[11, 23]])
  })
})

describe('소개 고치기 탭 (11/20 시안 3절 안 C)', () => {
  it('담은 곳마다 자리 · 전 · 후, 그리고 바라는 점', () => {
    const text = fixText([{ where: '정의 › 그림 › 원고', before: '공동 집필', after: '함께 쓰기' }, { where: '정의 › 문단 「새」', before: '', after: '새 글' }], '줄 더하기')
    expect(text).toBe([
      '소개 글을 이렇게 고쳐 줘. (고치기 탭, 고친 곳 2)', '',
      '1. 정의 › 그림 › 원고', '   - 전: 공동 집필', '   - 후: 함께 쓰기', '',
      '2. 정의 › 문단 「새」', '   - 전: (없음)', '   - 후: 새 글', '',
      '바라는 점: 줄 더하기',
    ].join('\n'))
  })

  it('보낼 대상 이름: 한 쪽이면 그 쪽(절이 하나면 절까지), 여러 쪽에서 담았으면 쪽 이름 없이', () => {
    expect(fixTarget([], '정의')).toBe('소개 › 정의 › 고치기')
    expect(fixTarget([{ part: '정의', name: '원고' }, { part: '정의', name: '원고' }], '화면')).toBe('소개 › 정의 › 원고 › 고치기')
    expect(fixTarget([{ part: '정의', name: '원고' }, { part: '정의', name: '노트' }], '정의')).toBe('소개 › 정의 › 고치기')
    expect(fixTarget([{ part: '정의', name: '원고' }, { part: '화면', name: '레일' }], '화면')).toBe('소개 › 고치기')
  })
})

describe('이력 카드 (12/1 카드 통일 가-2b)', () => {
  it('접힌 본문줄: 요약의 「후」 아래 앞 셋, 머리말과 제목 줄은 뺀다', () => {
    expect(briefLines(['전', '옛 모양', '후', '하나', '둘', '셋', '넷'], '제목')).toEqual(['하나', '둘', '셋'])
    expect(briefLines(['제목', '하나', '둘'], '제목')).toEqual(['하나', '둘'])
    // 「후」 아래가 비었으면 머리말만 뺀 줄
    expect(briefLines(['전', '옛 모양', '후'], '제목')).toEqual(['옛 모양'])
    expect(briefLines([], '제목')).toEqual([])
  })

  it('커밋 제목 끝의 PR 번호는 떼어 툴팁으로', () => {
    expect(commitTitle('노트를 옮김 (#105)')).toEqual({ title: '노트를 옮김', pr: 105 })
    expect(commitTitle('노트를 옮김')).toEqual({ title: '노트를 옮김' })
    expect(commitTitle('(#7)')).toEqual({ title: '(#7)' })
  })

  it('바뀐 곳 한 줄: 절 이름 + 한 일 + 바뀐 첫 줄', () => {
    expect(placeLine({ where: 'section', section: '결정', kind: 'add', text: '새 문단' })).toEqual({ name: '결정', what: '더함 · 새 문단' })
    expect(placeLine({ where: 'meta', section: '', kind: 'edit', text: '' })).toEqual({ name: '속성', what: '고침' })
    expect(placeLine({ where: 'top', section: '', kind: 'del', text: '옛 글' })).toEqual({ name: '첫 부분', what: '지움 · 옛 글' })
  })
})
