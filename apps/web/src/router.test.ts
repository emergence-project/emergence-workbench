import { describe, expect, it, vi } from 'vitest'
import { followRoute, go, href, isListRoute, parseRoute, registerRouteGuard, subscribeRoute, type Route } from './router'

// 주소는 피드백 기록(route)과 북마크에 남는다. 바꾸면 옛 주소가 엉뚱한 화면을 연다.
const ROUTES: Route[] = [
  { page: 'home' },
  { page: 'about' },
  { page: 'about', part: 'notes' },
  { page: 'about', part: 'feedback', anchor: 'tags' },
  { page: 'docs' },
  { page: 'docs', view: 'specs' },
  { page: 'docs', view: 'guides', id: 'rules' },
  { page: 'docs', view: 'doc', id: '.agents/specs/1-example.md' },
  { page: 'docs', view: 'doc', id: '.agents/specs/1-example.md', from: 'pr:12' },
  { page: 'docs', view: 'doc', id: '.agents/specs/1-example.md', at: 'C2' },
  { page: 'docs', view: 'area', id: '가 · 나', tab: 'goals' },
  { page: 'settings' },
  { page: 'settings', part: 'latex' },
  { page: 'settings', part: 'repos' },
  { page: 'agent', id: 'repo', project: 'alpha' },
  { page: 'settings', part: 'update', pr: 101 },
  { page: 'settings', part: 'agents', sub: 'accounts' },
  { page: 'settings', part: 'agents', sub: 'conversation' },
  { page: 'settings', part: 'agents', sub: 'tools' },
  { page: 'settings', part: 'agents', sub: 'rules' },
  { page: 'about', part: 'symbols', anchor: 'tags' },
  { page: 'memos' },
  { page: 'memos', id: 'm-20261201-091005-ab12cd' },
  { page: 'memos', calendar: true },
  { page: 'memos', calendar: true, day: '2027-01-03' },
  { page: 'memos', calendar: true, id: 'm-20261201-091005-ab12cd' },
  { page: 'network' },
  { page: 'network', person: 'Ada Example' },
  { page: 'feedback' },
  { page: 'feedback', key: '2026-11-19 12:14 에이전트 › 대화' },
  { page: 'shelf' },
  { page: 'shelf', filter: 'project:alpha' },
  { page: 'shelf', open: 'exampleDischarging2022' },
  { page: 'shelf', read: '2511.01234' },
  { page: 'shelf', read: '10.1103/PhysRevB.111.075167' },
  { page: 'shelf', list: true },
  { page: 'figures' },
  { page: 'figures', list: true },
  { page: 'figures', filter: 'project:alpha' },
  { page: 'figures', open: 'sample-project/sample-fig3.pdf' },
  { page: 'library' },
  { page: 'library', list: true },
  { page: 'library', list: true, subjectPrefix: '수학 › A_% / B?', issue: 'todo', check: 'unchecked', showEmpty: true },
  { page: 'library', list: true, subjectPrefix: '' },
  { page: 'study' }, { page: 'study', book: 'graph-theory' }, { page: 'study', book: 'graph-theory', chapter: 3 }, { page: 'study', book: 'graph-theory', file: '2026-12-20-강의 슬라이드' }, { page: 'study', list: true }, { page: 'study', book: 'graph-theory', view: 'about' }, { page: 'study', book: 'graph-theory', view: 'refs' }, { page: 'study', book: 'graph-theory', view: 'plan' }, { page: 'study', book: 'graph-theory', view: 'outline' }, { page: 'study', draft: '2026-12-30-0a1b2c3d' },
  { page: 'library', topic: 'modular-flow' },
  { page: 'kmap' },
  { page: 'kmap', topic: 'modular-flow' },
  { page: 'concept', rid: 'alpha', id: 'graph-coloring' },
  { page: 'concept', rid: 'alpha', id: 'graph-coloring', section: 'Proof of 4/5 #2' },
  { page: 'concept', rid: 'alpha', id: 'c#sharp', section: 'Use' },
  { page: 'task', rid: 'alpha', task: '2026-12-22-fit', claim: 'C-05' },
  { page: 'library', topic: 'modular-flow', section: '정의 ?' },
  { page: 'paper', rid: 'alpha', id: 'ex2023' },
  { page: 'overview', rid: 'alpha' },
  { page: 'overview', rid: 'alpha', anchor: 'sec 2' },
  { page: 'map', rid: 'alpha' },
  { page: 'records', rid: 'alpha' },
  { page: 'tasks', rid: 'alpha' },
  { page: 'agent-home', rid: 'alpha' },
  { page: 'agent-chats', rid: 'alpha' },
  { page: 'info', rid: 'alpha' },
  { page: 'notes', rid: 'alpha' },
  { page: 'concepts', rid: 'alpha' },
  { page: 'papers', rid: 'alpha' },
  { page: 'statement', rid: 'alpha', sid: 'prop-3.9' },
  { page: 'log', rid: 'alpha' },
  { page: 'doc', rid: 'alpha', name: 'paper 1.pdf' },
  { page: 'part', rid: 'alpha', file: 'docs/main.tex#sec:intro' },
  { page: 'topic', rid: 'alpha', tid: 't1' },
]

describe('router', () => {
  it.each(ROUTES.map((r) => [href(r), r] as const))('%s 를 다시 읽으면 같은 화면', (h, r) => {
    expect(parseRoute(h)).toEqual(r)
  })

  it('에이전트가 받는 작업 주소와 같다 (apps/server/src/mcpTasks.ts · agentPrompts.ts · researchBrief.ts)', () => {
    expect(href({ page: 'tasks', rid: 'alpha' })).toBe('#/r/alpha/tasks')
    expect(href({ page: 'task', rid: 'alpha', task: '2026-12-22-fit' })).toBe('#/r/alpha/k/2026-12-22-fit')
  })

  it('#/register?…는 칸을 채운 등록 창이다 (12/14 피드백 14:44). 빈 값은 빼고 길이를 자른다', () => {
    const r = { page: 'home', register: { title: 'Neural Quantum State', parent: '~/GitHub/a b', goal: '바닥 상태 에너지?' } } as const
    expect(parseRoute(href(r))).toEqual(r)
    expect(parseRoute('#/register?title=%20&goal=x')).toEqual({ page: 'home', register: { goal: 'x' } })
    expect(parseRoute(`#/register?title=${'a'.repeat(200)}`)).toEqual({ page: 'home', register: { title: 'a'.repeat(120) } })
    expect(href({ page: 'home' })).toBe('#/')
  })

  it('노트 주소 끝의 #절은 내려갈 절이다 (명세 83). 이름 안의 #은 %23이라 절이 아니다', () => {
    expect(href({ page: 'concept', rid: 'alpha', id: 'berry', section: 'Adiabatic loop' })).toBe('#/r/alpha/c/berry#Adiabatic%20loop')
    expect(parseRoute('#/r/alpha/c/berry#Adiabatic%20loop')).toEqual({ page: 'concept', rid: 'alpha', id: 'berry', section: 'Adiabatic loop' })
    expect(parseRoute('#/r/alpha/c/c%23sharp')).toEqual({ page: 'concept', rid: 'alpha', id: 'c#sharp' })
    expect(parseRoute('#/library/t/berry#')).toEqual({ page: 'library', topic: 'berry' })
    expect(parseRoute('#/library/t/berry#%EC%A0%95%EC%9D%98')).toEqual({ page: 'library', topic: 'berry', section: '정의' })
    // 경로 id(하위 폴더 · 한글 · 공백, 명세 86 PR 2)도 주소를 오간다
    for (const topic of ['topology/Lie group', '그래프 이론/평면 그래프']) {
      expect(parseRoute(href({ page: 'library', topic, section: '정의' }))).toEqual({ page: 'library', topic, section: '정의' })
      expect(parseRoute(href({ page: 'kmap', topic }))).toEqual({ page: 'kmap', topic })
    }
  })

  it('예전 주소는 지금 화면으로 옮긴다', () => {
    expect(parseRoute('#/r/alpha/tree')).toEqual({ page: 'map', rid: 'alpha' })
    expect(parseRoute('#/latex')).toEqual({ page: 'settings', part: 'latex' })
    expect(parseRoute('#/repos')).toEqual({ page: 'settings', part: 'repos' })
    // 설정 › 에이전트의 하위 쪽 (12/1): 모르는 하위는 계정으로. 하위가 없는 주소는 맥에서는 계정을, 폰에서는 하위 목록을 연다 (12/26)
    expect(parseRoute('#/settings/agents')).toEqual({ page: 'settings', part: 'agents' })
    expect(parseRoute('#/settings/rules')).toEqual({ page: 'settings', part: 'agents', sub: 'rules' })
    expect(parseRoute('#/settings/agents/nope')).toEqual({ page: 'settings', part: 'agents', sub: 'accounts' })
    // 환경의 목록과 환경 하나 (명세 138). 모르는 이름은 목록으로
    expect(parseRoute('#/settings/agents/environments')).toEqual({ page: 'settings', part: 'agents', sub: 'environments' })
    for (const item of ['central', 'project', 'app']) expect(parseRoute(href({ page: 'settings', part: 'agents', sub: 'environments', item }))).toEqual({ page: 'settings', part: 'agents', sub: 'environments', item })
    expect(parseRoute('#/settings/agents/environments/nope')).toEqual({ page: 'settings', part: 'agents', sub: 'environments' })
    // 옛 하위 (12/1 첫 판): 연결 → 도구와 연결, 자동으로 하는 일 → 권한과 자동화 범위
    expect(parseRoute('#/settings/agents/connect')).toEqual({ page: 'settings', part: 'agents', sub: 'tools' })
    expect(parseRoute('#/settings/agents/auto')).toEqual({ page: 'settings', part: 'agents', sub: 'permissions' })
    expect(parseRoute('#/settings/agents/permissions')).toEqual({ page: 'settings', part: 'agents', sub: 'permissions' })
    // 지식 지도는 왼쪽 띠의 페이지로, 공부할 것은 지식 첫 화면으로 (10/6). 옛 꼴 view: 'map'도 같은 주소
    expect(parseRoute('#/library/map/modular-flow')).toEqual({ page: 'kmap', topic: 'modular-flow' })
    expect(href({ page: 'library', view: 'map', topic: 'x' })).toBe(href({ page: 'kmap', topic: 'x' }))
    expect(parseRoute('#/library/learn')).toEqual({ page: 'library' })
    // 라이브러리는 프로젝트가 아니다: 에이전트가 적은 옛 꼴은 라이브러리의 화면으로 (12/28)
    expect(parseRoute('#/r/_library/c/planar-graph')).toEqual({ page: 'library', topic: 'planar-graph' })
    expect(parseRoute('#/r/_library/c/topology%2FLie%20group#Main%20idea')).toEqual({ page: 'library', topic: 'topology/Lie group', section: 'Main idea' })
    for (const rest of ['', '/records', '/tasks', '/k/2026-12-01-x', '/c']) expect(parseRoute(`#/r/_library${rest}`)).toEqual({ page: 'library' })
    // 작업 탭은 기록 화면으로 합쳤다 (10/21)
    expect(parseRoute('#/r/alpha/todo')).toEqual({ page: 'records', rid: 'alpha' })
  })

  it('라이브러리 첫 화면·노트·지도와 목록을 구별한다', () => {
    for (const hash of ['#/library/list', '#/papers/list', '#/papers/waiting', '#/figures/list']) expect(isListRoute(parseRoute(hash))).toBe(true)
    expect(isListRoute(parseRoute('#/figures/open/a%2Fb.pdf'))).toBe(false)
    for (const hash of ['#/library', '#/library/learn', '#/library/t/list', '#/library/map', '#/papers', '#/papers/open/list', '#/figures']) expect(isListRoute(parseRoute(hash))).toBe(false)
    expect(parseRoute('#/library/list?issue=unknown&check=unknown')).toEqual({ page: 'library', list: true })
    // 프로젝트 공통지식만 모은 「프로젝트」 탭 (명세 165)
    expect(parseRoute('#/library/list?scope=shared')).toEqual({ page: 'library', list: true, scope: 'shared' })
    expect(href({ page: 'library', list: true, scope: 'shared' })).toBe('#/library/list?scope=shared')
    expect(parseRoute('#/library/list?scope=unknown')).toEqual({ page: 'library', list: true })
  })

  it('모르는 주소는 홈, 모르는 프로젝트 하위 주소는 프로젝트 첫 화면', () => {
    expect(parseRoute('')).toEqual({ page: 'home' })
    expect(parseRoute('#/nowhere')).toEqual({ page: 'home' })
    expect(parseRoute('#/r/alpha/nowhere')).toEqual({ page: 'overview', rid: 'alpha' })
    expect(parseRoute('#/r/alpha/b')).toEqual({ page: 'overview', rid: 'alpha' })
  })

  it('잘못된 %가 든 주소도 던지지 않고 홈이나 그 프로젝트로 간다', () => {
    expect(() => parseRoute('#/r/x/w/100%')).not.toThrow()
    expect(parseRoute('#/r/x/w/100%')).toEqual({ page: 'part', rid: 'x', file: '100%' })
    expect(parseRoute('#/%E0%A4%A')).toEqual(parseRoute('#/'))
  })

  it('경로 조각의 슬래시·한글·공백을 그대로 지킨다', () => {
    const r: Route = { page: 'part', rid: '내 연구', file: 'chapters/01 intro.tex' }
    expect(href(r)).not.toContain(' ')
    expect(parseRoute(href(r))).toEqual(r)
  })
})


describe('navigation while a tab is saving before close', () => {
  it('keeps the current project until the save settles, then permits navigation', () => {
    const location = { hash: '#/r/alpha' }
    vi.stubGlobal('location', location)
    let saving = true
    const unregister = registerRouteGuard(() => !saving)
    try {
      go({ page: 'home' })
      expect(location.hash).toBe('#/r/alpha')
      saving = false
      go({ page: 'home' })
      expect(location.hash).toBe('#/')
    } finally { unregister(); vi.unstubAllGlobals() }
  })

  it('preserves previous and forward visits when history navigation is blocked', () => {
    const entries = [{ hash: '#/r/alpha', state: null as unknown }]
    let index = 0
    const location = { get hash() { return entries[index]!.hash } }
    const listeners = new Set<() => void>()
    const dispatch = () => listeners.forEach((fn) => fn())
    const history = {
      get state() { return entries[index]!.state },
      replaceState(state: unknown, _title: string, hash?: string) {
        entries[index] = { hash: hash ?? entries[index]!.hash, state }
      },
      go(delta: number) { index += delta; dispatch() },
    }
    vi.stubGlobal('location', location)
    vi.stubGlobal('history', history)
    vi.stubGlobal('window', {
      navigation: {
        get currentEntry() { return { key: String(index) } },
        traverseTo(key: string) { history.go(Number(key) - index); return { finished: Promise.resolve() } },
      },
      addEventListener: (_name: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_name: string, fn: () => void) => listeners.delete(fn),
    })
    let saving = false
    const unregister = registerRouteGuard(() => !saving)
    const onRoute = vi.fn()
    const unsubscribe = subscribeRoute(onRoute)
    try {
      entries.push({ hash: '#/r/second', state: null }); index++
      dispatch()
      onRoute.mockClear()
      saving = true
      history.go(-1)
      expect(location.hash).toBe('#/r/second')
      expect(entries.map((entry) => entry.hash)).toEqual(['#/r/alpha', '#/r/second'])
      expect(onRoute).not.toHaveBeenCalled()
      saving = false
      history.go(-1)
      expect(onRoute).toHaveBeenLastCalledWith({ page: 'overview', rid: 'alpha', anchor: undefined })
      history.go(1)
      expect(onRoute).toHaveBeenLastCalledWith({ page: 'overview', rid: 'second', anchor: undefined })
    } finally { unsubscribe(); unregister(); vi.unstubAllGlobals() }
    expect(listeners.size).toBe(0)
  })
})


it('does not freeze navigation when older visits have no routing metadata', () => {
  const entries = [{ hash: '#/r/older', state: null as unknown }, { hash: '#/r/previous', state: null as unknown }, { hash: '#/r/current', state: null as unknown }]
  let index = 2
  const location = { get hash() { return entries[index]!.hash } }
  const listeners = new Set<() => void>()
  const dispatch = () => listeners.forEach((fn) => fn())
  const history = {
    get state() { return entries[index]!.state },
    replaceState(state: unknown, _title: string, hash?: string) { entries[index] = { hash: hash ?? location.hash, state } },
    pushState(state: unknown, _title: string, hash: string) { entries.splice(index + 1); entries.push({ hash, state }); index++ },
    go(delta: number) { const next = index + delta; if (next >= 0 && next < entries.length) { index = next; dispatch() } },
  }
  vi.stubGlobal('location', location)
  vi.stubGlobal('history', history)
  vi.stubGlobal('window', {
    addEventListener: (_name: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_name: string, fn: () => void) => listeners.delete(fn),
  })
  let saving = true
  const unregister = registerRouteGuard(() => !saving)
  const onRoute = vi.fn()
  const unsubscribe = subscribeRoute(onRoute)
  try {
    history.go(-1)
    expect(location.hash).toBe('#/r/current')
    expect(entries[1]!.hash).toBe('#/r/previous')
    expect(onRoute).not.toHaveBeenCalled()
    saving = false
    history.go(-1)
    expect(onRoute).toHaveBeenLastCalledWith({ page: 'overview', rid: 'previous', anchor: undefined })
    history.go(1)
    expect(onRoute).toHaveBeenLastCalledWith({ page: 'overview', rid: 'current', anchor: undefined })
    history.pushState(null, '', '#/r/new'); dispatch()
    expect(onRoute).toHaveBeenLastCalledWith({ page: 'overview', rid: 'new', anchor: undefined })
  } finally { unsubscribe(); unregister(); vi.unstubAllGlobals() }
})


it('releases navigation when restoring the browser entry fails', async () => {
  const location = { hash: '#/r/current' }
  const listeners = new Set<() => void>()
  const dispatch = () => listeners.forEach((fn) => fn())
  vi.stubGlobal('location', location)
  vi.stubGlobal('history', { state: null, pushState: (_state: unknown, _title: string, hash: string) => { location.hash = hash } })
  vi.stubGlobal('window', {
    navigation: {
      currentEntry: { key: 'current' },
      traverseTo: () => ({ finished: Promise.reject(new Error('Entry was removed')) }),
    },
    addEventListener: (_name: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_name: string, fn: () => void) => listeners.delete(fn),
  })
  let saving = true
  const unregister = registerRouteGuard(() => !saving)
  const onRoute = vi.fn()
  const unsubscribe = subscribeRoute(onRoute)
  try {
    location.hash = '#/r/previous'; dispatch()
    await Promise.resolve()
    expect(location.hash).toBe('#/r/current')
    expect(onRoute).not.toHaveBeenCalled()
    saving = false
    location.hash = '#/r/new'; dispatch()
    expect(onRoute).toHaveBeenLastCalledWith({ page: 'overview', rid: 'new', anchor: undefined })
  } finally { unsubscribe(); unregister(); vi.unstubAllGlobals() }
})

describe('edit review routes (10/14: one project per screen)', () => {
  it('round-trips the project edit review', () => {
    for (const r of [{ page: 'edits', rid: 'alpha' }, { page: 'edits', rid: 'alpha', key: 'note:alpha:workbench/notes/a/note.md' }] as Route[]) expect(parseRoute(href(r))).toEqual(r)
  })
  it('round-trips the flow screen with its view and the opened attempt', () => {
    const routes: Route[] = [
      { page: 'problems', rid: 'alpha' }, { page: 'problems', rid: 'alpha', view: 'list' }, { page: 'problems', rid: 'alpha', id: 'kempe', view: 'chart' },
      { page: 'problems', rid: 'alpha', id: 'kempe', at: 'b1' }, { page: 'problems', rid: 'alpha', id: 'kempe', view: 'list', at: 'b1' },
      { page: 'problems', rid: 'alpha', id: 'kempe', attempt: 'b1' },
    ]
    for (const r of routes) expect(parseRoute(href(r))).toEqual(r)
    expect(href({ page: 'problems', rid: 'alpha', id: 'kempe', view: 'list', at: 'b1' })).toBe('#/r/alpha/problems/kempe?view=list&at=b1')
    expect(href({ page: 'problems', rid: 'alpha', id: 'kempe', attempt: 'b1' })).toBe('#/r/alpha/problems/kempe/b1')
    // 모르는 보기와, 흐름 없이 온 at은 버린다
    expect(parseRoute('#/r/alpha/problems?view=map&at=b1')).toEqual({ page: 'problems', rid: 'alpha' })
  })
  it('sends old project review links to the project screen', () => {
    expect(parseRoute('#/review?scope=alpha')).toEqual({ page: 'edits', rid: 'alpha' })
    // 옛 점 차트의 주소는 같은 이름을 이어받은 흐름 화면으로 (11/11)
    expect(parseRoute('#/r/alpha/flow?topic=coloring')).toEqual({ page: 'problems', rid: 'alpha' })
    expect(parseRoute('#/review?key=note%3Aalpha%3Aa.md')).toEqual({ page: 'edits', rid: 'alpha', key: 'note:alpha:a.md' })
    expect(parseRoute('#/review?scope=library&key=concept%3Ax')).toEqual({ page: 'review', scope: 'library', key: 'concept:x' })
  })
})

it('첫 화면을 그리는 사이에 바뀐 주소도 듣기 시작할 때 따라간다 (12/26: 시작하자마자 옮긴 주소가 홈에 머물렀다)', () => {
  vi.stubGlobal('location', { hash: '#/feedback' })
  vi.stubGlobal('history', { state: null })
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
  try {
    const onRoute = vi.fn()
    followRoute('#/feedback', onRoute)()
    expect(onRoute).not.toHaveBeenCalled()
    followRoute('', onRoute)()
    expect(onRoute).toHaveBeenCalledExactlyOnceWith({ page: 'feedback' })
  } finally { vi.unstubAllGlobals() }
})

it('폰 프로젝트의 네 칸은 저마다 주소가 있다 (12/26: 대화 칸을 더함)', () => {
  for (const view of ['records', 'tasks', 'chats'] as const) {
    expect(parseRoute(`#/projects/p/${view}`)).toEqual({ page: 'projects', project: 'p', view })
    expect(href({ page: 'projects', project: 'p', view })).toBe(`#/projects/p/${view}`)
  }
  expect(parseRoute('#/projects/p')).toEqual({ page: 'projects', project: 'p' })
})
