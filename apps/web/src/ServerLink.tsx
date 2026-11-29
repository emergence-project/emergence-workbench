// 연결 표시와 「서버에서 열기」 (저장 · 서버 · 동기화 1단계, 11/29 설계 A5 · 11/30).
// 설정 › 기기 관리에서 다른 컴퓨터를 서버로 정했으면 상단바 오른쪽 묶음 맨 앞에 한 칸:
// - 서버에 닿음: 서버 아이콘 버튼. 누르면 같은 창에서 서버 화면으로 넘어간다(데스크톱 창은 main.rs may_navigate가 창 안에서 연다)
// - 닿지 않음: 무채색 태그 「오프라인 사본」(이 컴퓨터의 사본으로 일한다)
// - 다른 컴퓨터의 데스크톱 창 안에서 서버 화면을 보는 중: 「이 컴퓨터로」 (창이 넣어 준 window.__rwServer로 돌아간다)
// 서버를 정하지 않았거나 이 컴퓨터가 서버면 아무것도 없다(예제 모드도 이 컴퓨터가 서버).
// 「닿으면 서버 화면으로 열기」(설정 › 기기 관리)를 켜면 창을 연 뒤 처음 한 번만 서버로 넘어간다: 도중에 연결이 돌아와도, 「이 컴퓨터로」로 돌아온 뒤에도 끌고 가지 않는다
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { devicesApi, type ChatPlace } from './api'
import { Icon } from './icons'
import { t } from './i18n'
import { qk } from './queries'

/** 이 창에서 이미 「닿으면 서버 화면으로 열기」를 따져 본 표 (탭 · 창마다, 이 컴퓨터 화면의 출처에) */
const CHECKED = 'rw-server-open-checked'

/** 창(desktop/)이 넣어 준 이 컴퓨터 서버 주소가 지금 화면의 출처와 다르면 그 주소: 다른 컴퓨터의 창 안에서 집 서버 화면을 보는 중 */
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
  if (!p?.remote || !p.url) return { kind: 'none' }
  return p.live ? { kind: 'open', url: `${p.url}/`, name } : { kind: 'offline', name }
}

/** 처음 받은 값으로 한 번만 따진다: 켜져 있고 지금 닿으면 넘어갈 주소 */
export function autoOpenTarget(p: ChatPlace, s: ServerLinkState): string | null {
  return p.open && s.kind === 'open' ? s.url : null
}

const session = {
  get: (): boolean => { try { return sessionStorage.getItem(CHECKED) === '1' } catch { return true } },
  set: () => { try { sessionStorage.setItem(CHECKED, '1') } catch { /* 저장소가 막힌 창: 넘어가지 않는다 */ } },
}

export function ServerLink() {
  const p = useQuery({ queryKey: qk.chatPlace, queryFn: devicesApi.chatPlace, refetchInterval: 60_000 }).data
  const home = homeAddress(location.origin, Reflect.get(window, '__rwServer'))
  const s = serverLinkState(p, home)
  useEffect(() => {
    if (!p || home || session.get()) return
    session.set()
    const to = autoOpenTarget(p, serverLinkState(p, null))
    if (to) location.assign(to)
  }, [p, home])
  if (s.kind === 'none') return null
  if (s.kind === 'open') return (
    <button className="icon-btn" data-ui="서버 화면 열기" data-tip={t(`서버 화면 열기 (${s.name})`, `Open the server screen (${s.name})`)} aria-label={t(`서버 화면 열기 — ${s.name}`, `Open the server screen: ${s.name}`)} onClick={() => location.assign(s.url)}>{Icon.server}</button>
  )
  if (s.kind === 'offline') return (
    <span className="tag tb-offline" tabIndex={0} data-ui="오프라인 사본" data-tip={t(`서버(${s.name})에 닿지 않아 이 컴퓨터의 사본으로 일합니다`, `The server (${s.name}) is out of reach, so you are working on this computer's copy`)}>{t('오프라인 사본', 'Offline copy')}</span>
  )
  return (
    <button className="btn sm tb-home" data-ui="이 컴퓨터로" data-tip={t(`지금 서버(${s.name})의 화면입니다. 이 컴퓨터의 화면으로 돌아갑니다`, `This is the server (${s.name}) screen. Go back to this computer's screen`)} onClick={() => location.assign(s.home)}>{t('이 컴퓨터로', 'This computer')}</button>
  )
}
