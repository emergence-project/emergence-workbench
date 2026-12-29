import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { answerModel, answerPerm, MemberItem, RoomItem, RoomManage, roomOf, RoomStrip, useComposerDebate, useComposerRoom } from './CentralRoom'
import { DebateMember, DebatePanel, seatModel } from './Debate'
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

// 명세 168 C12: 토론이 꺼진 앱에서는 입력란에 토론이 보이지 않는다
test('any conversation offers a debate in its input only while debates are on', () => {
  const Input = () => { const d = useComposerDebate(true); return createElement('p', null, d ? `${d.commands?.[0]?.cmd}|${d.when?.('/토론 맞나')}|${d.when?.('맞나')}` : 'none') }
  const off = new QueryClient()
  off.setQueryData(qk.agentCentral, {})
  expect(draw(Input, {})).toContain('/토론|true|false')
  expect(renderToStaticMarkup(createElement(QueryClientProvider, { client: off }, createElement(Input)))).toContain('none')
})

test('an answer shows the permission it was asked with, read from the answer itself', () => {
  expect(answerPerm({ fold: true })).toBe('read')
  expect(answerPerm({})).toBe('talk')
})

// 12/28 피드백 「이건 어떻게 고치지?」: Gemini가 키가 없어 답하지 못했는데, 그 줄에서 고치는 자리로 갈 길이 없었다
test('an answer that failed for a missing setup links to the settings page that fixes it', () => {
  const failed = (view: FunctionComponent<{ it: never }>, by: string, error: string, kind: object, more = {}) => {
    const client = new QueryClient()
    client.setQueryData(qk.agentKinds, [{ id: by, name: by, installed: true, login: true, ...kind }])
    return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(view, { it: { kind: 'member', at: '2026-12-28T11:22:00', by, error, ...more } as never })))
  }
  const noKey = 'Gemini API key is missing or not configured.'
  for (const [view, more] of [[MemberItem, {}], [DebateMember, { stage: 'answer' }]] as const) {
    // 옛 구글 로그인 파일이 있어 로그인한 것으로 보여도, 답의 글로 안다
    for (const kind of [{ login: false }, { login: true }]) {
      const html = failed(view, 'gemini', noKey, kind, more)
      expect(html).toContain(`! ${noKey}`)
      expect(html).toMatch(/href="#\/settings\/agents\/accounts"[^>]*>API 키에서 키 넣기 ›</)
    }
    expect(failed(view, 'gemini', 'API key not valid', { key: true }, more)).toContain('API 키에서 관리 ›')
    expect(failed(view, 'codex', 'exit 1', { login: false }, more)).toContain('로그인 안 됨 · 설정 열기 ›')
    // 설정 탓이 아니면 링크가 없다
    expect(failed(view, 'gemini', 'timeout', { key: true }, more)).not.toContain('답 못 한 까닭 고치기')
  }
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

// 12/29: 답하지 않는 참가자를 멈출 길이 없었다
test('a member that is still answering has a stop button, and a finished one has none', () => {
  const it = { kind: 'member', at: '2026-12-29T10:00:00', by: 'gemini' }
  expect(draw(MemberItem, { it: it as never })).toContain('data-ui="참가자 멈추기"')
  for (const more of [{ text: '답' }, { error: '멈췄습니다' }]) expect(draw(MemberItem, { it: { ...it, ...more } as never })).not.toContain('참가자 멈추기')
})

// 12/29: 토론 설정이 노력을 뺀 모델 이름(g)을 보내, 그 에이전트가 모델을 적용하지 못하고 기본 모델로 답했다
test('debate settings send the exact model an agent lists; Claude and Codex keep effort apart', () => {
  const list = ['g/low', 'g/medium', 'h/high'].map((value) => ({ value, name: value, desc: '' }))
  const ag = 'x-Antigravity' as const
  expect(seatModel({ agent: ag }, 'g', list)).toEqual({ agent: ag, model: 'g/medium' })
  expect(seatModel({ agent: ag, model: 'g/low', effort: 'high' }, 'h', list)).toEqual({ agent: ag, model: 'h/high' })
  expect(seatModel({ agent: ag, model: 'g/low' }, '', list)).toEqual({ agent: ag })
  expect(seatModel({ agent: 'codex', effort: 'high' }, 'g', list)).toEqual({ agent: 'codex', model: 'g', effort: 'high' })

  const client = new QueryClient()
  client.setQueryData(qk.agentModels(ag), list)
  const seats = (model: string) => renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(DebatePanel, { chat: { id: 'd', state: 'idle', debate: { q: 'q', seats: [{ agent: ag, model }, { agent: ag, model: 'g/low' }], judge: { agent: 'claude-code' }, rounds: 1, skip: true, step: 'done', round: 0, by: 'user' } } as never })))
  expect(seats('g/low')).not.toContain('다시 고르기')
  // 전에 잘못 저장한 값은 고른 것처럼 보이지 않는다
  expect(seats('g')).toContain('g/low · 다시 고르기')
})
