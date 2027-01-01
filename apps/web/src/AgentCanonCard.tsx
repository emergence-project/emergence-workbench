/**
 * 정본 후보 카드 「정본으로 옮길까요?」 (명세 156 PR 3, 서버 agentCanonCard.ts). 프로젝트 대화가 canon_propose로 연다.
 * 근거 넷(잘 안 바뀜 · 빈틈 없음 · 혼자 읽힘 · 같은 내용의 정본)을 보이고, 사용자가 받을 주제를 고른다. 에이전트는 답하지 못한다.
 * 같은 카드가 대화(입력란 위)와 노트 위에 있다. 한 곳에서 답하면 다른 곳에서도 사라진다.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { canonApi, ConflictError, type CanonCard as CanonCardItem, type ChatItem } from './api'
import { ASK_FOCUS, AskFrame, Choices } from './AgentAskFrame'
import { AskBox, AskHead } from './AgentAskParts'
import { errorOf } from './AgentChatParts'
import { MOVE_REVIEWED, TopicPick, useCanonRefresh } from './canon'
import { t } from './i18n'
import { CardLabel } from './parts/Card'
import { Facts } from './parts/Facts'
import { TextButton } from './parts/Button'
import { qk } from './queries'
import { go, href } from './router'

export type { CanonCardItem }
export const canonCardPending = (it: ChatItem): it is CanonCardItem => it.kind === 'canon' && !it.answer
const ASKS = () => t('정본으로 옮길까요?', 'Move to canon?')

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function CanonCardSpot({ it }: { it: CanonCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{ASKS()} · {it.title}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

const DONE: Record<NonNullable<CanonCardItem['answer']>, (it: CanonCardItem) => string> = {
  moved: (it) => t(`「${it.to}」의 정본으로 옮김`, `Moved to the canon of ${it.to}`),
  merging: (it) => t(`정본 「${it.same?.title}」에 합치기를 맡김`, `Asked to merge into "${it.same?.title}"`),
  dropped: () => t('옮기지 않음', 'Not moved'),
  withdrawn: () => t('새 카드로 바뀜', 'Replaced by a newer card'),
}

/** onNote = 그 노트 위의 카드: 노트로 가는 링크를 두지 않는다 */
export function CanonCard({ chat, it, dock, pager, onNote }: { chat: string; it: CanonCardItem; dock?: boolean; pager?: ReactNode; onNote?: boolean }) {
  const client = useQueryClient(), refresh = useCanonRefresh(it.rid)
  const [topic, setTopic] = useState(it.topic ?? '')
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState('')
  if (it.answer) {
    return <AskFrame dock={dock} kind="permit" done ui="정본 후보 카드" className="ac-fbcard" top={<>
      <CardLabel>{DONE[it.answer](it)}</CardLabel>
      <a className="kcard-m" href={href({ page: 'part', rid: it.rid, file: it.file })}>{it.title}</a>
    </>} />
  }
  const tell = (answer: 'move' | 'merge' | 'drop') => {
    setBusy(true); setWarn('')
    void canonApi.answer(chat, answer === 'move' ? { card: it.id, answer, topic } : { card: it.id, answer }).then((c) => {
      client.setQueryData(qk.agentChat(chat), c); refresh()
    }).catch((e: unknown) => setWarn(e instanceof ConflictError
      ? t('카드가 열린 뒤 본문이 바뀌어 옮기지 않았습니다. 노트를 다시 읽고, 노트의 ⋯ 「옮기기…」에서 「옮기고 확인함」으로 옮겨 주세요', 'Not moved: the text changed after this card opened. Read the note again, then use "Move…" in its ⋯ menu and press "Move and mark reviewed"')
      : errorOf(e))).finally(() => setBusy(false))
  }
  const open = (file: string, title: string) => <TextButton inherit type="button" className="in-text" onClick={() => go({ page: 'part', rid: it.rid, file })}>{title}</TextButton>
  return (
    <AskFrame dock={dock ?? onNote} kind="permit" done={false} ui="정본 후보 카드" className="ac-fbcard ac-infocard" top={<AskHead kind="offer" q={ASKS()} pager={pager} />}>
      <AskBox label={onNote ? undefined : it.project} ui="정본 후보">
        {!onNote && <p className="canon-one"><b>{open(it.file, it.title)}</b></p>}
        <Facts>
          <dt>{t('잘 안 바뀜', 'Stable')}</dt><dd>{it.why.stable}</dd>
          <dt>{t('빈틈 없음', 'No gaps')}</dt><dd>{it.why.complete}</dd>
          <dt>{t('혼자 읽힘', 'Reads alone')}</dt><dd>{it.why.alone}</dd>
          <dt>{t('같은 내용의 정본', 'Same content')}</dt><dd>{it.same ? <>{open(it.same.file, it.same.title)} · {it.same.why}</> : <span className="muted">{t('찾지 못함', 'None found')}</span>}</dd>
        </Facts>
        <TopicPick rid={it.rid} value={topic} onChange={setTopic} disabled={busy} />
      </AskBox>
      {warn && <p className="error-text ac-info-warn" role="alert" data-ui="정본 후보 카드 알림">{warn}</p>}
      <Choices busy={busy} choices={[
        { label: MOVE_REVIEWED(), ui: '옮기고 확인함', disabled: !topic, run: () => tell('move') },
        ...(it.same ? [{ label: t('있는 정본에 합치기', 'Merge into that note'), ui: '있는 정본에 합치기', run: () => tell('merge') }] : []),
        { label: t('옮기지 않기', 'Do not move'), ui: '정본으로 옮기지 않기', run: () => tell('drop') },
      ]} />
    </AskFrame>
  )
}

/** 이 프로젝트에서 답을 기다리는 후보 카드 */
export const useCanonCards = (rid: string, on = true) => useQuery({ queryKey: qk.canonCards(rid), queryFn: () => canonApi.cards(rid), enabled: on }).data ?? []

/** 노트 위의 후보 카드 */
export function NoteCanonCard({ rid, file }: { rid: string; file: string }) {
  const found = useCanonCards(rid).find((x) => x.card.file === file)
  return found ? <div className="canon-note"><CanonCard key={found.card.id} chat={found.chat} it={found.card} onNote /></div> : null
}
