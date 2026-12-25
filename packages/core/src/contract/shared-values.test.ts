import { describe, expect, it } from 'vitest'
import { ROOM_MAX } from './agentChats.js'
import { tikzSvgName } from './figures.js'
import { NOTE_ASSET } from './notes.js'
import { TRASH_DAYS } from './research.js'
import { matchesSubject } from './subjects.js'

// 12/23: 이 값과 식은 화면과 서버에 한 벌씩 있었다 (주석만 「서버와 같게」). 이제 여기 한 곳에 두고 두 쪽이 부른다
describe('화면과 서버가 함께 쓰는 값', () => {
  it('tikz 원본 옆 SVG 사본의 이름: 마지막 확장자만 뗀다', () => {
    expect(tikzSvgName('graph.tikz')).toBe('graph.tikz.svg')
    expect(tikzSvgName('fig.v2.tikz')).toBe('fig.v2.tikz.svg')
    expect(tikzSvgName('plain')).toBe('plain.tikz.svg')
  })
  it('분류: 그 분류나 그 아래면 맞고, 빈 prefix는 분류가 없는 것', () => {
    expect(matchesSubject(['cs/ml', 'math/graph/coloring'], 'math')).toBe(true)
    expect(matchesSubject(['math2'], 'math')).toBe(false)
    expect(matchesSubject([], '')).toBe(true)
    expect(matchesSubject(undefined, '')).toBe(true)
    expect(matchesSubject(['math'], '')).toBe(false)
  })
  it('노트 폴더의 그림: 그림과 PDF만, 대소문자를 가리지 않는다', () => {
    expect(['a.png', 'a.JPG', 'a.jpeg', 'a.gif', 'a.svg', 'a.webp', 'a.pdf'].every((f) => NOTE_ASSET.test(f))).toBe(true)
    expect(['a.md', 'a.tex', 'a.png.txt', 'png'].some((f) => NOTE_ASSET.test(f))).toBe(false)
  })
  it('휴지통은 15일, 방은 사용자 말고 4명까지', () => {
    expect(TRASH_DAYS).toBe(15)
    expect(ROOM_MAX).toBe(4)
  })
})
