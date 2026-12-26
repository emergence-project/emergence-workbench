import { describe, expect, it } from 'vitest'
import { menuPlace } from './menuPlace'
import { placeStyle } from './parts/Popover'

const view = { width: 1440, height: 778 }

describe('menuPlace', () => {
  it('사이드바 머리줄 ⋯처럼 왼쪽에 있는 버튼의 넓은 메뉴는 창 왼쪽 끝을 넘지 않는다 (12/2 피드백)', () => {
    const at = menuPlace({ left: 265, right: 287, top: 50, bottom: 72 }, { width: 422, height: 414 }, view)
    expect(at.left).toBe(4)
    expect(at.top).toBe(76)
    expect(at.maxHeight).toBeUndefined()
  })
  it('자리가 있으면 버튼 오른쪽 끝에 맞춘다 (end) · 왼쪽 끝에 맞춘다 (start)', () => {
    const anchor = { left: 1000, right: 1022, top: 50, bottom: 72 }
    expect(menuPlace(anchor, { width: 200, height: 100 }, view).left).toBe(822)
    expect(menuPlace(anchor, { width: 200, height: 100 }, view, { align: 'start' }).left).toBe(1000)
  })
  it('오른쪽 창 끝을 넘는 start 메뉴는 안으로 민다', () => {
    expect(menuPlace({ left: 1400, right: 1422, top: 50, bottom: 72 }, { width: 200, height: 100 }, view, { align: 'start' }).left).toBe(1236)
  })
  it('창보다 넓으면 왼쪽 끝에 둔다', () => {
    expect(menuPlace({ left: 100, right: 122, top: 50, bottom: 72 }, { width: 2000, height: 100 }, view).left).toBe(4)
  })
  it('아래에 자리가 없고 위에 있으면 위로 연다', () => {
    expect(menuPlace({ left: 500, right: 522, top: 700, bottom: 722 }, { width: 200, height: 300 }, view)).toEqual({ left: 322, bottom: 82 })
  })
  it('up은 위로 열지만 위에 안 들어가고 아래가 더 넓으면 아래로', () => {
    expect(menuPlace({ left: 500, right: 522, top: 700, bottom: 722 }, { width: 200, height: 300 }, view, { up: true }).bottom).toBe(82)
    // 위에 들어가도 버튼이 창 위쪽이면 넓은 아래로: 적던 글을 덮지 않는다 (새 대화 화면)
    expect(menuPlace({ left: 500, right: 522, top: 230, bottom: 252 }, { width: 200, height: 200 }, view, { up: true }).top).toBe(256)
    expect(menuPlace({ left: 500, right: 522, top: 60, bottom: 82 }, { width: 200, height: 300 }, view, { up: true }).top).toBe(86)
  })
  it('어느 쪽에도 다 안 들어가면 넓은 쪽에 열고 그 높이까지만 (안에서 굴림)', () => {
    const at = menuPlace({ left: 265, right: 287, top: 50, bottom: 72 }, { width: 300, height: 1200 }, view)
    expect(at.top).toBe(76)
    expect(at.maxHeight).toBe(778 - 72 - 8)
  })
})

describe('자리를 재는 동안의 띄움 층', () => {
  it('보이지 않되 초점은 받는다: visibility로 숨기면 안의 입력란(autoFocus)이 커서를 못 받는다 (12/22)', () => {
    expect(placeStyle(null)).toMatchObject({ opacity: 0 })
    expect(placeStyle(null)).not.toHaveProperty('visibility')
    expect(placeStyle({ left: 1, top: 2 })).not.toHaveProperty('opacity')
  })
})
