// 명세 70 정보 패널: 정보 칸의 보기 셋과 「인용한 논문」 목록의 겉모양
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
// 이력 보기 상태는 이 시험에서 늘 꺼 둔다 (서버 그리기에는 그 저장소의 서버 값이 없다)
vi.mock('./NoteHistory', () => ({ useNoteHistory: () => ({ on: false, picked: [] }), setNoteHistory: () => {} }))
import { InfoViewTabs, InfoViews, LinkGroup } from './InfoViews'
import { NoteCites, citeLines, type CiteItem } from './NoteCites'
import { setInfoView } from './noteScreen'

const item = (key: string, num: number, label: string, year?: string): CiteItem => ({ key, num, label, sortAuthor: label, year, title: `Title of ${key}` })
const render = (items: CiteItem[]) => renderToStaticMarkup(<NoteCites items={items} lines={() => [3, 9]} detail={() => null} />)

describe('정보 칸 보기', () => {
  it('보기 단추 셋을 두고, 이력이 있는 문서만 ⋯을 둔다', () => {
    const html = renderToStaticMarkup(<InfoViewTabs history={false} />)
    for (const ui of ['정보 보기', '링크 보기', '인용한 논문 보기']) expect(html).toContain(`data-ui="${ui}"`)
    expect(html).not.toContain('정보 칸 더 보기')
    expect(renderToStaticMarkup(<InfoViewTabs history />)).toContain('정보 칸 더 보기')
  })
  it('고른 보기의 내용만 그린다', () => {
    const views = () => renderToStaticMarkup(<InfoViews links={2} info={<p>INFO</p>} linksBody={<p>LINKS</p>} />)
    setInfoView('info')
    expect(views()).toContain('INFO')
    setInfoView('links')
    expect(views()).toContain('LINKS')
    expect(views()).not.toContain('INFO')
    setInfoView('cites')
    expect(views()).toContain('nc-slot')
    setInfoView('info')
  })
  it('빈 링크 묶음은 숨는다', () => {
    expect(renderToStaticMarkup(<LinkGroup label="거는 링크" count={0} ui="거는 링크"><span /></LinkGroup>)).toBe('')
    expect(renderToStaticMarkup(<LinkGroup label="거는 링크" count={2} ui="거는 링크"><span /></LinkGroup>)).toContain('· 2')
  })
})

describe('인용한 논문 목록', () => {
  it('논문마다 한 줄에 [n] · 이름 · 인용한 줄 수', () => {
    const html = render([item('kim2021', 1, 'Kim 2021', '2021')])
    expect(html).toContain('[1]')
    expect(html).toContain('Kim 2021')
    expect(html).toContain('2줄')
  })
  it('찾기 칸은 열 편이 넘을 때, 순서는 둘 이상일 때', () => {
    expect(render([item('a', 1, 'A')])).not.toContain('인용 순서')
    const two = render([item('a', 1, 'A'), item('b', 2, 'B')])
    expect(two).toContain('인용 순서')
    expect(two).not.toContain('인용 찾기')
    const many = Array.from({ length: 11 }, (_, i) => item(`k${i}`, i + 1, `Author ${i}`))
    expect(render(many)).toContain('인용 찾기')
  })
  it('인용이 없으면 적는 법을 알린다', () => {
    expect(render([])).toContain('[@인용 키]')
  })
  it('인용한 줄은 1부터 센다', () => {
    expect(citeLines('a\nsee [@kim2021]\nb\n[@lee; @kim2021]', 'kim2021')).toEqual([2, 4])
  })
})
