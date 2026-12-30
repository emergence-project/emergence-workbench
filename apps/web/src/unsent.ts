import { useEffect } from 'react'
import { obj, store, type Parse } from './store'

/*
 * 보내지 않은 글 (11/26): 저절로 하는 새로 고침(AppUpdate.tsx)이 적던 글을 지우지 않게, 그런 글이 있는지 한곳에서 본다.
 * 편집기의 저장하지 않은 고침은 autosave.ts의 anyPending이 보고, 여기는 입력란의 초안을 본다.
 * 대화 · 답 · 메모 · 고치던 작업물의 글은 이 브라우저에도 남겨(keptDrafts) 새로 고치거나 앱이 꺼져도 다시 열 때 있다.
 *  - 화면의 입력란: 사용자가 적은 입력란을 기억해 두고, 아직 화면에 있고 비어 있지 않으면 보내지 않은 글로 본다.
 *  - 화면에서 내려간 초안: 대화 · 답 · 메모마다 글을 쥐는 곳은 keptDrafts · draftMap · draftSource로, 부품 안에만 있는 것은 useUnsent로 알린다.
 */
const typed = new Set<HTMLInputElement | HTMLTextAreaElement>()
const sources = new Set<() => boolean>()
/** 글을 적는 input (체크 · 파일 · 숫자 · 비밀번호는 아니다) */
const TEXT_INPUT = new Set(['text', 'search', 'url', 'email', 'tel'])

if (typeof window !== 'undefined') {
  // 사용자가 적을 때만 온다(앱이 값을 넣을 때는 오지 않는다): 받아 온 글을 보여 주기만 하는 입력란은 세지 않는다
  window.addEventListener('input', (e) => {
    const el = e.target
    if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TEXT_INPUT.has(el.type)))) return
    typed.add(el)
    // 화면에서 내려간 입력란을 쥐고 있지 않게 가끔 턴다 (anyUnsent는 새로 고침을 따질 때만 불린다)
    if (typed.size > 64) for (const old of typed) if (!old.isConnected) typed.delete(old)
  }, true)
}

/** 앱이 이어 받아 넣은 글(다른 화면에서 적어 온 찾기 글 등)도 사용자가 적은 것으로 센다 */
export function markTyped(el: HTMLInputElement | HTMLTextAreaElement): void { typed.add(el) }

/** 보내지 않은 글이 있는지 */
export function anyUnsent(): boolean {
  for (const el of typed) {
    if (!el.isConnected) typed.delete(el)
    else if (el.value.trim()) return true
  }
  for (const has of sources) if (has()) return true
  return false
}

/** 화면에서 내려간 입력란의 글을 쥐는 곳을 알린다 */
export function draftSource(has: () => boolean): void { sources.add(has) }

/** 키(대화 · 기록 · 프로젝트)마다 초안을 메모리에만 쥐는 Map. 브라우저에 남길 수 없는 것(그림 · 파일)에 쓴다. 글은 keptDrafts에 쥔다 */
export function draftMap<V>(): Map<string, V> {
  const map = new Map<string, V>()
  sources.add(() => map.size > 0)
  return map
}

const PREFIX = 'rw-unsent-'
/** 이만큼 지난 초안은 앱을 열 때 지운다 */
const KEEP_MS = 30 * 24 * 60 * 60_000
/** 적기를 멈춘 뒤 브라우저에 남기기까지 */
const WRITE_MS = 300
/** 이보다 긴 초안은 메모리에만 둔다: 브라우저의 자리(5MB쯤)를 다른 초안과 나눠 쓴다 */
const MAX_CHARS = 1_000_000

/**
 * 키마다 초안을 쥐고 이 브라우저에도 남기는 Map. 쓰는 법은 draftMap과 같다.
 * 이 창에서 고친 초안만 저절로 하는 새로 고침을 미룬다: 되살린 뒤 손대지 않은 것은 브라우저에 그대로 있어 새로 고쳐도 잃지 않는다.
 * 지울 때는 이 창이 남기거나 읽은 글일 때만 브라우저에서도 지운다 (다른 창이 그 뒤에 적은 글을 지우지 않게)
 */
export class KeptDrafts<V> extends Map<string, V> {
  /** 이 창에서 고친 키 */
  private touched = new Set<string>()
  /** 이 창이 브라우저에서 읽었거나 마지막으로 남긴 글 */
  private disk = new Map<string, string>()
  /** 되살리고 아직 알리지 않은 키 */
  private fresh = new Set<string>()
  private waiting = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly prefix: string

  /** onOther: 되살린 초안을 다른 창에서 고치거나 지웠을 때 */
  constructor(name: string, private readonly parse: Parse<V>, private readonly onOther?: (key: string) => void) {
    super()
    this.prefix = `${PREFIX}${name}:`
    for (const at of store.keys(this.prefix)) {
      const v = this.read(at)
      if (v === undefined) { store.remove(at); continue }
      const key = at.slice(this.prefix.length)
      super.set(key, v); this.disk.set(key, JSON.stringify(v)); this.fresh.add(key)
    }
    sources.add(() => this.changed)
    if (typeof window === 'undefined') return
    window.addEventListener('pagehide', () => this.flush())
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush() })
    window.addEventListener('storage', (e) => { if (e.key?.startsWith(this.prefix)) this.other(e.key.slice(this.prefix.length)) })
  }

  /** 이 창에서 고치고 아직 보내거나 저장하지 않은 것이 있는지 */
  get changed(): boolean { return this.touched.size > 0 }

  /** 앱을 다시 연 뒤 되살린 초안인지. 한 번만 참이다 (되살렸다고 한 번 알리는 데 쓴다) */
  takeRestored(key: string): boolean { return this.fresh.delete(key) }

  override set(key: string, value: V): this {
    super.set(key, value)
    // 되살린 글을 화면이 그대로 다시 넣은 것은 고친 것이 아니다. 이 비교는 처음 고칠 때까지만 한다
    if (!this.touched.has(key) && this.disk.get(key) === JSON.stringify(value)) return this
    this.touched.add(key); this.fresh.delete(key); this.waiting.add(key)
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), WRITE_MS)
    return this
  }

  override delete(key: string): boolean {
    this.touched.delete(key); this.fresh.delete(key); this.waiting.delete(key)
    const mine = this.disk.get(key)
    this.disk.delete(key)
    if (mine !== undefined && JSON.stringify(this.read(this.prefix + key)) === mine) store.remove(this.prefix + key)
    return super.delete(key)
  }

  override clear(): void { for (const key of [...this.keys()]) this.delete(key) }

  /** 기다리는 초안을 지금 남긴다. 자리가 없으면 메모리에 남아 새로 고침을 계속 미룬다 */
  flush(): void {
    clearTimeout(this.timer)
    for (const key of this.waiting) {
      const v = this.get(key), raw = JSON.stringify(v)
      if (raw.length <= MAX_CHARS && store.trySet(this.prefix + key, { v, at: Date.now() })) this.disk.set(key, raw)
    }
    this.waiting.clear()
  }

  private read(at: string): V | undefined {
    const kept = store.get(at, null, obj)
    return kept && typeof kept.at === 'number' && Date.now() - kept.at < KEEP_MS ? this.parse(kept.v) : undefined
  }

  private other(key: string): void {
    if (!this.has(key) || this.touched.has(key)) return
    const v = this.read(this.prefix + key)
    if (v === undefined) { super.delete(key); this.disk.delete(key); this.fresh.delete(key) } else { super.set(key, v); this.disk.set(key, JSON.stringify(v)) }
    this.onOther?.(key)
  }
}

/** 이 브라우저에도 남는 초안. name은 앱에서 하나뿐인 이름, parse는 남은 값의 꼴을 본다 (앱이 바뀌어 꼴이 다르면 버린다) */
export const keptDrafts = <V>(name: string, parse: Parse<V>, onOther?: (key: string) => void) => new KeptDrafts<V>(name, parse, onOther)

/** 부품 안에만 있는 보내지 않은 것 (담아 둔 코멘트, 다른 필터에 적어 둔 글): 있는 동안만 알린다 */
export function useUnsent(has: boolean): void {
  useEffect(() => {
    if (!has) return
    const yes = () => true
    sources.add(yes)
    return () => { sources.delete(yes) }
  }, [has])
}
