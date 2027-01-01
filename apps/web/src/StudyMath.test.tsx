// 공부 주제에 적은 마크다운(수식 · 굵게 · 코드 · 링크 · 코드 블록 · 표)은 글자 그대로가 아니라 그려서 보인다 (2027-01-01 피드백)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { StudyBook } from './api'
import { LinePreview } from './StudyParts'
import type { ProblemActs } from './StudyProblems'
import { AboutView, ChapterView, ItemRow, PlanView, type TopicActs } from './StudyViews'
import { groupsOf, inBlock, joinItems, splitItems } from './studyModel'

const code = '코드를 적는다\n```py\na = 1\n\n- b\n```', table = '표를 적는다\n| a | b |\n|---|---|\n| 1 | 2 |'
const book = {
  id: 'b', title: 'B', about: { goal: ['목표 $a_1$', code], level: ['수준 $b_1$ **굵게**'] }, refs: [], read: [], do: [{ text: '할 일 $c_1$ `코드`', done: false }], loose: [],
  chapters: [{ title: 'C', state: '아직', days: [], goals: ['해 $x(t)$를 적는다', '값은 5$이다', '$$y^2$$', '**굵게** `코드` [이름](https://example.org)', code, table], read: [], do: [], concepts: [] }],
} as unknown as StudyBook
const acts = { busy: false } as TopicActs
const problems = { data: null, error: null, busy: false } as ProblemActs
const draw = (x: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{x}</QueryClientProvider>)
const count = (html: string) => html.split('class="katex"').length - 1

describe('공부 주제의 마크다운', () => {
  it('학습 목표의 수식을 그리고, 짝이 없는 $는 글자로 둔다', () => {
    const html = draw(<ChapterView book={book} groups={groupsOf(book.chapters)} at={0} phone={false} goOn={0} acts={acts} problems={problems} />)
    expect(count(html)).toBe(2)
    expect(html).toContain('katex-display')
    expect(html).not.toContain('$x(t)$')
    expect(html).toContain('값은 5$이다')
    expect(html).toContain('<strong>')
    expect(html).toContain('href="https://example.org"')
    expect(html).toContain('memo-pre')
    expect(html).toContain('<table')
    expect(html).not.toContain('```')
  })
  it('주제 설명은 한 줄이든 여러 줄이든 그린다', () => {
    const html = draw(<AboutView book={book} acts={acts} name="" />)
    expect(count(html)).toBe(2)
    expect(html).toContain('<strong>')
    expect(html).toContain('memo-pre')
  })
  it('할 일을 그리고, 위의 좁은 칸은 표시를 뗀 한 줄로 보인다', () => {
    expect(count(draw(<PlanView book={book} acts={acts} name="" />))).toBe(1)
    const short = draw(<ItemRow item={{ x: { text: code, done: false }, chapter: null, index: 0 }} list="do" acts={acts} short />)
    expect(short).not.toContain('memo-pre')
    expect(draw(<LinePreview text={'**굵게** [이름](https://example.org) $x$'} />)).not.toMatch(/\*\*|https/)
  })
  it('읽을 것에 더한 노트와 작업물의 이름도 수식을 그리고, 파일 이름은 그대로 둔다', () => {
    const row = (label: string, url: string) => draw(<ItemRow item={{ x: { label, text: label, url, done: false }, chapter: null, index: 0 }} list="read" acts={acts} />)
    const note = row('**The** $k$-core', '#/library/t/k-core')
    expect(note).toContain('doc-chip')
    expect(count(note)).toBe(1)
    expect(note).not.toContain('**The** <')
    expect(row('swap_count_v2.svg', '#/r/p/outputs/2026-01-01-swap')).toContain('>swap_count_v2.svg<')
  })
})

describe('한 줄에 하나인 글과 여러 줄인 항목', () => {
  it('코드 블록 · 표 · $$ 수식은 윗줄의 항목에 잇는다', () => {
    expect(splitItems(`- 하나\n둘\n\n${code}\n셋\n${table}\n넷\n$$\nx\n\ny\n$$`)).toEqual(['하나', '둘', code, '셋', table, '넷\n$$\nx\n\ny\n$$'])
  })
  it('따로 선 덩어리도 고치는 글을 거쳐 그대로 돌아온다', () => {
    for (const items of [['하나', '둘'], ['하나', code, '둘'], ['하나', '```\na\n```', '$$x$$', table], ['```\na\n```', '하나'], []]) expect(splitItems(joinItems(items))).toEqual(items)
  })
  it('닫지 않은 코드 블록 · 수식 안에서만 Enter가 줄을 바꾼다', () => {
    expect(['글', '```py', '글\n```\na', '$$\nx'].map(inBlock)).toEqual([false, true, true, true])
    expect([code, '$$x$$', '$$\nx\n$$', '$$\nx\n$$\n글', table].map(inBlock)).toEqual([false, false, false, false, false])
  })
})
