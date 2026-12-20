import type { Task } from './api/tasks'

type Status = NonNullable<Task['v2']>['status']
/** 작업 목록 시험의 작업 하나 (옛 형식). 시험에서만 쓴다 */
export const oldTask = (id: string, state: Task['state'], mtime: number, more: Partial<Task> = {}): Task => ({
  id, file: `workbench/tasks/${id}.md`, hash: id, mtime, title: id, state, agent: 'claude', body: `# ${id}\n\n본문 ${id}`, asks: [], answers: [], next: [], outputs: [], runs: [], checks: [], ...more,
} as unknown as Task)
/** 형식 2 작업: 서버가 계산한 대표 상태만 다르다 */
export const v2Task = (id: string, status: Partial<Status> & Pick<Status, 'top'>, mtime: number, more: Partial<Task> = {}, chat?: string): Task =>
  oldTask(id, 'working', mtime, { ...more, v2: { chat, status: { reasons: [], mine: (status.reasons?.length ?? 0) > 0, cautions: [], ...status } } as unknown as Task['v2'] })
export const brokenTask = (id: string, mtime: number): Task => oldTask(id, 'working', mtime, { body: '', readOnly: { reason: 'format', errors: [] } } as unknown as Partial<Task>)
