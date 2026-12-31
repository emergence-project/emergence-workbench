/*
 * 이 브라우저에만 남기는 편의 기록. 없어도 화면은 정상으로 동작한다.
 * 여기에는 읽고 쓰는 방법만 둔다. 키와 값의 검사(parse)는 그 값을 쓰는 화면 파일에 둔다(명세 52).
 */

/** 저장값을 화면이 쓸 값으로 바꾼다. 받을 수 없는 값이면 undefined를 돌려주고, 그러면 fallback을 쓴다. */
export type Parse<T> = (v: unknown) => T | undefined

/** 원시값 fallback이면 parse를 빼도 되고, null · 객체 · 배열이면 꼭 넘긴다(꼴을 typeof로 견줄 수 없다). */
type ParseArg<T> = [T] extends [string | number | boolean] ? [parse?: Parse<T>] : [parse: Parse<T>]

/** 정해진 문자열 가운데 하나만 받는다. */
export const oneOf = <T extends string>(list: readonly T[]): Parse<T> => (v) => list.find((x) => x === v)

/** 문자열 하나. */
export const str: Parse<string> = (v) => (typeof v === 'string' ? v : undefined)

/** 문자열만 남긴 배열. 배열이 아니면 undefined. */
export const strings: Parse<string[]> = (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined)

/** 객체(배열 · null 빼고). 칸의 꼴은 부르는 쪽이 본다. */
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export const obj: Parse<Record<string, unknown>> = (v) => (isObj(v) ? v : undefined)

/** 본보기와 칸의 꼴이 같은 객체만 받는다. 본보기의 배열은 문자열 배열이다. 본보기에 없는 칸은 보지 않는다 */
export const like = <T extends object>(sample: T): Parse<T> => {
  const same = (v: unknown, s: unknown): boolean => Array.isArray(s) ? Array.isArray(v) && v.every((x) => typeof x === 'string')
    : isObj(s) ? isObj(v) && Object.keys(s).every((k) => same(v[k], s[k])) : typeof v === typeof s
  const fits = (v: unknown): v is T => same(v, sample)
  return (v) => (fits(v) ? v : undefined)
}

/** JSON이 아닌 맨 문자열(옛 형식)은 그대로 넘긴다. 쓰기는 늘 JSON이다. */
function decode(raw: string): unknown {
  try { return JSON.parse(raw) } catch { return raw }
}

/** 키는 `rw-` + 소문자 kebab(명세 52). 개발 중에 어긋난 키를 콘솔에 알린다. */
function checkKey(key: string) {
  if (import.meta.env.DEV && !key.startsWith('rw-')) console.warn(`저장 키는 rw-로 시작합니다: ${key}`)
}

/** 옛 이름(rw.camel) → 새 이름. 끝이 `.`인 것은 접두(뒤에 프로젝트 id)다. */
export const RENAMED: readonly (readonly [string, string])[] = [
  ['rw.aboutSideTab', 'rw-about-side-tab'],
  ['rw.accountOrder', 'rw-account-order'],
  ['rw.concepts.opened', 'rw-concepts-opened'],
  ['rw.concepts.recent', 'rw-concepts-recent'],
  ['rw.elsewhere.hidden', 'rw-elsewhere-hidden'],
  ['rw.noteHistory', 'rw-note-history'],
  ['rw.notes.editView', 'rw-note-edit-view'],
  ['rw.exportAuthors.', 'rw-export-authors-'],
  ['rw.exportOptions.', 'rw-export-settings-'],
]

type KeyStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

/**
 * 옛 이름의 값을 새 이름으로 한 번 옮긴다. 새 키가 이미 있으면 새 값을 두고 옛 키만 지운다.
 * 옛 맨 문자열은 JSON으로 바꿔 둔다. 화면 모듈이 저장값을 읽기 전에 돌도록 이 모듈이 읽힐 때 부른다.
 */
export function migrateKeys(s: KeyStorage): void {
  const keys: string[] = []
  for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k?.startsWith('rw.')) keys.push(k) }
  for (const old of keys) {
    const hit = RENAMED.find(([from]) => (from.endsWith('.') ? old.startsWith(from) : old === from))
    if (!hit) continue
    const next = hit[0].endsWith('.') ? hit[1] + old.slice(hit[0].length) : hit[1]
    const raw = s.getItem(old)
    if (raw !== null && s.getItem(next) === null) s.setItem(next, decode(raw) === raw ? JSON.stringify(raw) : raw)
    s.removeItem(old)
  }
}

try { migrateKeys(localStorage) } catch { /* 저장소가 없으면 옮길 것도 없다 */ }

const primitive = (v: unknown) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'

export const store = {
  /**
   * parse가 없으면 fallback이 원시값(문자열 · 숫자 · 참거짓)일 때만 꼴(typeof)을 견준다.
   * 읽지 못하거나 꼴이 다르면 fallback.
   */
  get<T>(key: string, fallback: T, ...[parse]: ParseArg<T>): T {
    checkKey(key)
    let raw: string | null
    try { raw = localStorage.getItem(key) } catch { return fallback }
    if (raw === null) return fallback
    const v = decode(raw)
    if (parse) { const got = parse(v); return got === undefined ? fallback : got }
    if (primitive(fallback) && typeof v !== typeof fallback) return fallback
    return v as T
  },
  /** 편의 기록: 적지 못해도 무시한다 */
  set(key: string, value: unknown) { store.trySet(key, value) },
  /** 잃으면 안 되는 글: 적었으면 true, 자리가 없거나 저장소가 막혔으면 false */
  trySet(key: string, value: unknown): boolean { checkKey(key); try { localStorage.setItem(key, JSON.stringify(value)); return true } catch { return false } },
  /** 이 접두로 시작하는 키들 */
  keys(prefix: string): string[] {
    const out: string[] = []
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(prefix)) out.push(k) } } catch { /* 저장소가 없으면 키도 없다 */ }
    return out
  },
  remove(key: string) { try { localStorage.removeItem(key) } catch { /* 무시 */ } },
}
