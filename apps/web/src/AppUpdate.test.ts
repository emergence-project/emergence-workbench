import { expect, test, vi } from 'vitest'
import type { AppStatus } from './api'
import { Autosaver } from './autosave'
import { canUpdate, checkAppUpdate, finishedSince, holdsNewTurns, pendingRestart, pendingText, restartNow, waitingLine } from './AppUpdate'

test('the waiting line says how many conversations and by when at the latest', () => {
  const until = new Date(2026, 10, 29, 9, 5).toISOString()
  const before = new Date(2026, 10, 29, 9, 0).getTime()
  expect(waitingLine(2, until, before)).toBe('업데이트 대기 중 (일하는 대화 2개 끝나면 다시 시작, 늦어도 09:05)')
  // past the deadline only background runs are still waited for: no stale time
  expect(waitingLine(1, until, before + 10 * 60_000)).toBe('업데이트 대기 중 (뒤에서 도는 계산 1개가 끝나면 다시 시작)')
  expect(waitingLine(2)).toBe('업데이트 대기 중 (일하는 대화 2개 끝나면 다시 시작)')
  expect(waitingLine(0, until, before)).toBe('업데이트 대기 중 (곧 다시 시작)')
})

test('new turns are held only while the server waits and before the deadline', () => {
  const until = new Date(2026, 10, 29, 9, 5).toISOString()
  const before = new Date(2026, 10, 29, 9, 0).getTime()
  expect(holdsNewTurns({ waitingAgents: 1, waitingUntil: until }, before)).toBe(true)
  // past the deadline the server stops queueing (only background runs are waited for)
  expect(holdsNewTurns({ waitingAgents: 1, waitingUntil: until }, before + 10 * 60_000)).toBe(false)
  expect(holdsNewTurns({ waitingAgents: 0 }, before)).toBe(true)
  expect(holdsNewTurns({}, before)).toBe(false)
  expect(holdsNewTurns(null, before)).toBe(false)
})

const status = (o: Partial<AppStatus> = {}): AppStatus => ({ running: 'aaa', head: 'bbb', branch: 'main', upstream: 'origin/main', behind: 0, blocked: null, incoming: [], resolved: [], prepared: true, ...o })

test('a pulled and built version waiting to restart is pending; screen-only swaps and unpulled ones are not (11/30 decision 4 A)', () => {
  const incoming = ['새로 답할 것이 생기면 배너 (#825)', 'chore: 커밋', '가운데 화면 툴바 (#824)', '가운데 화면 툴바 (#824)']
  expect(pendingRestart(status({ incoming }))).toEqual({ head: 'bbb', prs: [825, 824], busy: false })
  // 화면만 바꿔 끼우면 running이 head로 옮겨 간다
  expect(pendingRestart(status({ running: 'bbb' }))).toBeNull()
  // 아직 받지 않았거나 빌드하지 않았으면 준비된 것이 아니다
  expect(pendingRestart(status({ behind: 2 }))).toBeNull()
  expect(pendingRestart(status({ prepared: false }))).toBeNull()
  expect(pendingRestart(null)).toBeNull()
  expect(pendingRestart(status(), 'restarting')?.busy).toBe(true)
})

test('an update whose install or build did not finish can be pressed again after a restart, and its end on the same commit is noticed', () => {
  const left = status({ running: 'bbb', prepared: false, unfinished: true })
  expect(canUpdate(left)).toBe(true)
  expect(canUpdate(status({ running: 'bbb', prepared: false }))).toBe(false)
  // built again and waiting for the restart: the bell shows it as well
  expect(pendingRestart({ ...left, prepared: true })).not.toBeNull()
  expect(finishedSince(left, status({ running: 'bbb', prepared: false }))).toBe(true)
  // a newer commit was pulled meanwhile: not finished, only replaced
  expect(finishedSince(left, status({ running: 'bbb', head: 'ccc', prepared: false }))).toBe(false)
  expect(finishedSince(left, left)).toBe(false)
})

test('the pending line says which PRs and, while waiting, why and by when', () => {
  expect(pendingText([821, 815])).toBe('새 버전이 준비됐습니다 · #821 외 1개')
  expect(pendingText([821])).toBe('새 버전이 준비됐습니다 · #821')
  expect(pendingText([])).toBe('새 버전이 준비됐습니다')
  const until = new Date(2026, 10, 29, 9, 5).toISOString()
  const before = new Date(2026, 10, 29, 9, 0).getTime()
  expect(pendingRestart(status({ waitingAgents: 1, waitingUntil: until }), 'idle', before)).toMatchObject({ waiting: '일하는 대화 1개가 끝나면 다시 켭니다', until: '늦어도 09:05' })
  expect(pendingRestart(status({ waitingAgents: 2, waitingUntil: until }), 'idle', before + 10 * 60_000)).toMatchObject({ waiting: '뒤에서 도는 계산 2개가 끝나면 다시 켭니다' })
  expect(pendingRestart(status({ waitingAgents: 0 }), 'idle', before)?.waiting).toBe('곧 다시 켭니다')
  // 기다리지 않을 때(쉬는 동안 저절로 다시 켬)는 아랫줄이 없다
  expect(pendingRestart(status(), 'idle', before)?.waiting).toBeUndefined()
})

test('an error answer does not turn update checks off: the next check asks again (stability review #25)', async () => {
  const answers = [new Response(JSON.stringify({ error: 'busy' }), { status: 500 }), new Response(JSON.stringify({ enabled: true, status: status() }), { status: 200 })]
  const asked = vi.fn(async () => answers.shift()!)
  vi.stubGlobal('fetch', asked)
  try {
    await checkAppUpdate()
    await checkAppUpdate()
    expect(asked).toHaveBeenCalledTimes(2)
  } finally { vi.unstubAllGlobals() }
})

test('text whose save failed while the app was off is saved after the restart, before the screen is read again', async () => {
  let up = true, now = status({ started: 'aaa' })
  const steps: string[] = []
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: {} }))
  vi.stubGlobal('location', { reload: () => { steps.push('reload') } })
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
  vi.stubGlobal('fetch', async (url: string) => {
    if (!up) throw new TypeError('offline')
    return new Response(JSON.stringify(String(url).includes('restart') ? { restarting: true } : { enabled: true, status: now }), { status: 200 })
  })
  let conflict = false
  const editor = new Autosaver({ write: async (text) => { if (!up || conflict) throw new Error('offline'); steps.push(`saved ${text}`); return 'h2' } })
  vi.useFakeTimers()
  try {
    editor.load('old', 'h1')
    editor.attach()
    await checkAppUpdate()
    const restarting = restartNow()
    await vi.advanceTimersByTimeAsync(0)
    up = false
    editor.edit('new')
    await vi.advanceTimersByTimeAsync(3000)
    expect(editor.state).toBe('error')
    up = true; now = status({ started: 'bbb', running: 'bbb' })
    await vi.advanceTimersByTimeAsync(1500)
    await restarting
    expect(steps).toEqual(['saved new', 'reload'])
    // 다시 켜진 뒤에도 저장하지 못하면 새로 읽지 않는다
    steps.length = 0; conflict = true
    await checkAppUpdate()
    const again = restartNow()
    editor.edit('newer')
    await vi.advanceTimersByTimeAsync(900)
    now = status({ started: 'ccc', running: 'ccc' })
    await vi.advanceTimersByTimeAsync(1500)
    await again
    expect(steps).toEqual([])
    expect(editor.text).toBe('newer')
  } finally { editor.stop(); editor.dispose(); vi.useRealTimers(); vi.unstubAllGlobals() }
})
