// 묶어서 승인하는 화면: 승인할 수 있을 때만 단추가 켜지고, 다른 에이전트가 본 것을 그대로 보인다 (명세 143 PR 2, C14)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { AppDocBundle, AppDocs } from '../api'
import { ABOUT_INDEX } from '../about/pages'
import { qk } from '../queries'
import { BundleButton, GoalBundle } from './GoalBundle'
import { docsModel } from './model'
import { CALM } from './sample.fixture'

const P = '.agents/goals/2026-12-29-lists.md', S = '.agents/specs/12-x.md', OLD = '.agents/goals/archive/2026-11-10-folders.md'
const SEEN: AppDocBundle['seen'] = { state: 'done', chat: 'c1', error: null, missing: [], conflict: [], similar: [] }
const bundle = (o: Partial<AppDocBundle> = {}): AppDocBundle => ({ path: P, key: 'a'.repeat(64), why: [], approved: false, reasons: [{ name: '배경', text: '4초 걸렸다.' }, { name: '이유', text: '' }], conditions: [{ id: 'G1', text: '1초 안에 열린다', how: '측정', by: [{ path: S, title: '12 명세' }] }],
  specs: [{ path: S, title: '12 명세', units: 2, left: true, area: ['노트'], files: 1, risk: ['a.ts'] }], not: [{ text: '모양은 그대로', from: P }], seen: SEEN, ...o })
const list: AppDocs = { source: 'main', admin: true, commit: 'c', fetchedAt: null, locks: [], prs: { at: null, error: null }, todo: { mine: [], asks: [] }, ...CALM, docs: [], drafts: [] }
function show(b: AppDocBundle, listed: string[] = [], button = false) {
  const client = new QueryClient()
  client.setQueryData(qk.appDocBundle(P), b)
  client.setQueryData(qk.entrust, { list: listed.map((path) => ({ path })), run: null, report: null })
  return renderToStaticMarkup(<QueryClientProvider client={client}>{button ? <BundleButton path={P} onOpen={() => {}} /> : <GoalBundle model={docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })} path={P} opts={{}} onClose={() => {}} />}</QueryClientProvider>)
}
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const off = (html: string, ui: string) => new RegExp(`<button[^>]*data-ui="${ui}"[^>]*>`).exec(html)![0].includes('disabled')

it('다른 에이전트가 다 보았고 까닭이 없으면 승인할 수 있다', () => {
  const html = show(bundle())
  expect(off(html, '승인하고 시작')).toBe(false)
  for (const x of ['4초 걸렸다.', 'G1 1초 안에 열린다', '조각 2개', '고위험 · 잠긴 파일 1개', '목표에 적힌 것', '빠진 조건 없음', '서로 어긋나는 명세 없음', '지난 목표와 닮은 것 없음']) expect(words(html)).toContain(x)
})
it.each([['아직 보지 않음', { seen: { ...SEEN, state: 'none' as const } }], ['보는 중', { seen: { ...SEEN, state: 'running' as const } }], ['실패', { seen: { ...SEEN, state: 'failed' as const, error: '답이 없음' } }], ['승인할 수 없는 까닭', { why: ['채우는 명세가 없는 조건: G2'] }]])('%s이면 승인하지 못한다', (_n, o) => {
  const html = show(bundle(o))
  expect(off(html, '승인하고 시작')).toBe(true)
  expect(words(html)).toContain('why' in o ? '채우는 명세가 없는 조건: G2' : o.seen.error ?? '다른 에이전트')
  if ('seen' in o) expect(words(html)).not.toContain('빠진 조건 없음')
})
it('찾은 것과, 닮은 지난 목표를 그만둔 이유와 함께 보인다. 찾은 것이 있어도 정하는 것은 사용자다', () => {
  const html = show(bundle({ seen: { ...SEEN, missing: ['G1 표를 여는 일이 없다'], similar: [{ path: OLD, text: '폴더 하나가 다시 커져 그만두었다' }] } }))
  expect(words(html)).toContain('빠진 조건 1'); expect(words(html)).toContain('G1 표를 여는 일이 없다'); expect(words(html)).toContain('폴더 하나가 다시 커져 그만두었다')
  expect(off(html, '승인하고 시작')).toBe(false)
})
it('이미 맡긴 다른 명세가 함께 시작되면 누르기 전에 말한다', () => {
  expect(words(show(bundle(), ['.agents/specs/3-y.md', S]))).toContain('맡긴 명세에 이미 넣어 둔 것 1개도 함께 시작합니다')
  expect(show(bundle(), [S])).not.toContain('함께 시작할 명세')
})
it('조건 옆의 단추는 까닭이 있으면 꺼지고 그 까닭을 말한다', () => {
  expect(off(show(bundle(), [], true), '묶어서 승인하기')).toBe(false)
  const html = show(bundle({ why: ['채우는 명세가 없는 조건: G2'] }), [], true)
  expect(off(html, '묶어서 승인하기')).toBe(true); expect(html).toContain('채우는 명세가 없는 조건: G2')
})
