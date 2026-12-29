import { describe, expect, it } from 'vitest'
import { placeIn, placeOf, withPlace } from './chatPlace'

// 스크롤 자체는 브라우저 검사(scripts/shots/chat-scroll.mjs)가 본다
describe('대화의 마지막으로 보던 자리', () => {
  const line = (at: string, top: number) => ({ at, top })
  it('칸의 위 끝에 걸친 줄을 남긴다', () => {
    expect(placeOf([line('a', -300), line('b', -20), line('c', 200)])).toEqual(line('b', -20))
  })
  it('걸친 줄이 없으면 그 아래 첫 줄, 줄이 없으면 남기지 않는다', () => {
    expect(placeOf([line('a', 10), line('b', 90)])).toEqual(line('a', 10))
    expect(placeOf([])).toBeNull()
  })
  it('맨 아래면 지우고, 방금 고친 대화를 맨 뒤에 두고, 넘치면 오래된 것부터 버린다', () => {
    const all = { x: line('1', 0), y: line('2', 0) }
    expect(withPlace(all, 'x', null)).toEqual({ y: line('2', 0) })
    expect(Object.keys(withPlace(all, 'x', line('3', 0)))).toEqual(['y', 'x'])
    expect(Object.keys(withPlace(all, 'z', line('3', 0), 2))).toEqual(['y', 'z'])
  })
  it('남긴 줄이 접혀 없어졌으면 바로 뒤 줄, 앞줄이 잘렸거나 뒤가 없으면 맨 아래(null)', () => {
    expect(placeIn(['1', '2', '3'], line('2', -20))).toEqual(line('2', -20))
    expect(placeIn(['1', '3', '4'], line('2', -20))).toEqual(line('3', 0))
    expect(placeIn(['3', '4'], line('2', -20))).toBeNull()
    expect(placeIn(['1'], line('2', -20))).toBeNull()
  })
  it('꼴이 다른 값은 버린다', () => {
    expect(withPlace({ x: 3, y: { at: 'a' } }, 'z', line('1', 0))).toEqual({ z: line('1', 0) })
  })
})
