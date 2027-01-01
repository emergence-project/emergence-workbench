// 지침 제안 카드에 답한 때의 한 줄 (피드백 1/2 01:21): 승인 전에 쓴 글 아래에 결과가 보인다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { APP_RID, type AppDocWrite, type ChatItem } from './api'
import { GuideAnswerLine } from './AgentGuideAnswer'
import type { GuideCardItem } from './AgentGuideCard'
import { writeSince } from './appdocs/writes'
import { chatRows } from './ChatRows'
import { qk } from './queries'
import type { RowChat } from './rowChat'

const DOC = '.agents/specs/12-split-list.md'
const at = (n: number) => new Date(Date.UTC(2027, 0, 1, 0, n)).toISOString()
const card = (n: number, more: Partial<GuideCardItem> = {}): GuideCardItem => ({ kind: 'guide', at: at(n), id: `g${n}`, guide: { file: DOC, hash: 'h', edits: [], parts: [{ old: '가', new: '나' }] }, ...more })
const me = (n: number): ChatItem => ({ kind: 'user', at: at(n), text: '부탁' })
const say = (n: number): ChatItem => ({ kind: 'text', at: at(n), text: '카드가 답을 기다립니다' })
const step = (n: number): ChatItem => ({ kind: 'step', at: at(n), tool: 'Read', summary: 'a.md' })
const end = (n: number): ChatItem => ({ kind: 'result', at: at(n), ok: true })
const kinds = (items: ChatItem[], state: 'idle' | 'running' = 'idle') => chatRows(items, { rid: APP_RID, state }).map(({ b }) => (b.kind === 'one' ? b.item.kind : b.kind))

describe('답한 때의 줄의 자리', () => {
  it('답하기 전에 쓴 글 다음, 답한 뒤의 말 앞에 놓인다', () => {
    const items = [me(1), card(2, { answer: 'applied', answeredAt: at(5) }), say(3), end(4)]
    expect(kinds(items)).toEqual(['user', 'guide', 'answer', 'guide-answer'])
    expect(kinds([...items, me(6), say(7), end(8)])).toEqual(['user', 'guide', 'answer', 'guide-answer', 'user', 'answer'])
  })
  it('카드와 답 사이에 글이 없으면 두지 않는다', () => {
    expect(kinds([me(1), card(2, { answer: 'applied', answeredAt: at(3) }), say(4), end(5)])).toEqual(['user', 'guide', 'answer'])
    expect(kinds([me(1), card(2, { answer: 'applied', answeredAt: at(4) }), step(3)], 'running')).toEqual(['user', 'guide', 'proc'])
  })
  it('기다리는 카드 · 의견만 보낸 카드 · 새 카드로 바뀐 카드에는 없고, 거절과 넣지 못한 것에는 있다', () => {
    const shown = (answer?: GuideCardItem['answer']) => kinds([card(2, answer && { answer, answeredAt: at(5) }), say(3), end(4)]).includes('guide-answer')
    expect([undefined, 'said', 'withdrawn', 'rejected', 'stale', 'applied'].map((x) => shown(x as GuideCardItem['answer']))).toEqual([false, false, false, true, true, true])
  })
  it('카드 여럿에 답하면 답한 차례대로 놓인다', () => {
    const rows = chatRows([card(1, { answer: 'applied', answeredAt: at(6) }), card(2, { answer: 'rejected', answeredAt: at(5) }), say(3), end(4)], { rid: APP_RID, state: 'idle' })
    expect(rows.map((r) => r.key).slice(-2)).toEqual(['guide-answer g2', 'guide-answer g1'])
  })
})

const write = (more: Partial<AppDocWrite> = {}): AppDocWrite => ({ id: 'w', path: DOC, files: [DOC], state: 'waiting', did: ['save'], locked: false, highRisk: false, pr: { number: 7, url: 'https://github.com/example/example/pull/7' }, error: null, chat: null, at: at(5), undo: false, ...more })
const draw = (writes: AppDocWrite[], it0: Partial<GuideCardItem> = {}, chat: object = {}) => {
  const client = new QueryClient()
  client.setQueryData(qk.appDocs, { writes, checks: [] })
  return renderToStaticMarkup(<QueryClientProvider client={client}><GuideAnswerLine chat={{ id: 'c1', rid: APP_RID, ...chat } as unknown as RowChat} it={card(2, { answer: 'applied', answeredAt: at(5), ...it0 })} /></QueryClientProvider>)
}

describe('답한 때의 줄의 글', () => {
  it('앱 문서는 main에 넣는 진행과 PR을 잇는다', () => {
    const html = draw([write()])
    for (const x of ['승인함 · 앱이 main에 넣는 중', DOC, 'pull/7']) expect(html).toContain(x)
    expect(draw([write({ state: 'opening', pr: null })])).not.toContain('PR 보기')
    expect(draw([write({ state: 'merged', at: at(30) })])).toContain('main에 넣음')
    expect(draw([write({ state: 'blocked' })])).toContain('합치지 못함')
  })
  it('진행을 모르면 글에서 보라고 하고, 거절에는 진행이 없다', () => {
    expect(draw([])).toContain('승인함 · 진행은 글에서 보기')
    expect(draw([write()], {}, { machine: '다른 컴퓨터' })).toContain('진행은 글에서 보기')
    const no = draw([write()], { answer: 'rejected' })
    expect(no).toContain('거절함'); expect(no).not.toContain('pull/7')
    expect(draw([write()], {}, { rid: 'p1' })).toContain('지침에 넣음')
  })
  it('답하기 전의 일, 다른 글의 일, 잠금을 바꾸는 일은 그 승인의 진행이 아니다', () => {
    const lock = { on: true, paths: [DOC], landed: false }
    expect(writeSince([write({ at: at(1) }), write({ files: ['x.md'] }), write({ lock }), write({ did: ['compare'] })], DOC, at(5))).toBeUndefined()
    expect(writeSince([write({ id: 'later', at: at(40) }), write({ id: 'mine', at: at(9) })], DOC, at(5))?.id).toBe('mine')
  })
})
