import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { obj, oneOf, store } from './store'

const saved = new Map<string, string>()
const memory = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) }
const blocked = { getItem: () => { throw new Error('막힘') }, setItem: () => { throw new Error('막힘') }, removeItem: () => { throw new Error('막힘') } }
const useStorage = (value: unknown) => Object.defineProperty(globalThis, 'localStorage', { configurable: true, value })
beforeEach(() => useStorage(memory))
afterEach(() => saved.clear())

describe('store (명세 52)', () => {
  it('쓴 값을 JSON으로 두고 그대로 읽는다', () => {
    store.set('rw-a', { x: 1 })
    expect(saved.get('rw-a')).toBe('{"x":1}')
    expect(store.get('rw-a', null, obj)).toEqual({ x: 1 })
  })
  it('없으면 fallback', () => {
    expect(store.get('rw-none', 'cards')).toBe('cards')
  })
  it('옛 맨 문자열은 문자열로 읽는다', () => {
    saved.set('rw-view', 'list')
    expect(store.get('rw-view', 'cards')).toBe('list')
    expect(store.get('rw-view', 'chart', oneOf(['chart', 'list']))).toBe('list')
  })
  it("옛 '1'/'0'은 parse가 참거짓으로 바꾼다", () => {
    const folded = (v: unknown) => v === true || v === 1
    saved.set('rw-fold', '1')
    expect(store.get('rw-fold', false, folded)).toBe(true)
    saved.set('rw-fold', '0')
    expect(store.get('rw-fold', true, folded)).toBe(false)
    store.set('rw-fold', true)
    expect(store.get('rw-fold', false, folded)).toBe(true)
  })
  it('숫자 문자열은 숫자로 읽는다', () => {
    saved.set('rw-height', '240')
    expect(store.get('rw-height', 120)).toBe(240)
  })
  it('깨진 JSON은 맨 문자열이라 꼴이 다르면 fallback', () => {
    saved.set('rw-list', '["a",')
    expect(store.get<string[]>('rw-list', [], (v) => (Array.isArray(v) ? v : undefined))).toEqual([])
    saved.set('rw-on', '{oops')
    expect(store.get('rw-on', false)).toBe(false)
  })
  it('꼴이 틀린 값은 fallback', () => {
    store.set('rw-depth', 'deep')
    expect(store.get('rw-depth', 2)).toBe(2)
    store.set('rw-sort', 'nope')
    expect(store.get('rw-sort', 'recent', oneOf(['recent', 'name']))).toBe('recent')
  })
  it('저장소를 쓸 수 없으면 fallback이고 쓰기 · 지우기는 조용히 넘어간다', () => {
    useStorage(blocked)
    expect(store.get('rw-a', 'x')).toBe('x')
    expect(() => { store.set('rw-a', 1); store.remove('rw-a') }).not.toThrow()
  })
  it('remove는 값을 지운다', () => {
    store.set('rw-a', 1)
    store.remove('rw-a')
    expect(store.get('rw-a', 0)).toBe(0)
  })
})
