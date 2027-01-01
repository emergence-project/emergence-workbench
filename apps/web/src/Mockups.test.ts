import { describe, expect, it } from 'vitest'
import { mockupRefs } from './Mockups'
import { circled, markText } from './pictureMarks'
import { pageView, toPage, toView } from './markPage'
import { commentMessage, markSpot } from './viewSpots'
import { groupMockups, mockupPicks } from './FeedbackMockups'

describe('mockupRefs (글에 나온 시안 경로)', () => {
  it('작업 폴더가 든 경로는 그 대화, 없는 경로는 이 대화의 시안', () => {
    const text = '시안: ~/.config/x/agent-worktrees/2026-11-19-abc/mockups/home-a.png 와 `mockups/home-b.html`'
    expect(mockupRefs(text, 'me')).toEqual([{ dir: '2026-11-19-abc', stem: 'home-a' }, { dir: 'me', stem: 'home-b' }])
  })
  it('.{png,html}처럼 묶어 적어도, 같은 시안을 여러 번 적어도 하나', () => {
    expect(mockupRefs('mockups/a.{png,html} 그리고 mockups/a.png, mockups/a.html', 'me')).toEqual([{ dir: 'me', stem: 'a' }])
  })
  it('시안 폴더가 아니거나 다른 종류는 고르지 않는다', () => {
    expect(mockupRefs('docs/a.png mockups/notes.md mockups/a.pngx shots/mockups.png', 'me')).toEqual([])
  })
})

describe('groupMockups (피드백 시안 묶기)', () => {
  it('같은 이름의 그림과 html은 한 시안, 이름 앞 날짜-시각-mockup-은 뺀다', () => {
    expect(groupMockups(['pictures/2026-11-19-1432-mockup-tabs.png', 'pictures/2026-11-19-1432-mockup-tabs.html', 'pictures/only.html', 'pictures/x.txt'])).toEqual([
      { stem: 'pictures/2026-11-19-1432-mockup-tabs', name: 'tabs', pic: 'pictures/2026-11-19-1432-mockup-tabs.png', html: 'pictures/2026-11-19-1432-mockup-tabs.html' },
      { stem: 'pictures/only', name: 'only', html: 'pictures/only.html' },
    ])
  })
})

describe('mockupPicks (시안 목록의 줄)', () => {
  const at = (hm: string, name: string) => [`pictures/2026-11-19-${hm}-mockup-${name}.html`, `pictures/2026-11-19-${hm}-mockup-${name}.png`]
  it('같은 이름을 다시 붙이면 가장 새것만 남고 전의 것은 앞 판, 한 번만 붙은 것은 그대로', () => {
    const picks = mockupPicks(groupMockups([...at('0951', 'a'), ...at('0946', 'a'), ...at('0946', 'b'), ...at('0930', 'a')]))
    expect(picks.map((p) => [p.file, !!p.old])).toEqual([['a', false], ['a', true], ['b', false], ['a', true]])
    expect(picks[1]?.at).toMatch(/09:46$/)
  })
  it('제목은 html의 제목, 없으면 파일 이름', () => {
    const ms = groupMockups([...at('0951', 'a'), ...at('0951', 'b')])
    expect(mockupPicks(ms, { [at('0951', 'a')[0]!]: '안 A' }).map((p) => p.title)).toEqual(['안 A', 'b'])
  })
})

describe('그림에 단 댓글의 위치', () => {
  it('점은 % 자리와 원래 픽셀, 번호는 ①로', () => {
    expect(commentMessage({ ref: 'out/a.png', name: 'a.png' }, [{ n: 1, note: '여기', spot: markSpot({ x: 0.25, y: 0.5, w: 0, h: 0 }, { w: 800, h: 600 }) }]).attach[0]).toEqual({
      kind: 'file', ref: 'out/a.png', label: 'a.png ①', text: 'point at x 25%, y 50% from the top left (px 200, 300 of 800x600)',
    })
  })
  it('영역은 범위로, 픽셀 크기를 모르면(pdf) %만', () => {
    expect(markText({ n: 2, x: 0.1, y: 0.2, w: 0.3, h: 0.1 })).toBe('box x 10-40%, y 20-30% from the top left')
    expect(circled(2)).toBe('②')
    expect(circled(21)).toBe('(21)')
  })
  it('시안 html은 스크롤한 만큼 더한 쪽 전체의 자리와 그 안의 글로 (12/27)', () => {
    const view = pageView({ rwPlace: { x: 0, y: 1500, vw: 1440, vh: 1000, w: 1440, h: 4000 } })!
    const m = toPage({ x: 0.1, y: 0.5, w: 0.5, h: 0.2 }, view)
    expect(markSpot(m, { ...view.size, page: true, text: '무엇을 바꿀까요?' }).where).toBe('box x 10-60%, y 50-55% from the top left (px 144-864, 2000-2200 of 1440x4000) of the whole html page (the picture file may have another width), text there: "무엇을 바꿀까요?"')
    const back = toView(m, view)
    expect([back.x, back.y, back.w, back.h].map((v) => Math.round(v * 100))).toEqual([10, 50, 50, 20])
    expect(toView(m, { ...view, y: 0 }).y).toBeGreaterThan(1)
  })
  it('스크롤한 자리를 모르면 보이는 부분의 위치라고 밝히고, 틀이 보낸 이상한 말은 버린다', () => {
    expect(markSpot({ x: 0, y: 0.3, w: 0.9, h: 0.7 }, 'part').where).toMatch(/^box x 0-90%, y 30-100% from the top left of the part in view/)
    for (const bad of [null, 'x', {}, { rwPlace: { x: 0 } }, { rwPlace: { x: 0, y: 0, vw: 0, vh: 1, w: 1, h: 1 } }]) expect(pageView(bad)).toBeUndefined()
  })
})
