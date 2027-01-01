import { setCoreLang, type UiSettings } from '@rw/core'
import { cachedUi } from './ui'

/**
 * Screen language. Each visible text is written in place as `t('한국어', 'English')`,
 * so both languages sit side by side and a missing translation is a type error.
 *
 * The language is fixed when the page loads (module-level labels are built once).
 * Changing it in Settings saves config.yaml and reloads the page (see applyUi in ui.ts).
 * `data-ui` values are feedback-mode part names and stay Korean in both languages.
 */
export type Lang = 'ko' | 'en'

export function resolveLang(setting: UiSettings['language']): Lang {
  if (setting === 'ko' || setting === 'en') return setting
  const nav = typeof navigator === 'undefined' ? [] : (navigator.languages?.length ? navigator.languages : [navigator.language])
  return nav.some((l) => /^ko\b/i.test(l ?? '')) ? 'ko' : 'en'
}

// Unit tests (vitest) check the Korean text
export const lang: Lang = import.meta.env?.MODE === 'test' ? 'ko' : resolveLang(cachedUi().language)

setCoreLang(() => lang)

/** Pick the text for the current language. */
export const t = (ko: string, en: string): string => (lang === 'ko' ? ko : en)
/** 두 말을 함께 적은 낱말(core setting-words.ts)에서 */
export const say = (w: { ko: string; en: string }): string => t(w.ko, w.en)

/** 윈도우에서 연 화면인지 (내려받은 윈도우 앱). 맥의 Finder 말을 파일 탐색기 말로 바꿀 때만 쓴다 */
export const onWindows = typeof navigator !== 'undefined' && /Windows/.test(navigator.userAgent)
/** "이 컴퓨터": 이 화면을 연 기기. 맥 · 윈도우 모두 같은 말 (12/8 사용자 결정 「이 맥이라는 말은 쓰지 말고 이 컴퓨터처럼 일반적인 말로」, 그 전 11/8에는 맥에서 "이 맥") */
export const HERE = { ko: '이 컴퓨터', en: 'this computer', En: 'This computer', onKo: '이 컴퓨터에서', onEn: 'On this computer' }
/** "Finder에서 보기" (윈도우: 탐색기에서 보기) */
export const revealLabel = (): string => (onWindows ? t('탐색기에서 보기', 'Show in File Explorer') : t('Finder에서 보기', 'Show in Finder'))
/** "Finder에서 고르기" (윈도우: 폴더 고르기) */
export const pickFolderLabel = (): string => (onWindows ? t('폴더 고르기', 'Choose folder') : t('Finder에서 고르기', 'Choose in Finder'))

/** "맥 앱으로 열기" (윈도우: 기본 앱으로 열기): 파일을 그 종류에 연결된 앱으로 연다 */
export const openAppLabel = (): string => (onWindows ? t('기본 앱으로 열기', 'Open in default app') : t('맥 앱으로 열기', 'Open in Mac app'))

/**
 * 이름 뒤의 목적격 조사: 읽을 때 받침이 있으면 을, 없으면 를 (11/21: "5색 정리"을 지웠습니다 → 를).
 * 한글은 받침으로, 숫자는 읽는 소리로(0 · 1 · 3 · 6 · 7 · 8은 을), 로마자는 l · m · n · ng으로 끝나면 을로 본다. 그 밖은 를
 */
/** 읽을 때의 끝소리: 0 받침 없음 · 1 받침 · 2 ㄹ받침 */
const ending = (word: string): 0 | 1 | 2 => {
  const w = word.trim().replace(/[\s"'”’」)\]]+$/, '')
  const last = w.slice(-1)
  const c = last.charCodeAt(0) - 0xac00
  if (c >= 0 && c < 11172) return c % 28 === 0 ? 0 : c % 28 === 8 ? 2 : 1
  if (/[178]/.test(last)) return 2
  if (/[036]/.test(last)) return 1
  return /l$/i.test(w) ? 2 : /[mn]$|ng$/i.test(w) ? 1 : 0
}
export const eulReul = (word: string): '을' | '를' => (ending(word) ? '을' : '를')
/** 이름 뒤의 다른 조사도 같은 규칙으로: 이 · 가, 은 · 는, 과 · 와, 으로 · 로(ㄹ받침 뒤는 로) */
export const josa = (word: string, kind: '이' | '은' | '과' | '로'): string => {
  const e = ending(word)
  return kind === '이' ? (e ? '이' : '가') : kind === '은' ? (e ? '은' : '는') : kind === '과' ? (e ? '과' : '와') : e === 1 ? '으로' : '로'
}

/** English plural helper: `plural(n, 'note')` → "1 note" / "3 notes". */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

/** Locale for dates and numbers. */
export const locale = (): string => (lang === 'ko' ? 'ko-KR' : 'en-US')

if (typeof document !== 'undefined') document.documentElement.lang = lang

// Settings changed the language (here or in another window): reload so every label is rebuilt.
if (typeof window !== 'undefined') {
  const check = () => { if (resolveLang(cachedUi().language) !== lang) location.reload() }
  window.addEventListener('rw-ui-changed', check)
  window.addEventListener('storage', (e) => { if (e.key === 'rw-ui') check() })
}

/**
 * English names for Korean words that are stored in files and settings (journal kinds, comment places,
 * feedback kinds, built-in template names and tags). The stored value stays Korean; only the screen shows English.
 */
const STORED_EN: Record<string, string> = {
  메모: 'Memo', '할 일': 'To-do', 상태: 'Status', 완료: 'Done', 전체: 'Whole',
  디자인: 'Design', 버그: 'Bug', 기능: 'Feature', 질문: 'Question', 수정: 'Fix', 제안: 'Suggestion', 미분류: 'Unsorted',
  노트: 'Note', 논문: 'Paper', 발표: 'Talk',
  책: 'Book', 강의: 'Lecture', 모음: 'Collection', 아직: 'Not started', '읽는 중': 'Reading', 끝: 'Done', 주교재: 'Main text', '목차의 근거': 'Basis of the outline', 문제: 'Problems', 보충: 'Supplement',
  '기본 문서 (article)': 'Basic document (article)', '발표 (beamer)': 'Talk (beamer)', '연구노트 (rw-research-note)': 'Research note (rw-research-note)',
}
export const shown = (stored: string): string => (lang === 'ko' ? stored : STORED_EN[stored] ?? stored)
