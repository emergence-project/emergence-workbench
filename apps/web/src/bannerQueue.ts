// 앱 안 새 알림 배너 (11/30 화면 결정 3 D 「애플이랑 방식 통일하자」): 맥 알림처럼 상단바 알림 종 아래에 쌓인다.
// - 알림 종의 「답할 것」(사용자 차례)이 새로 생기면 한 장. 새 소식은 띄우지 않는다.
// - 새것이 맨 위, 앞 것은 아래로 밀린다. 한 장씩 약 5초 뒤 저절로 사라진다(가리키면 멈춤). 개수 제한은 없다.
// - 같은 대화 · 같은 피드백 항목에서 잇달아 온 것만 한 장으로 겹쳐 「n개 더」.
// - 앱 창을 보고 있을 때만 화면 배너. 아니면 지금처럼 맥 알림(feedbackNotify.ts · AgentChatParts.tsx)이라 같은 소식이 두 번 뜨지 않는다.
// 이 파일은 순수 계산 · 창 판정 · 본 것의 기억만 둔다(테스트에서 부른다). 그리는 것은 NoticeBanners.tsx.
import type { Notice } from './NoticeBell'
import { store, type Parse } from './store'

/** 한 장이 떠 있는 시간 */
export const BANNER_LIFE = 5000
/** 함께 온 것도 한 장씩 사라지게 두는 사이 */
export const BANNER_GAP = 1000
/** 첫 자료가 모두 온 뒤 이만큼은 있던 것으로 본다: 늦게 오는 수(라이브러리 점검 등)가 앱을 열 때 배너로 쏟아지지 않게 */
export const BANNER_WARMUP = 10_000

export interface Banner {
  /** 처음 띄운 알림의 열쇠 (겹쳐도 그대로) */
  id: string
  /** 마지막에 온 알림: 글 · 누르면 가는 곳 */
  notice: Notice
  /** 같은 대화 · 항목에서 더 온 수 (「n개 더」) */
  more: number
  /** 저절로 사라질 때 (ms) */
  until: number
  /** 사라지는 중이면 그 때 (움직임이 끝나면 뺀다) */
  gone?: number
  /** 옆으로 밀어 닫았는가 (오른쪽으로 사라진다) */
  swiped?: boolean
}

export interface BannerState {
  /** 본 답할 것: 열쇠 → 수 (수가 없는 것은 1). null이면 아직 첫 자료를 받지 않았다 */
  known: Map<string, number> | null
  /** 지난번 화면이 남긴 본 것 가운데 이 화면에서 아직 받지 못한 것. 없어진 것인지 늦는 것인지 모르므로 수를 0으로 되돌리지 않는다 */
  saved: ReadonlyMap<string, number>
  /** 이때까지는 새로 보여도 있던 것으로 본다 */
  warmUntil: number
  /** 새것이 앞 */
  banners: Banner[]
}

export const emptyBanners = (saved: ReadonlyMap<string, number> = new Map()): BannerState => ({ known: null, saved, warmUntil: 0, banners: [] })

/**
 * 본 답할 것을 이 브라우저에 남긴다 (12/31 피드백 「새로 켜질 때마다 모든 알람이 떠서」).
 * 앱이 새 버전으로 다시 켜지면 화면을 새로 읽는데, 메모리에만 두면 데우는 시간보다 늦게 온 자료가 모두 새것이 된다.
 */
const KNOWN_KEY = 'rw-notice-banner-known'
/** 남기는 수: 오래 보지 못한 것부터 버린다 */
export const KNOWN_MAX = 2000
const entries: Parse<[string, number][]> = (v) => (Array.isArray(v) ? v.filter((x): x is [string, number] => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'number') : undefined)
export const readKnown = (): Map<string, number> => new Map(store.get<[string, number][]>(KNOWN_KEY, [], entries))
export const saveKnown = (known: ReadonlyMap<string, number>) => store.set(KNOWN_KEY, [...known].filter(([, n]) => n > 0).slice(-KNOWN_MAX))

/** 앱 창을 보고 있는가: 보이고(다른 탭 · 최소화가 아님) 초점이 있음(다른 앱이 앞이 아님). 맥 알림은 이것이 거짓일 때만 띄운다 */
export const appInView = (): boolean => typeof document !== 'undefined' && document.visibilityState === 'visible' && document.hasFocus()

/**
 * 본 것 표의 열쇠. 수로 아는 알림(「검토할 노트 수정 3개」)은 수가 바뀌어도 같은 자리라, 열쇠 끝의 수를 떼고 '#'을 붙인다
 * (열쇠로 아는 알림과 섞이지 않게)
 */
const slot = (n: Notice) => (n.n === undefined ? n.key : `#${n.key.endsWith(`:${n.n}`) ? n.key.slice(0, -(String(n.n).length + 1)) : n.key}`)

/** 새로 생긴 답할 것인가: 처음 보는 열쇠, 수로 아는 것은 수가 늘었을 때만 (줄어들어 열쇠가 바뀐 것은 아니다) */
const isNew = (known: Map<string, number>, n: Notice) => (n.n === undefined ? !known.has(n.key) : n.n > (known.get(slot(n)) ?? 0))

/**
 * 알림 목록이 바뀌었을 때의 다음 상태. 순수 함수: 테스트에서 부른다.
 * ready: 알림의 큰 자료(대화 · 피드백 · 기록 · 프로젝트의 수)를 다 받았는가. 받기 전에는 아무것도 띄우지 않는다.
 * onScreen: 그 답할 것이 이미 화면에 떠 있는가(연 대화의 카드). 그러면 띄우지 않는다: 맥의 메시지처럼 보고 있는 대화는 배너가 가리기만 한다.
 * inView: 앱 창을 보고 있는가. 아니면 새것은 본 것으로만 적는다(맥 알림이 알린다).
 */
export function nextBanners(state: BannerState, notices: Notice[], { ready, inView, now, onScreen = () => false }: { ready: boolean; inView: boolean; now: number; onScreen?(n: Notice): boolean }): BannerState {
  if (!ready) return state
  const need = notices.filter((n) => n.need)
  const first = state.known === null
  const known = new Map(state.known ?? state.saved)
  const warmUntil = first ? now + BANNER_WARMUP : state.warmUntil
  const fresh = first || now < warmUntil || !inView ? [] : need.filter((n) => isNew(known, n) && !onScreen(n))
  // 본 것 적기: 수로 아는 것은 지금 수(사라졌으면 0, 다시 생기면 또 알린다). 열쇠로 아는 것은 지우지 않는다(잠깐 빠졌다 돌아와도 다시 띄우지 않게)
  // 지난번에 본 수는 이 화면이 한 번 받을 때까지 그대로 둔다 (서버가 막 켜져 늦게 오는 수)
  const here = new Set(need.map(slot))
  const saved = new Map([...state.saved].filter(([k]) => !here.has(k)))
  for (const [k] of known) if (k.startsWith('#') && !saved.has(k)) known.set(k, 0)
  // 지금 있는 것을 뒤로 옮겨 적는다: 넘치면 앞의 오래된 것부터 버린다 (saveKnown)
  for (const n of need) { known.delete(slot(n)); known.set(slot(n), n.n ?? 1) }
  let banners = state.banners
  // 오래된 것부터 넣어 새것이 맨 위에 온다
  const ordered = [...fresh].sort((a, b) => (Date.parse(a.at ?? '') || 0) - (Date.parse(b.at ?? '') || 0))
  for (const n of ordered) {
    const top = banners[0]
    const merge = !!top && top.gone === undefined && !!n.group && top.notice.group === n.group
    const rest = merge ? banners.slice(1) : banners
    // 앞 것보다 먼저 사라지지 않게: 한 장씩 차례로
    const until = Math.max(now + BANNER_LIFE, ...rest.filter((b) => b.gone === undefined).map((b) => b.until + BANNER_GAP))
    banners = [merge ? { ...top, notice: n, more: top.more + 1, until } : { id: n.key, notice: n, more: 0, until }, ...rest]
  }
  // 답했거나 사라진 알림의 배너는 거둔다 (가 봐야 할 것이 없다). 같은 대화의 다음 알림으로 겹친 것은 위에서 새 알림을 받았다
  const live = new Set(need.map((n) => n.key))
  banners = banners.map((b) => (b.gone === undefined && !live.has(b.notice.key) ? { ...b, gone: now } : b))
  return { known, saved, warmUntil, banners }
}

/** 때가 된 배너를 사라지게 하고, 움직임이 끝난 것을 뺀다. exit: 사라지는 움직임의 길이(움직임을 줄이면 0) */
export function expireBanners(banners: Banner[], now: number, exit: number): Banner[] {
  const next = banners.flatMap((b) => {
    if (b.gone !== undefined) return now - b.gone >= exit ? [] : [b]
    if (b.until > now) return [b]
    return exit > 0 ? [{ ...b, gone: now }] : []
  })
  return next.length === banners.length && next.every((b, i) => b === banners[i]) ? banners : next
}

/** 가리키는 동안 멈췄던 시간만큼 모두 늦춘다 */
export const delayBanners = (banners: Banner[], ms: number): Banner[] => (ms > 0 ? banners.map((b) => (b.gone === undefined ? { ...b, until: b.until + ms } : b)) : banners)

/** ×나 옆으로 밀어 닫기, 눌러서 그곳으로 간 배너 */
export function dismissBanner(banners: Banner[], id: string, now: number, exit: number, swiped = false): Banner[] {
  if (exit <= 0) return banners.filter((b) => b.id !== id)
  return banners.map((b) => (b.id === id && b.gone === undefined ? { ...b, gone: now, swiped } : b))
}
