// 「내 차례」가 많을 때 접는 규칙 (2027-01-01 사용자가 고른 시안 A): 같은 곳 · 같은 종류가 4개부터 한 줄, 수의 합은 접기 전과 같다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { APP_RID, type Task } from '../api'
import type { Notice } from '../NoticeBell'
import { href, parseRoute } from '../router'
import { FoldLine, goTurn } from './TurnFold'
import { foldTurns, inOrder, turnPlaces, turnSum, type TurnFold, type TurnItem } from './turns'

const went = vi.hoisted(() => ({ to: [] as unknown[] }))
vi.mock('../router', async (orig) => ({ ...(await orig<typeof import('../router')>()), go: (r: unknown) => { went.to.push(r) } }))

const task = (i: number, rid = 'p1'): TurnItem => ({ kind: 'task', key: `task:${rid}:${i}`, at: '', rid, project: rid, task: { id: `t${i}`, title: `작업 ${i}`, state: 'result' } as unknown as Task })
const notice = (key: string, n: Partial<Notice>): TurnItem => ({ kind: 'notice', key, at: '', notice: { key, kind: 'check', need: true, text: key, ...n } })
const doc = (i: number, id: string, n = 1) => notice(`doc${id}${i}`, { kind: 'doc', place: APP_RID, n, part: { id, name: id === 'ask' ? '정할 것' : '확인할 것', title: `글 ${i}` } })
const many = (n: number, make: (i: number) => TurnItem) => Array.from({ length: n }, (_, i) => make(i))
const shape = (rows: (TurnItem | TurnFold)[]) => rows.map((r) => (r.kind === 'fold' ? `${r.key}=${r.n}` : r.key))

describe('「내 차례」 접기', () => {
  it('같은 곳 · 같은 종류가 3개면 카드 그대로, 4개부터 한 줄이다. 곳이 다르면 따로 센다', () => {
    expect(shape(foldTurns(many(3, (i) => task(i))))).toEqual(['task:p1:0', 'task:p1:1', 'task:p1:2'])
    expect(shape(foldTurns([...many(4, (i) => task(i)), ...many(2, (i) => task(i, 'p2'))]))).toEqual(['task@p1=4', 'task:p2:0', 'task:p2:1'])
  })
  it('앱 문서는 갈래(정할 것 · 확인할 것)마다 접고, 조건이 많은 글 하나는 접지 않는다', () => {
    expect(shape(foldTurns([...many(4, (i) => doc(i, 'ask')), doc(0, 'check', 6)]))).toEqual([`doc:ask@${APP_RID}=4`, 'doccheck0'])
  })
  it('수로만 아는 것은 그 수가 4부터 한 줄이다', () => {
    const edits = (n: number): TurnItem => ({ kind: 'edits', key: 'e', at: '', rid: 'p1', project: 'P', n })
    expect(shape(foldTurns([edits(3)]))).toEqual(['e'])
    expect(shape(foldTurns([edits(5), notice('repo', { kind: 'repo', n: 9 })]))).toEqual(['edits@p1=5', 'repo:@=9'])
  })
  it('접어도 수의 합은 같다', () => {
    const items = [...many(5, (i) => task(i)), ...many(4, (i) => doc(i, 'check', 2)), notice('n', { n: 7 }), task(9, 'p2')]
    expect(foldTurns(items).reduce((sum, r) => sum + (r.kind === 'fold' ? r.n : turnSum([r])), 0)).toBe(turnSum(items))
  })
  it('멈춰 기다리는 대화가 맨 위이고 나머지는 종류 차례 그대로다', () => {
    expect(inOrder([notice('check', {}), task(1), notice('talk', { kind: 'chat', place: 'p1' })]).map((x) => x.key)).toEqual(['talk', 'task:p1:1', 'check'])
  })
  it('곳 고르기는 답할 것이 많은 곳부터이고, 고른 곳은 주소에 남는다', () => {
    expect(turnPlaces([task(1, 'p2'), ...many(2, (i) => doc(i, 'check', 3)), notice('x', {})])).toEqual([{ id: APP_RID, n: 6 }, { id: 'p2', n: 1 }])
    for (const r of [{ page: 'turns' }, { page: 'turns', place: '_app' }] as const) expect(parseRoute(href(r))).toEqual(r)
  })
  it('접힌 줄은 종류 · 곳 · 수를 보이고 처음에는 닫혀 있다', () => {
    const [fold] = foldTurns(many(12, (i) => task(i)))
    if (fold?.kind !== 'fold') throw new Error('접히지 않음')
    const html = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><FoldLine fold={fold} onPick={() => undefined} /></QueryClientProvider>)
    expect(html).toContain('판단을 기다리는 작업')
    expect(html).toContain('<span class="rail-count">12</span>')
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('작업 0')
  })
  it('작업을 누르면 판정할 첫 주장으로 간다. 주장이 없으면 그 작업으로', () => {
    const v2 = { status: { reasons: [{ kind: 'plan-confirm', count: 1 }, { kind: 'judge', count: 2, claims: ['C-02', 'C-03'] }] } }
    const x = task(1)
    if (x.kind !== 'task') throw new Error('작업이 아님')
    went.to = []
    goTurn({ ...x, task: { ...x.task, v2 } as unknown as Task }); goTurn(x)
    expect(went.to).toEqual([{ page: 'task', rid: 'p1', task: 't1', claim: 'C-02' }, { page: 'task', rid: 'p1', task: 't1' }])
  })
})
