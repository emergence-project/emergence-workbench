import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { like, str } from './store'
import { anyUnsent, keptDrafts } from './unsent'

const AT = 'rw-unsent-t:'
const saved = new Map<string, string>()
let full = false
const localStorage = {
  get length() { return saved.size }, key: (i: number) => [...saved.keys()][i] ?? null,
  getItem: (k: string) => saved.get(k) ?? null, removeItem: (k: string) => void saved.delete(k),
  setItem: (k: string, v: string) => { if (full) throw new Error('quota'); saved.set(k, v) },
}
const onDisk = (key: string) => { const raw = localStorage.getItem(AT + key); return raw === null ? undefined : JSON.parse(raw).v }
const put = (key: string, v: unknown, at = Date.now()) => localStorage.setItem(AT + key, JSON.stringify({ v, at }))
const elsewhere = (key: string) => window.dispatchEvent(Object.assign(new Event('storage'), { key: AT + key }))
/** 앱을 다시 연 창 */
const open = (onOther?: (key: string) => void) => keptDrafts('t', str, onOther)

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

  it('다른 창이 그 뒤에 적은 글은 지우지 않는다', () => {
    const d = win()
    d.set('c1', '이 창'); vi.advanceTimersByTime(300)
    put('c1', '다른 창')
    d.delete('c1')
    expect(onDisk('c1')).toBe('다른 창')
  })

  it('되살린 글을 다른 창에서 보내면 여기서도 없앤다. 이 창에서 고친 글은 둔다', () => {
    put('c1', '가'); put('c2', '나')
    const told: string[] = [], d = win((k) => told.push(k))
    d.set('c2', '나를 고침')
    for (const k of ['c1', 'c2']) { localStorage.removeItem(AT + k); elsewhere(k) }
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
