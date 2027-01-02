// 명세 195 PR 2: 앱 밖 에이전트의 전체 스위치와 회사별 권한
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { OutsideView } from '@rw/core/contract/outside'
import { setupApi, type SetupView } from './api'
import { logText, OutsideAgents } from './OutsideAgents'

type Row = SetupView['agents'][number]
type Company = OutsideView['companies'][number]
const row = (key: Row['key'], name: string, o: Partial<Row> = {}): Row => ({ key, name, installed: true, registered: false, at: null, command: 'x', ...o })
const co = (key: Company['key'], o: Partial<Company> = {}): Company => ({ key, at: null, allowed: true, projects: true, library: true, chats: false, say: false, write: false, scope: null, ...o })
const show = (on: boolean): string => {
  // 이 부품이 읽는 것은 agents와 outside뿐이다
  const setup = {
    agents: [row('claude-code', 'Claude Code', { registered: true }), row('codex', 'Codex', { registered: true }), row('antigravity', 'Antigravity'), row('grok', 'Grok', { installed: false })],
    outside: { on, companies: [co('anthropic', { write: true, scope: ['a', 'b'] }), co('openai', { allowed: false }), co('google'), co('xai'), co('other', { projects: false, library: false })] },
  } satisfies Pick<SetupView, 'agents' | 'outside'>
  return renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><OutsideAgents setup={setup as SetupView} onSaved={() => undefined} /></QueryClientProvider>)
}

it('전체를 켜면 회사마다 줄이 있고, 알려진 회사에 스위치, 등록 전이면 「연결」, 없는 에이전트는 명령만', () => {
  const html = show(true)
  const switches = [...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map(([b]) => [/aria-label="([^"]*)"/.exec(b)?.[1], /aria-checked="([^"]*)"/.exec(b)?.[1]])
  expect(switches).toEqual([['앱 밖 에이전트의 접속', 'true'], ['Anthropic 접속 받기', 'true'], ['OpenAI 접속 받기', 'false'], ['그 밖의 에이전트 접속 받기', 'true']])
  expect(html).toContain('읽기: 프로젝트 2개, 라이브러리 · 쓰기: 켜짐')
  expect(html).toContain('막음. 이 앱을 쓰지 못합니다.')
  expect(html).toContain('읽기: 꺼짐 · 쓰기: 꺼짐')
  expect(html.match(/>연결</g)).toHaveLength(1)
  expect(html).toContain('x.ai/cli/install.sh')
})

it('전체를 끄면 회사의 줄이 없다', () => {
  expect(show(false)).not.toContain('Anthropic')
})

it('이력 한 줄은 한 일 · 프로젝트 · 대상 · 도구를 적는다', () => {
  const base = { id: '1', at: '2027-01-02T00:00:00Z', company: 'openai' } as const, title = () => '색칠 문제'
  expect(logText({ ...base, tool: 'note_edit', area: 'projects', write: true, project: 'p', what: 'a.md' }, title)).toBe('수정 · 색칠 문제 · a.md · note_edit')
  expect(logText({ ...base, tool: 'chat_list', area: 'chats', result: 'refused' }, title)).toBe('막힘 · 대화 · chat_list')
  expect(logText({ ...base, set: { perm: 'scope', count: null } }, title)).toBe('읽는 범위: 모든 프로젝트')
  expect(logText({ ...base, set: { perm: 'chats', to: true } }, title)).toBe('대화 읽기: 켬')
})

it('권한은 그 회사 하나의 보낸 칸만 바꾼다', async () => {
  const sent = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { headers: { 'content-type': 'application/json' } }))
  await setupApi.setOutsidePerms('xai', { chats: true })
  expect(sent.mock.calls[0]?.[0]).toBe('/api/setup/outside/xai')
  expect(sent.mock.calls[0]?.[1]).toMatchObject({ method: 'PUT', body: '{"chats":true}' })
  sent.mockRestore()
})
