import type { ReactNode } from 'react'
import type { DayCounts, DayDigest, DayItem } from './api'
import { monthDay } from './format'
import { shown, t } from './i18n'
import { MarkIcon } from './marks'
import { memoTitle } from './memoTitle'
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

/** 그날 목록의 한 줄: 종류 태그 · 글 · 어디 · 시각과 여는 곳 (열 곳이 없는 구글 일정은 open 없음) */
export interface DayLine { tag: string; text: ReactNode; where: string; time: string; open?: (() => void) | undefined }

/** 그날의 줄. onMemo = 메모를 여는 자리가 따로 있을 때 (달력 · 메모 페이지는 달력 옆에서 연다) */
export const dayLines = (day: DayDigest, onMemo?: (id: string) => void): DayLine[] =>
  day.items.map((i) => ({ tag: LABEL[i.type](), time: i.time, ...rowOf(i, day.date), ...(onMemo && i.type === 'memo' && { text: memoTitle(i.text), open: () => onMemo(i.id) }) }))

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
    // 메모는 메모 페이지의 그 메모로 (12/26)
    case 'memo': return { text: i.text, where: i.done ? t('끝냄', 'Done') : '', open: () => go({ page: 'memos', id: i.id }) }
    case 'review': return { text: i.rule, where: i.kind === 'experiment' ? t('소개 › 실험', 'About › Experiments') : t('소개 › 규칙', 'About › Rules'), open: () => openRuleEntry(i) }
  }
}

export function DayList({ day, weekday }: { day: DayDigest; weekday: string }) {
  return (
    <div className="day-list" data-ui="그날 목록">
      <h3 className="day-list-h">{monthDay(day.date)} {weekday}<span className="muted">{countsText(day.counts)}</span></h3>
      {day.items.length === 0
        ? <Empty>{t('이날 한 일 · 피드백 · 기록 · 메모가 없습니다.', 'Nothing done, no feedback, records or memos on this day.')}</Empty>
        : <DayRows lines={dayLines(day)} />}
    </div>
  )
}

/** 그날의 줄들. 홈 위젯과 달력 · 메모 페이지가 같은 줄을 쓴다 */
export function DayRows({ lines }: { lines: DayLine[] }) {
  return <ul className="day-rows">
    {lines.map((r, n) => {
      const tip = typeof r.text === 'string' ? r.text : undefined
      const cells = <><Tag>{r.tag}</Tag><span className="day-text">{r.text}</span><span className="day-where">{r.where}</span><span className="day-time">{r.time}</span></>
      return <li key={n}>{r.open ? <button className="day-row" onClick={r.open} title={tip}>{cells}</button> : <div className="day-row" title={tip}>{cells}</div>}</li>
    })}
  </ul>
}
