// 앱 안 새 알림 배너 (11/30 화면 결정 3 D 「애플이랑 방식 통일하자」): 알림 종 아래에 맥 알림처럼 쌓인다.
// 계산은 bannerQueue.ts. 누르면 종 목록에서 누른 것과 같은 곳으로 가고, × · 오른쪽으로 밀어 닫는다. 사라져도 종 목록에는 남는다(답할 것은 끝날 때까지 남는다)
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Notice } from './NoticeBell'
import { appInView, delayBanners, dismissBanner, emptyBanners, expireBanners, nextBanners, readKnown, saveKnown, type Banner } from './bannerQueue'
import { isOnScreen } from './agentSeen'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton } from './parts/Button'

/** 사라지는 움직임의 길이 (styles/parts/banner.css와 같게) */
const EXIT_MS = 180
/** 이만큼 오른쪽으로 밀면 닫는다 */
const SWIPE_PX = 80
export const exitMs = () => (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : EXIT_MS)

export function NoticeBanners({ notices, ready, hidden, line }: {
  notices: Notice[]
  /** 알림의 큰 자료를 다 받았는가 (받기 전에 보인 것은 있던 것으로 본다) */
  ready: boolean
  /** 알림 목록이 열려 있으면 띄우지 않는다 (목록에 다 있다) */
  hidden: boolean
  /** 한 줄의 곳 · 종류 · 시각 · 글 (종 목록의 줄과 같은 모양) */
  line(n: Notice): ReactNode
}) {
  const [state, setState] = useState(() => emptyBanners(readKnown()))
  const banners = state.banners
  // 본 것을 남긴다: 앱이 다시 켜져 화면을 새로 읽어도 이미 본 것을 다시 띄우지 않는다 (12/31)
  useEffect(() => { if (state.known) saveKnown(state.known) }, [state.known])
  // 알림이 바뀌면 새 답할 것을 배너로. 창을 보고 있지 않거나 목록이 열려 있으면 본 것으로만 적는다
  useEffect(() => { setState((s) => nextBanners(s, notices, { ready, inView: appInView() && !hidden, now: Date.now(), onScreen: (n) => !!n.chat && isOnScreen(n.chat) })) }, [notices, ready, hidden])
  // 목록을 열면 떠 있던 배너를 거둔다
  useEffect(() => { if (hidden) setState((s) => (s.banners.length ? { ...s, banners: [] } : s)) }, [hidden])
  // 가리키거나 초점이 안에 있는 동안 멈춘다: 멈춘 때
  const paused = useRef<number | null>(null)
  useEffect(() => {
    // 가리키던 배너를 닫아 다 사라지면 떠나는 알림이 오지 않을 수 있다: 다음 배너는 멈추지 않은 채 시작한다
    if (!banners.length) { paused.current = null; return }
    const id = window.setInterval(() => {
      if (paused.current !== null) return
      setState((s) => { const b = expireBanners(s.banners, Date.now(), exitMs()); return b === s.banners ? s : { ...s, banners: b } })
    }, 200)
    return () => window.clearInterval(id)
  }, [banners.length])
  const pause = () => { if (paused.current === null) paused.current = Date.now() }
  const resume = () => {
    if (paused.current === null) return
    const ms = Date.now() - paused.current
    paused.current = null
    setState((s) => ({ ...s, banners: delayBanners(s.banners, ms) }))
  }
  const close = (b: Banner, swiped = false) => setState((s) => ({ ...s, banners: dismissBanner(s.banners, b.id, Date.now(), exitMs(), swiped) }))
  if (hidden) return null
  return (
    <div className="notice-banners" role="log" aria-label={t('새 알림', 'New notifications')} aria-live="polite"
      onPointerEnter={pause} onPointerLeave={resume}
      onFocus={pause} onBlur={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) resume() }}>
      {banners.map((b) => <BannerCard key={b.id} b={b} line={line} onClose={(swiped) => close(b, swiped)} onOpen={() => { close(b); b.notice.open?.() }} />)}
    </div>
  )
}

function BannerCard({ b, line, onOpen, onClose }: { b: Banner; line(n: Notice): ReactNode; onOpen(): void; onClose(swiped: boolean): void }) {
  const [dx, setDx] = useState(0)
  const drag = useRef<{ x: number; id: number; moved: boolean } | null>(null)
  // 밀고 놓은 뒤 따라오는 누르기는 무시한다
  const dragged = useRef(false)
  const state = b.gone === undefined ? '' : b.swiped ? ' swiped' : ' gone'
  return (
    <div className={`notice-banner${b.more ? ' stacked' : ''}${state}`} data-ui="알림 배너"
      style={dx ? { transform: `translateX(${dx}px)` } : undefined}
      onPointerDown={(e) => { if (e.button === 0) drag.current = { x: e.clientX, id: e.pointerId, moved: false } }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        const m = e.clientX - d.x
        if (!d.moved && Math.abs(m) > 6) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId) }
        if (d.moved) setDx(Math.max(0, m))
      }}
      onPointerUp={() => {
        const d = drag.current
        drag.current = null
        if (!d?.moved) return
        dragged.current = true
        window.setTimeout(() => { dragged.current = false }, 0)
        if (dx > SWIPE_PX) onClose(true)
        else setDx(0)
      }}
      onPointerCancel={() => { drag.current = null; setDx(0) }}>
      <button className="notice-banner-open" onClick={() => { if (!dragged.current) onOpen() }}>
        <span className="turn-dot" role="img" aria-label={t('답할 것', 'To answer')} />
        {line(b.notice)}
        {b.more > 0 && <span className="notice-banner-more">{t(`${b.more}개 더`, `${b.more} more`)}</span>}
      </button>
      <IconButton sm className="notice-banner-x" data-tip={t('닫기', 'Close')} aria-label={t('알림 닫기', 'Close notification')} onClick={() => onClose(false)}>{Icon.x}</IconButton>
    </div>
  )
}
