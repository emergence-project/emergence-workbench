import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * Language of messages the server sends to the screen (errors, labels).
 * Each message is written in place as `t('한국어', 'English')`.
 *
 * A request from the screen carries `x-rw-lang` (see apps/web/src/api/http.ts), so the answer
 * follows the screen. Without a request (watchers, startup) or the header, the language saved in
 * Settings is used; `system` and unknown fall back to English. RW_LANG overrides it (tests use ko).
 *
 * Text written into research files (journals, STATUS.md, front matter) is a file format other code
 * reads back: change it only together with its readers.
 */
export type Lang = 'ko' | 'en'

const store = new AsyncLocalStorage<Lang>()
let fallback: () => string | undefined = () => undefined

/** The registry tells which language Settings chose. */
export function setDefaultLang(read: () => string | undefined): void { fallback = read }

export const asLang = (v: unknown): Lang | undefined => (v === 'ko' || v === 'en' ? v : undefined)

export function currentLang(): Lang {
  return asLang(process.env.RW_LANG) ?? store.getStore() ?? asLang(fallback()) ?? 'en'
}

/** The language the screen sent last (x-rw-lang). Agents opened outside a request use it when Settings says system. */
let screenLang: Lang | undefined

/** Run a request handler with the screen's language. */
export function withLang<T>(lang: Lang | undefined, run: () => T): T {
  if (lang) screenLang = lang
  return lang ? store.run(lang, run) : run()
}

/**
 * The language agents write to the user in (12/4 D1): Settings › language; for system, the language the screen sent last,
 * since the browser decides it. Korean when unknown (the old fixed value).
 */
export const agentLang = (setting: unknown): Lang => asLang(setting) ?? screenLang ?? 'ko'

/** Pick the text for the current language. */
export const t = (ko: string, en: string): string => (currentLang() === 'ko' ? ko : en)

/** "이 맥" (맥이 아니면 이 컴퓨터): 내려받은 윈도우 앱이 보내는 글에 "맥"이 보이지 않게 (11/8 점검) */
export const HERE = process.platform === 'darwin'
  ? { ko: '이 맥', en: 'this Mac', En: 'This Mac' }
  : { ko: '이 컴퓨터', en: 'this computer', En: 'This computer' }

/** English count with a noun: `plural(2, 'project')` → "2 projects" (same as the screen's plural in apps/web/src/i18n.ts) */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`
