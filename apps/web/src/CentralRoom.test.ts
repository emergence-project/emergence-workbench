import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { answerModel, answerPerm, RoomItem, RoomManage, roomOf, RoomStrip, useComposerRoom } from './CentralRoom'
import { qk } from './queries'

// 권한 이름과 설명 (12/26 피드백 「참가자 권한」): 방이 나오는 자리마다 이름이 같고, 마우스를 올리면 되는 일과 안 되는 일이 보인다
const TALK = '앱 개선을 카드로 제안합니다. 올리는 것은 내가 정합니다. 파일과 기록은 고치지 못합니다'
const READ = '앱 개선은 제안하지 못합니다'
const draw = <P extends object>(view: FunctionComponent<P>, props: P) => {
  const client = new QueryClient()
  client.setQueryData(qk.agentCentral, { room: {
    host: 'claude-code', asking: [], rules: { hostInvite: true, defaultPerm: 'read', callMax: 2 }, log: { total: 0, flipped: 0, recent: [] },
    members: [{ agent: 'claude-code', perm: 'edit', by: 'user' }, { agent: 'codex', perm: 'talk', by: 'user' }, { agent: 'gemini', perm: 'read', by: 'user' }],
  } })
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(view, props)))
}
/** 그 data-ui 단추들의 여는 태그 */
const tags = (html: string, ui: string) => html.match(new RegExp(`<button[^>]*data-ui="${ui}"[^>]*>`, 'g')) ?? []

test('the room strip and the members list use the same permission names, each with what it can and cannot do', () => {
  const strip = draw(RoomStrip, {})
  expect(strip).toMatch(new RegExp(`title="[^"]*${TALK}">답변 · 제안<`))
  expect(strip).toMatch(new RegExp(`title="[^"]*${READ}">요약<`))

  const manage = draw(RoomManage, { chat: { id: 'c', agent: 'claude-code', model: 'opus', effort: 'medium' } as never })
  const [host, codex, gemini] = tags(manage, '방 사람 권한')
  expect(host).toContain('하위 대화 · 파일 · PR을 맡습니다')
  expect(codex).toMatch(new RegExp(`data-tip="권한: 답변 · 제안\\. [^"]*${TALK}"`))
  expect(gemini).toMatch(new RegExp(`data-tip="권한: 요약\\. [^"]*${READ}"`))
  expect(tags(manage, '방 기본 권한')[0]).toMatch(new RegExp(`data-tip="새로 들어올 때 권한: 요약\\. [^"]*${READ}"`))
  for (const html of [strip, manage]) expect(html).not.toMatch(/>(읽기|답변)</)
})

test('room news and the @ menu use the same permission names', () => {
  const news = (perm: 'read' | 'talk') => draw(RoomItem, { it: { kind: 'room', at: '2026-12-26T10:00:00', act: 'perm', agent: 'codex', by: 'user', perm } as Extract<ChatItem, { kind: 'room' }> })
  expect(news('talk')).toContain('「답변 · 제안」')
  expect(news('read')).toContain('「요약」')
  const menu = draw(function Menu() { return createElement('p', null, useComposerRoom(true)?.people.map((p) => p.meta).join('|')) }, {})
  expect(menu).toContain('방장 · 수정|답변 · 제안|요약|')
})

test('an answer shows the permission it was asked with, read from the answer itself', () => {
  expect(answerPerm({ fold: true })).toBe('read')
  expect(answerPerm({})).toBe('talk')
})

test('an older server sends a room without a log: the screen fills it in', () => {
  const old = JSON.parse('{"host":"claude-code","members":[],"rules":{"hostInvite":true,"defaultPerm":"talk","callMax":2},"asking":[]}')
  expect(roomOf(old)?.log).toEqual({ total: 0, flipped: 0, recent: [] })
  expect(roomOf(undefined)).toBeUndefined()
})

test('an answer shows the reported model; without a report it says so and names the setting apart', () => {
  const list = [{ value: 'default', name: '기본 모델', desc: '' }, ...['high', 'ultra'].map((d) => ({ value: `gpt-6.3-astra[${d}]`, name: `GPT-6.3 Astra (${d})`, desc: '' }))]
  expect(answerModel({ used: { model: 'gpt-6.3-astra', effort: 'high' }, set: { model: 'default' } }, list)).toBe('GPT-6.3 Astra · 노력 높음')
  expect(answerModel({ set: { model: 'default' } }, list)).toBe('모델 확인 불가 · 설정: 기본 모델')
  expect(answerModel({ set: { model: 'gpt-6.3-astra[high]' } }, list)).toBe('모델 확인 불가 · 설정: GPT-6.3 Astra · 노력 높음')
  // 이 기능 전의 답
  expect(answerModel({}, list)).toBe('모델 확인 불가')
})
