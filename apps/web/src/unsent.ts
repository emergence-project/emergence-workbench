import { useEffect } from 'react'
import { copyText } from './clipboard'
import { flash } from './flash'
import { t } from './i18n'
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
/** 쉬지 않고 적어도 이만큼마다 남긴다: 앱이 갑자기 꺼져도 마지막 2초쯤만 잃는다 */
const WRITE_MAX_MS = 2000
/** 이보다 긴 초안은 메모리에만 둔다: 브라우저의 자리(5MB쯤)를 다른 초안과 나눠 쓴다 */
const MAX_CHARS = 1_000_000

/** 브라우저에 남은 초안 하나. from = 이 글이 이어 쓴 다른 창의 초안 (그 창이 뒤에 더 적지 않았으면 이 글이 대신한다) */
interface Slot<V> { win: string; at: number; /** 적기 시작한 때 (2027-01-01부터 적는다) */ since?: number; v: V; raw: string; from?: { win: string; at: number } }

/** 초안을 마지막으로 적은 때(at)와 적기 시작한 때(since), ms */
export interface DraftTimes { at: number; since?: number }

interface KeptOptions<V> {
  /** 되살린 초안을 다른 창에서 고치거나 지웠을 때 */
  onOther?(key: string): void
  /** 초안에서 사용자가 적은 글 (다른 창의 글을 복사할 때). 빼면 문자열 그대로나 text 칸 */
  words?(v: V): string
}
const plainWords = (v: unknown): string => { const text = typeof v === 'string' ? v : obj(v)?.text; return typeof text === 'string' ? text : '' }

/**
 * 키마다 초안을 쥐고 이 브라우저에도 남기는 Map. 쓰는 법은 draftMap과 같다.
 * 이 창에서 고친 초안만 저절로 하는 새로 고침을 미룬다: 되살린 뒤 손대지 않은 것은 브라우저에 그대로 있어 새로 고쳐도 잃지 않는다.
 * 창마다 제 자리(접두 + 창 + 키)에만 적는다: 두 창이 같은 대화에 다른 글을 적어도 서로 덮지 않는다. 다시 열면 가장 늦게 적은 글을 되살리고,
 * 나머지는 그 입력란을 열 때 알려 복사하게 한다. 지울 때는 이 창이 남겼거나 되살린 글만 지운다.
 */
export class KeptDrafts<V> extends Map<string, V> {
  /** 이 창에서 고친 키 */
  private touched = new Set<string>()
  /** 되살린 자리 */
  private adopted = new Map<string, Slot<V>>()
  /** 되살리고 아직 알리지 않은 키 */
  private fresh = new Set<string>()
  /** 다른 창의 글도 남아 있고 아직 알리지 않은 키 */
  private split = new Set<string>()
  /** 사용자가 복사해 간 다른 창의 자리 */
  private copied = new Set<string>()
  private times = new Map<string, DraftTimes>()
  private waiting = new Set<string>()
  private waitingSince = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly prefix: string
  private readonly win = Math.random().toString(36).slice(2, 12)

  constructor(name: string, private readonly parse: Parse<V>, private readonly opts: KeptOptions<V> = {}) {
    super()
    this.prefix = `${PREFIX}${name}:`
    for (const key of new Set(store.keys(this.prefix).map((at) => this.keyOf(at)))) {
      const [latest, ...others] = this.slots(key)
      if (!latest) continue
      super.set(key, latest.v); this.adopt(key, latest); this.fresh.add(key)
      if (others.length) this.split.add(key)
    }
    sources.add(() => this.changed)
    if (typeof window === 'undefined') return
    window.addEventListener('pagehide', () => this.flush())
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush() })
    window.addEventListener('storage', (e) => { if (e.key?.startsWith(this.prefix)) this.other(this.keyOf(e.key)) })
  }

  /** 이 창에서 고치고 아직 보내거나 저장하지 않은 것이 있는지 */
  get changed(): boolean { return this.touched.size > 0 }

  /** 앱을 다시 연 뒤 되살린 초안인지. 한 번만 참이다 (되살렸다고 한 번 알리는 데 쓴다) */
  takeRestored(key: string): boolean { return this.fresh.delete(key) }

  /** 이 초안을 적은 때. 앱이 시각을 적기 전에 남긴 초안이면 since가 없다 */
  timesOf(key: string): DraftTimes | undefined { return this.times.get(key) }

  /** 화면이 이 초안을 열 때 읽는다. 다른 창의 글도 남아 있으면 한 번 알린다 (그리는 중일 수 있어 그 뒤에) */
  override get(key: string): V | undefined {
    if (this.split.delete(key)) setTimeout(() => this.offer(key))
    return super.get(key)
  }

  override set(key: string, value: V): this {
    // 창을 다시 열며 같은 글을 넣는 것은 적은 것이 아니다
    const before = super.get(key), now = Date.now()
    if (before === undefined) this.times.set(key, { at: now, since: now })
    else if (JSON.stringify(before) !== JSON.stringify(value)) this.times.set(key, { ...this.times.get(key), at: now })
    super.set(key, value)
    // 되살린 글을 화면이 그대로 다시 넣은 것은 고친 것이 아니다. 이 비교는 처음 고칠 때까지만 한다
    if (!this.touched.has(key) && this.adopted.get(key)?.raw === JSON.stringify(value)) return this
    this.touched.add(key); this.fresh.delete(key)
    if (!this.waiting.size) this.waitingSince = Date.now()
    this.waiting.add(key)
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), Math.max(0, Math.min(WRITE_MS, this.waitingSince + WRITE_MAX_MS - Date.now())))
    return this
  }

  override delete(key: string): boolean {
    const mine = super.get(key), from = this.adopted.get(key)
    this.touched.delete(key); this.fresh.delete(key); this.split.delete(key); this.waiting.delete(key); this.adopted.delete(key); this.times.delete(key)
    if (mine !== undefined) {
      store.remove(this.at(this.win, key))
      const said = this.words(mine)
      // 되살린 자리는 그 창이 뒤에 더 적지 않았을 때만. 복사해 이 글에 붙인 다른 창의 글도 함께 끝난 것이다
      for (const x of this.slots(key)) if ((x.win === from?.win && x.at === from.at) || (this.copied.has(this.at(x.win, key)) && said.includes(this.words(x.v)))) store.remove(this.at(x.win, key))
    }
    return super.delete(key)
  }

  override clear(): void { for (const key of [...this.keys()]) this.delete(key) }

  /** 기다리는 초안을 지금 남긴다. 자리가 없으면 메모리에 남아 새로 고침을 계속 미룬다 */
  flush(): void {
    clearTimeout(this.timer)
    for (const key of this.waiting) {
      const v = super.get(key), from = this.adopted.get(key)
      if (JSON.stringify(v).length <= MAX_CHARS) store.trySet(this.at(this.win, key), { v, at: this.times.get(key)?.at ?? Date.now(), ...(this.times.get(key)?.since !== undefined && { since: this.times.get(key)?.since }), ...(from && { from: { win: from.win, at: from.at } }) })
    }
    this.waiting.clear()
  }

  private adopt(key: string, slot: Slot<V>): void {
    this.adopted.set(key, slot)
    this.times.set(key, { at: slot.at, ...(slot.since !== undefined && { since: slot.since }) })
  }
  private at(win: string, key: string): string { return `${this.prefix}${win}:${key}` }
  private keyOf(at: string): string { return at.slice(at.indexOf(':', this.prefix.length) + 1) }
  private words(v: V): string { return (this.opts.words ?? plainWords)(v).trim() }

  /** 이 키에 남은 창마다의 초안, 늦게 적은 것부터. 읽을 수 없거나 오래됐거나 다른 자리가 대신하는 것은 지운다 */
  private slots(key: string): Slot<V>[] {
    const found: Slot<V>[] = []
    for (const at of store.keys(this.prefix)) {
      if (this.keyOf(at) !== key) continue
      const kept = store.get(at, null, obj), v = kept && typeof kept.at === 'number' && Date.now() - kept.at < KEEP_MS ? this.parse(kept.v) : undefined
      if (!kept || typeof kept.at !== 'number' || v === undefined) { store.remove(at); continue }
      const from = obj(kept.from)
      found.push({ win: at.slice(this.prefix.length, at.length - key.length - 1), at: kept.at, ...(typeof kept.since === 'number' && { since: kept.since }), v, raw: JSON.stringify(v), ...(typeof from?.win === 'string' && typeof from.at === 'number' && { from: { win: from.win, at: from.at } }) })
    }
    found.sort((a, b) => b.at - a.at)
    return found.filter((x, i) => {
      const done = found.some((y, j) => (y.from?.win === x.win && x.at <= y.from.at) || (j < i && y.raw === x.raw))
      if (done) store.remove(this.at(x.win, key))
      return !done
    })
  }

  private offer(key: string): void {
    const now = super.get(key), mine = now === undefined ? '' : this.words(now)
    const others = this.slots(key).filter((x) => x.win !== this.win && this.words(x.v) && this.words(x.v) !== mine)
    if (!others.length) return
    const copy = async () => {
      if (!await copyText(others.map((x) => this.words(x.v)).join('\n\n'))) { flash(t('복사하지 못했습니다', 'Could not copy'), undefined, { error: true }); return }
      for (const x of others) this.copied.add(this.at(x.win, key))
      flash(t('복사했습니다', 'Copied'))
    }
    flash(t('다른 창에서 쓴 글도 남아 있습니다', 'Text written in another window is also kept'), { label: t('그 글 복사', 'Copy that text'), run: () => void copy() })
  }

  private other(key: string): void {
    if (!this.has(key) || this.touched.has(key)) return
    const [latest] = this.slots(key)
    if (latest?.raw === this.adopted.get(key)?.raw && latest) { this.adopt(key, latest); return }
    this.fresh.delete(key)
    if (latest) { super.set(key, latest.v); this.adopt(key, latest) } else { super.delete(key); this.adopted.delete(key); this.times.delete(key) }
    this.opts.onOther?.(key)
  }
}

/** 이 브라우저에도 남는 초안. name은 앱에서 하나뿐인 이름, parse는 남은 값의 꼴을 본다 (앱이 바뀌어 꼴이 다르면 버린다) */
export const keptDrafts = <V>(name: string, parse: Parse<V>, opts?: KeptOptions<V>) => new KeptDrafts<V>(name, parse, opts)

/** 부품 안에만 있는 보내지 않은 것 (담아 둔 코멘트, 다른 필터에 적어 둔 글): 있는 동안만 알린다 */
export function useUnsent(has: boolean): void {
  useEffect(() => {
    if (!has) return
    const yes = () => true
    sources.add(yes)
    return () => { sources.delete(yes) }
  }, [has])
}
