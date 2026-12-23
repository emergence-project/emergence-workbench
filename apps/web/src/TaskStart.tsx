import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { convertedTask, endsConverted, LIBRARY_RID } from '@rw/core'
import type { TaskStart } from '@rw/core/contract/tasks'
import { useChatSettings, useNewChatAccount } from './AgentPick'
import { agentOf } from './agentKind'
import { ConflictError, tasksApi, type CommentEntry, type NewTask, type Task, type TaskNext, type Topic } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { ModelPick } from './ModelPick'
import { Banner } from './parts/Banner'
import { Button, TextButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { ListArea } from './parts/ListArea'
import { Select } from './parts/Select'
import { SendBox } from './parts/SendArea'
import { useTopicList, useTaskScan } from './projectQueries'
import { qk } from './queries'
import { go } from './router'
import { nextGoal, taskTitleOf } from './taskStartText'
import { draftMap } from './unsent'

/**
 * 사용자가 작업을 만들어 새 대화에 맡기는 창과 단추 (명세 108 PR 2, 형식 2를 켠 저장소만).
 * 「작업 추가」 · 4절 「새 작업으로 ›」 · 기록의 「작업으로 전환 ›」이 같은 창(TaskStartDialog)이고, 있는 작업은 「새 대화에 맡기기」(HandOverDialog)다.
 */

/** 맡기는 창들이 함께 쓰는 고르기 (블록 맡기기 plugins/verification/HandOver.tsx도). first = 작업 머리말의 agent. 대화는 작업 파일이 있는 이 컴퓨터에서 열리니 이 컴퓨터의 설정을 보인다 */
export function useStart(rid: string, first?: string): { pick: ReactNode; start: TaskStart } {
  const [settings, change, picked] = useChatSettings('project', true, first ? agentOf(first) : undefined)
  const acc = useNewChatAccount(settings.agent, 'project', change)
  return {
    pick: <ModelPick settings={{ ...settings, ...acc.shown }} rid={rid} onSettings={acc.onSettings} />,
    // 고른 칸만 보낸다: 나머지는 서버가 대화 종류별 설정에서 정한다 (새 대화와 같다)
    start: { agent: agentOf(settings.agent), ...(picked.model && { model: picked.model }), ...(picked.effort && { effort: picked.effort }), ...(acc.picked && { account: acc.picked }) },
  }
}

export const failText = (e: unknown) => e instanceof ConflictError ? `${e.message} ${t('닫고 새 내용을 본 뒤 다시 하세요.', 'Close this, look at the new content, and try again.')}` : e instanceof Error ? e.message : String(e)

export type StartFrom = { task: Task; index: number; next: TaskNext } | { record: { target: string; id: string }; text: string }
/** 창을 Esc · 바깥 누르기로 닫아도 적던 것이 남게: 만드는 곳마다 하나, 만들면 지운다 */
const kept = draftMap<Required<Pick<NewTask, 'title' | 'task'>> & { topic: string; end: string; refs: string }>()

export function TaskStartDialog({ rid, from, onClose }: { rid: string; from?: StartFrom; onClose(): void }) {
  const client = useQueryClient()
  const topics: Topic[] = useTopicList(rid).data ?? []
  const key = !from ? rid : 'record' in from ? `${rid}/${from.record.target}/${from.record.id}` : `${rid}/${from.task.id}/${from.index}`
  const [f, setF] = useState(() => kept.get(key) ?? (!from ? { title: '', topic: '', task: '', end: '', refs: '' }
    : 'record' in from ? { title: taskTitleOf(from.text), topic: '', task: from.text, end: '', refs: '' }
      : { title: taskTitleOf(from.next.task), topic: from.task.topic ?? '', task: nextGoal(from.next), end: from.next.endCondition ?? '', refs: '' }))
  const [first] = useState(f)
  const set = (x: Partial<typeof f>) => setF((now) => ({ ...now, ...x }))
  useEffect(() => { if (f !== first) kept.set(key, f) }, [f, first, key])
  const { pick, start } = useStart(rid, from && 'task' in from ? from.task.agent : undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = !!f.title.trim() && !!f.task.trim()
  const submit = async () => {
    if (!ready || busy) return
    setBusy(true); setError(null)
    const input: NewTask = {
      title: f.title.trim(), task: f.task.trim(), start, ...(f.topic && { topic: f.topic }), ...(f.end.trim() && { endCondition: f.end.trim() }),
      references: f.refs.split('\n').map((x) => x.trim()).filter(Boolean), ...(from && 'record' in from && { record: from.record }),
    }
    try {
      const api = tasksApi(rid)
      const made = from && 'task' in from ? (await api.next(from.task.id, { i: from.index, action: 'start', edit: input, baseHash: from.task.hash })).started : await api.create(input)
      kept.delete(key)
      void client.invalidateQueries({ queryKey: qk.agentChats })
      if (from && 'record' in from) void client.invalidateQueries({ queryKey: qk.records(rid) })
      await client.invalidateQueries({ queryKey: qk.tasks(rid) })
      onClose()
      flash(t('작업을 만들고 새 대화에 맡겼습니다', 'Task created and handed to a new conversation'))
      if (made) go({ page: 'task', rid, task: made.id })
    } catch (e) { setError(failText(e)); setBusy(false) }
  }
  const head = from && 'record' in from ? t('작업으로 전환', 'Turn into a task') : from ? t('새 작업으로', 'Start as a new task') : t('작업 추가', 'Add task')
  return (
    <Dialog title={head} ui="작업 추가" wide onClose={onClose} footer={<>
      {pick}
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={!ready || busy} onClick={() => void submit()} title="⌘↵">{t('만들고 맡기기', 'Create and hand over')}</Button>
    </>}>
      <SendBox className="tk-form" onSend={() => void submit()}>
        {error && <Banner danger>{error}</Banner>}
        <label className="field"><span>{t('제목', 'Title')} <em>{t('작업 문서와 새 대화의 제목이 됩니다', 'Becomes the title of the task document and the conversation')}</em></span><input autoFocus value={f.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></label>
        <label className="field"><span>{t('주제', 'Topic')} <em>{t('선택', 'Optional')}</em></span>
          <Select value={f.topic} onChange={(e) => set({ topic: e.target.value })}><option value="">{t('없음', 'None')}</option>{topics.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select></label>
        <label className="field"><span>{t('목표', 'Goal')}</span><ListArea rows={3} value={f.task} onText={(task) => set({ task })} /></label>
        <label className="field"><span>{t('끝낼 조건', 'End condition')} <em>{t('선택', 'Optional')}</em></span><ListArea rows={2} value={f.end} placeholder={t('비우면 에이전트가 제안하고 내가 확인합니다', 'Leave empty: the agent proposes one and you confirm it')} onText={(end) => set({ end })} /></label>
        <label className="field"><span>{t('참고 자료', 'References')} <em>{t('선택 · 에이전트가 먼저 읽을 노트 · 논문 · 폴더, 한 줄에 하나', 'Optional · notes, papers, or folders the agent reads first, one per line')}</em></span><textarea rows={2} value={f.refs} onChange={(e) => set({ refs: e.target.value })} /></label>
      </SendBox>
    </Dialog>
  )
}

/** 「새 대화에 맡기기」: 무엇을 보내는지 보이고 에이전트를 고른다. opinions = 전달하지 못한 의견 수 */
export function HandOverDialog({ rid, task, opinions, onClose }: { rid: string; task: Task; opinions: number; onClose(): void }) {
  const client = useQueryClient()
  const { pick, start } = useStart(rid, task.agent)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    if (busy) return
    setBusy(true); setError(null)
    try {
      await tasksApi(rid).handOver(task.id, { start })
      void client.invalidateQueries({ queryKey: qk.agentChats })
      await client.invalidateQueries({ queryKey: qk.tasks(rid) })
      onClose()
      flash(t('새 대화에 맡겼습니다', 'Handed to a new conversation'))
    } catch (e) { setError(failText(e)); setBusy(false) }
  }
  return (
    <Dialog title={t('새 대화에 맡기기', 'Hand to a new conversation')} onClose={onClose} footer={<>
      {pick}
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy} onClick={() => void submit()}>{t('맡기기', 'Hand over')}</Button>
    </>}>
      {error && <Banner danger>{error}</Banner>}
      <div><b>{task.title}</b></div>
      <div className="muted">{opinions ? t(`1절과 전달하지 못한 의견 ${opinions}건을 새 대화에 보냅니다.`, `Sends section 1 and ${opinions} undelivered ${opinions === 1 ? 'comment' : 'comments'} to a new conversation.`) : t('1절을 새 대화에 보냅니다.', 'Sends section 1 to a new conversation.')}</div>
    </Dialog>
  )
}

/** 4절 다음 일 한 줄 끝의 단추: 시작하지 않았으면 「새 작업으로 ›」, 시작했으면 그 작업으로 */
export function NextStart({ rid, task, index, next, canStart }: { rid: string; task: Task; index: number; next: TaskNext; canStart: boolean }) {
  const [open, setOpen] = useState(false)
  const started = next.started
  if (started) return <TextButton type="button" data-ui="시작한 작업" onClick={() => go({ page: 'task', rid, task: started })}>{t('시작한 작업 ›', 'Started task ›')}</TextButton>
  if (next.dropped || !canStart) return null
  return <>
    <TextButton muted type="button" data-ui="새 작업으로" onClick={() => setOpen(true)}>{t('새 작업으로 ›', 'Start as a new task ›')}</TextButton>
    {open && <TaskStartDialog rid={rid} from={{ task, index, next }} onClose={() => setOpen(false)} />}
  </>
}

/**
 * 내가 쓴 질문 · 지시 기록의 작업 줄 (C8): 전환 전에는 「작업으로 전환 ›」, 뒤에는 그 작업의 링크와 자동 처리를 멈춘 표시.
 * 전환한 작업 파일이 지워졌으면 다시 전환할 수 있다. 대화가 일하는 중(live)이면 전환하지 않는다
 */
export function RecordTask({ rid, target, record: c, live }: { rid: string; target: string; record: CommentEntry; live: boolean }) {
  const mine = !c.by && (c.kind === '질문' || c.kind === '지시') && rid !== LIBRARY_RID
  const scan = useTaskScan(rid, mine).data
  const [open, setOpen] = useState(false)
  if (!mine || !scan) return null
  const id = convertedTask(c), task = id ? scan.tasks.find((x) => x.id === id) : undefined
  if (task) return <div className="td-line" data-ui="전환한 작업">
    <TextButton type="button" onClick={() => go({ page: 'task', rid, task: task.id })}>{t(`작업 「${task.title}」 ›`, `Task "${task.title}" ›`)}</TextButton>
    {endsConverted(c) && <span className="muted">{t('전환함 · 자동 처리 멈춤', 'Turned into a task · automatic handling stopped')}</span>}
  </div>
  if (!scan.format2 || c.state === '끝냄' || live) return null
  return <div className="td-line">
    <TextButton muted type="button" data-ui="작업으로 전환" onClick={() => setOpen(true)}>{t('작업으로 전환 ›', 'Turn into a task ›')}</TextButton>
    {c.kind === '지시' && <span className="muted">{t('새 지시는 만들 수 없음 · 읽기 · 답하기 · 끝내기는 그대로', 'New instructions cannot be made · reading, replying and closing still work')}</span>}
    {/* 카드를 누르면 그 자리로 가므로, 창 안에서 누른 것이 카드로 올라가지 않게 한다 */}
    {open && createPortal(<div onClick={(e) => e.stopPropagation()}><TaskStartDialog rid={rid} from={{ record: { target, id: c.id }, text: c.body.trim() || c.quote?.trim() || '' }} onClose={() => setOpen(false)} /></div>, document.body)}
  </div>
}
