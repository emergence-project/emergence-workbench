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

/** JSON이 아닌 맨 문자열(옛 형식)은 그대로 넘긴다. 쓰기는 늘 JSON이다. */
function decode(raw: string): unknown {
  try { return JSON.parse(raw) } catch { return raw }
}

const primitive = (v: unknown) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'

export const store = {
  /**
   * parse가 없으면 fallback이 원시값(문자열 · 숫자 · 참거짓)일 때만 꼴(typeof)을 견준다.
   * 읽지 못하거나 꼴이 다르면 fallback.
   */
  get<T>(key: string, fallback: T, ...[parse]: ParseArg<T>): T {
    let raw: string | null
    try { raw = localStorage.getItem(key) } catch { return fallback }
    if (raw === null) return fallback
    const v = decode(raw)
    if (parse) { const got = parse(v); return got === undefined ? fallback : got }
    if (primitive(fallback) && typeof v !== typeof fallback) return fallback
    return v as T
  },
  set(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* 무시 */ } },
  remove(key: string) { try { localStorage.removeItem(key) } catch { /* 무시 */ } },
}
