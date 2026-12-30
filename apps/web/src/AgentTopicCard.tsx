/**
 * 주제 제안 카드 「주제를 바꿀까요?」 (12/25 피드백 18:59, 사용자 승인 시안 topic-card-a2, 서버 agentTopicCard.ts).
 * 프로젝트 대화가 topic_propose로 연다. 이름과 설명을 「변경 전 | 변경 후」로 보인다: 1 바꾸기 · 2 수정 · 3 바꾸지 않기. 에이전트와 중앙은 답하지 못한다.
 * 저장은 누른 뒤 이 화면이 주제 수정 창과 같은 길로 한다(topicCard.ts). 카드가 열린 뒤 다른 곳에서 바뀐 칸이 있으면 쓰지 않고 카드에 알린다.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { TopicCard as TopicCardItem } from '@rw/core/contract/topicCard'
import { topicFieldsOf, topicLeft, topicMoved, topicValues, type TopicValues } from '@rw/core/contract/topicCardValues'
import type { TopicsOverview } from '@rw/core/contract/notes'
import { agentChatsApi, notesApi, type ChatItem } from './api'
import { ASK_FOCUS, AskFrame, Choices } from './AgentAskFrame'
import { AskHead, AskWhy } from './AgentAskParts'
import { Changed, ChangeBox, useProposal } from './ChangeBox'
import { useConceptMacros } from './conceptMacros'
import { projectColor } from './format'
import { t } from './i18n'
import { CardLabel } from './parts/Card'
import { descriptionLines, MathText } from './parts/cardParts'
import { qk } from './queries'
import { href } from './router'
import { applyTopic, readTopic, topicMovedText, topicNames } from './topicCard'
import { TopicEditDialog } from './TopicEditDialog'
import type { RowChat } from './rowChat'

export type { TopicCardItem }
export const topicCardPending = (it: ChatItem): it is TopicCardItem => it.kind === 'topic' && !it.answer

const ASKS = () => t('주제를 바꿀까요?', 'Change this topic?')
const GONE = () => t('이 주제가 지워져 바꿀 수 없습니다', 'This topic was deleted, so it cannot be changed')

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function TopicCardSpot({ it }: { it: TopicCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{ASKS()} · {it.now.title} · {topicNames(it)}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

/** 한쪽: 이름은 늘, 설명은 바꿀 때만. 그리지 못하는 수식도 빼지 않는다: 저장될 글을 그대로 보인다 */
function Pane({ v, text }: { v: TopicValues; text: boolean }) {
  const macros = useConceptMacros(), rows = descriptionLines(v.description)
  return <>
    <Changed name="title" short className="ac-change-name">{v.title}</Changed>
    {text && <Changed name="description" className="ac-change-text rs-desc-text">
      {rows.length ? rows.map((l, i) => <div key={i} className={l.bullet ? 'b' : ''}><MathText text={l.text} macros={macros} /></div>) : <span className="muted">{t('설명 없음', 'No description')}</span>}
    </Changed>}
  </>
}

/** 수정 창을 열 때 새로 읽은 것 */
interface Editing { topic: TopicsOverview['topics'][number]; hash: string; note?: string }

export function TopicCard({ chat, it, onError, dock, pager }: { chat: RowChat; it: TopicCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode }) {
  const { client, busy, warn, setWarn, run, tell } = useProposal(chat, it.id, (answer, edited) => agentChatsApi.topicCard(chat.id, it.id, answer, edited), onError)
  const [editing, setEditing] = useState<Editing | null>(null)
  const store = useMemo(() => notesApi(it.rid), [it.rid])
  const refresh = () => { for (const queryKey of [qk.topics(it.rid), qk.summary(it.rid)]) void client.invalidateQueries({ queryKey }) }
  const change = () => run(async () => {
    const moved = await applyTopic(it, store).finally(refresh)
    if (moved === 'gone') { setWarn(GONE()); return }
    if (moved.length) { setWarn(t(`${topicMovedText(moved)}. 덮어쓰지 않았습니다. 「수정」에서 확인하고 저장해 주세요`, `${topicMovedText(moved)}. Nothing was overwritten. Check it in Edit and save`)); return }
    await tell('changed')
  })
  /** 「수정」: 주제 수정 창을 제안한 값으로 채워 연다 */
  const edit = () => run(async () => {
    const { topic, hash } = await readTopic(it, store)
    if (!topic) { setWarn(GONE()); return }
    const moved = topicMoved(it, topicValues(topic))
    setEditing({ topic, hash, ...(moved.length && { note: t(`${topicMovedText(moved)}. 저장하면 여기 보이는 값으로 바뀝니다`, `${topicMovedText(moved)}. Saving writes the values shown here`) }) })
  })
  /** 수정 창에서 저장함: 제안과 다르게 저장했으면 그렇게 알린다 */
  const edited = () => {
    setEditing(null)
    refresh()
    run(async () => {
      const { topic } = await readTopic(it, store)
      await tell('changed', !topic || topicFieldsOf(topicLeft(it.next, topicValues(topic))).length > 0)
    })
  }

  if (it.answer) {
    return <AskFrame dock={dock} kind="permit" done ui="주제 제안 카드" className="ac-fbcard" top={<>
      <CardLabel>{it.answer === 'changed' ? (it.edited ? t('고쳐서 주제를 바꿈', 'Edited and changed the topic') : t('주제를 바꿈', 'Changed the topic')) : it.answer === 'withdrawn' ? t('새 카드로 바뀜', 'Replaced by a newer card') : t('주제를 바꾸지 않음', 'Did not change the topic')}</CardLabel>
      <a className="kcard-m" data-ui="바꾼 주제 보기" title={it.why} href={href({ page: 'topic', rid: it.rid, tid: it.topic })}>{it.now.title} · {topicNames(it)}</a>
    </>} />
  }
  const text = it.next.description !== undefined
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="주제 제안 카드" className="ac-fbcard ac-infocard" top={<AskHead kind="offer" q={ASKS()} pager={pager} />}>
      <AskWhy>{it.why}</AskWhy>
      <ChangeBox label={`${it.project} › ${it.now.title}`} ui="바꿀 주제" before={<Pane v={it.now} text={text} />} after={<Pane v={{ ...it.now, ...it.next }} text={text} />} />
      {warn && <p className="error-text ac-info-warn" role="alert" data-ui="주제 제안 카드 알림">{warn}</p>}
      <Choices busy={busy}
        choices={[
          { label: t('바꾸기', 'Change'), ui: '주제 바꾸기 버튼', run: change },
          { label: t('수정', 'Edit'), ui: '주제 수정하기 버튼', left: true, run: edit },
          { label: t('바꾸지 않기', 'Do not change'), ui: '주제 바꾸지 않기 버튼', run: () => run(() => tell('drop')) },
        ]} />
      {/* 카드는 떠 있는 상자 안이라 창은 body에 (위치가 카드에 묶이지 않게) */}
      {editing && createPortal(
        <TopicEditDialog rid={it.rid} topic={editing.topic} hash={editing.hash} pc={projectColor(it.rid)} project={it.project}
          draft={{ id: it.id, values: it.next, ...(editing.note && { note: editing.note }) }} onClose={() => setEditing(null)} onSaved={edited} />, document.body)}
    </AskFrame>
  )
}
