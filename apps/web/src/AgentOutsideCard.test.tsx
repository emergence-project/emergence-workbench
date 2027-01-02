// 앱 밖 에이전트의 말로 시작하는 일의 허락 카드 (명세 195 PR 3, 승인 시안). 막기와 한 번만 하기는 apps/server/src/outsideSay.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Chat } from './api'
import { dockPending } from './AgentAskDock'
import { OutsideCard, type OutsideCardItem } from './AgentOutsideCard'

const card = (more: Partial<OutsideCardItem> = {}): OutsideCardItem => ({ kind: 'outside', at: '2027-01-02T00:00:00', id: 'k1', by: 'Claude Code', text: '오타를 찾아 고칩니다.\n둘째 줄', open: { role: 'app', title: '오타 고치기' }, ...more })
const chat = { id: 'c1', rid: '_central', agent: 'claude-code', items: [] } as unknown as Chat
const draw = (x: OutsideCardItem) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><OutsideCard chat={chat} it={x} dock /></QueryClientProvider>)
const text = (html: string) => html.replace(/<[^>]*>/g, '')

it('새 대화: 누가 전한 말인지, 받을 곳과 글 전체, 세 단추', () => {
  const html = draw(card())
  for (const x of ['허락새 대화를 열까요?', '앱 밖 에이전트(Claude Code)가 전한 말로 시작하는 일입니다.', '받을 곳 · 앱 고치기, 새 대화', '오타 고치기', '둘째 줄', '아니요, 할 말 쓰기거절허락']) expect(text(html)).toContain(x)
  expect(dockPending(card())).toBe(true)
})
it('글에 없는 것(에이전트 · 먼저 하기 · 파일)도 보인다', () => {
  const all = text(draw(card({ open: { role: 'app', title: 'x', agent: 'codex', urgent: true, files: ['a.ts'] } })))
  for (const x of ['codex', '먼저 하기', '고칠 파일: a.ts']) expect(all).toContain(x)
})
it('있는 대화에 전하기', () => {
  for (const x of ['이 대화에 전할까요?', '받을 곳 · 검색 고치기']) expect(text(draw(card({ open: undefined, send: { id: 'c9' }, to: '검색 고치기' })))).toContain(x)
})
it('답한 카드는 한 줄이다', () => {
  expect(text(draw(card({ answer: 'refused' })))).toBe('거절함오타 고치기')
  expect(draw(card({ answer: 'allowed', kid: 'c2' }))).toContain('c2')
  expect(dockPending(card({ answer: 'refused' }))).toBe(false)
})
