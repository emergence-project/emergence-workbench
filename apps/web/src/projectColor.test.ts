import { describe, expect, it } from 'vitest'
import { autoProjectColor, PROJECT_COLOR_HEX, projectColor, projectColorChoices, setProjectColors } from './format'

describe('프로젝트 색', () => {
  it('고른 색은 그대로, 자동은 다른 프로젝트가 쓰는 색을 피한다', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c', color: 'teal' as const }, { id: 'd' }]
    setProjectColors(list)
    expect(projectColor('c')).toBe(PROJECT_COLOR_HEX.teal)
    const shown = list.map((r) => projectColor(r.id))
    expect(new Set(shown).size).toBe(list.length)
    expect(Object.values(PROJECT_COLOR_HEX)).toEqual(expect.arrayContaining(shown))
  })

  it('목록 순서를 바꿔도 자동 색은 그대로다', () => {
    const list = [{ id: 'eb' }, { id: 'ns' }, { id: 'sw' }, { id: 'qc' }]
    setProjectColors(list)
    const before = list.map((r) => projectColor(r.id))
    setProjectColors([...list].reverse())
    expect(list.map((r) => projectColor(r.id))).toEqual(before)
  })

  it('"자동" 점은 이 프로젝트의 고른 색을 뺀 목록으로 정한 색이고, 지금 색을 바꾸지 않는다', () => {
    const list = [{ id: 'a', color: 'pink' as const }, { id: 'b' }]
    setProjectColors(list)
    const auto = autoProjectColor('a', list)
    expect(auto).not.toBe(projectColor('b'))
    expect(projectColor('a')).toBe(PROJECT_COLOR_HEX.pink)
  })

  it('고를 색은 다른 프로젝트가 쓰지 않는 일곱 가지이고, 시안과 같은 차례다 (12/30)', () => {
    const list = [{ id: 'a', color: 'purple' as const }, { id: 'b', color: 'pink' as const }]
    setProjectColors(list)
    expect(projectColorChoices(list)).toEqual(['green', 'navy', 'brown', 'cyan', 'mauve', 'forest', 'indigo'])
    expect(projectColorChoices(list, 'slate')).toHaveLength(7)
    expect(projectColorChoices(list, 'slate')).toContain('slate')
  })

  it('여덟째부터 열넷째 프로젝트도 색이 겹치지 않고, 그 뒤에는 가장 적게 쓴 색부터 보인다', () => {
    const ids = Array.from({ length: 14 }, (_, i) => ({ id: `p${i}` }))
    setProjectColors(ids)
    expect(new Set(ids.map((r) => projectColor(r.id))).size).toBe(14)
    const colors = Object.keys(PROJECT_COLOR_HEX) as (keyof typeof PROJECT_COLOR_HEX)[]
    const full = [...colors.map((color, i) => ({ id: `q${i}`, color })), ...colors.filter((c) => c !== 'olive').map((color, i) => ({ id: `r${i}`, color }))]
    expect(projectColorChoices(full)).toEqual(['olive'])
  })
})
