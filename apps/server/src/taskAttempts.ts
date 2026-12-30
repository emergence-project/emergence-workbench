// 시도 기록을 읽는다 (명세 180 PR 1): 작업 옆 workbench/tasks/<id>.attempts.jsonl. 쓰기는 PR 2가 더한다.
// - 덧붙이기만 하는 파일이다: 시작 · 끝 · 고침이 한 줄씩이고, 있는 줄은 고치지 않는다. 그래서 시작할 때의 이유와 예상이 남는다.
// - 모르는 판의 줄 · 읽지 못한 줄은 건너뛰고 수만 센다.
import fs from 'node:fs'
import path from 'node:path'
import * as C from '@rw/core/contract/taskAttempts'
import type { Attempt, TaskAttempts } from '@rw/core/contract/taskAttempts'
import { plainFile } from './taskRuns.js'
import { TASKS_DIR } from './tasks.js'
import type { Workbench } from './workbench.js'

export const attemptsPath = (wb: Workbench, taskId: string) => path.join(wb.root, TASKS_DIR, `${taskId}.attempts.jsonl`)

/** 한 작업의 시도를 시작한 차례로. 파일이 없으면 빈 목록. 같은 시도의 끝이 여럿이면 마지막 줄이 지금 결과다 */
export function readAttempts(wb: Workbench, taskId: string): TaskAttempts {
  const file = attemptsPath(wb, taskId)
  plainFile(file)
  let text = ''
  try { text = fs.readFileSync(file, 'utf8') } catch { /* 아직 시도 기록이 없다 */ }
  const byId = new Map<string, Attempt>(); const duplicates = new Set<string>(); const later: (C.AttemptEnd | C.AttemptFix)[] = []
  let skipped = 0
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    let raw: unknown
    try { raw = JSON.parse(line) } catch { skipped++; continue }
    const v = C.AttemptLine.safeParse(raw)
    if (!v.success) { skipped++; continue }
    if (v.data.kind !== 'start') { later.push(v.data); continue }
    const { id, title, method, change, uses } = v.data
    // 두 기기가 같은 id로 시작했으면 먼저 적힌 것을 쓰고 알린다
    if (byId.has(id)) { duplicates.add(id); continue }
    byId.set(id, { id, title, method, ...(change ? { change } : {}), uses, start: v.data, fixes: [] })
  }
  // 두 기기의 줄이 합쳐지면 끝이 시작보다 앞에 올 수 있다: 시작을 모두 읽은 뒤에 잇는다
  for (const v of later) {
    const a = byId.get(v.of)
    if (!a) { skipped++; continue }
    if (v.kind === 'end') { a.end = v; continue }
    const { title, method, change, uses } = v.set
    a.fixes.push(v)
    if (title) a.title = title
    if (method) a.method = method
    if (uses) a.uses = uses
    if (change) a.change = change
    else if (change === '') delete a.change
  }
  return { attempts: [...byId.values()], duplicates: [...duplicates], skipped }
}
