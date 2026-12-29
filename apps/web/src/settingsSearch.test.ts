import { describe, expect, it } from 'vitest'
import { href, parseRoute } from './router'
import { rank } from './searchMatch'
import { settingsScreens } from './settingsSearch'
import { partOf, settingsName, SETTINGS_GROUPS } from './SettingsPage'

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
    // 이름이 바뀌거나 다른 쪽으로 들어간 것도 옛 이름으로 찾는다 (명세 161)
    expect(find('저장소')).toContain('#/settings/sync')
    expect(find('개인 저장소')).toEqual(['#/settings/backup'])
    expect(find('라이브러리 폴더')).toEqual(['#/settings/library'])
  })
  it('형식 이름으로 작업물 쪽을 찾는다 (명세 163)', () => {
    for (const q of ['csv', 'html', '형식']) expect(find(q), q).toContain('#/settings/formats')
  })
  it('사이드바에 없는 쪽은 찾지 않는다', () => {
    expect(find('폰에서 보기')).toEqual([])
    expect(find('폰에서 보기', true)).toEqual(['#/settings/devices'])
    expect(find('관리자')).toEqual([])
    expect(find('관리자', false, true)).toEqual(['#/settings/admin'])
  })
  it('주소는 모두 자기 쪽을 연다', () => {
    for (const p of settingsScreens(true, true)) expect(parseRoute(href(p.to))).toEqual(p.to)
  })
})

describe('설정의 네 묶음 (명세 161)', () => {
  it('묶음의 차례와 줄', () => {
    expect(SETTINGS_GROUPS.map((g) => [g.key, g.parts.map((p) => p.key)])).toEqual([
      ['general', ['screen', 'alerts', 'agents']],
      ['research', ['features', 'latex', 'formats', 'library']],
      ['keep', ['sync', 'backup', 'storage', 'devices']],
      ['app', ['update', 'admin']],
    ])
  })
  it('설정을 열면 화면이 먼저 보인다', () => {
    expect(partOf(undefined)).toBe('screen')
    expect(partOf('nope')).toBe('screen')
  })
  it('다른 쪽으로 들어간 절과 옛 주소는 그것이 있는 쪽을 연다', () => {
    const at = (hash: string) => { const r = parseRoute(hash); return r.page === 'settings' ? partOf(r.part) : r.page }
    expect(at('#/repos')).toBe('sync')
    expect(at('#/settings/repos')).toBe('sync')
    expect(at('#/settings/phone')).toBe('devices')
    expect(at('#/settings/advanced')).toBe('devices')
    expect(at('#/server')).toBe('devices')
    expect(at('#/account/elsewhere')).toBe('devices')
    expect(at('#/settings/editor')).toBe('latex')
    expect(at('#/latex')).toBe('latex')
    expect(at('#/settings/papers')).toBe('library')
    expect(at('#/settings/library-figures')).toBe('library')
    expect(at('#/settings/google')).toBe('account')
  })
  it('폰의 머리줄은 그 쪽의 이름', () => {
    expect(settingsName('repos', undefined)).toBe('동기화')
    expect(settingsName('latex', undefined)).toBe('문서')
    expect(settingsName('agents', 'accounts')).toBe('에이전트 계정')
  })
})
