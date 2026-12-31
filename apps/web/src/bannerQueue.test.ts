import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Notice } from './NoticeBell'
import { appInView, BANNER_GAP, BANNER_LIFE, BANNER_WARMUP, delayBanners, dismissBanner, emptyBanners, expireBanners, KNOWN_MAX, nextBanners, readKnown, saveKnown, type BannerState } from './bannerQueue'

const need = (key: string, o: Partial<Notice> = {}): Notice => ({ key, kind: 'question', text: key, need: true, ...o })
const news = (key: string): Notice => ({ key, kind: 'update', text: key, need: false })
const T0 = 1_000_000
/** 첫 자료를 받고 데우는 시간이 지난 상태 */
function warmed(list: Notice[]): BannerState {
  return nextBanners(emptyBanners(), list, { ready: true, inView: true, now: T0 })
}
const after = T0 + BANNER_WARMUP + 1
const on = (s: BannerState, list: Notice[], now = after, inView = true) => nextBanners(s, list, { ready: true, inView, now })

describe('알림 배너 (11/30 화면 결정 3 D)', () => {
  it('앱을 열 때 있던 답할 것은 띄우지 않고, 그 뒤 새로 생긴 답할 것만 띄운다', () => {
    const s0 = warmed([need('a')])
    expect(s0.banners).toEqual([])
    const s1 = on(s0, [need('a'), need('b')])
    expect(s1.banners.map((b) => b.id)).toEqual(['b'])
  })
  it('자료를 다 받기 전(ready 거짓)에는 아무것도 적지 않는다: 늦게 온 자료가 새것으로 쏟아지지 않게', () => {
    const s = nextBanners(emptyBanners(), [need('a')], { ready: false, inView: true, now: T0 })
    expect(s.known).toBeNull()
    expect(warmed([need('a')]).known?.has('a')).toBe(true)
  })
  it('데우는 동안(첫 자료 뒤 몇 초) 늦게 온 수는 있던 것으로 본다', () => {
    const s1 = on(warmed([]), [need('count:check:lib:12', { n: 12 })], T0 + 1000)
    expect(s1.banners).toEqual([])
    expect(on(s1, [need('count:check:lib:12', { n: 12 })]).banners).toEqual([])
  })
  it('새 소식(파란 점)은 띄우지 않는다', () => {
    expect(on(warmed([]), [news('shipped:1')]).banners).toEqual([])
  })
  it('앱 창을 보고 있지 않으면(다른 앱 · 다른 탭) 띄우지 않고 본 것으로만 적는다: 맥 알림과 두 번 뜨지 않게', () => {
    const away = on(warmed([]), [need('a')], after, false)
    expect(away.banners).toEqual([])
    // 돌아와도 그 알림은 다시 띄우지 않는다 (종에 남아 있다)
    expect(on(away, [need('a')], after + 100, true).banners).toEqual([])
  })
  it('새것이 맨 위, 앞 것은 아래로 밀린다. 개수 제한이 없다', () => {
    let s = warmed([])
    const keys = Array.from({ length: 7 }, (_, i) => `r${i}`)
    keys.forEach((_, i) => { s = on(s, keys.slice(0, i + 1).map((k) => need(k)), after + i * 100) })
    expect(s.banners.map((b) => b.id)).toEqual([...keys].reverse())
  })
  it('한 장씩 차례로 사라진다: 함께 온 것도 사이를 두고, 오래된 것부터', () => {
    const s = on(warmed([]), [need('a', { at: '2026-11-30T10:00' }), need('b', { at: '2026-11-30T10:01' })])
    expect(s.banners.map((b) => b.id)).toEqual(['b', 'a'])
    expect(s.banners.map((x) => x.until)).toEqual([after + BANNER_LIFE + BANNER_GAP, after + BANNER_LIFE])
    expect(expireBanners(s.banners, after + BANNER_LIFE, 0).map((x) => x.id)).toEqual(['b'])
    expect(expireBanners(s.banners, after + BANNER_LIFE + BANNER_GAP, 0)).toEqual([])
  })
  it('사라지는 움직임이 있으면 잠깐 남았다가 빠진다', () => {
    const s = on(warmed([]), [need('a')])
    const going = expireBanners(s.banners, after + BANNER_LIFE, 180)
    expect(going[0]?.gone).toBe(after + BANNER_LIFE)
    expect(expireBanners(going, after + BANNER_LIFE + 180, 180)).toEqual([])
  })
  it('가리키는 동안 멈춘 시간만큼 늦춘다', () => {
    const s = on(warmed([]), [need('a')])
    expect(delayBanners(s.banners, 3000)[0]?.until).toBe(after + BANNER_LIFE + 3000)
  })
  it('같은 대화 · 같은 피드백 항목에서 잇달아 온 것은 한 장으로 겹쳐 「n개 더」, 다른 것이 사이에 오면 따로', () => {
    let s = on(warmed([]), [need('agent:c1:1', { group: 'agent:c1' })])
    s = on(s, [need('agent:c1:2', { group: 'agent:c1' })], after + 100)
    expect(s.banners).toHaveLength(1)
    expect(s.banners[0]?.more).toBe(1)
    expect(s.banners[0]?.notice.key).toBe('agent:c1:2')
    s = on(s, [need('agent:c1:2', { group: 'agent:c1' }), need('feedback:x:1', { group: 'feedback:x' })], after + 200)
    s = on(s, [need('agent:c1:2', { group: 'agent:c1' }), need('feedback:x:1', { group: 'feedback:x' }), need('agent:c1:3', { group: 'agent:c1' })], after + 300)
    expect(s.banners.map((b) => [b.notice.key, b.more])).toEqual([['agent:c1:3', 0], ['feedback:x:1', 0], ['agent:c1:2', 1]])
  })
  it('묶음 없는 알림(기록 질문)은 겹치지 않는다', () => {
    let s = on(warmed([]), [need('record:a')])
    s = on(s, [need('record:a'), need('record:b')], after + 100)
    expect(s.banners).toHaveLength(2)
  })
  it('수로 아는 알림은 수가 늘 때만 띄우고, 줄어들 때는 띄우지 않는다', () => {
    let s = warmed([need('task:p1', { n: 2 }), need('count:about:app:3', { n: 3 })])
    s = on(s, [need('task:p1', { n: 2 }), need('count:about:app:2', { n: 2 })])
    expect(s.banners).toEqual([])
    s = on(s, [need('task:p1', { n: 3 }), need('count:about:app:4', { n: 4 })], after + 100)
    expect(s.banners.map((b) => b.notice.key).sort()).toEqual(['count:about:app:4', 'task:p1'])
  })
  it('답했거나 사라진 알림의 배너는 거둔다', () => {
    const s = on(warmed([]), [need('a')])
    const answered = on(s, [], after + 100)
    expect(answered.banners[0]?.gone).toBe(after + 100)
  })
  it('× · 밀어 닫기 · 눌러서 간 배너는 빠지고, 종 목록의 알림(본 것 표)은 그대로', () => {
    const s = on(warmed([]), [need('a'), need('b')])
    expect(dismissBanner(s.banners, 'a', after, 0).map((b) => b.id)).toEqual(['b'])
    const swiped = dismissBanner(s.banners, 'a', after, 180, true).find((b) => b.id === 'a')
    expect(swiped).toMatchObject({ gone: after, swiped: true })
    expect(s.known?.has('a')).toBe(true)
  })
})

describe('다시 켜진 뒤 (12/31 피드백 「새로 켜질 때마다 모든 알람이 떠서」)', () => {
  const kept = new Map<string, string>()
  beforeEach(() => vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }))
  afterEach(() => { vi.unstubAllGlobals(); kept.clear() })
  /** 본 것을 남기고 화면을 새로 읽은 뒤, 첫 자료로 list만 받은 상태 */
  const restarted = (before: BannerState, list: Notice[]) => {
    saveKnown(before.known!)
    return nextBanners(emptyBanners(readKnown()), list, { ready: true, inView: true, now: T0 })
  }
  const docs = need('count:doc:app:a', { n: 1 }), tasks = need('task:p1', { n: 2 })

  it('이미 본 것은 데우는 시간보다 늦게 와도 띄우지 않고, 새로 생긴 것과 는 수는 띄운다', () => {
    const s = restarted(warmed([need('a'), docs, tasks]), [])
    const late = on(s, [need('a'), docs, tasks, need('b')])
    expect(late.banners.map((b) => b.id)).toEqual(['b'])
    expect(on(s, [need('task:p1', { n: 3 })]).banners.map((b) => b.id)).toEqual(['task:p1'])
  })
  it('다시 켠 화면이 한 번 받은 수는 사라졌다가 다시 생기면 띄운다', () => {
    const s = on(on(restarted(warmed([tasks]), []), [tasks]), [], after + 100)
    expect(on(s, [need('task:p1', { n: 1 })], after + 200).banners.map((b) => b.id)).toEqual(['task:p1'])
  })
  it('넘치면 오래 보지 못한 것부터 버리고, 지금 있는 것은 남긴다', () => {
    const many = Array.from({ length: KNOWN_MAX }, (_, i) => need(`old${i}`))
    saveKnown(on(warmed([need('a'), ...many]), [need('a')]).known!)
    expect(readKnown().size).toBe(KNOWN_MAX)
    expect([readKnown().has('a'), readKnown().has('old0')]).toEqual([true, false])
  })
  it('남긴 값이 깨져 있으면 없는 것으로 본다', () => {
    kept.set('rw-notice-banner-known', '{"a":1}')
    expect(readKnown().size).toBe(0)
    kept.set('rw-notice-banner-known', '[["a",1],["b"],3]')
    expect([...readKnown()]).toEqual([['a', 1]])
  })
})

describe('앱 창을 보고 있는가 (배너와 맥 알림이 나누는 기준)', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  const doc = (visibilityState: string, focus: boolean) => vi.stubGlobal('document', { visibilityState, hasFocus: () => focus })
  it('보이고 초점이 있으면 화면 배너', () => { doc('visible', true); expect(appInView()).toBe(true) })
  it('다른 앱이 앞이면(초점 없음) 맥 알림', () => { doc('visible', false); expect(appInView()).toBe(false) })
  it('다른 탭 · 최소화면 맥 알림', () => { doc('hidden', true); expect(appInView()).toBe(false) })
})
