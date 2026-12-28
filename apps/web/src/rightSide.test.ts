// 오른쪽 사이드바의 열림과 칸: 화면 종류마다 따로 기억하고, 처음에는 모두 닫혀 있다 (12/27)
import { beforeEach, describe, expect, it, vi } from 'vitest'

const saved = new Map<string, string>()
const at = { hash: '' }
beforeEach(() => {
  saved.clear()
  at.hash = '#/settings'
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k), key: (i: number) => [...saved.keys()][i] ?? null, get length() { return saved.size } })
  vi.stubGlobal('location', at)
  vi.stubGlobal('window', new EventTarget())
})
const load = () => import('./rightSide')

describe('오른쪽 사이드바의 상태', () => {
  it('옛 키에 열어 둔 것이 있어도 처음에는 모두 닫혀 있고, 옛 키는 지운다', async () => {
    for (const k of ['rw-global-right', 'rw-about-right', 'rw-agent-side', 'rw-agent-pane', 'rw-info-view']) saved.set(k, 'true')
    const s = await load()
    for (const hash of ['#/', '#/settings', '#/library', '#/r/p1', '#/agent/c1', '#/agent', '#/about/f-common']) { at.hash = hash; expect(s.rightOpenNow(), hash).toBe(false) }
    expect([...saved.keys()]).toEqual([])
  })
  it('화면 종류마다 열림과 칸을 따로 기억하고, 같은 종류 안에서는 그대로다', async () => {
    const s = await load()
    at.hash = '#/r/p1'
    s.openRight('records')
    at.hash = '#/r/p2/w/a.md'
    expect([s.rightOpenNow(), s.rightModeNow()]).toEqual([true, 'records'])
    at.hash = '#/library'
    expect([s.rightOpenNow(), s.rightModeNow()]).toEqual([false, 'info'])
    at.hash = '#/settings'
    expect(s.rightModeNow()).toBe('agent')
    vi.resetModules()
    const again = await load()
    at.hash = '#/r/p1'
    expect([again.rightOpenNow(), again.rightModeNow()]).toEqual([true, 'records'])
  })
  it('터미널은 기억하지 않고, 나가면 앞의 칸으로 돌아간다', async () => {
    const s = await load()
    at.hash = '#/r/p1'
    s.setRightMode('records')
    s.openRight('terminal')
    expect(JSON.parse(saved.get(s.RIGHT_KEY)!).project).toEqual({ open: true, mode: 'records' })
    s.leaveTerminal()
    expect(s.rightModeNow()).toBe('records')
  })
  it('대화를 연 화면에서는 에이전트와 터미널만 부르고, 다른 칸의 부름은 넘긴다', async () => {
    const s = await load(), heard: unknown[] = []
    window.addEventListener(s.OPEN_RIGHT, (e) => { if (e instanceof CustomEvent) heard.push(e.detail) })
    at.hash = '#/agent/c1'
    for (const m of ['records', 'agent', 'terminal'] as const) s.openRight(m)
    expect(heard).toEqual(['agent', 'terminal'])
    expect(s.rightOpenNow()).toBe(false)
  })
  it('폰 폭의 열림은 기억하지 않는다', async () => {
    Object.assign(window, { matchMedia: () => ({ matches: true }) })
    const s = await load()
    s.setRightOpen(true)
    expect(s.rightOpenNow()).toBe(true)
    expect(saved.has(s.RIGHT_KEY)).toBe(false)
  })
  it('대화가 아닌 에이전트 쪽의 주소 이름은 그 화면들의 것과 같다', async () => {
    const s = await load(), { CHATS_PAGE, OUTPUTS_PAGE, REPO_PAGE } = await import('./agentChatGroups'), { CENTRAL_PAGE } = await import('./CentralChat')
    expect(s.AGENT_SUBPAGES).toEqual([CENTRAL_PAGE, OUTPUTS_PAGE, CHATS_PAGE, REPO_PAGE])
    expect(s.rightPlaceOf({ page: 'agent', id: OUTPUTS_PAGE })).toBe('library')
    expect(s.rightPlaceOf({ page: 'agent', id: 'c1' })).toBe('chat')
  })
  it('꼴이 틀린 값은 버린다', async () => {
    const s = await load()
    expect(s.readSides({ project: { open: 'x', mode: 'terminal' }, nowhere: { open: true }, app: 3 })).toEqual({ project: { open: false, mode: 'info', last: 'info' } })
    expect(s.readSides('x')).toEqual({})
  })
})
