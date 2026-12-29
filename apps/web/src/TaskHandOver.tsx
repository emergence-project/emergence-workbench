import { useState } from 'react'
import type { HandedTask } from '@rw/core/contract/agentChats'
import type { TaskV2 } from '@rw/core/contract/tasks'
import type { Task } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { TextButton } from './parts/Button'
import { cardClass } from './parts/Card'
import { RefChips } from './RefsField'
import { RepoPathContext } from './repoPaths'
import { go } from './router'

export type Task2 = Task & { v2: TaskV2 }
export const isTask2 = (x: Task | undefined): x is Task2 => !!x?.v2

/** 대화의 첫 말 위에 접혀 있는 「맡긴 작업」: 펼치면 그때 보낸 1절 · 참고 자료 · 의견. 맡길 내용 카드로 연 지난 대화(12/23–12/26)에만 있다: 지금은 하위 대화가 작업 파일에서 읽는다 */
export function HandedCard({ rid, task }: { rid: string; task: HandedTask }) {
  const [open, setOpen] = useState(false)
  return (
    <li className={cardClass({ line: !open, className: 'ac-card ho-handed' })} data-ui="맡긴 작업">
      <button type="button" className="ac-bar-line" aria-expanded={open} onClick={() => setOpen(!open)}><span className="kcard-ico" aria-hidden>{Icon.task}</span><span className="ac-bar-text">{t('맡긴 작업', 'Task handed over')} · {task.title}</span><span className="muted">{open ? t('접기', 'Hide') : '›'}</span></button>
      {open && <div className="ho-sent">
        {task.plan.trim() && <RepoPathContext.Provider value={{ rid }}><MemoText text={task.plan} /></RepoPathContext.Provider>}
        {task.references.length > 0 && <div><b>{t('참고 자료', 'References')}</b><RefChips rid={rid} list={task.references} /></div>}
        {!!task.opinions?.length && <div className="ho-said"><b>{t('함께 보낸 의견', 'Comments sent along')}</b>{task.opinions.map((o) => <div key={o.id}><span className="mono">{o.id}</span> · {o.text}</div>)}</div>}
        <div><TextButton type="button" onClick={() => go({ page: 'task', rid, task: task.id })}>{t('작업 문서 열기 ›', 'Open the task document ›')}</TextButton></div>
      </div>}
    </li>
  )
}
