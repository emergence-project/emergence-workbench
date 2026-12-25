import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CENTRAL_ASK_EN, isCentralAsk, userTurn } from '@rw/core'
import { api, type FeedbackItem } from './api'
import { notifyPermission, showOsNotice } from './osNotify'
import { appInView } from './bannerQueue'
import { feedbackLabel } from './feedbackTags'
import { t } from './i18n'
import { qk } from './queries'
import { go } from './router'
import { store } from './store'

// ---------- 피드백 알림 (10/31 시안 7절, 피드백 10/30 23:58): 새로 「확인 필요」가 된 항목마다 한 번 맥 알림 ----------

const KEY = 'rw-feedback-notify'
/** 피드백 알림을 켰는가 (설정 › 에이전트 › 알림, 기본 켬) */
export const feedbackNotifyOn = () => store.get<boolean>(KEY, true)
export const setFeedbackNotifyOn = (v: boolean) => store.set(KEY, v)

/** 내 차례 하나의 표: 같은 항목이 다시 처리되어(handled_at이 바뀌어) 또 내 차례가 되면 새 표 */
const turnKey = (e: FeedbackItem) => `${e.key}@${e.status?.handled_at ?? ''}`

/** 답할 것. 대화가 일하는 동안 빠진 것(talking)도 센다: 새 답 없이 돌아온 항목을 다시 알리지 않는다 (그 대화의 알림이 알린다) */
const asks = (e: FeedbackItem, now = Date.now()) => userTurn({ ...e, talking: undefined }, now) === 'answer'

/** 지난번에 없던 내 차례 (처음 읽을 때는 알리지 않는다: before가 null). 결정 필요(답할 것)만 알린다: 확인만은 조용히 쌓인다 (11/23) */
export function newTurns(before: Set<string> | null, entries: FeedbackItem[], now = Date.now()): FeedbackItem[] {
  if (!before) return []
  return entries.filter((e) => asks(e, now) && !before.has(turnKey(e)))
}

/** 알림 글: 묻는 것이 있으면 그것, 없으면 처리 첫 줄이나 교정한 원문 */
export function turnBody(e: FeedbackItem): string {
  const s = e.status
  const line = ((isCentralAsk(s) ? t(s!.ask!, CENTRAL_ASK_EN) : s?.ask) || s?.note?.split('\n')[0] || s?.clean || e.text).replace(/\s+/g, ' ')
  return `${feedbackLabel(s?.state ?? '대기')} · ${line.slice(0, 140)}`
}

/** 피드백 목록을 보고 새 내 차례를 알린다. 창을 보고 있으면 알리지 않는다(레일의 수가 보인다). 알림을 누르면 피드백 화면(확인 필요가 먼저 열린다) */
export function useFeedbackNotify(): void {
  const all = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll() })
  const entries = all.data?.enabled ? all.data.entries : undefined
  const last = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!entries) return
    const fresh = newTurns(last.current, entries)
    last.current = new Set(entries.filter((e) => asks(e)).map(turnKey))
    if (!fresh.length || !feedbackNotifyOn() || notifyPermission() !== 'granted' || appInView()) return
    for (const e of fresh) {
      // 소리는 대화가 나를 기다릴 때만 (chatSound.ts)
      showOsNotice({ title: t('피드백 확인 필요', 'Feedback needs review'), body: turnBody(e), tag: `feedback-${e.key}`, silent: true, onClick: () => go({ page: 'feedback' }) })
    }
  }, [entries])
}
