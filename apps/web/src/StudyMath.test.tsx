// 공부 주제에 적은 $…$ 수식은 글자 그대로가 아니라 수식으로 보인다 (2027-01-01 피드백)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { StudyBook } from './api'
import type { ProblemActs } from './StudyProblems'
import { AboutView, ChapterView, PlanView, type TopicActs } from './StudyViews'
import { groupsOf } from './studyModel'

const book = {
  id: 'b', title: 'B', about: { goal: ['목표 $a_1$', '둘째'], level: ['수준 $b_1$'] }, refs: [], read: [], do: [{ text: '할 일 $c_1$', done: false }], loose: [],
  chapters: [{ title: 'C', state: '아직', days: [], goals: ['해 $x(t)$를 적는다', '값은 5$이다'], read: [], do: [], concepts: [] }],
} as unknown as StudyBook
const acts = { busy: false } as TopicActs
const problems = { data: null, error: null, busy: false } as ProblemActs
const draw = (x: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{x}</QueryClientProvider>)
const count = (html: string) => html.split('class="katex"').length - 1

describe('공부 주제의 수식', () => {
  it('학습 목표의 수식을 그리고, 짝이 없는 $는 글자로 둔다', () => {
    const html = draw(<ChapterView book={book} groups={groupsOf(book.chapters)} at={0} phone={false} goOn={0} acts={acts} problems={problems} />)
    expect(count(html)).toBe(1)
    expect(html).not.toContain('$x(t)$')
    expect(html).toContain('값은 5$이다')
  })
  it('주제 설명은 한 줄이든 여러 줄이든 수식을 그린다', () => {
    expect(count(draw(<AboutView book={book} acts={acts} name="" />))).toBe(2)
  })
  it('할 일의 수식을 그린다', () => {
    expect(count(draw(<PlanView book={book} acts={acts} name="" />))).toBe(1)
  })
})
