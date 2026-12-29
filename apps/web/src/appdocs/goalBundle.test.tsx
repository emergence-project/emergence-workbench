// 명세까지 한 번에 승인하기: 승인할 수 있을 때만 하단 띠에 단추가 있고, 다른 에이전트가 본 것을 그대로 보인다 (명세 143 PR 2, C14 · 명세 177 PR 2)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { AppDocBundle, AppDocs } from '../api'
import { ABOUT_INDEX } from '../about/pages'
import { qk } from '../queries'
import { GoalBar, goalStep, GoalSpecs } from './GoalBundle'
import { docsModel } from './model'
import { CALM } from './sample.fixture'

const P = '.agents/goals/2026-12-29-lists.md', S = '.agents/specs/12-x.md', OLD = '.agents/goals/archive/2026-11-10-folders.md'
const SEEN: AppDocBundle['seen'] = { state: 'done', chat: 'c1', error: null, missing: [], conflict: [], similar: [] }
const bundle = (o: Partial<AppDocBundle> = {}): AppDocBundle => ({ path: P, key: 'a'.repeat(64), why: [], approved: false, reasons: [{ name: '배경', text: '4초 걸렸다.' }, { name: '이유', text: '' }], conditions: [{ id: 'G1', text: '1초 안에 열린다', how: '측정', by: [{ path: S, title: '12 명세' }] }],
  specs: [{ path: S, title: '12 명세', units: 2, left: true, area: ['노트'], files: 1, risk: ['a.ts'] }], not: [{ text: '모양은 그대로', from: P }], seen: SEEN, ...o })
const list: AppDocs = { source: 'main', admin: true, commit: 'c', fetchedAt: null, locks: [], prs: { at: null, error: null }, todo: { mine: [], asks: [] }, ...CALM, docs: [], drafts: [] }
function show(b: AppDocBundle, listed: string[] = [], o: { approvable?: boolean; run?: boolean } = {}) {
  const client = new QueryClient(), model = docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })
  client.setQueryData(qk.appDocBundle(P), b)
  client.setQueryData(qk.entrust, { list: listed.map((path) => ({ path })), run: o.run ? {} : null, report: null })
  return renderToStaticMarkup(<QueryClientProvider client={client}><GoalSpecs model={model} path={P} opts={{}} /><GoalBar model={model} path={P} approvable={!!o.approvable} say={null} sayNote={null} before={(go) => go()} plain={o.approvable && <button data-ui="승인" />} find={() => {}} /></QueryClientProvider>)
}
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const button = (html: string, ui: string) => new RegExp(`<button[^>]*data-ui="${ui}"[^>]*>`).exec(html)?.[0]

it('다른 에이전트가 다 보았고 까닭이 없으면 승인할 수 있다. 명세는 접은 줄로 보인다', () => {
  const html = show(bundle())
  expect(button(html, '승인하고 시작')).not.toContain('disabled')
  expect(button(html, '명세 펼치기')).toContain('aria-expanded="false"')
  for (const x of ['승인하면 명세 1개를 차례로 만듭니다', '조각 2개', '고위험 · 잠긴 파일 1개', '빠진 조건 없음', '서로 어긋나는 명세 없음', '지난 목표와 닮은 것 없음']) expect(words(html)).toContain(x)
  expect(words(html), '목표가 하지 않을 것은 목표의 글에 있다').not.toContain('모양은 그대로')
  expect(words(show(bundle({ not: [{ text: '모양은 그대로', from: S }] })))).toContain('명세가 하지 않을 것')
})
it.each([['아직 보지 않음', { seen: { ...SEEN, state: 'none' as const } }, '다른 에이전트가 봅니다'], ['보는 중', { seen: { ...SEEN, state: 'running' as const } }, '보는 중입니다'], ['실패', { seen: { ...SEEN, state: 'failed' as const, error: '답이 없음' } }, '답이 없음'], ['승인할 수 없는 까닭', { why: ['채우는 명세가 없는 조건: G2'] }, '채우는 명세가 없는 조건: G2']])('%s이면 승인하는 단추가 없고 까닭을 글로 보인다', (_n, o, say) => {
  const html = show(bundle(o))
  expect(button(html, '승인하고 시작')).toBeUndefined()
  expect(words(html)).toContain(say); expect(words(html)).not.toContain('빠진 조건 없음')
  expect(!!button(html, '다른 에이전트에게 보이기')).toBe('seen' in o && o.seen.state !== 'running')
})
it('찾은 것과, 닮은 지난 목표를 그만둔 이유와 함께 보인다. 찾은 것이 있어도 정하는 것은 사용자다', () => {
  const html = show(bundle({ seen: { ...SEEN, missing: ['G1 표를 여는 일이 없다'], similar: [{ path: OLD, text: '폴더 하나가 다시 커져 그만두었다' }] } }))
  for (const x of ['빠진 조건 1', 'G1 표를 여는 일이 없다', '폴더 하나가 다시 커져 그만두었다', '다른 에이전트가 찾은 것 1개']) expect(words(html)).toContain(x)
  expect(button(html, '승인하고 시작')).toBeDefined()
})
it('이미 맡긴 다른 명세가 함께 시작되면 누르기 전에 말한다', () => {
  expect(words(show(bundle(), ['.agents/specs/3-y.md', S]))).toContain('맡긴 명세에 이미 넣어 둔 것 1개도 함께 시작합니다')
  expect(words(show(bundle(), [S]))).not.toContain('함께 시작합니다')
})
it('명세까지 시작할 수 없어도 목표는 승인할 수 있다', () => {
  const html = show(bundle({ why: ['채우는 명세가 없는 조건: G2'] }), [], { approvable: true })
  expect(button(html, '승인')).toBeDefined(); expect(words(html)).toContain('채우는 명세가 없는 조건: G2')
})
it('승인해 하는 중이거나 남은 조각이 없으면 띠가 없다 (명세 177 C6)', () => {
  const plain = { approvable: false, running: null }
  expect(goalStep(bundle({ approved: true }), { ...plain, running: [S] })).toBeNull()
  expect(goalStep(bundle({ approved: true }), { ...plain, running: [] })).toBe('start')
  expect(goalStep(bundle({ approved: true, why: ['남은 조각이 없습니다'], specs: [] }), plain)).toBeNull()
  expect(goalStep(bundle({ approved: true, why: ['채우는 명세가 없는 조건: G1'], specs: [], conditions: [{ id: 'G1', text: '', how: null, by: [] }] }), plain)).toBe('why')
  expect(show(bundle({ approved: true }), [S], { run: true })).not.toContain('data-ui="하단 띠"')
})
