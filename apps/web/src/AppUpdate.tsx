import { useEffect, useSyncExternalStore } from 'react'
import { req, type AppStatus, type WorkbenchEvent } from './api'
import { json } from './api/http'
import type { NewRelease } from '@rw/core/contract/app'
import { anyPending, failedSavers } from './autosave'
import { anyUnsent } from './unsent'
import { flash } from './flash'
import { go } from './router'
import { josa, plural, t } from './i18n'
import { Icon } from './icons'
import { stuckSinceLine, stuckUpdate, type StuckUpdate } from './updateStuck'
import { Button, TextButton } from './parts/Button'
import { SetRow } from './parts/SetRow'
import { UpdateSettings } from './SyncSettings'

/** 피드백 처리 상태의 화면 이름 (값은 status.yaml 그대로) */
const STATE_TEXT: Record<string, string> = { 반영: t('반영', 'Applied'), 답변: t('답변', 'Answered'), 보류: t('보류', 'On hold'), 승인: t('승인', 'Approved'), 거절: t('거절', 'Declined'), '확인 필요': t('질의', 'Asked'), 동의: t('동의', 'Agreed'), 나중에: t('추후', 'Later') }
const stateText = (s: string) => STATE_TEXT[s] ?? s


type Phase = 'idle' | 'checking' | 'updating' | 'restarting'
interface State {
  enabled: boolean | null; status: AppStatus | null; phase: Phase; message: string | null; error: string | null
  /** 내려받은 앱(설치 파일로 깐 것): 스스로 업데이트하지 않고 새 설치 파일을 받는다 */
  bundled: boolean
  /** 설치 파일로 깐 앱이 받을 새 판 (GitHub 릴리스) */
  release: NewRelease | null
  /** 마지막 업데이트가 실패한 이유. 확인(check)이 지우지 않고, 다음 업데이트를 누를 때까지 남는다 */
  failed: string | null
}

const short = (c: string) => c.slice(0, 7)
/** 내려받는 앱의 설치 파일이 있는 곳 (docs/guides/install-windows.md) */
export const RELEASES = 'https://github.com/emergence-project/emergence-workbench/releases/latest'

/*
 * 앱 업데이트 상태는 설정 화면과 레일의 받기 버튼이 함께 쓴다. 한 곳에서만 GitHub를 확인하고 한 번만 업데이트한다.
 * 실사용 앱은 계속 켜 두므로, 몇 분마다와 창으로 돌아올 때 새 버전이 있는지 다시 본다.
 */
const POLL_MS = 5 * 60_000
const FOCUS_MIN_MS = 60_000
/** 앱을 연 뒤 첫 GitHub 확인까지 */
const FIRST_FETCH_MS = 8_000
/** 받기·설치·빌드가 이보다 오래 걸리면 기다리기를 그만두고 이유를 보여 준다 (서버의 설치·빌드 제한은 각 10분) */
const UPDATE_WAIT_MS = 22 * 60_000
/** 자동 업데이트 (10/9 "쉴 때 · 버튼"): 입력 없이 이만큼 지나고 저장할 것이 없으면, 빌드해 둔 새 버전으로 다시 시작한다 */
export const IDLE_RESTART_MS = 5 * 60_000
const IDLE_CHECK_MS = 30_000
/** 화면만 바꿔 끼운 새 버전 (11/19): 입력 없이 이만큼 지나거나 창이 가려지면, 저장할 것과 보내지 않은 글이 없을 때 새로 고친다 */
const SCREEN_IDLE_MS = 60_000

let state: State = { enabled: null, status: null, phase: 'idle', message: null, error: null, failed: null, bundled: false, release: null }
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()) }
let lastCheck = 0
/** 마지막 입력(키 · 누르기 · 휠)과, 가려졌던 화면이 마지막으로 다시 보인 때 */
let lastInput = 0, shownAt = 0
/** 이 창이 읽은 화면의 커밋 (처음 받은 상태의 running). 서버가 화면만 바꿔 끼우면 running이 이것과 달라진다 */
let loaded: string | null = null
/** 이 창이 화면을 읽을 때의 서버 (started) */
let loadedStart: string | null = null

/** 서버 프로세스가 켜질 때의 커밋 (옛 서버는 started가 없어 running) */
const startedOf = (s: AppStatus) => s.started ?? s.running
/** 끝나지 않았던 설치 · 빌드가 같은 커밋에서 끝났는지 (12/26). 커밋이 그대로라 started · running으로는 알 수 없다 */
export const finishedSince = (old: AppStatus, now: AppStatus) => !!old.unfinished && !now.unfinished && now.head === now.running && now.running === old.running
/** 그 사이에 새 버전이 반영됐는지: 서버가 새 커밋으로 다시 켜졌거나, 끝나지 않았던 것이 끝났다 */
const appliedSince = (old: AppStatus, now: AppStatus) => startedOf(now) !== startedOf(old) || finishedSince(old, now)
/** 서버가 다시 켜지지 않은 채 화면만 새 버전으로 바뀌었는지: 새로 고치면 보인다 */
export const newScreen = (s: AppStatus | null) => !!s && loaded !== null && s.running !== loaded
/** 이 창을 읽은 뒤 서버가 다시 켜졌는지 (적던 글이 있어 새로 고침을 미룬 창) */
const restartedSince = (s: AppStatus | null) => !!s && loadedStart !== null && startedOf(s) !== loadedStart
/** 이 창을 저절로 새로 고치면 잃는 것: 저장하지 않은 고침, 보내지 않은 글(입력란의 초안은 메모리에만 있다, 11/26) */
const holdsWork = () => anyPending() || anyUnsent()

interface AppAnswer { enabled?: boolean; status?: AppStatus; bundled?: unknown; release?: NewRelease | null }
/** 받은 상태를 적는다. 다른 창(또는 쉴 때)이 앱을 다시 시작했으면 새 코드로 화면을 다시 읽는다. 잃을 것이 있으면 미루고, 그 창은 「새 화면 · 새로 고침」으로 남는다 */
function applyStatus(b: AppAnswer): boolean {
  if (state.status && b.status && appliedSince(state.status, b.status)) {
    if (!holdsWork()) { location.reload(); return false }
    if (finishedSince(state.status, b.status)) loaded = '' // 커밋은 그대로라 저절로 달라 보이지 않는다: 미룬 창에 「새 화면 · 새로 고침」을 남긴다
  }
  if (b.status && loaded === null) { loaded = b.status.running; loadedStart = startedOf(b.status) }
  set({ enabled: !!b.enabled, status: b.status ?? null, bundled: !!b.bundled, release: b.release ?? null })
  if (newScreen(state.status) && document.visibilityState === 'hidden') reloadScreen()
  return true
}

/** 화면만 바뀐 새 버전을 읽는다. 저장할 것이나 보내지 않은 글이 있으면 미룬다 (레일의 「새로 고침」은 그대로 남는다) */
export function reloadScreen(): void { if (!holdsWork()) location.reload() }

export async function checkAppUpdate(): Promise<void> {
  if (state.phase !== 'idle' || state.enabled === false && !state.bundled) return
  lastCheck = Date.now()
  set({ phase: 'checking', error: null })
  try {
    applyStatus(await req('/api/app/status?fetch=1').then(json<AppAnswer>))
  } catch (e) { set({ error: (e as Error).message }) } finally { set({ phase: 'idle' }) }
}

/** App.tsx의 알림 처리: 앱 알림(화면을 바꿔 끼움 · 다시 시작 대기)이면 다 다루었다고 true. 에이전트 대화가 바뀌면 다시 시작을 기다리는 대화 수만 새로 읽는다 */
export function appUpdateEvent(e: WorkbenchEvent): boolean {
  if (e.type === 'agent-chat') void refreshAppStatus(true)
  if (e.type !== 'app') return false
  void refreshAppStatus()
  return true
}

/** 서버의 알림(app)이나 에이전트 대화가 바뀔 때: GitHub는 다시 확인하지 않고 상태만 다시 읽는다 (다시 시작 대기 중인 대화 수 등) */
async function refreshAppStatus(onlyWaiting = false): Promise<void> {
  if (state.phase !== 'idle' || !state.enabled || onlyWaiting && state.status?.waitingAgents === undefined) return
  try { applyStatus(await req('/api/app/status').then(json<AppAnswer>)) } catch { /* 다음 확인에서 */ }
}

/**
 * 가려졌던 화면으로 돌아왔거나 끊긴 연결이 다시 붙었다 (12/29): 그 사이 온 알림(app)은 놓쳤으므로 상태를 바로 읽는다.
 * 폰은 가려지면 멈춰, 「창이 가려지면 새로 고침」이 돌지 않는다. 그래서 돌아온 때 상태를 읽고, 돌아온 뒤 누른 것이 없으면 새 화면을 읽는다
 */
export async function catchUpApp(): Promise<void> {
  if (state.phase !== 'idle' && state.phase !== 'checking' || !state.enabled) return
  try { if (!applyStatus(await req('/api/app/status').then(json<AppAnswer>))) return } catch { return /* 다음 확인에서 */ }
  if (newScreen(state.status) && lastInput < shownAt) reloadScreen()
}

/** 다시 켜지기를 기다리는 시간. 컴퓨터가 바쁘면 서버가 다시 켜지는 데 몇 분이 걸린다 (12/13 맥미니: 다른 시험이 도는 동안 4분, 2분에서 「켜지지 않았습니다」가 먼저 떴다) */
const RESTART_WAIT_S = 600
const RESTART_TIMEOUT = t('10분 안에 다시 켜지지 않았습니다. 터미널에서 pnpm service:logs로 확인해 주세요', 'The app did not come back within 10 minutes. Check pnpm service:logs in a terminal')

/** 새 코드로 다시 켜질 때까지 기다렸다가 화면을 새로 읽는다. 10분 안에 켜지지 않으면 false. 저장하지 못했거나 보내지 않은 글이 있으면 읽지 않고 「새 화면 · 새로 고침」으로 남긴다 */
async function waitForRestart(old: AppStatus): Promise<boolean> {
  for (let i = 0; i < RESTART_WAIT_S; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    try {
      const s = await (await req('/api/app/status')).json()
      if (s.status && appliedSince(old, s.status)) {
        // 꺼져 있던 동안 저장하지 못한 글을 먼저 저장한다. 그래도 남으면(충돌 등) 새로 읽지 않는다 (12/30)
        await Promise.all(failedSavers().filter((a) => a.state === 'error').map((a) => a.flush()))
        if (holdsWork()) { set({ phase: 'idle', message: null }); applyStatus(s) } else location.reload()
        return true
      }
    } catch { /* 다시 시작하는 중 */ }
  }
  return false
}

/**
 * 저절로 다시 시작을 청한다. 쓰는 중(idle = false)이면 서버가 설정 › 앱 기본정보의 간격이 지났을 때만 받는다 (명세 162).
 * 서버가 처리 중인 일이 있거나 빌드해 둔 새 버전이 없으면 거절하고, 그때는 다음에 다시 본다
 */
async function askRestart(idle: boolean): Promise<void> {
  const status = state.status
  if (!status?.prepared || state.phase !== 'idle' || anyPending()) return
  const res = await req('/api/app/restart', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idle }) }).catch(() => null)
  if (!res?.ok) return
  set({ phase: 'restarting', message: idle ? t('쉬는 동안 새 버전으로 다시 시작합니다', 'Restarting into the new version while idle') : t('새 버전으로 다시 시작합니다', 'Restarting into the new version') })
  if (!(await waitForRestart(status))) { set({ phase: 'idle' }); await checkAppUpdate(); set({ failed: RESTART_TIMEOUT }) }
}

/** 「지금 다시 시작」: 일하는 에이전트 대화를 기다리지 않는다. 돌던 차례는 다시 켜진 뒤 같은 세션으로 이어 간다 */
export async function restartNow(): Promise<void> {
  const status = state.status
  if (!status || state.phase !== 'idle') return
  set({ phase: 'restarting', error: null, failed: null, message: null })
  try {
    const res = await req('/api/app/restart', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ force: true }) })
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? t(`다시 시작하지 못했습니다 (${res.status})`, `Could not restart (${res.status})`))
    if (!(await waitForRestart(status))) throw new Error(RESTART_TIMEOUT)
  } catch (e) { set({ phase: 'idle' }); await checkAppUpdate(); set({ failed: e instanceof Error ? e.message : String(e) }) }
}

export async function runAppUpdate(): Promise<void> {
  const status = state.status
  if (!status || state.phase !== 'idle') return
  set({ phase: 'updating', error: null, message: null, failed: null })
  // 실패는 확인으로 덮지 않는다: 전에는 실패 직후의 확인이 오류를 지워, 버튼이 말없이 "새 버전"으로 돌아갔다 (10/5 피드백)
  const fail = async (msg: string) => { set({ phase: 'idle' }); await checkAppUpdate(); set({ failed: msg }) }
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), UPDATE_WAIT_MS)
  try {
    const res = await req('/api/app/update', { method: 'POST', signal: abort.signal })
    const b = await res.json().catch(() => ({ error: t(`업데이트 요청이 실패했습니다 (${res.status})`, `Update request failed (${res.status})`) }))
    if (!res.ok) throw new Error(b.error)
    set({ message: b.message })
    // 화면만 바뀐 새 버전: 서버는 그대로 돌고, 이 창만 새로 읽으면 된다
    if (b.swapped) { set({ phase: 'idle' }); applyStatus({ enabled: true, status: b.status }); reloadScreen(); return }
    if (!b.restarting) { set({ status: b.status, phase: 'idle', failed: b.status && hasNew(b.status) ? b.message : null }); return }
    set({ phase: 'restarting' })
    if (!(await waitForRestart(status))) await fail(RESTART_TIMEOUT)
  } catch (e) {
    await fail(abort.signal.aborted ? t(`${UPDATE_WAIT_MS / 60_000}분이 지나도 업데이트가 끝나지 않았습니다. 터미널에서 pnpm service:logs로 확인해 주세요`, `The update did not finish within ${UPDATE_WAIT_MS / 60_000} minutes. Check pnpm service:logs in a terminal`) : (e as Error).message)
  } finally { clearTimeout(timer) }
}

/** 설치 파일로 깐 앱인지 (스스로 업데이트하지 않음) */
export function useBundledApp(): boolean { return useAppUpdateState().bundled }

/**
 * 서버가 업데이트로 다시 시작하려고 새 차례를 줄 세우는 중인가: 기다림이 있고 상한(「늦어도」) 전이다 (서버 restartHold.ts queues).
 * 줄 선 대화의 까닭으로 보인다 (11/30, #800 검토: 「대기」만 보여 왜 기다리는지 몰랐다)
 */
export const holdsNewTurns = (s: Pick<AppStatus, 'waitingAgents' | 'waitingUntil'> | null, now = Date.now()) => {
  if (s?.waitingAgents === undefined) return false
  const until = s.waitingUntil ? Date.parse(s.waitingUntil) : NaN
  return Number.isNaN(until) || until > now
}
export const UPDATE_HOLD_REASON = () => t('업데이트로 다시 시작하려고 새 차례를 잠시 줄 세우는 중입니다', 'New turns are held for a moment while the app waits to restart for an update')
/** 줄 선 대화의 까닭: 업데이트 기다림이 새 차례를 붙들고 있는지 */
export function useUpdateHolding(): boolean { return holdsNewTurns(useAppUpdateState().status) }

function useAppUpdateState(): State {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => state)
}

/**
 * 서버가 바뀐 새 버전을 받아 빌드해 두고 다시 켜기를 기다리는 중 (11/30 결정 4 A 「알림 종 › 새 소식의 한 줄」): 합친 PR이 아직 도는 앱에 없다.
 * 화면만 바뀐 새 버전은 바꿔 끼워 running이 head로 옮겨 가므로 해당 없다. PR 번호는 받아 둔 커밋 제목(incoming, running..head)의 「(#n)」
 */
export interface PendingRestart {
  head: string
  /** 반영 대기 PR 번호 (새것부터) */
  prs: number[]
  /** 기다리는 중일 때 그 까닭 한 줄 */
  waiting?: string
  /** 기다림의 상한 (툴팁) */
  until?: string
  busy: boolean
}
const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
export function pendingRestart(s: AppStatus | null, phase: Phase = 'idle', now = Date.now()): PendingRestart | null {
  if (!s || !notApplied(s) || !s.prepared) return null
  const prs = [...new Set(s.incoming.flatMap((c) => { const m = /\(#(\d+)\)\s*$/.exec(c); return m ? [Number(m[1])] : [] }))]
  const r: PendingRestart = { head: s.head, prs, busy: phase !== 'idle' }
  const n = s.waitingAgents
  if (n === undefined) return r
  const at = s.waitingUntil ? new Date(s.waitingUntil) : null
  const ok = !!at && !Number.isNaN(at.getTime())
  if (n === 0) r.waiting = t('곧 다시 켭니다', 'Restarting shortly')
  else if (ok && at.getTime() <= now) r.waiting = t(`뒤에서 도는 계산 ${n}개가 끝나면 다시 켭니다`, `Restarts once ${plural(n, 'background run')} finish`)
  else {
    r.waiting = t(`일하는 대화 ${n}개가 끝나면 다시 켭니다`, n === 1 ? 'Restarts when the running conversation finishes' : `Restarts when ${n} running conversations finish`)
    if (ok) r.until = t(`늦어도 ${hm(at)}`, `By ${hm(at)} at the latest`)
  }
  return r
}
/** 알림 줄의 글: 「새 버전이 준비됐습니다 · #821 외 1개」 */
export const pendingText = (prs: number[]) => {
  const [first, ...rest] = prs
  if (first === undefined) return t('새 버전이 준비됐습니다', 'A new version is ready')
  const which = rest.length ? t(`#${first} 외 ${rest.length}개`, `#${first} and ${rest.length} more`) : `#${first}`
  return t(`새 버전이 준비됐습니다 · ${which}`, `A new version is ready · ${which}`)
}
export function usePendingRestart(): PendingRestart | null {
  const s = useAppUpdateState()
  return s.enabled ? pendingRestart(s.status, s.phase) : null
}
/** 받을 것이 있는데 막힌 채로 오래 있는 자동 업데이트 (12/1 막힘 알림, updateStuck.ts): 알림 종의 답할 것 한 줄 */
export function useStuckUpdate(): StuckUpdate | null {
  const s = useAppUpdateState()
  return s.enabled ? stuckUpdate(s.status) : null
}
/**
 * 알림 줄의 「지금 다시 켜기」: 설정 › 업데이트의 「지금 다시 시작」과 같은 길(force). 다시 켜면 화면을 새로 읽으므로
 * 저장하지 않은 고침이나 보내지 않은 글이 있으면 켜지 않고 알린다. 실패는 알림으로 (설정 화면이 아니어서 그 줄이 보이지 않는다)
 */
export async function restartFromNotice(): Promise<void> {
  if (holdsWork()) { flash(t('저장하지 않은 고침이나 보내지 않은 글이 있어 다시 켜지 않았습니다. 저장하거나 보낸 뒤 다시 눌러 주세요', 'Not restarted: there are unsaved edits or unsent text. Save or send them, then try again')); return }
  await restartNow()
  if (state.failed) flash(state.failed, { label: t('설정에서 보기', 'Open Settings'), run: () => go({ page: 'settings', part: 'update' }) }, { error: true })
}

/** 받았지만 아직 반영되지 않았다: 다시 시작하지 않았거나, 설치 · 빌드가 끝나지 않은 채 다시 켜졌다 */
const notApplied = (s: AppStatus) => s.behind === 0 && (s.head !== s.running || !!s.unfinished)
/** 받을 새 버전이 있거나, 받았지만 아직 반영되지 않은 상태 */
const hasNew = (s: AppStatus | null) => !!s && (s.behind > 0 || notApplied(s))
export const canUpdate= (s: AppStatus | null) => !!s && !s.blocked && !s.fetchError && hasNew(s)

/**
 * 왼쪽 띠의 설정 버튼에 붙는 표시: 새 버전이 있을 때 (10/4 18:16 피드백 "다른 요소들도 확인할 변동이 있다면 알림을").
 * 확인은 제목줄의 새 버전 버튼이 하고, 여기서는 같은 상태를 읽기만 한다.
 */

/**
 * 레일 아래 받기 버튼(data-ui 「새 버전 버튼」): 새 버전이 있을 때만 보인다. 누르면 받아서 빌드하고 앱을 다시 시작한 뒤 화면을 새로 읽는다.
 * 받을 수 없는 상태(맥에서 코드를 고쳐 둔 경우 등)면 설정 › 앱 기본정보로 보내 이유를 보여 준다.
 */
const NEW_SCREEN = t('새 화면 · 새로 고침', 'New screens · Reload')
/** 폰의 머리줄에 보이는 새로 고침 (12/29): 폰에는 레일이 없고, 홈 화면에 설치한 앱에는 브라우저의 새로 고침도 없다. 새 화면이 있을 때만 */
export function PhoneNewScreen() {
  const s = useAppUpdateState()
  if (!newScreen(s.status)) return null
  return <Button sm data-ui="새 화면 읽기" aria-label={NEW_SCREEN} onClick={() => location.reload()}>{t('새로 고침', 'Reload')}</Button>
}

/** 새 버전이 있을 때만 레일 아래(피드백 · 소개 · 설정 위)에 받기 버튼 (10/21 피드백: 상단바 버튼과 설정의 점을 대신함) */
export function AppUpdateRail() {
  const s = useAppUpdateState()
  useEffect(() => {
    // 처음에는 상태만 빨리 읽고, GitHub 확인(git fetch, 1초 가까이)은 화면이 다 열린 뒤에: 열 때 한꺼번에 나가는 요청 사이에서
    // 연결 자리(호스트당 6개)를 오래 잡아 대화 · 노트 열기가 그 뒤에 줄 서지 않게
    let first: number | undefined
    if (lastCheck === 0) {
      lastCheck = Date.now()
      void req('/api/app/status').then(json<AppAnswer>).then(applyStatus, () => undefined)
      first = window.setTimeout(() => { first = undefined; void checkAppUpdate() }, FIRST_FETCH_MS)
    }
    const timer = setInterval(() => void checkAppUpdate(), POLL_MS)
    const onFocus = () => { if (document.visibilityState === 'visible' && Date.now() - lastCheck > FOCUS_MIN_MS) void checkAppUpdate() }
    // 쉬는지: 마지막 입력(키 · 누르기 · 휠)에서 IDLE_RESTART_MS가 지났는지
    lastInput = Date.now()
    const onInput = () => { lastInput = Date.now() }
    const inputs = ['keydown', 'pointerdown', 'wheel'] as const
    for (const e of inputs) window.addEventListener(e, onInput, { passive: true, capture: true })
    const onShow = () => {
      if (document.visibilityState !== 'visible') return
      shownAt = Date.now()
      void catchUpApp()
      onFocus()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onShow)
    const idle = setInterval(() => {
      // 새 화면 읽기를 미룬 창(적던 글이 있음)도 쉴 때의 다시 시작은 건다: 미룬 동안 받아 둔 새 버전이 기다리지 않게
      if (newScreen(state.status) && Date.now() - lastInput >= SCREEN_IDLE_MS && !holdsWork()) reloadScreen()
      else void askRestart(Date.now() - lastInput >= IDLE_RESTART_MS)
    }, IDLE_CHECK_MS)
    return () => {
      clearInterval(timer); clearInterval(idle)
      if (first !== undefined) { clearTimeout(first); lastCheck = 0 }
      window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onShow)
      for (const e of inputs) window.removeEventListener(e, onInput, { capture: true })
    }
  }, [])

  if (!s.enabled) {
    // 설치 파일로 깐 앱 (11/8): 같은 자리 · 같은 아이콘, 누르면 이 OS의 설치 파일을 받는다
    if (!s.bundled || !s.release) return null
    const label = t(`새 버전 v${s.release.version}`, `New version v${s.release.version}`)
    return (
      <a className="rail-btn rail-update tip-right ready" data-ui="새 버전 버튼" href={s.release.download ?? s.release.url} target="_blank" rel="noreferrer" aria-label={label}
        data-tip={t(`${label}: 눌러서 설치 파일을 받고 실행하면 바뀝니다 (설정과 프로젝트는 그대로)`, `${label}: click to download the installer and run it (settings and projects stay)`)}>
        {Icon.update}
        <span className="turn-dot rail-update-dot" aria-hidden />
      </a>
    )
  }
  const busy = s.phase === 'updating' || s.phase === 'restarting'
  const st = s.status
  // 화면만 바꿔 끼운 새 버전 (11/19): 누르면 새로 고친다. 쉬거나 창을 가리면 저절로 새로 고친다. 적던 글이 있어 미룬 창(11/26)도 여기에 남는다
  if (!busy && newScreen(st) && !hasNew(st)) {
    const label = NEW_SCREEN
    const why = restartedSince(st) ? t('앱이 새 버전으로 다시 켜졌습니다', 'the app restarted into a new version') : t('서버는 다시 켜지 않았습니다', 'the server did not restart')
    return (
      <button className="rail-btn rail-update tip-right ready" data-ui="새 버전 버튼" data-tip={t(`${label}: ${why}. 눌러서 새 화면 읽기 (적던 글이 있으면 자동으로 새로 고치지 않습니다)`, `${label}: ${why}. Click to load the new screens (it does not reload by itself while you have unsent text)`)} aria-label={label} onClick={() => location.reload()}>
        {Icon.update}
        <span className="turn-dot rail-update-dot" aria-hidden />
      </button>
    )
  }
  if (!busy && !hasNew(st)) return null

  const ok = canUpdate(st)
  const fixed = st?.resolved?.length ?? 0
  let label = fixed ? t(`새 버전 · 피드백 ${fixed}건`, `New version · ${plural(fixed, 'feedback item')}`) : t('새 버전', 'New version')
  if (s.phase === 'updating') label = t('업데이트 중…', 'Updating…')
  else if (s.phase === 'restarting') label = t('다시 시작 중…', 'Restarting…')
  else if (s.failed) label = t('업데이트 안 됨 · 이유 보기', 'Update failed · See why')
  else if (st?.waitingAgents !== undefined) label = t('업데이트 대기 중', 'Update waiting')
  else if (!ok) label = t('새 버전 · 확인 필요', 'New version · Needs review')
  else if (st?.prepared && !fixed) label = t('새 버전 · 다시 시작', 'New version · Restart')
  const tip = busy ? label : s.failed ?? s.error ?? st?.blocked ?? (st?.fetchError ? t(`GitHub를 확인하지 못했습니다: ${st.fetchError}`, `Could not check GitHub: ${st.fetchError}`) : null) ?? `${label}: ${st?.prepared ? t('눌러서 다시 시작', 'click to restart') : t('눌러서 받고 다시 시작', 'click to update and restart')}`

  return (
    <button className={`rail-btn rail-update tip-right${ok && !s.error && !s.failed ? ' ready' : ''}${busy ? ' busy' : ''}`} data-ui="새 버전 버튼" data-tip={tip} aria-label={label} disabled={busy}
      onClick={() => { if (ok && !s.error && !s.failed && st?.waitingAgents === undefined) void runAppUpdate(); else go({ page: 'settings', part: 'update' }) }}>
      {Icon.update}
      {!busy && <span className="turn-dot rail-update-dot" aria-hidden />}
    </button>
  )
}
/** 다시 시작이 일하는 에이전트 대화를 기다리는 동안 (11/19): 모두 쉬면 저절로 다시 시작한다 */
/** until = 기다림의 상한이 되는 때 (11/29: 기다리기 시작하고 20분). 지나면 도는 차례는 더 기다리지 않고, 남은 것은 뒤에서 도는 계산이다 */
export const waitingLine = (n: number, until?: string, now = Date.now()) => {
  const at = until ? new Date(until) : null
  const ok = !!at && !Number.isNaN(at.getTime())
  if (n > 0 && ok && at.getTime() <= now) return t(`업데이트 대기 중 (뒤에서 도는 계산 ${n}개가 끝나면 다시 시작)`, `Update waiting (restarts once ${plural(n, 'background run')} finish)`)
  const by = ok ? `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` : null
  return n > 0
    ? t(`업데이트 대기 중 (일하는 대화 ${n}개 끝나면 다시 시작${by ? `, 늦어도 ${by}` : ''})`, `Update waiting (restarts when ${n === 1 ? 'the running conversation finishes' : `${n} running conversations finish`}${by ? `, by ${by} at the latest` : ''})`)
    : t('업데이트 대기 중 (곧 다시 시작)', 'Update waiting (restarting shortly)')
}

export function AppUpdate() {
  const { enabled } = useAppUpdateState()
  useEffect(() => { void checkAppUpdate() }, [])
  return enabled === false ? <><NoUpdate /><UpdateSettings card /></> : <UpdateCard />
}

/** 스스로 받지 않는 앱의 안내: 설치 파일로 깐 앱 · 예제 모드 */
function NoUpdate() {
  const { bundled, release } = useAppUpdateState()
  if (bundled && release) return <p className="set-desc" data-ui="앱 업데이트 안내"><b>{t(`새 버전 v${release.version}${josa(release.version, '이')} 있습니다. `, `Version v${release.version} is available. `)}</b><TextButton href={release.download ?? release.url} target="_blank" rel="noreferrer">{t('설치 파일 받기', 'Download the installer')}</TextButton>{t(' → 받은 파일을 실행하면 바뀝니다(설정과 프로젝트는 그대로).', ' → run it to update (settings and projects stay).')}</p>
  if (bundled) return <p className="set-desc" data-ui="앱 업데이트 안내">{t('새 버전이 나오면 레일에 알림이 뜹니다. ', 'A notice appears in the left rail when a new version is out. ')}{t('설치 파일로 깐 앱은 스스로 업데이트하지 않습니다. 새 버전은 ', 'An app installed from an installer does not update itself. Download the new version from ')}<TextButton href={RELEASES} target="_blank" rel="noreferrer">{t('릴리스 쪽', 'the releases page')}</TextButton>{t('에서 설치 파일을 받아 다시 설치합니다(설정과 프로젝트는 그대로).', ' and install it again (settings and projects stay).')}</p>
  return <p className="set-desc" data-ui="앱 업데이트 안내">{t('개발용 예제 모드에서는 앱 업데이트를 쓰지 않습니다.', 'App updates are off in sample mode for development.')}</p>
}

/** 지금 버전과 받기, 그 아래에 업데이트의 설정 줄 */
function UpdateCard() {
  const { status, phase, message, error, failed } = useAppUpdateState()
  const pending = status && notApplied(status)
  const busy = phase !== 'idle'
  const since = status?.blocked ? stuckSinceLine(status) : null
  const by = status?.blockedBy

  let line: string
  if (phase === 'checking') line = t('GitHub를 확인하는 중…', 'Checking GitHub…')
  else if (phase === 'updating') line = t('받아서 빌드하는 중… (1분쯤 걸릴 수 있습니다)', 'Pulling and building… (may take about a minute)')
  else if (phase === 'restarting') line = t('앱을 다시 시작하는 중… 켜지면 화면을 새로 읽습니다', 'Restarting the app… The page reloads when it is back')
  else if (!status) line = t('상태를 알 수 없습니다', 'Status unknown')
  else if (status.fetchError) line = t(`GitHub를 확인하지 못했습니다: ${status.fetchError}`, `Could not check GitHub: ${status.fetchError}`)
  else if (status.waitingAgents !== undefined) line = waitingLine(status.waitingAgents, status.waitingUntil)
  else if (newScreen(status) && !pending && status.behind === 0) line = restartedSince(status) ? t('새 버전으로 다시 켜졌습니다. 새로 고치면 새 화면이 보입니다', 'Restarted into the new version. Reload to see the new screens')
    : t('화면만 바뀐 새 버전으로 바꿨습니다. 새로 고치면 보입니다 (서버와 에이전트 대화는 그대로)', 'Swapped in a version that only changes the screens. Reload to see it (the server and agent conversations kept running)')
  else if (status.behind > 0) line = t(`새 버전이 있습니다 (커밋 ${status.behind}개)`, `A new version is available (${plural(status.behind, 'commit')})`)
  else if (pending && status.prepared) line = t('새 버전을 받아 두었습니다. 쉬는 동안 자동으로 다시 시작합니다', 'The new version is ready. It restarts on its own while you are idle')
  else if (pending) line = t('받은 새 버전이 아직 반영되지 않았습니다', 'The pulled version is not applied yet')
  else line = t('최신입니다', 'Up to date')

  return (
    <div className="set-rows" data-ui="앱 업데이트">
      <SetRow name={<>{line}</>}
        desc={<>
            {status ? `${t('지금 커밋', 'Current commit')} ${short(status.running)}${status.upstream ? ` · ${status.branch} ← ${status.upstream}` : ''}` : ''}
            {status?.blocked && <div className="error-text">{status.blocked}</div>}
            {since && <div data-ui="업데이트 막힌 때">{status?.blockedLong && <><span className="turn-dot" role="img" aria-label={t('답할 것', 'To answer')} />{' '}</>}{since}</div>}
            {message && <div>{message}</div>}
            {failed && <div className="error-text">{failed}</div>}
            {error && <div className="error-text">{error}</div>}
        </>}
      >
        <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
          <Button disabled={busy} onClick={() => void checkAppUpdate()}>{t('다시 확인', 'Check again')}</Button>
          {status?.waitingAgents !== undefined
            ? <Button primary data-ui="지금 다시 시작" disabled={busy} onClick={() => void restartNow()}
                title={t('대화를 기다리지 않고 다시 시작합니다. 돌던 차례는 다시 켜진 뒤 이어 가고, 허락 카드는 남아 답하면 이어 갑니다. 뒤에서 돌던 계산은 끊깁니다', 'Restart without waiting. Running turns resume after the restart, permission cards stay and continue once answered, and background runs stop')}>{t('지금 다시 시작', 'Restart now')}</Button>
            : newScreen(status) && !pending && status?.behind === 0
              ? <Button primary onClick={() => location.reload()}>{t('새로 고침', 'Reload')}</Button>
              : <Button primary disabled={busy || !canUpdate(status)} onClick={() => void runAppUpdate()}>{t('업데이트하고 다시 시작', 'Update and restart')}</Button>}
        </div>
      </SetRow>
      {by && by.total > 3 && (
        <div className="set-row" data-ui="업데이트 막는 파일">{/* 부품 예외: 이름 아래 파일 목록이 긴 줄이라 이름 · 설명 · 값 모양이 아니다 */}
          <div style={{ minWidth: 0 }}>
            <div className="set-name">{by.kind === 'edited' ? t(`고친 파일 ${by.total}개`, `Edited files: ${by.total}`) : t(`커밋이 바꾼 파일 ${by.total}개`, `Files changed by local commits: ${by.total}`)}</div>
            <ul className="set-desc update-list">
              {by.files.map((f) => <li key={f} className="mono">{f}</li>)}
              {by.total > by.files.length && <li>{t(`외 ${by.total - by.files.length}개`, `+${by.total - by.files.length} more`)}</li>}
            </ul>
          </div>
        </div>
      )}
      {status?.resolved && status.resolved.length > 0 && (
        <div className="set-row" data-ui="새 버전 피드백">{/* 부품 예외: 이름 아래 피드백 목록이 긴 줄이라 이름 · 설명 · 값 모양이 아니다 */}
          <div style={{ minWidth: 0 }}>
            <div className="set-name">{t(`처리된 피드백 ${status.resolved.length}건`, `Handled feedback: ${status.resolved.length}`)}</div>
            <ul className="set-desc update-list">
              {status.resolved.map((r) => <li key={r.key}><b>{stateText(r.state)}</b> · {r.text}{r.note && <div className="muted">{r.note}</div>}</li>)}
            </ul>
          </div>
        </div>
      )}
      {status && status.incoming.length > 0 && (
        <div className="set-row" data-ui="새 버전 내용">{/* 부품 예외: 목록만 있는 줄 */}
          <ul className="set-desc update-list">
            {status.incoming.map((c, i) => <li key={i}>{c}</li>)}
            {status.behind > status.incoming.length && <li>{t(`외 ${status.behind - status.incoming.length}개`, `+${status.behind - status.incoming.length} more`)}</li>}
          </ul>
        </div>
      )}
      <UpdateSettings />
    </div>
  )
}
