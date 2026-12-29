// 작업의 다섯 절을 글 하나로 읽고 쓴다 (명세 156 PR 5): 사용자가 쓴 문단에 대한 에이전트의 제안을 승인할 때 쓴다. 머리말은 건드리지 않는다
import { frontMatter } from '@rw/core'
import { t as tl } from './i18n.js'
import { scanSections } from './taskFormat2.js'
import { readTask, saveTask } from './tasks.js'
import { ConflictError, WorkbenchError, type Workbench } from './workbench.js'

const lf = (s: string) => s.replace(/\r\n/g, '\n')

export function readTaskText(wb: Workbench, id: string): { title: string; text: string; hash: string } {
  const task = readTask(wb, id)
  if (task.format !== 2) throw new WorkbenchError(404, tl('형식 2 작업이 아닙니다.', 'This is not a format 2 task.'))
  return { title: task.title, text: lf(task.body), hash: task.hash }
}

/** 새 hash를 돌려준다. 다섯 절의 틀을 깨는 글은 쓰지 않는다 */
export function writeTaskText(wb: Workbench, id: string, text: string, baseHash: string): string {
  const task = readTask(wb, id)
  if (task.hash !== baseHash) throw new ConflictError(tl('다른 곳에서 파일이 바뀌어 쓰지 않았음. 다시 읽어 주세요', 'Not written: the file was changed elsewhere. Read it again'), task.hash)
  const scan = scanSections(text)
  if (!scan.ok) throw new WorkbenchError(400, tl(`이 글은 작업의 절을 깹니다: ${scan.error}`, `This text breaks the sections of the task: ${scan.error}`))
  return saveTask(wb, task, (content) => {
    const { body, eol } = frontMatter(content)!
    return content.slice(0, content.length - body.length) + lf(text).split('\n').join(eol)
  }).hash
}
