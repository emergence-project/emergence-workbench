/** 작업 제안 카드와 「수정」 창이 함께 쓰는 칸 (12/26 피드백 19:15, 시안 task-propose-final): 같은 이름과 차례 */
import type { TaskCardAsk, TaskCardField, TaskDraft } from '@rw/core/contract/taskCard'
import { t } from './i18n'
import { refsOf, type RefsValue } from './refText'

export interface TaskField { key: 'title' | TaskCardField; name: string; hint?: string; /** 비었으면 창에서 「더 적을 수 있는 것」으로 접힌다 */ more?: true }
export const TASK_FIELDS: readonly TaskField[] = [
  { key: 'title', name: t('제목', 'Title') },
  { key: 'task', name: t('내용', 'Task'), hint: t('무엇을 하나', 'What to do') },
  { key: 'why', name: t('이유', 'Why'), hint: t('결과로 무엇을 정하나', 'What the result decides') },
  { key: 'end', name: t('완료 조건', 'Done condition'), hint: t('언제 끝내거나 그만두나', 'When to finish or give up') },
  { key: 'refs', name: t('참고 자료', 'References'), hint: t('무엇에서 시작하나', 'What to start from') },
  { key: 'sofar', name: t('지금까지 한 것', 'Done so far'), more: true },
  { key: 'limits', name: t('하지 않을 것 · 한도', "Won't do · limits"), more: true },
  { key: 'output', name: t('남길 결과', 'Results to leave'), more: true },
]

type TextKey = Exclude<TaskField['key'], 'refs'>
export type TaskEdit = Record<TextKey, string> & { refs: RefsValue }

export const editOf = (d: TaskDraft): TaskEdit => ({
  title: d.title, task: d.task, why: d.why ?? '', end: d.end ?? '', sofar: d.sofar ?? '', limits: d.limits ?? '', output: d.output ?? '', refs: { list: d.refs ?? [], typed: '' },
})
/** 같은 제목의 새 카드가 옛 카드를 대신할 때: 사용자가 고친 칸은 그대로, 손대지 않은 칸은 새 카드의 값 */
export function carryEdit(from: TaskEdit, mine: TaskEdit, next: TaskEdit): TaskEdit {
  const out = { ...next }
  for (const { key } of TASK_FIELDS) {
    if (key === 'refs') { if (JSON.stringify(mine.refs) !== JSON.stringify(from.refs)) out.refs = mine.refs }
    else if (mine[key] !== from[key]) out[key] = mine[key]
  }
  return out
}
/** 창의 값을 보낼 값으로: 빈 칸은 보내지 않는다 */
export function draftOf(e: TaskEdit): TaskDraft {
  const some = (k: 'why' | 'end' | 'sofar' | 'limits' | 'output') => e[k].trim() ? { [k]: e[k].trim() } : {}
  const refs = refsOf(e.refs)
  return { title: e.title.trim(), task: e.task.trim(), ...some('why'), ...some('end'), ...(refs.length && { refs }), ...some('sofar'), ...some('limits'), ...some('output') }
}
export const editReady = (e: TaskEdit): boolean => !!e.title.trim() && !!e.task.trim()

const filled = (e: TaskEdit, k: TaskField['key']) => k === 'refs' ? refsOf(e.refs).length > 0 : !!e[k].trim()
/** 카드에 보일 칸: 채웠거나 물을 때만 (제목 · 내용은 늘 차 있고, 이유는 비면 물음이 있다) */
export const shownFields = (d: TaskDraft, asks: readonly TaskCardAsk[] = []): TaskField[] => {
  const e = editOf(d)
  return TASK_FIELDS.filter(({ key }) => filled(e, key) || asks.some((a) => a.field === key))
}
/** 창에 처음부터 보일 칸인가 */
export const openField = (f: TaskField, e: TaskEdit, asks: readonly TaskCardAsk[] = []): boolean => !f.more || filled(e, f.key) || asks.some((a) => a.field === f.key)
