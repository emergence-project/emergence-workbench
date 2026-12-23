import type { Task } from './api/tasks'

type V2 = NonNullable<Task['v2']>
type Status = V2['status']
/** 작업 목록 시험의 작업 하나 (옛 형식). 시험에서만 쓴다 */
export const oldTask = (id: string, state: Task['state'], mtime: number, more: Partial<Task> = {}): Task => ({
  id, file: `workbench/tasks/${id}.md`, hash: id, mtime, title: id, state, agent: 'claude', created: '2026-12-01 09:00', task: '', body: `# ${id}\n\n본문 ${id}`,
  references: [], asks: [], issues: [], answers: [], judged: [], next: [], outputs: [], check: {}, ...more,
})
/** 형식 2 작업: 서버가 계산한 대표 상태만 다르다 */
export const v2Task = (id: string, status: Partial<Status> & Pick<Status, 'top'>, mtime: number, more: Partial<Task> = {}, chat?: string): Task => {
  const v2: V2 = { planBy: 'user', ...(chat && { chat }), claims: [], status: { reasons: [], mine: (status.reasons?.length ?? 0) > 0, cautions: [], ...status }, reportHash: id }
  return oldTask(id, 'working', mtime, { format: 2, ...more, v2 })
}
export const brokenTask = (id: string, mtime: number): Task => oldTask(id, 'working', mtime, { body: '', readOnly: { reason: 'format', errors: [] } })
