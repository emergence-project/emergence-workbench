// 목표의 쪽에 남는 보고: 조건마다 결과와 근거, 읽지 않은 보고에만 「읽음」 (명세 143 PR 3)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { EntrustState as State } from '@rw/core/contract/entrust'
import type { AppDocs, EntrustGoal, EntrustState } from '../api'
import { ABOUT_INDEX } from '../about/pages'
import { qk } from '../queries'
import { EntrustSec } from './Entrust'
import { GoalReport } from './GoalReport'
import { docsModel } from './model'
import { CALM } from './sample.fixture'

const P = '.agents/goals/2026-12-29-lists.md', from = '2026-12-24T14:10:00.000Z', to = '2026-12-24T23:00:00.000Z'
const cond = (id: string, result: EntrustGoal['conditions'][number]['result'], why: string) => ({ id, text: `조건 ${id}`, result, why })
const goal = (o: Partial<EntrustGoal> = {}): EntrustGoal => ({ path: P, title: '목록', state: 'done', why: null, chat: 'k1', conditions: [cond('G1', 'met', '0.6초. PR #41'), cond('G2', 'met', '시험이 본다')], next: [], ...o })
const state = (g: EntrustGoal, read = false): EntrustState => State.parse({ list: [], run: null, goals: [{ ...g, from, to, merged: 2 }], report: { from, to, why: '끝', read, merged: [], left: [], checked: [], goals: [g], judged: [], pauses: [], usage: [] } })
const list: AppDocs = { source: 'main', admin: true, commit: 'c', fetchedAt: null, locks: [], prs: { at: null, error: null }, todo: { mine: [], asks: [] }, ...CALM, editable: true, docs: [], drafts: [] }
const show = (v: EntrustState, sec = false) => {
  const client = new QueryClient(), model = docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })
  client.setQueryData(qk.entrust, v)
  return renderToStaticMarkup(<QueryClientProvider client={client}>{sec ? <EntrustSec model={model} /> : <GoalReport model={model} path={P} opts={{}} repo="https://github.com/a/b" />}</QueryClientProvider>)
}
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

it('조건마다 결과와 근거를 보이고, 모두 채워졌으면 그렇게 말한다. 확인한 대화와 PR로 갈 수 있다', () => {
  const html = show(state(goal()))
  for (const x of ['조건이 모두 채워져 끝남', 'G1 조건 G1', '0.6초', '시험이 본다', '채워짐 ›']) expect(words(html)).toContain(x)
  expect(html).toContain('https://github.com/a/b/pull/41'); expect(html).toContain('#/agent/k1')
  expect(html).toContain('보고를 읽음'); expect(show(state(goal(), true))).not.toContain('보고를 읽음')
})
it('모자란 것과 직접 확인할 것을 세고, 하지 않은 생각은 따로 적는다', () => {
  const said = words(show(state(goal({ conditions: [cond('G1', 'met', 'ㄱ'), cond('G2', 'short', '여는 일이 없다'), cond('G3', 'unsure', '휴대폰에서 본다')], next: ['여러 장으로 받기'] }))))
  for (const x of ['조건 3개 가운데 1개가 채워짐 · 1개가 모자람 · 1개는 직접 확인', '여는 일이 없다', '확인할 차례', '다음에 할 것 1', '여러 장으로 받기', '조건에 없어 하지 않음']) expect(said).toContain(x)
  expect(said).not.toContain('모두 채워져')
})
it('보지 못한 조건은 채워짐이 아니라 「확인 전」이고 까닭을 말한다. 맡긴 명세의 보고에도 같은 말이 보인다', () => {
  const v = state(goal({ state: 'failed', why: '한도에 걸림', conditions: [cond('G1', 'none', '')] }))
  for (const html of [show(v), show(v, true)]) expect(words(html)).toContain('조건을 확인하지 못함 · 한도에 걸림')
  expect(words(show(v))).toContain('확인 전'); expect(words(show(v))).not.toContain('채워짐')
})
