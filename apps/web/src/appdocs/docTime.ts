import { locale } from '../i18n'

/** 앱 문서 화면의 시각: 달 · 날 · 시 · 분 */
export const atTime = (iso: string) => new Date(iso).toLocaleString(locale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
