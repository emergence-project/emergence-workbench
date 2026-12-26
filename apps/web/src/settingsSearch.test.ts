import { describe, expect, it } from 'vitest'
import { href, parseRoute } from './router'
import { rank } from './searchMatch'
import { settingsScreens } from './settingsSearch'

const find = (q: string, multi = false, admin = false) => rank(settingsScreens(multi, admin), q, (p) => [p.title, p.where], 4).map((p) => href(p.to))

describe('전역 검색의 설정 쪽', () => {
  it('쪽 이름으로 그 설정을 찾는다', () => {
    expect(find('백업')[0]).toBe('#/settings/backup')
    expect(find('알림')[0]).toBe('#/settings/alerts')
    expect(find('latex')[0]).toBe('#/settings/latex')
  })
  it('그 쪽에서 정하는 것으로도 찾는다', () => {
    expect(find('테마')).toEqual(['#/settings/screen'])
    expect(find('다크')).toEqual(['#/settings/screen'])
  })
  it('사이드바에 없는 쪽은 찾지 않는다', () => {
    expect(find('폰에서 보기')).toEqual([])
    expect(find('폰에서 보기', true)).toEqual(['#/settings/phone'])
    expect(find('관리자')).toEqual([])
    expect(find('관리자', false, true)).toEqual(['#/settings/admin'])
  })
  it('주소는 모두 자기 쪽을 연다', () => {
    for (const p of settingsScreens(true, true)) expect(parseRoute(href(p.to))).toEqual(p.to)
  })
})
