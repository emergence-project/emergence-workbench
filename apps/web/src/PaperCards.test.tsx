import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PaperRow } from './api'
import type { SubjectTree } from './api/subjects'

const went = vi.hoisted((): unknown[] => [])
vi.mock('./router', async (orig) => ({ ...(await orig<typeof import('./router')>()), go: (r: unknown) => { went.push(r) } }))
// 고르기 메뉴는 document.body에 띄우므로 정적 그리기에서는 단추 자리만
vi.mock('./SubjectPicker', () => ({ SubjectPicker: () => <i data-ui="분류 더하기" /> }))
const { FieldChips, PaperCards, PaperChips } = await import('./PaperCards')

const row = (key: string, x: Partial<PaperRow> = {}): PaperRow => ({ key, subjects: ['math'], subjectsHash: 'h', type: 'article', kind: 'paper', title: key, authors: [], projects: [], autoProjects: [], pdf: { where: 'none' }, comments: 0, waiting: 0, answered: 0, added: 0, ...x })
const zero = { notes: 0, figures: 0, papers: 0 }
const tree: SubjectTree = { enabled: true, hash: 'h', suggestions: [], items: [{ id: 'math', name: '수학', parent: null, ...zero }, { id: 'math/graph', name: '그래프', parent: 'math', ...zero }] }
const ctx = { projectTitle: (id: string) => id, subjectName: (id: string) => tree.items.find((x) => x.id === id)?.name ?? id }
const draw = (papers: PaperRow[], x: { grouped?: boolean; filter?: string; tree?: SubjectTree | null } = {}) => renderToStaticMarkup(
  <PaperCards rows={papers} papers={papers} tree={x.tree === undefined ? tree : x.tree} filter={x.filter} grouped={x.grouped ?? true} ctx={ctx} picked={null} onPick={() => undefined} onSaved={() => undefined} onChanged={() => undefined} add={<i>더하기</i>} />)
const count = (html: string, ui: string) => html.split(`data-ui="${ui}"`).length - 1

type El = ReactElement<{ children?: ReactNode; onClick?(e: unknown): void }>
/** 그린 나무에서 onClick이 있는 요소 (훅이 없는 부품만) */
function clickable(node: ReactNode): El[] {
  return Children.toArray(node).flatMap((c) => (isValidElement<El['props']>(c) ? [...(c.props.onClick ? [c] : []), ...clickable(c.props.children)] : []))
}

describe('논문 카드 보기 (명세 153)', () => {
  beforeEach(() => { went.length = 0 })
  it('묶음마다 여섯 장을 보이고 나머지는 「n편 더 보기」', () => {
    const html = draw(Array.from({ length: 8 }, (_, i) => row(`p${i}`)))
    expect(count(html, '논문 카드')).toBe(6)
    expect(html).toContain('2편 더 보기')
    expect(html.split('더하기</i>')).toHaveLength(2)
  })
  it('「묶지 않음」이면 한 목록이고, 분류 나무가 없으면 칩도 없다', () => {
    const papers = Array.from({ length: 8 }, (_, i) => row(`p${i}`))
    const flat = draw(papers, { grouped: false })
    expect([count(flat, '논문 카드'), count(flat, '논문 분야 묶음'), count(flat, '분야 칩')]).toEqual([8, 0, 1])
    const bare = draw(papers, { tree: null })
    expect([count(bare, '논문 카드'), count(bare, '논문 분야 묶음'), count(bare, '분야 칩')]).toEqual([8, 0, 0])
  })
  it('카드는 제목을 줄이지 않고, 분류 없는 논문에만 「＋ 분류」가 있다', () => {
    const html = draw([row('하나'), row('둘', { subjects: [] })])
    expect(html).toContain('kcard-title is-full')
    expect(count(html, '분류 더하기')).toBe(1)
  })
  it('분야 칩은 사이드바와 같은 주소로, ×는 전체 목록으로', () => {
    const at = clickable(FieldChips({ chips: [{ id: 'math/graph', name: '그래프', n: 2 }, { id: '', name: '분류 없음', n: 1 }], chosen: '수학' }))
    for (const x of at) x.props.onClick!({})
    expect(went).toEqual([{ page: 'shelf', list: true }, { page: 'shelf', filter: 'subject:math/graph' }, { page: 'shelf', filter: 'unclassified' }])
  })
  it('카드의 분류 칩은 그 분야를, 태그 칩은 그 개념노트를 열고, 누름이 카드로 번지지 않는다', () => {
    const [wrap, ...chips] = clickable(PaperChips({ paper: row('a', { tags: [{ id: 'planar', title: '평면 그래프' }] }), subjectName: ctx.subjectName }))
    for (const x of chips) x.props.onClick!({})
    expect(went).toEqual([{ page: 'shelf', filter: 'subject:math' }, { page: 'library', topic: 'planar' }])
    const stopPropagation = vi.fn()
    wrap!.props.onClick!({ stopPropagation })
    expect(stopPropagation).toHaveBeenCalledOnce()
  })
})
