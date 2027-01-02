// 명세 70 정보 패널: 정보 칸의 보기 셋과 「인용한 논문」 목록의 겉모양
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
// 버전 기록 상태는 이 시험에서 늘 꺼 둔다 (서버 그리기에는 그 저장소의 서버 값이 없다)
vi.mock('./NoteHistory', () => ({ useNoteHistory: () => ({ on: false, picked: [] }), setNoteHistory: () => {} }))
import { InfoViewName, InfoViews, LinkGroup, PhoneInfoTabs } from './InfoViews'
import { NoteCites, citeLines, watchCites, followCites, type CiteItem, type CiteWatch } from './NoteCites'
import { infoViewOf, openCite, rightModeNow, setRightMode } from './noteScreen'

const item = (key: string, num: number, label: string, year?: string): CiteItem => ({ key, num, label, sortAuthor: label, year, title: `Title of ${key}` })
const render = (items: CiteItem[]) => renderToStaticMarkup(<NoteCites items={items} lines={() => [3, 9]} detail={() => null} />)

describe('노트의 정보 · 링크 · 인용한 논문 칸', () => {
  it('레일이 없는 폰은 그 문서가 가진 칸을 머리줄에서 고른다. 기록 칸에서도 정보로 돌아온다', () => {
    for (const on of ['info', 'records'] as const) {
      const html = renderToStaticMarkup(<PhoneInfoTabs on={on} modes={['info', 'links', 'cites', 'records', 'agent']} />)
      for (const ui of ['정보 보기', '링크 보기', '인용한 논문 보기', '기록 칸 보기']) expect(html).toContain(`data-ui="${ui}"`)
      expect(html).not.toContain('수정 검토 칸 보기')
    }
    // 작업 문서에는 인용한 논문 칸이 없다
    const task = renderToStaticMarkup(<PhoneInfoTabs on="info" modes={['info', 'links', 'records']} />)
    expect(task).toContain('data-ui="링크 보기"')
    expect(task).not.toContain('인용한 논문 보기')
    // 칸이 하나뿐이면 고를 것이 없다
    expect(renderToStaticMarkup(<PhoneInfoTabs on="info" modes={['info', 'agent']} />)).toBe('')
  })
  it('인용한 논문 칸이 없는 문서(작업)는 그 칸을 고르고 와도 정보를 보인다', () => {
    setRightMode('cites')
    expect(renderToStaticMarkup(<InfoViews cites={false} links={0} info={<p>INFO</p>} linksBody={<p>LINKS</p>} />)).toBe('<p>INFO</p>')
  })
  it('레일에서 고른 칸의 내용과 이름만 그린다', () => {
    const views = () => renderToStaticMarkup(<><InfoViewName view={infoViewOf(rightModeNow())} history={false} /><InfoViews links={2} info={<p>INFO</p>} linksBody={<p>LINKS</p>} /></>)
    setRightMode('info')
    expect(views()).toMatch(/^정보<p>INFO/)
    setRightMode('links')
    expect(views()).toMatch(/^링크.*LINKS/)
    expect(views()).not.toContain('INFO')
    setRightMode('cites')
    expect(views()).toMatch(/^인용한 논문.*nc-slot/)
    // 노트의 칸이 아닌 것을 고르고 온 화면은 정보를 보인다
    setRightMode('records')
    expect(views()).toContain('INFO')
  })
  it('본문의 [n]을 누르면 인용한 논문 칸이 열린다', () => {
    openCite('kim2021')
    expect(rightModeNow()).toBe('cites')
  })
  it('빈 링크 묶음은 숨는다', () => {
    expect(renderToStaticMarkup(<LinkGroup label="참조한 노트" count={0} ui="참조한 노트"><span /></LinkGroup>)).toBe('')
    expect(renderToStaticMarkup(<LinkGroup label="참조한 노트" count={2} ui="참조한 노트"><span /></LinkGroup>)).toContain('· 2')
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
    // 버전 기록에서 돌아와 새 칸이 생기면 옛 칸을 그만두고 새 칸을
    const next = { id: 'next' } as unknown as Element
    followCites(w, next, start)
    expect(log).toEqual(['start body', 'stop body', 'start next'])
    followCites(w, null, start)
    expect(log.at(-1)).toBe('stop next')
  })
})
