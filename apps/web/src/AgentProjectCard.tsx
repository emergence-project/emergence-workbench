/**
 * 프로젝트 제안 카드 (12/14 피드백 14:38, 서버 agentProjectCard.ts, 시안 https://claude.ai/artifact/MzJmnbLHn3dWcK8RLLCvJx).
 * 피드백 카드(AgentFeedbackCard.tsx)와 같은 틀(AskFrame) · 같은 고치기 칸(.ac-fbcard-field)을 쓴다: 1 만들기 · 2 수정하기 · 3 만들지 않기.
 * 「만들기」는 등록 창의 「새로 만들기」와 같은 길(newProject, POST /api/researches/new)로 만들고, 만든 프로젝트 id를 카드에 알린다.
 * 그러면 앱이 그 프로젝트의 대화를 열어 제안을 넘기고, 카드는 프로젝트 · 대화로 가는 한 줄로 접힌다.
 */
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, newProject, type Chat, type ChatItem } from './api'
import { useCmdEnter } from './cmdEnter'
import { t } from './i18n'
import { qk } from './queries'
import { href } from './router'
import { errorOf } from './AgentChatParts'
import { ASK_FOCUS, AskFrame, Choices } from './AgentChatItems'
import { CardActions, CardLabel, CardTurn } from './parts/Card'
import { Button, TextButton } from './parts/Button'

export type ProjectCardItem = Extract<ChatItem, { kind: 'project' }>
type Draft = ProjectCardItem['proj']

/** 아직 답할 프로젝트 제안 카드 */
export const projectCardPending = (it: ChatItem): it is ProjectCardItem => it.kind === 'project' && !it.answer

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 (FeedbackCardSpot과 같은 꼴) */
export function ProjectCardSpot({ it }: { it: ProjectCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{t('프로젝트를 만들까요?', 'Create this project?')} · {it.proj.title}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

/** 카드 글 (만들 곳 · 목표) */
function Facts({ p }: { p: Draft }) {
  return (
    <dl className="ac-plan-box ac-projcard-facts">
      <dt>{t('만들 곳', 'Location')}</dt><dd className="mono">{p.parent}</dd>
      {p.goal && <><dt>{t('목표', 'Goal')}</dt><dd>{p.goal}</dd></>}
    </dl>
  )
}

export function ProjectCard({ chat, it, onError, dock, pager }: { chat: Chat; it: ProjectCardItem; onError(m: string): void; dock?: boolean; pager?: React.ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<Draft | undefined>()
  const answer = async (a: 'made' | 'drop', edit?: Draft) => {
    setBusy(true)
    try {
      const p = edit ?? it.proj
      const rid = a === 'made' ? (await newProject({ title: p.title, parent: p.parent, ...(p.goal && { question: p.goal }) })).id : undefined
      if (rid) void client.invalidateQueries({ queryKey: qk.researches })
      client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.projectCard(chat.id, it.id, a, rid, edit))
      setDraft(undefined)
    } catch (e) { onError(errorOf(e)) } finally { setBusy(false) }
  }
  const ready = !!draft && !!draft.title.trim() && !!draft.parent.trim()
  const makeEdited = () => { if (draft && ready && !busy) void answer('made', { title: draft.title.trim(), parent: draft.parent.trim(), ...(draft.goal?.trim() && { goal: draft.goal.trim() }) }) }
  const sendKey = useCmdEnter(makeEdited)

  if (it.answer) {
    const made = it.answer === 'made'
    return (
      <AskFrame dock={dock} kind="permit" done ui="프로젝트 제안 카드" className="ac-fbcard ac-projcard"
        top={<>
          <CardLabel>{made ? (it.edited ? t('고쳐서 프로젝트를 만듦', 'Edited and created the project') : t('프로젝트를 만듦', 'Created the project')) : it.answer === 'withdrawn' ? t('에이전트가 거둠', 'Withdrawn by the agent') : t('만들지 않음', 'Not created')}</CardLabel>
          {made && it.rid
            ? <a className="kcard-m" data-ui="만든 프로젝트 보기" href={href({ page: 'overview', rid: it.rid })}>{it.proj.title}</a>
            : <span className="kcard-m">{it.proj.title}</span>}
          {made && it.kid && <CardActions><TextButton data-ui="프로젝트 대화 열기" href={href({ page: 'agent', id: it.kid })}>{t('프로젝트 대화 열기', 'Open the project conversation')}</TextButton></CardActions>}
        </>} />
    )
  }
  if (draft) {
    const field = (label: string, key: 'title' | 'parent' | 'goal', ui: string, mono?: boolean) => (
      <label className="ac-fbcard-field"><span>{label}</span>
        <input className={mono ? 'mono' : undefined} autoFocus={key === 'title'} value={draft[key] ?? ''} maxLength={key === 'parent' ? 500 : key === 'goal' ? 300 : 120} data-ui={ui} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
      </label>
    )
    return (
      <AskFrame dock={dock} kind="permit" done={false} ui="프로젝트 제안 카드" className="ac-fbcard ac-projcard"
        top={<><CardTurn /><CardLabel>{t('프로젝트 제안 수정', 'Edit the proposal')}</CardLabel>{pager && <CardActions>{pager}</CardActions>}</>}>
        <div className="ac-fbcard-form" onCompositionEnd={sendKey.onCompositionEnd} onKeyDown={(e) => { if (!sendKey.onKeyDown(e) && !e.nativeEvent.isComposing && e.key === 'Escape') { e.preventDefault(); setDraft(undefined) } }}>
          {field(t('제목', 'Title'), 'title', '프로젝트 카드 제목')}
          {field(t('만들 곳', 'Location'), 'parent', '프로젝트 카드 만들 곳', true)}
          {field(t('목표', 'Goal'), 'goal', '프로젝트 카드 목표')}
        </div>
        <div className="ac-card-row"><span className="sp" />
          <Button sm data-ui="프로젝트 카드 수정 취소" disabled={busy} onClick={() => setDraft(undefined)}>{t('취소', 'Cancel')}</Button>
          <Button sm data-ui="고친 프로젝트 만들기" data-tip="⌘↵" disabled={busy || !ready} onClick={makeEdited}>{t('만들기', 'Create')}</Button>
        </div>
      </AskFrame>
    )
  }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="프로젝트 제안 카드" className="ac-fbcard ac-projcard"
      top={<>
        <CardTurn /><CardLabel>{t('프로젝트를 만들까요?', 'Create this project?')}</CardLabel>
        <span className="kcard-m">{it.proj.title}</span>
        {pager && <CardActions>{pager}</CardActions>}
      </>}>
      <Facts p={it.proj} />
      <Choices busy={busy}
        choices={[
          { label: t('만들기', 'Create'), ui: '프로젝트 만들기 버튼', run: () => void answer('made') },
          { label: t('수정하기', 'Edit'), ui: '프로젝트 수정하기 버튼', run: () => setDraft({ ...it.proj }) },
          { label: t('만들지 않기', 'Do not create'), ui: '프로젝트 만들지 않기 버튼', run: () => void answer('drop') },
        ]} />
    </AskFrame>
  )
}
