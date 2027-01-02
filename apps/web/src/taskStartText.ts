import type { Task, TaskNext } from './api'
import { t } from './i18n'
import type { RefsValue } from './refText'

/** 기록 · 다음 일의 글에서 작업 제목의 처음 값: 첫 줄에서 80자까지 */
export const taskTitleOf = (text: string): string => [...(text.trim().split('\n')[0] ?? '').replace(/^[#>\s-]+/, '').trim()].slice(0, 80).join('')

/** 다음 일을 새 작업의 목표로: 주제 후보면 네 칸(가까운 연구 · 빈자리 · 기대는 주장 · 첫 걸음)을 줄로 붙여 새 대화가 잃지 않게 한다 */
export const nextGoal = (n: TaskNext): string => {
  const more = [[t('가까운 연구', 'Close work'), n.near], [t('빈자리', 'Gap'), n.gap], [t('기대는 주장', 'Rests on'), n.rests?.join(', ')], [t('첫 걸음', 'First step'), n.first]].filter(([, v]) => v)
  return [n.task, ...(more.length ? ['', ...more.map(([k, v]) => `- ${k}: ${v}`)] : [])].join('\n')
}

/**
 * The references a task started from another task's next step begins with: the report that named the step, so the new conversation reads what was concluded and tried there.
 * The user sees the chip and can take it out. The server's own default (tasks.ts, `edit.references ?? [t.file]`) never applies here, because the dialog always sends its list.
 */
export const nextRefs = (from: Pick<Task, 'file'>): RefsValue => ({ list: [from.file], typed: '' })
