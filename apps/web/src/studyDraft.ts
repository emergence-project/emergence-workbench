import { STUDY_ABOUT } from '@rw/core'
import type { StudyBook, StudyState } from './api'
import { joinItems } from './studyModel'

/** 공부 창이 고치는 초안의 모양 (StudyDialogs.tsx · StudyViews.tsx의 창과 병합 편집기 studyMerge.ts가 함께 쓴다) */

/** 이름 · 한 줄 설명 · 끝낼 날 */
export const topicFields = (b?: StudyBook) => ({ title: b?.title ?? '', summary: b?.summary ?? '', date: b?.due?.date ?? '', dueName: b?.due?.name ?? '' })
/** 주제 설명: 칸마다 한 줄에 하나 */
export const aboutText = (b: StudyBook): Record<string, string> => Object.fromEntries(STUDY_ABOUT.map((k) => [k, joinItems(b.about[k] ?? [])]))

export interface ReadDraft { key?: string; at?: string; text?: string; url?: string; done?: boolean; label?: string }
/** 목차의 장 하나. was = 창이 연 때의 차례 */
export interface OutlineDraft { was?: number; title: string; group: string; state: StudyState; goals: string[]; read: ReadDraft[]; concepts: { id: string; done: boolean }[]; todo: { text: string; done: boolean }[]; open: boolean }
export const draftsOf = (book: StudyBook): OutlineDraft[] => book.chapters.map((c, was) => ({
  was, title: c.title, group: c.group ?? '', state: c.state, goals: c.goals,
  read: c.read.map((r) => ({ ...(r.key && { key: r.key, label: r.label }), ...(r.at && { at: r.at }), ...(r.text && { text: r.text }), ...(r.url && { url: r.url }), done: r.done })),
  concepts: c.concepts.map((n) => ({ id: n.id, done: n.done })), todo: c.do.map((d) => ({ text: d.text, done: d.done })), open: false,
}))
export type PlanRow = Omit<OutlineDraft, 'was' | 'open'>
/** 합칠 칸만: 차례와 펼침은 뺀다 */
export const planRow = (r: Partial<OutlineDraft> & { title: string }): PlanRow => ({ title: r.title, group: r.group ?? '', state: r.state ?? '아직', goals: r.goals ?? [], read: r.read ?? [], concepts: r.concepts ?? [], todo: r.todo ?? [] })
