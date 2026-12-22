// 연결 표시와 「서버에서 열기」 (저장 · 서버 · 동기화 1단계, 11/29 설계 A5 · 11/30).
// 설정 › 기기 관리에서 다른 컴퓨터를 서버로 정했으면 상단바 오른쪽 묶음 맨 앞에 한 칸:
// - 서버에 닿고 그 화면이 열쇠 없이 열림: 서버 아이콘 버튼. 누르면 같은 창에서 서버 화면으로 넘어간다(데스크톱 창은 main.rs may_navigate가 창 안에서 연다)
// - 닿지 않음: 무채색 태그 「오프라인 사본」(이 컴퓨터의 사본으로 일한다). 이어졌다가 끊겨 다시 잇는 1분 동안은 보이지 않는다(9d 추천안)
// - 다른 컴퓨터의 데스크톱 창 안에서 서버 화면을 보는 중: 「이 컴퓨터로」 (창이 넣어 준 window.__rwServer로 돌아간다)
// 서버를 정하지 않았거나 이 컴퓨터가 서버면, 그리고 앱 서버가 아직 첫 연결을 시도하기 전(checked 아님)이면 아무것도 없다(예제 모드도 이 컴퓨터가 서버).
// 「닿으면 서버 화면으로 열기」(설정 › 기기 관리)를 켜면 창을 연 뒤 처음 한 번만 서버로 넘어간다: 닿는지 알게 된 첫 답으로 한 번 따지고,
// 도중에 연결이 돌아와도, 「이 컴퓨터로」로 돌아온 뒤에도 끌고 가지 않는다.
// 저장하지 않은 고침이나 보내지 않은 글이 있으면 넘어가지 않고 알린다(9b 추천안): 다른 출처로 넘어가면 그 글을 잃는다
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { devicesApi, type ChatPlace } from './api'
import { anyPending } from './autosave'
import { flash } from './flash'
import { Icon } from './icons'
import { t } from './i18n'
import { useMultiDevice } from './multiDevice'
import { qk } from './queries'
import { anyUnsent } from './unsent'
import { Tag } from './parts/Tag'
import { Button, IconButton } from './parts/Button'

/** 이 창에서 이미 「닿으면 서버 화면으로 열기」를 따져 본 표 (탭 · 창마다, 이 컴퓨터 화면의 출처에) */
const CHECKED = 'rw-server-open-checked'
/** 아직 모르거나 다시 잇는 중일 때 다시 묻는 간격 */
export const FAST_MS = 2_500

/** 창(desktop/)이 넣어 준 이 컴퓨터 서버 주소가 지금 화면의 출처와 다르면 그 주소: 다른 컴퓨터의 창 안에서 서버 화면을 보는 중 */
export function homeAddress(here: string, given: unknown): string | null {
  if (typeof given !== 'string') return null
  try {
    const u = new URL(given)
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.origin !== here ? u.href : null
  } catch { return null }
}

export type ServerLinkState =
  | { kind: 'none' }
  | { kind: 'open'; url: string; name: string }
  | { kind: 'offline'; name: string }
  | { kind: 'back'; home: string; name: string }

/** 상단바에 보일 것. home = homeAddress의 값 */
export function serverLinkState(p: ChatPlace | undefined, home: string | null): ServerLinkState {
  const name = p?.server?.label ?? p?.server?.machine ?? ''
  if (home) return { kind: 'back', home, name }
  if (!p?.remote || !p.checked) return { kind: 'none' }
  if (p.live) return p.url ? { kind: 'open', url: `${p.url}/`, name } : { kind: 'none' }
  return p.reconnecting ? { kind: 'none' } : { kind: 'offline', name }
}

/** 빨리 다시 물을 때: 서버가 다른 컴퓨터인데 아직 모르거나 다시 잇는 중 */
export const askSoon = (p: ChatPlace | undefined): boolean => !!p?.remote && (!p.checked || !!p.reconnecting)

/**
 * 「닿으면 서버 화면으로 열기」 한 걸음. done = 이 창에서 이미 따졌다. mark = 따졌다고 적는다(닿는지 알게 된 첫 답), go = 넘어갈 주소.
 * 아직 모르면(checked 아님) 적지 않고 다음 답을 기다린다
 */
export function autoOpenStep(p: ChatPlace | undefined, home: string | null, done: boolean): { mark: boolean; go: string | null } {
  if (!p || home || done || !p.checked) return { mark: false, go: null }
  const s = serverLinkState(p, null)
  return { mark: true, go: p.open && s.kind === 'open' ? s.url : null }
}

const session = {
  get: (): boolean => { try { return sessionStorage.getItem(CHECKED) === '1' } catch { return true } },
  set: () => { try { sessionStorage.setItem(CHECKED, '1') } catch { /* 저장소가 막힌 창: 넘어가지 않는다 */ } },
}
/** 다른 출처로 넘어가면 잃는 것이 있는가 (AppUpdate.tsx의 새로 고침 미루기와 같은 판단) */
const holdsWork = () => anyPending() || anyUnsent()

/** 넘어간다. 저장하지 않은 고침 · 보내지 않은 글이 있으면 넘어가지 않고 알린다 */
export function leaveTo(url: string, toServer: boolean, name: string): boolean {
  if (holdsWork()) {
    flash(toServer
      ? t(`저장하지 않은 고침이나 보내지 않은 글이 있어 서버(${name}) 화면으로 넘어가지 않았습니다. 저장하거나 보낸 뒤 다시 누르세요`, `You have unsaved changes or unsent text, so the server (${name}) screen was not opened. Save or send it, then try again`)
      : t('저장하지 않은 고침이나 보내지 않은 글이 있어 이 컴퓨터 화면으로 돌아가지 않았습니다. 저장하거나 보낸 뒤 다시 누르세요', 'You have unsaved changes or unsent text, so you stayed here. Save or send it, then try again'))
    return false
  }
  location.assign(url)
  return true
}

/** 서버 화면으로 넘어간다. 주소는 누를 때 받는다: 서버가 열쇠를 쓰면 한 번만 쓰는 번호가 든다 (routes/chatPlace.ts) */
const goServer = (name: string, auto = false) => {
  if (auto && holdsWork()) return
  void devicesApi.serverGo().then(({ url }) => { if (!auto || !holdsWork()) leaveTo(url, true, name) }, (e: unknown) => flash(e instanceof Error ? e.message : String(e)))
}

export function ServerLink() {
  const p = useQuery({ queryKey: qk.chatPlace, queryFn: devicesApi.chatPlace, refetchInterval: (q) => (askSoon(q.state.data) ? FAST_MS : 60_000) }).data
  const home = homeAddress(location.origin, Reflect.get(window, '__rwServer'))
  const s = serverLinkState(p, home)
  useEffect(() => {
    const step = autoOpenStep(p, home, session.get())
    if (!step.mark) return
    session.set()
    // 창을 연 때라 보통 잃을 것이 없지만, 있으면 넘어가지 않는다
    if (step.go) goServer(p?.server?.label ?? p?.server?.machine ?? '', true)
  }, [p, home])
  // 여러 기기로 쓰기가 꺼진 맥(12/2 혼자 쓰기)에는 상단바 서버 표시가 없다. 서버를 정해 두면 꺼지지 않으므로 서버가 있는 맥에서는 늘 보인다
  const multi = useMultiDevice()
  if (!multi || s.kind === 'none') return null
  if (s.kind === 'open') return (
    // 초록 점 = 서버에 연결됨 (11/30 사용자 결정 9e C, 뜻이 있는 색 일곱째 --s-connected). 이 버튼은 닿아 있을 때만 보이므로 점도 그때만
    <IconButton className="tb-server" data-ui="서버 화면 열기" data-tip={t(`서버에 연결됨 · 서버 화면 열기 (${s.name})`, `Connected to the server · Open the server screen (${s.name})`)} aria-label={t(`서버에 연결됨 — 서버 화면 열기: ${s.name}`, `Connected to the server: open the server screen of ${s.name}`)} onClick={() => goServer(s.name)}>{Icon.server}<span className="tb-server-dot" aria-hidden /></IconButton>
  )
  if (s.kind === 'offline') return (
    <Tag className="tb-offline" tabIndex={0} data-ui="오프라인 사본" data-tip={t(`서버(${s.name})에 닿지 않아 이 컴퓨터의 사본으로 일합니다`, `The server (${s.name}) is out of reach, so you are working on this computer's copy`)}>{t('오프라인 사본', 'Offline copy')}</Tag>
  )
  return (
    <Button sm className="tb-home" data-ui="이 컴퓨터로" data-tip={t(`지금 서버(${s.name})의 화면입니다. 이 컴퓨터의 화면으로 돌아갑니다`, `This is the server (${s.name}) screen. Go back to this computer's screen`)} onClick={() => leaveTo(s.home, false, s.name)}>{t('이 컴퓨터로', 'Back to this computer')}</Button>
  )
}
