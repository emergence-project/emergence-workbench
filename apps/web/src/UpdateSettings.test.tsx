// 설정 › 앱 기본정보의 업데이트 설정 줄 (명세 162 C23). 값을 적고 읽는 쪽은 apps/server/src/syncSettings.test.ts
import type { SyncSettingsView } from '@rw/core/contract/settings'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { UpdateRows } from './SyncSettings'

const view = (more: Partial<SyncSettingsView> = {}): SyncSettingsView => ({
  publish: { mode: 'auto', every: 30 }, pull: { mode: 'auto', every: 600 }, update: { mode: 'auto', every: 3600 }, restart: 1800,
  available: { publish: true, pull: true, update: true }, keeper: { on: true }, ...more,
})
const draw = (s: SyncSettingsView, admin = false) => renderToStaticMarkup(<UpdateRows s={s} admin={admin} onSave={() => {}} />)
/** 그 부위의 스위치 태그 */
const keeper = (html: string) => /<button[^>]*data-ui="에이전트 이어 가기 스위치"[^>]*>/.exec(html)![0]

it('고른 값을 세 줄에 보인다', () => {
  const html = draw(view())
  for (const x of ['앱 업데이트 확인', '일하는 중에 새 버전으로 바꾸기', '앱이 다시 켜져도 에이전트 이어 가기']) expect(html).toContain(x)
  expect(html).toContain('앱 업데이트 확인: 1시간마다')
  expect(html).toContain('일하는 중에 새 버전으로 바꾸기: 30분마다')
  expect(draw(view({ update: { mode: 'auto', every: 1200 } }))).toMatch(/value="20"[\s\S]*앱 업데이트 확인: 직접/)
  expect(keeper(html)).toContain('aria-checked="true"')
  expect(keeper(draw(view({ keeper: { on: false } })))).toContain('aria-checked="false"')
})

it('자동을 꺼도 이어 가기는 고를 수 있다', () => {
  const html = draw(view({ update: { mode: 'manual', every: 3600 } }))
  const pills = html.match(/<button[^>]*data-ui="간격"[^>]*>/g)!
  expect(pills).toHaveLength(2)
  for (const x of pills) expect(x).toContain('disabled=""')
  expect(keeper(html)).not.toContain('disabled')
})

it('쓸 수 없는 앱에서는 까닭을 보이고 잠근다. 스스로 받지 않는 앱에는 업데이트 줄이 없다', () => {
  for (const [no, why] of [['windows', '윈도우'], ['sample', '예제 모드'], ['dev', '서비스'], ['path', '경로']] as const) {
    const html = draw(view({ keeper: { on: false, no }, available: { publish: true, pull: true, update: false } }))
    expect(html).toContain(why)
    expect(keeper(html)).toContain('disabled')
    expect(html).not.toContain('앱 업데이트 확인')
  }
})
