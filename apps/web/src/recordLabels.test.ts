import { afterEach, describe, expect, it, vi } from 'vitest'

import { journalTextLabel, kindLabel, recordTitleLabel, stateLabel } from './recordLabels'

const screen = vi.hoisted(() => ({ lang: 'ko' as 'ko' | 'en' }))
vi.mock('./i18n', () => ({ t: (ko: string, en: string) => (screen.lang === 'ko' ? ko : en) }))

describe('기록 종류·상태 이름', () => {
  afterEach(() => { screen.lang = 'ko' })

  it('한국어 화면은 파일 값 그대로', () => {
    for (const k of ['전체', '자동', '메모', '할 일', '질문', '지시', '코멘트', '하이라이트', '판단', '맡긴 일']) expect(kindLabel(k)).toBe(k)
    for (const s of ['대기', '답함']) expect(stateLabel(s)).toBe(s)
    // 파일 값 끝냄은 화면에서 완료 (10/18)
    expect(stateLabel('끝냄')).toBe('완료')
  })

  it('영어 화면은 한 표에서 (끝냄은 어디서나 Done)', () => {
    screen.lang = 'en'
    expect(kindLabel('할 일')).toBe('To-do')
    expect(kindLabel('맡긴 일')).toBe('Delegated')
    expect(kindLabel('하이라이트')).toBe('Highlight')
    expect(stateLabel('끝냄')).toBe('Done')
    expect(stateLabel('답함')).toBe('Answered')
    // 모르는 값은 그대로
    expect(kindLabel('새 종류')).toBe('새 종류')
  })

  it('기록 대상 이름과 일지 줄의 앞말은 영어 화면에서만 바뀐다', () => {
    expect(recordTitleLabel('노트 Extending')).toBe('노트 Extending')
    expect(journalTextLabel('에이전트 고침 되돌림 · claude · "a…"')).toBe('에이전트 고침 되돌림 · claude · "a…"')
    screen.lang = 'en'
    expect(recordTitleLabel('노트 Extending')).toBe('Note: Extending')
    expect(recordTitleLabel('개념노트 Planar graph')).toBe('Concept note: Planar graph')
    // 논문 기록의 제목은 파일에 「논문 …」으로 적고(appRightPane.tsx · PapersPage.tsx) 보일 때만 바꾼다
    expect(recordTitleLabel('논문 Planar graphs')).toBe('Paper: Planar graphs')
    expect(recordTitleLabel('원고 PDF')).toBe('Manuscript PDF')
    expect(recordTitleLabel('노트북 정리')).toBe('노트북 정리')
    expect(journalTextLabel('에이전트 고침 되돌림 · claude · "a…"')).toBe('Reverted an agent edit · claude · "a…"')
  })
})
