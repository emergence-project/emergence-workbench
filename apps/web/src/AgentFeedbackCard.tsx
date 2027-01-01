/**
 * 피드백 카드 (12/1 사용자 결정 「중앙이 피드백을 올리기 전에 그 대화에서 카드로 묻기」, 서버 agentFeedbackCard.ts):
 * 중앙 대화가 남기려는 피드백을 허락 카드와 같은 카드 틀(AskFrame)로 보이고, 1 올리기 · 2 수정하기 · 3 올리지 않기로 답한다.
 * 2를 고르면 같은 카드가 고치기 칸(유형 · 위치 · 본문)으로 바뀌고, 「올리기」를 누르면 고친 글 그대로 올라간다.
 * 답한 카드는 한 줄로 접힌다: 올렸으면 누르면 피드백 화면의 그 항목으로.
 * 「올리기」를 누르기 전에는 피드백 파일에 아무것도 없다.
 * 바깥 사용자 앱(개인 저장소가 없고 새 이슈 주소가 있는 앱, 12/12 「브라우저로 열기」)에는 「GitHub에 올리기」가 더 있다: 카드 글로 이슈 초안을 만들어
 * 올릴 글 전부를 보이고(FeedbackSend.tsx IssueConfirm), 사용자가 거기서 「GitHub에 올리기」를 누르면 브라우저에 이슈 쓰기 화면을 열고 카드는 올리기로 답한다.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { roomName } from '@rw/core'
import { agentChatsApi, type Chat, type ChatItem } from './api'
import { useCmdEnter } from './cmdEnter'
import { shown, t } from './i18n'
import { VoiceArea } from './parts/VoiceArea'
import { qk } from './queries'
import { href } from './router'
import { like } from './store'
import { keptDrafts } from './unsent'
import { errorOf } from './AgentChatParts'
import { ASK_FOCUS, AskFrame, Choices } from './AgentAskFrame'
import { Card, CardLabel } from './parts/Card'
import { Icon } from './icons'
import { AskHead } from './AgentAskParts'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'
import { Button } from './parts/Button'
import { cardIssueDraft, IssueConfirm, useIssueBase } from './FeedbackSend'
import type { RowChat } from './rowChat'

export type FeedbackCardItem = Extract<ChatItem, { kind: 'feedback' }>
type Draft = FeedbackCardItem['fb']
const KINDS = ['수정', '질문', '제안'] as const

/** 아직 답할 피드백 카드 */
export const feedbackCardPending = (it: ChatItem): it is FeedbackCardItem => it.kind === 'feedback' && !it.answer

/** 고치던 글 (대화 · 카드마다): 다른 화면에 다녀와도 남고, 남아 있는 동안 저절로 하는 새로 고침을 미룬다 (unsent.ts) */
const drafts = keptDrafts<Draft>('feedback-card', like({ kind: '수정', target: '', text: '' }))
const keyOf = (chat: string, card: string) => `${chat}|${card}`
/**
 * 이 대화에서 더는 답할 카드가 아닌 것(다른 창에서 답함 · 새 중앙으로 옮겨짐 · 대화에서 없어짐)의 초안을 지운다 (12/1 검토):
 * 남아 있으면 이 창의 저절로 새로 고침이 끝없이 미뤄진다. 입력란 위 답할 카드(AgentAskDock.tsx)가 대화를 받을 때마다 부른다
 */
export function pruneFeedbackDrafts(chat: Pick<Chat, 'id' | 'items'>): void {
  const open = new Set(chat.items.filter(feedbackCardPending).map((it) => keyOf(chat.id, it.id)))
  for (const k of [...drafts.keys()]) if (k.startsWith(`${chat.id}|`) && !open.has(k)) drafts.delete(k)
}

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

export function FeedbackCard({ chat, it, onError, dock, pager }: { chat: RowChat; it: FeedbackCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const issueBase = useIssueBase()
  const [issue, setIssue] = useState(false)
  const key = keyOf(chat.id, it.id)
  const [draft, setDraftState] = useState<Draft | undefined>(() => (it.answer ? undefined : drafts.get(key)))
  const setDraft = (d: Draft | undefined) => { setDraftState(d); if (d) drafts.set(key, d); else drafts.delete(key) }
  // 답한 카드를 그릴 때 그 카드의 초안을 지운다 (다른 창에서 답했어도)
  const answered = !!it.answer
  useEffect(() => { if (answered) drafts.delete(key) }, [answered, key])
  const answer = async (a: 'file' | 'drop', edit?: Draft) => {
    setBusy(true)
    try {
      client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.feedbackCard(chat.id, it.id, a, edit))
      drafts.delete(key)
      if (a === 'file') void client.invalidateQueries({ queryKey: qk.feedback })
    } catch (e) { onError(errorOf(e)) } finally { setBusy(false) }
  }
  const ready = !!draft && !!draft.target.trim() && !!draft.text.trim()
  const fileEdited = () => { if (draft && ready && !busy) void answer('file', { kind: draft.kind, target: draft.target.trim(), text: draft.text.trim() }) }
  const sendKey = useCmdEnter(fileEdited)

  if (it.answer) {
    // 답한 뒤 접힌 한 줄 (카드 틀의 is-line): 올렸으면 위치를 누르면 피드백 화면의 그 항목으로
    const filed = it.answer === 'filed'
    return (
      <AskFrame dock={dock} kind="permit" done ui="피드백 카드" className="ac-fbcard"
        top={<>
          <CardLabel>{filed ? (it.edited ? t('고쳐서 피드백으로 올림', 'Edited and filed as feedback') : t('피드백으로 올림', 'Filed as feedback')) : it.answer === 'withdrawn' ? t('에이전트가 거둠', 'Withdrawn by the agent') : t('올리지 않음', 'Not filed')}</CardLabel>
          <Tag>{shown(it.fb.kind)}</Tag>
          {filed && it.key
            ? <a className="kcard-m" data-ui="올린 피드백 보기" href={href({ page: 'feedback', key: it.key })} title={t('피드백 화면에서 이 항목 보기', 'See this item on the Feedback screen')}>{it.fb.target}</a>
            : <span className="kcard-m">{it.fb.target}</span>}
        </>} />
    )
  }
  if (draft) {
    return (
      <AskFrame dock={dock} kind="permit" done={false} ui="피드백 카드" className="ac-fbcard"
        top={<AskHead kind="offer" q={t('피드백 고치기', 'Edit the feedback')} pager={pager} />}>
        <div className="ac-fbcard-form" onCompositionEnd={sendKey.onCompositionEnd} onKeyDown={(e) => { if (!sendKey.onKeyDown(e) && !e.nativeEvent.isComposing && e.key === 'Escape') { e.preventDefault(); setDraft(undefined) } }}>
          <div className="ac-fbcard-field"><span>{t('유형', 'Kind')}</span>
            <Segmented small role="radiogroup" aria-label={t('유형', 'Kind')}>
              {KINDS.map((k) => <button key={k} type="button" role="radio" className={draft.kind === k ? 'on' : ''} aria-checked={draft.kind === k} onClick={() => setDraft({ ...draft, kind: k })}>{shown(k)}</button>)}
            </Segmented>
          </div>
          <label className="ac-fbcard-field"><span>{t('위치', 'Where')}</span>
            <input value={draft.target} maxLength={200} data-ui="피드백 카드 위치" onChange={(e) => setDraft({ ...draft, target: e.target.value })} />
          </label>
          <label className="ac-fbcard-field"><span>{t('본문', 'Text')}</span>
            <VoiceArea rows={4} autoFocus aria-label={t('본문', 'Text')} value={draft.text} maxLength={4000} data-ui="피드백 카드 본문" onText={(v) => setDraft({ ...draft, text: v })} />
          </label>
        </div>
        <div className="ac-card-row ac-answers"><span className="sp" />
          <Button data-ui="피드백 카드 고치기 취소" disabled={busy} onClick={() => setDraft(undefined)}>{t('취소', 'Cancel')}</Button>
          <Button primary data-ui="고친 피드백 올리기" data-tip="⌘↵" disabled={busy || !ready} onClick={fileEdited}>{t('올리기', 'File it')}</Button>
        </div>
      </AskFrame>
    )
  }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="피드백 카드" className="ac-fbcard"
      top={<AskHead kind="offer" q={t('피드백으로 올릴까요?', 'File as feedback?')} pager={pager}
        // 방 참가자가 제안했으면 그 이름 (12/26), 에이전트가 답 전에 글을 고쳤으면 그것도 (feedback_revise, 12/14)
        src={[it.by && t(`${roomName(it.by)}가 제안`, `Suggested by ${roomName(it.by)}`), it.revised && t('에이전트가 고침', 'Revised by the agent')].filter(Boolean).join(' · ')} />}>
      {/* 내용 상자: 올라갈 피드백을 기록 카드 모양 그대로 (종류 · 유형 · 위치 / 본문) */}
      <Card wide className="ac-preview" data-ui="올릴 피드백"
        top={<><CardLabel icon={Icon.feedback}>{t('피드백', 'Feedback')}</CardLabel><Tag>{shown(it.fb.kind)}</Tag><span className="kcard-m">{it.fb.target}</span></>}>
        <div className="kcard-text ac-fbcard-text">{it.fb.text}</div>
      </Card>
      <Choices busy={busy}
        choices={[
          { label: t('올리기', 'File it'), ui: '피드백 올리기 버튼', run: () => void answer('file') },
          ...(issueBase ? [{ label: t('GitHub에 올리기', 'Post to GitHub'), ui: 'GitHub 이슈 올리기 버튼', run: () => setIssue(true) }] : []),
          { label: t('수정', 'Edit'), ui: '피드백 수정하기 버튼', left: true, run: () => setDraft({ ...it.fb }) },
          { label: t('올리지 않기', 'Do not file'), ui: '피드백 올리지 않기 버튼', run: () => void answer('drop') },
        ]} />
      {/* 카드는 떠 있는 상자 안이라 창은 body에 (위치가 카드에 묶이지 않게) */}
      {issue && issueBase && createPortal(<IssueConfirm base={issueBase} draft={cardIssueDraft(issueBase, it.fb)} onClose={() => setIssue(false)} onSent={() => void answer('file')} />, document.body)}
    </AskFrame>
  )
}
