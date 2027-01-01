// 저장하지 못한 글의 초안 (이 브라우저의 localStorage). 저장기(autosave.ts)가 저장을 시작할 때 적고, 저장이 끝나면 지운다.
// 저장하지 못한 채 화면을 떠나거나 앱이 꺼지면 남고, 그 문서를 다시 열 때 화면(DraftOffer.tsx)이 되살릴지 묻는다.
// 편집기마다 자리(id)가 따로다: 같은 문서를 연 다른 편집기나 다른 창이 저장해도 남의 초안을 지우지 않는다.
import { obj, store } from './store'

export interface Draft {
  id: string
  text: string
  /** 이 글이 바탕으로 한 파일의 hash */
  hash: string
  /** 그 파일의 글: 충돌을 병합할 때 무엇을 고쳤는지 안다. 옛 초안이나 자리가 모자란 초안에는 없다 */
  base?: string
  /** 적은 때 */
  at: number
}

const PREFIX = 'rw-draft-'
const keyOf = (id: string) => PREFIX + id
/** 브라우저에 자리가 없어 적지 못한 초안. 창을 닫으면 사라지므로 anyPending이 세어 닫기 전에 묻는다 */
const memory = new Map<string, Draft>()
/** 이 화면의 편집기가 쥔 자리: 그 편집기에 글이 그대로 있어 되살리라고 하지 않는다 */
const held = new Set<string>()
const listeners = new Set<() => void>()
const changed = () => { for (const on of listeners) on() }

export const draftsInMemory = () => memory.size > 0

/** 초안이 생기거나 사라지면 부른다 (다른 창의 것도) */
export function onDrafts(on: () => void): () => void {
  const other = (e: StorageEvent) => { if (e.key === null || e.key.startsWith(PREFIX)) on() }
  listeners.add(on)
  window.addEventListener('storage', other)
  return () => { listeners.delete(on); window.removeEventListener('storage', other) }
}

function readDraft(id: string): Draft | undefined {
  const inMemory = memory.get(id)
  if (inMemory) return inMemory
  const v = store.get(keyOf(id), null, obj)
  return typeof v?.text === 'string' && typeof v.hash === 'string' && typeof v.at === 'number' ? { id, text: v.text, hash: v.hash, at: v.at, ...(typeof v.base === 'string' && { base: v.base }) } : undefined
}

/** 이 문서를 고치다 저장하지 못하고 남은 초안. 여럿이면 가장 새것 (그것을 되살리거나 버리면 다음 것) */
export function findDraft(doc: string): Draft | undefined {
  const mine = `${doc}#`
  const ids = new Set([...memory.keys(), ...store.keys(keyOf(mine)).map((k) => k.slice(PREFIX.length))])
  return [...ids]
    // 문서 이름에 #이 있어도 다른 문서의 것과 섞이지 않게 마지막 # 앞이 이 문서인 것만
    .filter((id) => id.slice(0, id.lastIndexOf('#') + 1) === mine && !held.has(id))
    .flatMap((id) => readDraft(id) ?? [])
    .sort((a, b) => b.at - a.at)[0]
}

export function dropDraft(id: string): void {
  memory.delete(id)
  store.remove(keyOf(id))
  changed()
}

/** 편집기 하나가 초안을 두는 자리 */
export class DraftSlot {
  private id: string
  private used = false

  constructor(readonly doc: string) { this.id = `${doc}#${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` }

  hold(): void { held.add(this.id) }
  /** 편집기가 내려갔다: 남은 초안은 이제 다시 연 화면이 되살릴 수 있다 */
  release(): void { held.delete(this.id); changed() }

  put(text: string, hash: string, base?: string): void {
    const bare = { text, hash, at: Date.now() }, draft = { ...bare, ...(base !== undefined && { base }) }
    this.used = true
    // 둘 다 적을 자리가 없으면 사용자가 적은 글만이라도 남긴다
    if (store.trySet(keyOf(this.id), draft) || (base !== undefined && store.trySet(keyOf(this.id), bare))) { memory.delete(this.id); return }
    // 전에 적은 옛 글이 브라우저에 있으면 둔다: 창이 꺼져도 그만큼은 남는다. 이 창에서는 메모리의 새 글이 먼저다
    memory.set(this.id, { id: this.id, ...draft })
  }

  drop(): void {
    if (!this.used) return
    this.used = false
    dropDraft(this.id)
  }

  /** 남아 있던 초안의 자리를 이어받는다 */
  take(id: string): void {
    this.drop()
    held.delete(this.id)
    this.id = id
    this.used = true
    held.add(id)
    changed()
  }
}
