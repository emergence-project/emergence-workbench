import { describe, expect, it } from 'vitest'
import { splitSelectors, stateSelector, themeSelector } from './partsStates'

describe('상태별 모양 견본의 규칙 사본', () => {
  it('상태 가상 클래스를 견본 클래스로 바꾼다', () => {
    expect(stateSelector('.btn:hover:not(:disabled)')).toBe('.btn.ps-hover:not(:disabled)')
    expect(stateSelector('.btn:focus-visible')).toBe('.btn.ps-focus')
    expect(stateSelector('select:focus')).toBe('select.ps-focus')
    expect(stateSelector('.a:active')).toBe('.a.ps-active')
    expect(stateSelector('.tab:focus-within .x')).toBeNull()
  })
  it('상태가 없거나 :not 안에 있으면 건너뛴다 (견본 밖에 걸리지 않게)', () => {
    expect(stateSelector('.btn')).toBeNull()
    expect(stateSelector('.icon-btn:not(:hover)')).toBeNull()
  })
  it('값 규칙은 판으로 옮기고, 테마 속성은 판의 클래스로 바꿔 무게를 지킨다', () => {
    expect(themeSelector(':root')).toBe(':root .ps-panel')
    expect(themeSelector(':root[data-accent="plum"]')).toBe(':root[data-accent="plum"] .ps-panel')
    expect(themeSelector(':root[data-theme="dark"]')).toBe(':root .ps-panel.ps-dark')
    expect(themeSelector(':root[data-theme="dark"][data-accent="plum"]')).toBe(':root[data-accent="plum"] .ps-panel.ps-dark')
    expect(themeSelector(':root[data-theme="light"]')).toBeNull()
    expect(themeSelector(':root .x')).toBeNull()
  })
  it('괄호 안의 쉼표는 나누지 않는다', () => {
    expect(splitSelectors('.a:is(.b, .c), .d')).toEqual(['.a:is(.b, .c)', '.d'])
  })
})
