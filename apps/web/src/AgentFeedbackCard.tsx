/**
 * 피드백 카드 (12/1 사용자 결정 「중앙이 피드백을 올리기 전에 그 대화에서 카드로 묻기」, 서버 agentFeedbackCard.ts):
 * 중앙 대화가 남기려는 피드백을 허락 카드와 같은 모양으로 보이고, 1 올리기 · 2 수정하기 · 3 올리지 않기로 답한다.
 * 2를 고르면 같은 카드가 고치기 칸(유형 · 위치 · 본문)으로 바뀌고, 「올리기」를 누르면 고친 글 그대로 올라간다.
 * 답한 카드는 한 줄로 접힌다: 올렸으면 누르면 피드백 화면의 그 항목으로.
 * 「올리기」를 누르기 전에는 피드백 파일에 아무것도 없다.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, type Chat, type ChatItem } from './api'
import { useCmdEnter } from './cmdEnter'
import { shown, t } from './i18n'
import { ListArea } from './ListArea'
import { qk } from './queries'
import { href } from './router'
import { draftMap } from './unsent'
import { errorOf } from './AgentChatParts'
import { ASK_FOCUS, Choices } from './AgentChatItems'

export type FeedbackCardItem = Extract<ChatItem, { kind: 'feedback' }>
type Draft = FeedbackCardItem['fb']
const KINDS = ['수정', '질문', '제안'] as const

/** 아직 답할 피드백 카드 */
export const feedbackCardPending = (it: ChatItem): it is FeedbackCardItem => it.kind === 'feedback' && !it.answer

/** 고치던 글 (카드마다): 다른 화면에 다녀와도 남고, 남아 있는 동안 저절로 하는 새로 고침을 미룬다 (unsent.ts) */
const drafts = draftMap<Draft>()

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function FeedbackCardSpot({ it }: { it: FeedbackCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{t('피드백으로 올릴까요?', 'File as feedback?')} · {it.fb.target}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

export function FeedbackCard({ chat, it, onError, dock, pager }: { chat: Chat; it: FeedbackCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [draft, setDraftState] = useState<Draft | undefined>(() => drafts.get(it.id))
  const setDraft = (d: Draft | undefined) => { setDraftState(d); if (d) drafts.set(it.id, d); else drafts.delete(it.id) }
  const Tag = dock ? 'div' : 'li'
  const answer = async (a: 'file' | 'drop', edit?: Draft) => {
    setBusy(true)
    try {
      client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.feedbackCard(chat.id, it.id, a, edit))
      drafts.delete(it.id)
      if (a === 'file') void client.invalidateQueries({ queryKey: qk.feedback })
    } catch (e) { onError(errorOf(e)) } finally { setBusy(false) }
  }
  const ready = !!draft && !!draft.target.trim() && !!draft.text.trim()
  const fileEdited = () => { if (draft && ready && !busy) void answer('file', { kind: draft.kind, target: draft.target.trim(), text: draft.text.trim() }) }
  const sendKey = useCmdEnter(fileEdited)

  if (it.answer) {
    const meta = <><span className="tag">{shown(it.fb.kind)}</span><span className="ac-fbcard-target">{it.fb.target}</span></>
    return (
      <Tag className="ac-card ac-fbcard done" data-ui="피드백 카드">
        {it.answer === 'filed' && it.key
          ? <a className="ac-card-head ac-fbcard-done" data-ui="올린 피드백 보기" href={href({ page: 'feedback', key: it.key })} title={t('피드백 화면에서 이 항목 보기', 'See this item on the Feedback screen')}><b>{it.edited ? t('고쳐서 피드백으로 올림', 'Edited and filed as feedback') : t('피드백으로 올림', 'Filed as feedback')}</b>{meta}</a>
          : <div className="ac-card-head ac-fbcard-done"><b>{it.answer === 'filed' ? t('피드백으로 올림', 'Filed as feedback') : t('올리지 않음', 'Not filed')}</b>{meta}</div>}
      </Tag>
    )
  }
  if (draft) {
    return (
      <Tag className="ac-card ac-fbcard wait" data-ui="피드백 카드">
        <div className="ac-card-head"><span className="turn-dot" aria-hidden /><b>{t('피드백 고치기', 'Edit the feedback')}</b><span className="sp" />{pager}</div>
        <div className="ac-fbcard-form" onCompositionEnd={sendKey.onCompositionEnd} onKeyDown={(e) => { if (!sendKey.onKeyDown(e) && !e.nativeEvent.isComposing && e.key === 'Escape') { e.preventDefault(); setDraft(undefined) } }}>
          <div className="ac-fbcard-field"><span>{t('유형', 'Kind')}</span>
            <div className="segmented small" role="radiogroup" aria-label={t('유형', 'Kind')}>
              {KINDS.map((k) => <button key={k} type="button" role="radio" className={draft.kind === k ? 'on' : ''} aria-checked={draft.kind === k} onClick={() => setDraft({ ...draft, kind: k })}>{shown(k)}</button>)}
            </div>
          </div>
          <label className="ac-fbcard-field"><span>{t('위치', 'Where')}</span>
            <input value={draft.target} maxLength={200} data-ui="피드백 카드 위치" onChange={(e) => setDraft({ ...draft, target: e.target.value })} />
          </label>
          <label className="ac-fbcard-field"><span>{t('본문', 'Text')}</span>
            <ListArea rows={4} autoFocus value={draft.text} maxLength={4000} data-ui="피드백 카드 본문" onText={(v) => setDraft({ ...draft, text: v })} />
          </label>
        </div>
        <div className="ac-card-row"><span className="sp" />
          <button className="btn sm" data-ui="피드백 카드 고치기 취소" disabled={busy} onClick={() => setDraft(undefined)}>{t('취소', 'Cancel')}</button>
          <button className="btn primary sm" data-ui="고친 피드백 올리기" data-tip="⌘↵" disabled={busy || !ready} onClick={fileEdited}>{t('올리기', 'File it')}</button>
        </div>
      </Tag>
    )
  }
  return (
    <Tag className="ac-card ac-fbcard wait" data-ui="피드백 카드">
      <div className="ac-card-head"><span className="turn-dot" aria-hidden /><b>{t('피드백으로 올릴까요?', 'File as feedback?')}</b><span className="sp" />{pager}</div>
      <div className="ac-fbcard-meta"><span className="tag">{shown(it.fb.kind)}</span><span className="ac-fbcard-target">{it.fb.target}</span></div>
      <div className="ac-fbcard-text">{it.fb.text}</div>
      <Choices busy={busy}
        choices={[
          { label: t('올리기', 'File it'), ui: '피드백 올리기 버튼', run: () => void answer('file') },
          { label: t('수정하기', 'Edit'), ui: '피드백 수정하기 버튼', run: () => setDraft({ ...it.fb }) },
          { label: t('올리지 않기', 'Do not file'), ui: '피드백 올리지 않기 버튼', run: () => void answer('drop') },
        ]} />
    </Tag>
  )
}
