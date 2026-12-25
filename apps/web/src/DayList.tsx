import type { ReactNode } from 'react'
import type { DayCounts, DayDigest, DayItem } from './api'
import { monthDay } from './format'
import { shown, t } from './i18n'
import { MarkIcon } from './marks'
import { journalTextLabel, kindLabel, recordTitleLabel } from './recordLabels'
import { openRuleEntry } from './ResearchTables'
import { go } from './router'
import { openRecord } from './openRecord'
import { uiShown } from './uiNames'
import { journalRoute } from './workRecords'
import { Empty } from './parts/Empty'
import { Tag } from './parts/Tag'

/**
 * 홈 「한 일 달력」에서 누른 날의 목록 (12/1 사용자 결정 「홈 한 일 달력에 모아 보기」).
 * 한 일 · 피드백 · 기록 · 메모 · 다시 볼 것을 묶음 없이 한 목록으로(시각 차례), 종류는 무채색 태그. 보여 주기만 하고,
 * 항목을 누르면 원래 자리(그 프로젝트의 일지 · 설정 › 업데이트 이력 · 피드백의 그 항목 · 그 기록 · 소개 › 실험)로 간다.
 * 고치기 · 저장은 원래 자리에서 한다.
 */

/** 날짜 칸의 수 한 줄: 0인 종류는 적지 않는다 */
export function countsText(c: DayCounts): string {
  return [
    c.work && t(`한 일 ${c.work}`, `Done ${c.work}`),
    c.feedback && t(`피드백 ${c.feedback}`, `Feedback ${c.feedback}`),
    c.records && t(`기록 ${c.records}`, `Records ${c.records}`),
    c.memos && t(`메모 ${c.memos}`, `Memos ${c.memos}`),
    c.review && t(`다시 볼 것 ${c.review}`, `Revisit ${c.review}`),
  ].filter(Boolean).join(' · ')
}

const LABEL: Record<DayItem['type'], () => string> = {
  work: () => t('한 일', 'Done'), update: () => t('한 일', 'Done'), feedback: () => t('피드백', 'Feedback'),
  record: () => t('기록', 'Record'), memo: () => t('메모', 'Memo'), review: () => t('다시 볼 것', 'Revisit'),
}

/** 한 줄의 글 · 어디 · 여는 곳 */
function rowOf(i: DayItem, date: string): { text: ReactNode; where: string; open(): void } {
  switch (i.type) {
    case 'work': return { text: <><MarkIcon k={i.kind} />{journalTextLabel(i.text)}</>, where: i.project, open: () => go(journalRoute(i.rid, date)) }
    case 'update': return { text: i.title, where: i.pr ? t(`업데이트 #${i.pr}`, `Update #${i.pr}`) : t('업데이트', 'Update'), open: () => go({ page: 'settings', part: 'update', ...(i.pr && { pr: i.pr }) }) }
    case 'feedback': return { text: i.text, where: `${shown(i.kind)} · ${uiShown(i.target)}`, open: () => go({ page: 'feedback', key: i.key }) }
    case 'record': {
      const h = i.hit
      return { text: h.text || t('(빈 기록)', '(empty record)'), where: [kindLabel(h.kind), h.project, h.target === 'project' ? undefined : recordTitleLabel(h.place)].filter(Boolean).join(' · '), open: () => openRecord(h) }
    }
    // 메모는 달력 아래 메모 목록의 그 줄로 (끝낸 것은 접힌 「끝냄」을 연다)
    case 'memo': return { text: i.text, where: i.done ? t('끝냄', 'Done') : '', open: () => showMemo(i.id) }
    case 'review': return { text: i.rule, where: i.kind === 'experiment' ? t('소개 › 실험', 'About › Experiments') : t('소개 › 규칙', 'About › Rules'), open: () => openRuleEntry(i) }
  }
}

/** 메모 목록의 그 줄을 보인다 (접힌 「끝냄」 안이면 연다) */
function showMemo(id: string): void {
  const el = document.getElementById(`memo-${id}`)
  if (!el) return
  const fold = el.closest('details')
  if (fold) fold.open = true
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  el.classList.add('flash-on')
  window.setTimeout(() => el.classList.remove('flash-on'), 1600)
}

export function DayList({ day, weekday }: { day: DayDigest; weekday: string }) {
  return (
    <div className="day-list" data-ui="그날 목록">
      <h3 className="day-list-h">{monthDay(day.date)} {weekday}<span className="muted">{countsText(day.counts)}</span></h3>
      {day.items.length === 0
        ? <Empty>{t('이날 한 일 · 피드백 · 기록 · 메모가 없습니다.', 'Nothing done, no feedback, records or memos on this day.')}</Empty>
        : <ul className="day-rows">
          {day.items.map((i, n) => {
            const r = rowOf(i, day.date)
            return (
              <li key={n}>
                <button className="day-row" onClick={r.open} title={typeof r.text === 'string' ? r.text : undefined}>
                  <Tag>{LABEL[i.type]()}</Tag>
                  <span className="day-text">{r.text}</span>
                  <span className="day-where">{r.where}</span>
                  <span className="day-time">{i.time}</span>
                </button>
              </li>
            )
          })}
        </ul>}
    </div>
  )
}
