/**
 * 작업 제안 카드의 「수정」 창 (12/26 피드백 19:15): 카드와 같은 칸을 채워서 연다. 「만들기」가 고친 값으로 바로 만들고, 닫으면 카드가 남는다.
 * 카드의 물음에서 열면 커서가 그 칸에 있다. 적던 값은 닫아도 남고 카드에 답하면 지운다 (AgentTaskCard.tsx).
 * 적는 동안 같은 제목의 새 카드가 오면 창은 열린 채 새 카드의 것이 되고, 고친 칸은 그대로 남는다 (carryEdit)
 */
import { useEffect, useRef, useState } from 'react'
import type { TaskDraft } from '@rw/core/contract/taskCard'
import type { TaskCardItem } from './AgentTaskCard'
import { t } from './i18n'
import { useKept } from './keptEdit'
import { Banner } from './parts/Banner'
import { Button } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { VoiceArea } from './parts/VoiceArea'
import { SendBox } from './parts/SendArea'
import { RefsField } from './RefsField'
import { carryEdit, draftOf, editOf, editReady, openField, TASK_FIELDS, type TaskField } from './taskCardFields'

const ROWS: Partial<Record<TaskField['key'], number>> = { task: 4 }

export function AgentTaskEdit({ it, scope, focus, busy, fail, onCreate, onClose }: {
  it: TaskCardItem; scope: string; focus: TaskField['key']; busy: boolean; fail: string; onCreate(d: TaskDraft): void; onClose(): void
}) {
  const [edit, setEdit] = useKept(scope, 'task', editOf(it.draft), carryEdit)
  // 한 번 보인 칸은 비워도 사라지지 않는다
  const [shown, setShown] = useState<TaskField['key'][]>([])
  // 적는 동안 새 카드가 대신해 값이나 물음이 생긴 칸도 보인다 (보이지 않는 글로 만들지 않게)
  const more = TASK_FIELDS.filter((f) => !shown.includes(f.key) && openField(f, edit, it.asks)).map((f) => f.key)
  if (more.length) setShown([...shown, ...more])
  const [at, setAt] = useState(focus)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-field="${at}"] :is(textarea, input)`)
    el?.focus()
    el?.setSelectionRange(el.value.length, el.value.length)
  }, [at])
  const ready = editReady(edit) && !busy
  const create = () => { if (ready) onCreate(draftOf(edit)) }
  const rest = TASK_FIELDS.filter((f) => !shown.includes(f.key))
  return (
    <Dialog title={t('작업 고쳐서 만들기', 'Edit and create the task')} ui="작업 고쳐서 만들기" wide onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={!ready} title="⌘↵" data-ui="고친 작업 만들기" onClick={create}>{t('만들기', 'Create')}</Button>
    </>}>
      <SendBox className="tk-form" onSend={create}>
        {fail && <Banner danger>{fail}</Banner>}
        <div ref={box} className="tk-form">
          {TASK_FIELDS.filter((f) => shown.includes(f.key)).map((f) => {
            const { key } = f, ask = it.asks?.find((a) => a.field === key)
            const top = <>
              <span>{f.name}{f.hint && <> <em>{f.hint}</em></>}</span>
              {ask && <span className="ac-task-ask" data-ui="작업 칸의 물음">{t('에이전트가 묻습니다', 'The agent asks')}: {ask.q}</span>}
            </>
            // 참고 자료 칸은 안에 단추가 있어 label로 싸지 않는다
            if (key === 'refs') return <div key={key} className="field" data-field={key}>{top}<RefsField rid={it.rid} label={f.name} value={edit.refs} onChange={(refs) => setEdit((e) => ({ ...e, refs }))} /></div>
            const set = (v: string) => setEdit((e) => ({ ...e, [key]: v }))
            return <label key={key} className="field" data-field={key}>{top}
              {key === 'title' ? <input value={edit.title} maxLength={80} onChange={(e) => set(e.target.value)} /> : <VoiceArea rows={ROWS[key] ?? 2} grow aria-label={f.name} rid={it.rid} value={edit[key]} onText={set} />}
            </label>
          })}
        </div>
        {rest.length > 0 && <div className="ac-task-more">
          <span className="muted">{t('더 적을 수 있는 것', 'You can also add')}</span>
          <div>{rest.map((f) => <Button key={f.key} sm type="button" data-ui="작업 칸 더하기" onClick={() => { setShown((s) => [...s, f.key]); setAt(f.key) }}>＋ {f.name}</Button>)}</div>
        </div>}
      </SendBox>
    </Dialog>
  )
}
