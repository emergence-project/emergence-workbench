// 에이전트 · 모델 · 노력 메뉴 (12/23 피드백): 단이 고른 것을 따르는지, 설정이 덜 됐을 때의 까닭과 링크. 누르는 차례는 브라우저 검사(scripts/shots/input-drafts.mjs)가 본다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { agentsForNew, readyAgent } from './AgentPick'
import { agentTrouble, holdNew, troubleIn, troubleRoute } from './agentTrouble'
import type { AgentKind } from './api'
import type { Settings } from './ChatComposer'
import { ModelMenu, ModelPick, newModelsNote } from './ModelPick'
import { qk } from './queries'

type Kind = { id: AgentKind; name: string; installed: boolean; login?: boolean; existingOnly?: boolean }
const KINDS: Kind[] = [{ id: 'claude-code', name: 'Claude', installed: true, login: true }, { id: 'codex', name: 'Codex', installed: true, login: true }, { id: 'gemini', name: 'Gemini CLI', installed: true, login: true }]
const with_ = (id: AgentKind, x: Partial<Kind>) => KINDS.map((k) => (k.id === id ? { ...k, ...x } : k))
const MODELS = {
  'claude-code': [{ value: 'opus', name: 'Opus 5.6', desc: '', efforts: ['low', 'medium', 'high', 'max'] }, { value: 'haiku', name: 'Haiku 5.5', desc: '' }],
  codex: ['low', 'high'].map((d) => ({ value: `gpt-6-astra/${d}`, name: `GPT-6 Astra (${d})`, desc: '' })),
  gemini: [{ value: 'default', name: '기본 모델', desc: '' }],
}
const set = (x: Partial<Settings> = {}) => ({ agent: 'claude-code', model: 'opus', effort: 'medium', trust: 'auto', ...x }) as Settings
const accounts = (login = true) => ({ base: 'a', roles: {}, unset: [], accounts: [{ id: 'a', name: '개인 계정', login }, { id: 'b', name: '공용 계정', login: true }] })
function draw(o: { settings?: Partial<Settings>; kinds?: Kind[]; fixed?: boolean; signedIn?: boolean; whole?: boolean; server?: boolean; here?: boolean; models?: Record<string, unknown[]> } = {}) {
  const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  q.setQueryData(qk.agentKinds, o.kinds ?? KINDS)
  if (o.server) {
    q.setQueryData(qk.chatPlace, { server: { machine: 'mini', label: 'Mac mini', this: false }, remote: true, live: true, checked: true, open: false })
    q.setQueryData(qk.agentKindsHere, [...KINDS, { id: 'x-Antigravity', name: 'Antigravity', installed: true, login: true }])
  }
  for (const [a, m] of Object.entries({ ...MODELS, ...o.models })) q.setQueryData(qk.agentModels(a as AgentKind), m)
  q.setQueryData(qk.claudeAccounts, accounts(o.signedIn))
  const s = set(o.settings)
  const account = { name: '개인 계정', follows: true, id: 'a', kind: '중앙 · 개인 계정', tip: '', accounts: accounts(o.signedIn).accounts } as unknown as Parameters<typeof ModelMenu>[0]['account']
  return renderToStaticMarkup(<QueryClientProvider client={q}>{o.whole ? <ModelPick settings={{ ...s, account: 'a', accountBy: 'kind', accountRole: 'project' } as Settings} rid="r" onSettings={() => {}} />
    : <ModelMenu settings={s} account={s.agent === 'gemini' ? undefined : account} fixed={o.fixed} here={o.here} onSettings={() => {}} close={() => {}} />}</QueryClientProvider>)
}
/** 그 단의 단추 글과 고름 */
const rows = (h: string, col: '에이전트' | '모델' | '노력') => [...h.split('role="group"').find((x) => x.startsWith(` aria-label="${col}"`))!.matchAll(/<button role="menuitemradio" aria-checked="(true|false)"([^>]*)>(.*?)<\/button>/g)]
  .map((m) => `${m[1] === 'true' ? '✓' : ''}${m[2]!.includes('disabled') ? '×' : ''}${m[3]!.replace(/<[^>]+>/g, '')}`)

describe('단은 왼쪽에서 고른 것을 따른다', () => {
  it('Claude: 모델 목록과 그 모델이 받는 노력', () => {
    const h = draw()
    expect(rows(h, '에이전트')).toEqual(['✓Claude', 'Codex', 'Gemini CLI'])
    expect(rows(h, '모델')).toEqual(['✓Opus 5.6', 'Haiku 5.5'])
    expect(rows(h, '노력')).toEqual(['낮음', '✓보통', '높음', '최대'])
  })
  it('노력을 받지 않는 모델은 노력 단에 까닭을 보인다', () => {
    const h = draw({ settings: { model: 'haiku' } })
    expect(rows(h, '노력')).toEqual([])
    expect(h).toContain('이 모델은 노력을 고르지 않습니다')
  })
  it('Codex: 모델 id 뒤의 깊이가 노력이다', () => {
    const h = draw({ settings: { agent: 'codex', model: 'gpt-6-astra/high' } })
    expect(rows(h, '모델')).toEqual(['✓GPT-6 Astra'])
    expect(rows(h, '노력')).toEqual(['낮음', '✓높음'])
  })
  it('Codex가 깊이를 대괄호로 보내도 모델과 노력이 나뉜다', () => {
    const list = ['6.3', '6.2'].flatMap((v) => ['medium', 'ultra'].map((d) => ({ value: `gpt-${v}-astra[${d}]`, name: `GPT-${v} Astra (${d})`, desc: '' })))
    const h = draw({ settings: { agent: 'codex', model: 'gpt-6.3-astra[ultra]' }, models: { codex: list } })
    expect(rows(h, '모델')).toEqual(['✓GPT-6.3 Astra'])
    expect(rows(h, '노력')).toEqual(['보통', '✓ultra'])
    expect(h).toContain('이전 버전 1')
  })
  it('갈래마다 최신 하나만 보이고, 이 대화가 쓰는 이전 버전은 접혀 있어도 보인다', () => {
    const models = { 'claude-code': [...MODELS['claude-code'], { value: 'claude-opus-5-5', name: 'Opus 5.5', desc: '' }, { value: 'claude-opus-5', name: 'Opus 5', desc: '' }] }
    expect(rows(draw({ models }), '모델')).toEqual(['✓Opus 5.6', 'Haiku 5.5'])
    expect(draw({ models })).toContain('이전 버전 2')
    expect(rows(draw({ models, settings: { model: 'claude-opus-5' } }), '모델')).toEqual(['Opus 5.6', 'Haiku 5.5', '✓Opus 5'])
    expect(draw()).not.toContain('이전 버전')
  })
  it('「새 모델 확인」은 Claude에만 있고, 결과를 한 줄로 알린다', () => {
    expect(draw()).toContain('data-ui="새 모델 확인"')
    expect(draw({ settings: { agent: 'codex', model: 'gpt-6-astra/high' } })).not.toContain('새 모델 확인')
    expect(newModelsNote({ state: 'done', version: '2.1.358', changed: false })).toBe('최신입니다 (Claude Code 2.1.358)')
    expect(newModelsNote({ state: 'done', version: '2.1.358', changed: true })).toContain('2.1.358로 업데이트했습니다')
    expect(newModelsNote({ state: 'app', version: '2.1.291', changed: false })).toContain('앱을 업데이트하면')
    expect(newModelsNote({ state: 'running', changed: false })).toContain('받는 중')
  })
  it('전에 버전으로 고른 모델이 지금 최신이면 최신 줄에 체크가 있다', () => {
    const models = { 'claude-code': [{ value: 'fable', name: 'Fable 5.2', desc: '', resolved: 'claude-fable-5-2', efforts: ['low', 'max'] }] }
    const h = draw({ models, settings: { model: 'claude-fable-5-2' } })
    expect(rows(h, '모델')).toEqual(['✓Fable 5.2'])
    expect(rows(h, '노력')).toEqual(['낮음', '최대'])
  })
  it('목록이 기본 하나뿐인 에이전트는 그것을 보인다. 계정이 없으면 계정 고르기도 없다', () => {
    const h = draw({ settings: { agent: 'gemini', model: 'default' } })
    expect(rows(h, '모델')).toEqual(['✓기본 모델'])
    expect(h).not.toContain('계정 직접 고르기')
    expect(h).toContain('에이전트 계정 관리')
  })
  it('사용자가 더한 에이전트도 그 이름으로 보인다 (메뉴 · 알약 설명 · 까닭)', () => {
    const kinds = (login: boolean): Kind[] => [...KINDS, { id: 'x-Antigravity', name: 'Antigravity', installed: true, login }]
    const settings = { agent: 'x-Antigravity', model: 'default' } as const
    expect(rows(draw({ kinds: kinds(true) }), '에이전트')).toEqual(['✓Claude', 'Codex', 'Gemini CLI', 'Antigravity'])
    expect(draw({ kinds: kinds(true), settings, whole: true })).toContain('에이전트 · 모델 · 노력: Antigravity · ')
    expect(draw({ kinds: kinds(false), settings })).toContain('>Antigravity 로그인 안 됨</a>')
  })
  it('이미 시작한 대화는 다른 에이전트를 고르지 못한다', () => {
    const h = draw({ fixed: true })
    expect(rows(h, '에이전트')).toEqual(['✓Claude', '×Codex', '×Gemini CLI'])
    expect(h).toContain('다른 에이전트는 새 대화에서')
  })
})

describe('설정이 덜 됐을 때', () => {
  it('까닭 가리기: 설치 · 로그인 · 키. 로그인을 모르면 문제가 아니다', () => {
    expect(agentTrouble({ id: 'codex', installed: false, login: false })).toBe('install')
    expect(agentTrouble({ id: 'codex', installed: true, login: false })).toBe('login')
    expect(agentTrouble({ id: 'gemini', installed: true, login: false })).toBe('key')
    expect(agentTrouble({ id: 'codex', installed: true })).toBeUndefined()
    expect(agentTrouble(undefined)).toBeUndefined()
    // 더한 에이전트: 연결 확인이 로그인 말고 다른 까닭으로 실패하면 「로그인 안 됨」이라 하지 않는다
    expect(agentTrouble({ id: 'x-Antigravity', installed: true, checked: { state: 'error' } })).toBe('connect')
    expect(agentTrouble({ id: 'x-Antigravity', installed: true, login: false, checked: { state: 'login' } })).toBe('login')
  })
  it('고치는 화면: Gemini 설치만 권한, 나머지는 계정', () => {
    expect(troubleRoute('gemini', 'install')).toMatchObject({ page: 'settings', part: 'agents', sub: 'permissions' })
    expect(troubleRoute('gemini', 'key')).toMatchObject({ sub: 'accounts' })
    expect(troubleRoute('codex', 'install')).toMatchObject({ sub: 'accounts' })
  })
  it('이름 옆에 까닭이 보이고, 고른 것에 문제가 없으면 아래 줄에는 아이콘만 있다', () => {
    const h = draw({ kinds: with_('codex', { login: false }) })
    expect(rows(h, '에이전트')).toEqual(['✓Claude', 'Codex로그인 안 됨', 'Gemini CLI'])
    expect(h).not.toContain('<span class="mp-why">')
    expect(h).toContain('href="#/settings/agents')
  })
  it('지금 에이전트나 계정에 문제가 있으면 아래 줄에 까닭이 뜨고, 알약에 점이 붙는다', () => {
    expect(draw({ kinds: with_('claude-code', { login: false }) })).toContain('>Claude 로그인 안 됨</a>')
    expect(draw({ signedIn: false })).toContain('>로그인 풀림</a>')
    expect(draw({ whole: true })).not.toContain('turn-dot')
    expect(draw({ whole: true, signedIn: false })).toContain('turn-dot')
  })
})

describe('API 키 없는 Gemini CLI (12/30)', () => {
  const kinds = with_('gemini', { existingOnly: true }), settings = { agent: 'gemini', model: 'default' } as const
  it('새 대화의 메뉴에는 없다', () => expect(rows(draw({ kinds }), '에이전트')).toEqual(['✓Claude', 'Codex']))
  it('이미 고른 것은 다른 에이전트로 바꾸지 않고 키가 없다고 알린다', () => {
    const h = draw({ kinds, settings })
    expect(rows(h, '에이전트')).toEqual(['Claude', 'Codex', '✓Gemini CLI키 없음'])
    expect(h).toContain('>Gemini CLI 키 없음</a>')
  })
  it('시작한 대화는 그대로 잇는다', () => expect(draw({ kinds, settings, fixed: true })).not.toContain('키 없음'))
  it('Claude를 쓸 수 없을 때도 대신 고르지 않는다', () => {
    expect(readyAgent('claude-code', kinds.filter((k) => k.id !== 'codex').map((k) => (k.id === 'claude-code' ? { ...k, installed: false } : k)))).toBeUndefined()
  })
  it('고른 것은 두고 새 대화의 보내기만 막는다: 키가 있거나 다른 에이전트면 막지 않는다', () => {
    expect(holdNew(kinds, 'gemini')).toMatchObject({ text: expect.stringContaining('API 키가 필요합니다'), to: { sub: 'accounts' } })
    // 서버에서 도는 대화의 키는 이 컴퓨터의 설정에서 넣지 못한다
    expect(holdNew(kinds, 'gemini', 'Mac mini')).toEqual({ text: expect.stringContaining('Mac mini의 앱에서') })
    expect(holdNew(KINDS, 'gemini')).toBeUndefined()
    expect(holdNew(kinds, 'codex')).toBeUndefined()
    expect(holdNew(undefined, 'gemini')).toBeUndefined()
  })
  it('목록을 받기 전에는 기본 제공 셋을 권한다', () => expect(agentsForNew(undefined)).toEqual(['claude-code', 'codex', 'x-Antigravity']))
})

it('알약 하나에 모델 · 노력 · 계정이 보인다', () => {
  const h = draw({ whole: true })
  expect(h.match(/<button/g)).toHaveLength(1)
  expect(h).toContain('Opus 5.6 · 보통')
  expect(h).toContain('개인 계정')
})

describe('목록은 대화가 도는 컴퓨터의 것이다 (12/30)', () => {
  const settings = { agent: 'x-Antigravity', model: 'default' }
  it('이 컴퓨터에 더한 에이전트는 이 컴퓨터의 대화에서만 고른다', () => {
    expect(rows(draw({ server: true, here: true, settings }), '에이전트')).toEqual(['Claude', 'Codex', 'Gemini CLI', '✓Antigravity'])
    expect(rows(draw({ server: true, settings }), '에이전트')).toEqual(['Claude', 'Codex', 'Gemini CLI'])
  })
  it('서버에 더하지 않은 에이전트를 골라 두었으면 어느 기기에 없는지 알리고, 이 컴퓨터의 설정으로 보내지 않는다', () => {
    const h = draw({ server: true, settings })
    expect(h).toContain('Antigravity 추가 안 됨 · Mac mini')
    expect(h).not.toMatch(/<a [^>]*>Antigravity 추가 안 됨/)
    expect(draw({ server: true, here: true, settings })).not.toContain('추가 안 됨')
  })
  it('목록을 아직 못 받았으면 없다고 하지 않는다', () => {
    expect(troubleIn(undefined, 'x-Antigravity')).toBeUndefined()
    expect(troubleIn([], 'x-Antigravity')).toBe('absent')
  })
})
