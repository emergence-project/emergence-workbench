import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { store } from './store'

/**
 * 폰 화면 (10/30 사용자 결정 "Tailscale, 읽기와 답·메모"): 폭 600px 아래에서는 레일이 아래 탭 바가 되고(styles/phone.css),
 * 사이드바와 오른쪽 사이드바는 본문을 덮는 한 장이 된다. 그래서 처음에는 닫아 두고, 다른 화면으로 가면 다시 닫는다.
 * 폰 폭의 열림은 기억하지 않는다 (useStoredFlag).
 */
export const PHONE_QUERY = '(max-width: 600px)'

/** 폰으로 처음 열면 내 차례부터 (10/31 "안 A · 내 차례 먼저"). 주소가 비었을 때만: 링크로 연 화면은 그대로. 앱이 주소를 읽기 전에 부른다 */
export function phoneStart(): void {
  if (matches() && (!location.hash || location.hash === '#' || location.hash === '#/')) history.replaceState(history.state, '', '#/turns')
}

/** 에이전트 화면의 오른쪽 칸을 숨기는 폭 (styles/agent-chats.css의 .ac-work와 같은 값) */
const NARROW_QUERY = '(max-width: 900px)'

const matches = (query = PHONE_QUERY) => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches

export const usePhone = (): boolean => useMedia(PHONE_QUERY)
/** 대화 옆에 세부 패널을 둘 자리가 없다: 작업 현황은 시트로 연다 (명세 133) */
export const useNarrow = (): boolean => useMedia(NARROW_QUERY)

function useMedia(query: string): boolean {
  const [phone, setPhone] = useState(() => matches(query))
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const q = window.matchMedia(query)
    const on = () => setPhone(q.matches)
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  }, [query])
  return phone
}

/** 폰이면 처음과 화면을 옮길 때마다 close를 부른다 (routeKey가 바뀔 때) */
export function usePhoneCloses(phone: boolean, routeKey: string, close: () => void): void {
  const latest = useRef(close)
  latest.current = close
  // 그린 뒤가 아니라 화면이 바뀌는 그 순간에 닫는다: 늦게 닫으면 새 화면에서 바로 누른 단추가 되돌려진다
  useLayoutEffect(() => { if (phone) latest.current() }, [phone, routeKey])
}

/**
 * 이 브라우저에 기억하는 열림 · 닫힘 (store.ts).
 * 폰 폭에서는 따로, 기억하지 않고 닫힌 채 시작한다: 맥의 창을 좁혔다 넓혀도 열어 둔 사이드바가 그대로 돌아온다.
 */
export function useStoredFlag(key: string, fallback: boolean): [boolean, Dispatch<SetStateAction<boolean>>] {
  const phone = usePhone()
  const [v, setV] = useState<boolean>(() => store.get(key, fallback))
  const [onPhone, setOnPhone] = useState(false)
  useEffect(() => store.set(key, v), [key, v])
  return phone ? [onPhone, setOnPhone] : [v, setV]
}

/**
 * 왼쪽 사이드바 켜짐. 에이전트 화면은 따로 기억한다: 노트를 넓게 보려고 닫아도 대화 목록은 열려 있게 (11/8 14:16 제안 안 B).
 * 셋째 값은 둘 다 닫기 (폰에서 다른 화면으로 갈 때)
 */
export function useLeftSide(agentPage: boolean): [boolean, Dispatch<SetStateAction<boolean>>, () => void] {
  const [all, setAll] = useStoredFlag('rw-side', true)
  const [agent, setAgent] = useStoredFlag('rw-side-agent', true)
  return agentPage ? [agent, setAgent, () => { setAll(false); setAgent(false) }] : [all, setAll, () => { setAll(false); setAgent(false) }]
}

/**
 * 프로젝트 밖 화면의 오른쪽 사이드바 켜짐 (globalPages.tsx의 right). 소개는 따로 기억하고 처음엔 닫혀 있다:
 * 소개의 이력 · 수정은 본문을 반으로 나눠 보는 확인 도구라, 지식 화면에서 정보를 열어 둔 것이 소개를 반으로 줄이지 않게 (11/24).
 * 셋째 값은 둘 다 닫기 (폰에서 다른 화면으로 갈 때)
 */
export function useGlobalRight(aboutPage: boolean): [boolean, Dispatch<SetStateAction<boolean>>, () => void] {
  const [all, setAll] = useStoredFlag('rw-global-right', true)
  const [about, setAbout] = useStoredFlag('rw-about-right', false)
  const closeBoth = () => { setAll(false); setAbout(false) }
  return aboutPage ? [about, setAbout, closeBoth] : [all, setAll, closeBoth]
}
