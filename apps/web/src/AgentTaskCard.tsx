/**
 * 작업 제안 카드 「작업을 만들까요?」 (12/26 피드백 19:15, 사용자 승인 시안 task-propose-final, 서버 agentTaskCard.ts).
 * 프로젝트의 주 대화가 task_propose로 연다. 카드 하나가 작업 하나다: 1 만들기 · 2 수정 · 3 만들지 않기. 에이전트와 중앙은 답하지 못한다.
 * 만들기는 서버가 카드의 답과 함께 한 번에 한다. 작업만 생기고 대화는 열리지 않는다. 실패하면 카드가 남고 까닭을 보인다.
 */
import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { TaskCard as TaskCardItem, TaskCardAnswerBody } from '@rw/core/contract/taskCard'
import { agentChatsApi, type Chat, type ChatItem } from './api'
import { ASK_FOCUS, askScope, AskFrame, Choices } from './AgentAskFrame'
import { AskHead } from './AgentAskParts'
import { errorOf } from './AgentChatParts'
import { AgentTaskEdit } from './AgentTaskEdit'
import { t } from './i18n'
import { forgetKept, hasKept } from './keptEdit'
import { MemoText } from './memo'
import { CardLabel } from './parts/Card'
import { qk } from './queries'
import { RefChips } from './RefsField'
import { href } from './router'
import { shownFields, type TaskField } from './taskCardFields'

export type { TaskCardItem }
export const taskCardPending = (it: ChatItem): it is TaskCardItem => it.kind === 'newtask' && !it.answer

/**
 * 화면에서 카드를 가리키는 이름: 같은 제목의 새 카드가 옛 카드를 대신하면(서버 taskAsk, withdrawn) 그 줄기의 첫 카드 번호다.
 * 그래서 대신해도 열린 「수정」 창과 적던 글이 남고, 답한 카드에서 줄기가 끊겨 그 고침은 같은 제목의 다음 카드로 이어지지 않는다.
 * 대화의 줄만 보고 정하므로 답이 어디서 언제 끝났든 같다
 */
export function taskCardRoot(items: readonly ChatItem[], it: TaskCardItem): string {
  let root: string | undefined
  for (const x of items) {
    if (x.kind !== 'newtask' || x.draft.title !== it.draft.title) continue
    if (x.id === it.id) break
    root = x.answer === 'withdrawn' ? root ?? x.id : undefined
  }
  return root ?? it.id
}
/** 새 카드가 대신한 카드면 그 새 카드의 번호 */
export function taskCardAfter(items: readonly ChatItem[], id: string | null): string | undefined {
  const old = items.find((x): x is TaskCardItem => x.kind === 'newtask' && x.id === id && x.answer === 'withdrawn')
  return old && items.filter(taskCardPending).find((x) => taskCardRoot(items, x) === taskCardRoot(items, old))?.id
}
/** 만들었거나 만들지 않기로 한 카드의 남은 고침을 지운다. 다른 창 · 기기에서 답했으면 이 창은 여기서야 안다 (AgentAskDock.tsx가 대화를 받을 때마다) */
export function pruneTaskEdits(chat: Chat): void {
  for (const x of chat.items) if (x.kind === 'newtask' && (x.answer === 'created' || x.answer === 'dropped')) forgetKept(askScope(chat.id, taskCardRoot(chat.items, x)))
}

const ASKS = () => t('작업을 만들까요?', 'Create this task?')

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function TaskCardSpot({ it }: { it: TaskCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{ASKS()} · {it.draft.title}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

const doneLabel = (it: TaskCardItem) =>
  it.answer === 'created' ? (it.edited ? t('고쳐서 작업을 만듦', 'Edited and created the task') : t('작업을 만듦', 'Created the task'))
    : it.answer === 'withdrawn' ? t('새 카드로 바뀜', 'Replaced by a newer card') : t('작업을 만들지 않음', 'Did not create the task')

export function TaskCard({ chat, it, dock, pager }: { chat: Chat; it: TaskCardItem; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const scope = askScope(chat.id, taskCardRoot(chat.items, it))
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState('')
  /** 「수정」 창을 열었으면 커서를 둘 칸 */
  const [editing, setEditing] = useState<TaskField['key'] | null>(null)
  const answer = async (b: TaskCardAnswerBody) => {
    setBusy(true); setFail('')
    try {
      client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.taskCard(chat.id, b))
      forgetKept(scope)
      setEditing(null)
      if (b.answer === 'create') void client.invalidateQueries({ queryKey: qk.tasks(it.rid) })
    } catch (e) { setFail(errorOf(e)) } finally { setBusy(false) }
  }
  const edit = (at: TaskField['key']) => { setFail(''); setEditing(at) }

  if (it.answer) {
    const title = it.title ?? it.draft.title
    return <AskFrame dock={dock} kind="permit" done ui="작업 제안 카드" className="ac-fbcard" top={<>
      <CardLabel>{doneLabel(it)}</CardLabel>
      {it.task ? <a className="kcard-m" data-ui="만든 작업 보기" href={href({ page: 'task', rid: it.rid, task: it.task })}>{title}</a> : <span className="kcard-m">{title}</span>}
    </>} />
  }
  const value = (key: TaskField['key']): ReactNode => {
    if (key === 'title') return <b>{it.draft.title}</b>
    if (key === 'refs') return it.draft.refs?.length ? <RefChips list={it.draft.refs} rid={it.rid} /> : null
    const text = it.draft[key]
    return text ? <MemoText text={text} /> : null
  }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="작업 제안 카드" className="ac-fbcard ac-infocard" top={<AskHead kind="offer" q={ASKS()} pager={pager} />}>
      <div className="ac-well" data-ui="제안한 작업">
        <div className="ac-task-fields">
          {shownFields(it.draft, it.asks).map(({ key, name }) => {
            const ask = it.asks?.find((a) => a.field === key)
            return <div key={key} className="ac-task-f">
              <span className="muted">{name}</span>
              <div>{value(key)}
                {ask && <button type="button" className="ac-task-ask" data-ui="작업 물음에 답하기" disabled={busy} onClick={() => edit(key)}>
                  <span>{t('에이전트가 묻습니다', 'The agent asks')}: {ask.q}</span><span className="muted">{t('답하기 ›', 'Answer ›')}</span>
                </button>}
              </div>
            </div>
          })}
        </div>
      </div>
      {fail && !editing && <p className="error-text ac-info-warn" role="alert" data-ui="작업 제안 카드 알림">{fail}</p>}
      <Choices busy={busy}
        choices={[
          // 고치다 닫은 글이 있으면 버리지 않고 그 글이 담긴 창을 연다
          { label: t('만들기', 'Create'), ui: '작업 만들기 버튼', run: () => hasKept(scope) ? edit('title') : void answer({ card: it.id, answer: 'create' }) },
          { label: t('수정', 'Edit'), ui: '작업 고치기 버튼', left: true, run: () => edit('title') },
          { label: t('만들지 않기', 'Do not create'), ui: '작업 만들지 않기 버튼', run: () => void answer({ card: it.id, answer: 'drop' }) },
        ]} />
      {/* 카드는 떠 있는 상자 안이라 창은 body에 (위치가 카드에 묶이지 않게) */}
      {editing && createPortal(<AgentTaskEdit it={it} scope={scope} focus={editing} busy={busy} fail={fail} onClose={() => setEditing(null)} onCreate={(draft) => void answer({ card: it.id, answer: 'create', draft })} />, document.body)}
    </AskFrame>
  )
}
