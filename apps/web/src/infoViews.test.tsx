// 명세 70 정보 패널: 정보 칸의 보기 셋과 「인용한 논문」 목록의 겉모양
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
// 이력 보기 상태는 이 시험에서 늘 꺼 둔다 (서버 그리기에는 그 저장소의 서버 값이 없다)
vi.mock('./NoteHistory', () => ({ useNoteHistory: () => ({ on: false, picked: [] }), setNoteHistory: () => {} }))
import { InfoViewTabs, InfoViews, LinkGroup } from './InfoViews'
import { NoteCites, citeLines, watchCites, followCites, type CiteItem, type CiteWatch } from './NoteCites'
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

describe('지금 보이는 인용 (파란 점)', () => {
  // DOM이 없는 시험이라 본문 · 관찰자를 흉내 낸다
  const cite = (keys: string) => ({ getAttribute: (n: string) => (n === 'data-keys' ? keys : null) })
  const els = [cite('kim2021'), cite('lee2019 kim2021'), cite('park2020')]
  const body = { querySelectorAll: () => els }
  let options: IntersectionObserverInit | undefined
  let fire: (entries: { target: unknown; isIntersecting: boolean }[]) => void = () => {}
  class FakeIO { constructor(cb: typeof fire, o?: IntersectionObserverInit) { fire = cb; options = o } observe() {} disconnect() {} }
  class FakeMO { observe() {} disconnect() {} }
  it('스크롤 칸이 아니라 화면을 기준으로 보고, 보이는 인용의 키를 알린다', () => {
    const told: string[][] = []
    const stop = watchCites(body as never, (k) => told.push(k), FakeIO as never, FakeMO as never)
    // root를 주지 않는다: 어느 조상이 스크롤되든 브라우저가 그 칸으로 잘라 센다 (높이 0인 .kn-read를 기준으로 삼던 버그)
    expect(options?.root).toBeUndefined()
    fire([{ target: els[0], isIntersecting: true }, { target: els[1], isIntersecting: true }])
    expect(told.at(-1)).toEqual(['kim2021', 'lee2019', 'kim2021'])
    fire([{ target: els[0], isIntersecting: false }])
    expect(told.at(-1)).toEqual(['lee2019', 'kim2021'])
    stop()
    expect(told.at(-1)).toEqual([])
  })
  it('본문 칸이 늦게 생겨도 생긴 뒤에 지켜본다 (처음 연 노트)', () => {
    const w: CiteWatch = { el: null }
    const log: string[] = []
    const start = (el: Element) => { log.push(`start ${el.id}`); return () => log.push(`stop ${el.id}`) }
    const body = { id: 'body' } as unknown as Element
    // 읽는 중: 본문 칸이 아직 없다
    followCites(w, null, start)
    expect(log).toEqual([])
    // 노트를 읽어 본문이 생긴 뒤 다시 그릴 때
    followCites(w, body, start)
    followCites(w, body, start)
    expect(log).toEqual(['start body'])
    // 이력 보기에서 돌아와 새 칸이 생기면 옛 칸을 그만두고 새 칸을
    const next = { id: 'next' } as unknown as Element
    followCites(w, next, start)
    expect(log).toEqual(['start body', 'stop body', 'start next'])
    followCites(w, null, start)
    expect(log.at(-1)).toBe('stop next')
  })
})
