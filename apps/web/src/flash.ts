import { t } from './i18n'
import { obj, store } from './store'

/** Reuse the app's notification and undo action from nested document views. */
export type FlashAction = { label: string; run(): void }
export const FLASH_EVENT = 'rw:flash'
/**
 * error: 실패 알림 (11/20 시안 2절). 저절로 사라지지 않고 × 로 닫을 때까지 남는다(놓치면 안 되므로). 결과만 알리는 글은 잠깐 떴다 사라진다.
 * 머리줄에 결과 글을 끼워 넣으면 배치가 밀리므로 결과는 이 알림으로 보인다.
 */
export interface FlashMessage { message: string; action?: FlashAction; error?: boolean }

export function flash(message: string, action?: FlashAction, opts?: { error?: boolean }): void {
  window.dispatchEvent(new CustomEvent<FlashMessage>(FLASH_EVENT, { detail: { message, action, ...(opts?.error && { error: true }) } }))
}

/** 앱을 다시 연 뒤 저장하지 않은 수정을 되살려 열었다 (작업물 · 파일) */
export const flashRestored = () => flash(t('저장하지 않은 수정을 되살렸습니다', 'Restored your unsaved edits'))

export const NOTICE_ERRORS = 'rw-notice-errors'
type NoticeError = { at: string; text: string }
/** 남긴 실패 알림 (at · text가 글인 것만) */
export const readNoticeErrors = (): NoticeError[] => store.get<NoticeError[]>(NOTICE_ERRORS, [], (v) => (Array.isArray(v) ? v.flatMap((x) => { const o = obj(x); return typeof o?.at === 'string' && typeof o.text === 'string' ? [{ at: o.at, text: o.text }] : [] }) : undefined))
/** 실패 알림을 상단바 알림 종에도 남긴다 (App의 flash가 부른다). 이 브라우저에 최근 30개, 바뀌면 NOTICE_ERRORS 이벤트 */
export function noteError(message: string): void {
  store.set(NOTICE_ERRORS, [...readNoticeErrors(), { at: new Date().toISOString(), text: message.slice(0, 300) }].slice(-30))
  window.dispatchEvent(new Event(NOTICE_ERRORS))
}
