import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { like, str } from './store'
import { FLASH_EVENT, type FlashMessage } from './flash'
import { anyUnsent, keptDrafts } from './unsent'

const AT = 'rw-unsent-t:'
const saved = new Map<string, string>()
let full = false
const localStorage = {
  get length() { return saved.size }, key: (i: number) => [...saved.keys()][i] ?? null,
  getItem: (k: string) => saved.get(k) ?? null, removeItem: (k: string) => void saved.delete(k),
  setItem: (k: string, v: string) => { if (full) throw new Error('quota'); saved.set(k, v) },
}
/** 이 키에 남은 글, 늦게 적은 것부터 (자리 = 접두 + 창 + 키) */
const allOnDisk = (key: string): unknown[] => [...saved].filter(([k]) => k.startsWith(AT) && k.endsWith(`:${key}`)).map(([, raw]) => JSON.parse(raw)).sort((a, b) => b.at - a.at).map((x) => x.v)
const onDisk = (key: string) => allOnDisk(key)[0]
/** 앱을 끄기 전에 남긴 글 */
const put = (key: string, v: unknown, at = Date.now(), win = 'before') => localStorage.setItem(`${AT}${win}:${key}`, JSON.stringify({ v, at }))
const elsewhere = (key: string, win = 'before') => window.dispatchEvent(Object.assign(new Event('storage'), { key: `${AT}${win}:${key}` }))
/** 앱을 다시 연 창 */
const open = (onOther?: (key: string) => void) => keptDrafts('t', str, { onOther })

describe('브라우저에도 남는 초안', () => {
  const made: { clear(): void }[] = []
  const win = (onOther?: (key: string) => void) => { const d = open(onOther); made.push(d); return d }
  beforeEach(() => {
    saved.clear(); full = false; vi.useFakeTimers()
    for (const [k, v] of Object.entries({ localStorage, window: new EventTarget(), document: new EventTarget() })) vi.stubGlobal(k, v)
  })
  afterEach(() => { for (const d of made.splice(0)) d.clear(); vi.useRealTimers(); vi.unstubAllGlobals() })

  it('적기를 멈추면 남고, 다시 연 창에서 되살아난다', () => {
    const a = win()
    a.set('c1', '적던'); a.set('c1', '적던 글')
    expect(onDisk('c1')).toBeUndefined()
    vi.advanceTimersByTime(300)
    expect(onDisk('c1')).toBe('적던 글')
    expect(win().get('c1')).toBe('적던 글')
  })

  it('적기 시작한 때와 마지막으로 적은 때를 안다. 같은 글을 다시 넣거나 앱을 다시 열어도 그대로다', () => {
    const a = win(), t0 = Date.now()
    a.set('c1', '적던'); vi.advanceTimersByTime(5000)
    a.set('c1', '적던 글'); vi.advanceTimersByTime(5000)
    a.set('c1', '적던 글'); vi.advanceTimersByTime(5000)
    expect(a.timesOf('c1')).toEqual({ at: t0 + 5000, since: t0 })
    expect(win().timesOf('c1')).toEqual({ at: t0 + 5000, since: t0 })
    a.delete('c1')
    expect(a.timesOf('c1')).toBeUndefined()
  })

  it('시각을 적기 전에 남긴 초안은 적기 시작한 때를 모른다', () => {
    put('c1', '옛 글', Date.now() - 60_000)
    const d = win()
    d.set('c1', '옛 글을 고침')
    expect(d.timesOf('c1')).toEqual({ at: Date.now() })
  })

  it('창을 떠날 때는 기다리지 않고 남긴다', () => {
    win().set('c1', '바로 새로 고침')
    window.dispatchEvent(new Event('pagehide'))
    expect(onDisk('c1')).toBe('바로 새로 고침')
  })

  it('이 창에서 고친 것만 저절로 하는 새로 고침을 미룬다', () => {
    put('c1', '되살린 글')
    const d = win()
    d.set('c1', '되살린 글') // 화면이 그대로 다시 넣는다
    expect(d.changed).toBe(false)
    expect(anyUnsent()).toBe(false)
    d.set('c1', '되살린 글을 고침')
    expect(anyUnsent()).toBe(true)
    d.set('c1', '되살린 글') // 도로 돌려도 남길 때까지는 고친 것이다
    vi.advanceTimersByTime(300)
    expect(onDisk('c1')).toBe('되살린 글')
    d.delete('c1')
    expect(anyUnsent()).toBe(false)
  })

  it('보내면 곧바로 지우고, 기다리던 쓰기가 되살리지 않는다', () => {
    const d = win()
    d.set('c1', '보낼 글'); vi.advanceTimersByTime(300)
    d.set('c1', '보낼 글!'); d.delete('c1')
    vi.advanceTimersByTime(1000)
    expect(onDisk('c1')).toBeUndefined()
  })

  it('쉬지 않고 적어도 2초마다 남긴다', () => {
    const d = win()
    let text = ''
    // 0.2초마다 한 자씩 1분: 멈춘 적이 없다
    for (let i = 0; i < 300; i++) {
      text += '가'; d.set('c1', text); vi.advanceTimersByTime(200)
      if (i >= 10) expect(text.length - String(onDisk('c1') ?? '').length).toBeLessThanOrEqual(11)
    }
    expect(String(onDisk('c1')).length).toBeGreaterThanOrEqual(289)
  })

  describe('두 창', () => {
    const later = () => vi.advanceTimersByTime(1000)
    /** 화면 아래 알림들 */
    const flashes = () => { const got: FlashMessage[] = []; window.addEventListener(FLASH_EVENT, (e) => { if (e instanceof CustomEvent) got.push(e.detail) }); return got }

    it('같은 초안을 두 창에서 적으면 두 글이 모두 남고, 다시 열 때 늦은 글을 되살리고 다른 글을 알린다', async () => {
      const copied: string[] = []
      vi.stubGlobal('navigator', { clipboard: { writeText: (s: string) => { copied.push(s); return Promise.resolve() } } })
      const a = win(), b = win(), got = flashes()
      a.set('c1', 'A 창의 글'); later(); b.set('c1', 'B 창의 글'); later()
      a.set('c1', 'A 창의 글을 더'); later(); b.set('c1', 'B 창의 글을 더'); later()
      expect(allOnDisk('c1')).toEqual(['B 창의 글을 더', 'A 창의 글을 더'])
      const c = win()
      expect([c.get('c1'), c.get('c1')]).toEqual(['B 창의 글을 더', 'B 창의 글을 더'])
      later()
      expect(got.map((x) => x.message)).toEqual(['다른 창에서 쓴 글도 남아 있습니다'])
      got[0]?.action?.run(); await vi.advanceTimersByTimeAsync(0)
      expect(copied).toEqual(['A 창의 글을 더'])
      // 붙여 보내면 둘 다 끝난다
      c.set('c1', 'B 창의 글을 더\nA 창의 글을 더'); later(); c.delete('c1')
      expect(allOnDisk('c1')).toEqual([])
    })

    it('한 창에서 보내도 다른 창의 글은 남는다', () => {
      const a = win(), b = win()
      a.set('c1', '이 창'); later(); b.set('c1', '다른 창'); later()
      a.delete('c1')
      expect(allOnDisk('c1')).toEqual(['다른 창'])
    })

    it('복사하지 않은 글은 보낸 글에 들어 있어도 지우지 않는다', () => {
      const a = win(), b = win()
      a.set('c1', '앞줄\n뒷줄'); later(); b.set('c1', '앞줄'); later()
      a.delete('c1')
      expect(allOnDisk('c1')).toEqual(['앞줄'])
    })

    it('되살린 글을 이어 쓰면 앞 글을 대신하고, 따로 알리지 않는다', () => {
      put('c1', '적던'); later()
      const got = flashes(), a = win()
      a.set('c1', '적던 글'); later()
      expect(win().get('c1')).toBe('적던 글'); later()
      expect([allOnDisk('c1'), got]).toEqual([['적던 글'], []])
      a.delete('c1')
      expect(allOnDisk('c1')).toEqual([])
    })

    it('되살린 글을 여기서 이어 쓰는 사이 그 창이 더 적었으면 둘 다 남긴다', () => {
      const a = win(); a.set('c1', '처음'); later()
      const b = win(); b.set('c1', '처음 B'); later()
      a.set('c1', '처음 A'); later()
      win()
      expect(allOnDisk('c1')).toEqual(['처음 A', '처음 B'])
      b.delete('c1')
      expect(allOnDisk('c1')).toEqual(['처음 A'])
    })
  })

  it('되살린 글을 다른 창에서 보내면 여기서도 없앤다. 이 창에서 고친 글은 둔다', () => {
    put('c1', '가'); put('c2', '나')
    const told: string[] = [], d = win((k) => told.push(k))
    d.set('c2', '나를 고침')
    for (const k of ['c1', 'c2']) { localStorage.removeItem(`${AT}before:${k}`); elsewhere(k) }
    expect([...d]).toEqual([['c2', '나를 고침']])
    expect(told).toEqual(['c1'])
  })

  it('되살렸다는 것은 한 번만 알린다', () => {
    put('c1', '가'); put('c2', '나')
    const d = win()
    expect([d.takeRestored('c1'), d.takeRestored('c1')]).toEqual([true, false])
    d.set('c2', '고침')
    expect(d.takeRestored('c2')).toBe(false)
  })

  it('꼴이 다른 것과 30일이 지난 것은 열 때 지운다', () => {
    put('old', '오래된 글', Date.now() - 31 * 24 * 60 * 60_000); put('bad', { text: 1 }); put('ok', '글')
    expect([...win().keys()]).toEqual(['ok'])
    expect(localStorage.length).toBe(1)
  })

  it('자리가 없으면 메모리에 두고 새로 고침을 계속 미룬다', () => {
    full = true
    const d = win()
    d.set('c1', '글'); vi.advanceTimersByTime(300)
    expect([d.get('c1'), anyUnsent()]).toEqual(['글', true])
  })
})

describe('like: 본보기와 꼴이 같은 것만', () => {
  const parse = like({ text: '', refs: { list: [''], typed: '' } })
  it('안쪽 칸과 문자열 배열까지 본다', () => {
    const good = { text: 'a', refs: { list: ['x'], typed: '' }, more: 1 }
    expect(parse(good)).toBe(good)
    for (const bad of [null, [], 'a', { text: 'a' }, { text: 1, refs: good.refs }, { text: 'a', refs: { list: [1], typed: '' } }]) expect(parse(bad)).toBeUndefined()
  })
})
