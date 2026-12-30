/**
 * 프로젝트 제안 카드 (12/14 피드백 14:38, 서버 agentProjectCard.ts, 시안 https://claude.ai/artifact/MzJmnbLHn3dWcK8RLLCvJx).
 * 답할 카드의 새 틀(AgentAskParts.tsx, 12/15)로 만들 프로젝트를 홈 목록 한 줄과 새 폴더 한 줄로 미리 보인다: 1 만들기 · 2 수정 · 3 만들지 않기.
 * 「수정」은 카드 안 칸 대신 홈의 「프로젝트 등록」 창(RegisterDialog)을 이 제안으로 채워 연다. 거기서 만들면 그 프로젝트를 카드에 알린다.
 * 「만들기」는 등록 창의 「새로 만들기」와 같은 길(newProject, POST /api/researches/new)로 만들고, 만든 프로젝트 id를 카드에 알린다.
 * 그러면 앱이 그 프로젝트의 대화를 열어 제안을 넘기고, 카드는 프로젝트 · 대화로 가는 한 줄로 접힌다.
 */
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { folderNameOf } from '@rw/core'
import { agentChatsApi, api, newProject, type ChatItem } from './api'
import { t } from './i18n'
import { qk } from './queries'
import { href } from './router'
import { errorOf } from './AgentChatParts'
import { ASK_FOCUS, AskFrame, Choices } from './AgentAskFrame'
import { CardActions, CardLabel } from './parts/Card'
import { TextButton } from './parts/Button'
import { AskBox, AskHead, FolderLine } from './AgentAskParts'
import { PROJECT_KIND_LABEL } from './projectProfile'
import { ProjectMain } from './ProjectRowMain'
import { RegisterDialog } from './RegisterDialog'
import type { RowChat } from './rowChat'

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

/** 내용 상자: 만들 프로젝트를 홈 목록의 한 줄 모양 그대로, 그 아래 새로 생길 폴더 한 줄 */
function Preview({ p }: { p: Draft }) {
  const folder = `${p.parent.replace(/\/+$/, '')}/${folderNameOf(p.title)}`
  return (
    <AskBox label={t('홈 › 프로젝트', 'Home › Projects')} ui="만들 프로젝트">
      <div className="hp-row ac-proj-row"><ProjectMain id={p.title} title={p.title} kind={PROJECT_KIND_LABEL.research} question={p.goal} /></div>
      <FolderLine path={folder} tag={t('새 폴더', 'New folder')} />
    </AskBox>
  )
}

export function ProjectCard({ chat, it, onError, dock, pager }: { chat: RowChat; it: ProjectCardItem; onError(m: string): void; dock?: boolean; pager?: React.ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const list = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() })
  const answer = async (a: 'made' | 'drop') => {
    setBusy(true)
    try {
      const p = it.proj
      const rid = a === 'made' ? (await newProject({ title: p.title, parent: p.parent, ...(p.goal && { question: p.goal }) })).id : undefined
      if (rid) void client.invalidateQueries({ queryKey: qk.researches })
      client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.projectCard(chat.id, it.id, a, rid))
    } catch (e) { onError(errorOf(e)) } finally { setBusy(false) }
  }
  /** 등록 창에서 만들었으면: 만든 프로젝트를 카드에 알린다. 창에서 바꾼 제목 · 곳은 고친 제안으로 */
  const registered = async (rid: string) => {
    setBusy(true)
    try {
      const fresh = await client.fetchQuery({ queryKey: qk.researches, queryFn: () => api.researches() })
      const r = fresh.researches.find((x) => x.id === rid)
      // 목록에는 목표가 없어 제목 · 곳만 견준다 (목표는 제안 그대로 둔다)
      const made: Draft | undefined = r && { title: r.title, parent: r.path.replace(/\/[^/]+\/?$/, ''), ...(it.proj.goal && { goal: it.proj.goal }) }
      const edited = made && (made.title !== it.proj.title || made.parent !== it.proj.parent.replace(/\/+$/, '')) ? made : undefined
      client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.projectCard(chat.id, it.id, 'made', rid, edited))
    } catch (e) { onError(errorOf(e)) } finally { setBusy(false) }
  }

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
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="프로젝트 제안 카드" className="ac-fbcard ac-projcard"
      top={<AskHead kind="offer" q={t('새 프로젝트를 만들까요?', 'Create a new project?')} pager={pager} />}>
      <Preview p={it.proj} />
      <Choices busy={busy}
        choices={[
          { label: t('만들기', 'Create'), ui: '프로젝트 만들기 버튼', run: () => void answer('made') },
          // 수정은 홈의 「프로젝트 등록」 창을 이 제안으로 채워 연다 (12/15 사용자 결정: 카드 안 칸 대신 앱의 등록 도구)
          { label: t('수정', 'Edit'), ui: '프로젝트 수정하기 버튼', left: true, run: () => setEditing(true) },
          { label: t('만들지 않기', 'Do not create'), ui: '프로젝트 만들지 않기 버튼', run: () => void answer('drop') },
        ]} />
      {/* 카드는 떠 있는 상자 안이라 창은 body에 (위치가 카드에 묶이지 않게) */}
      {editing && createPortal(
        <RegisterDialog sandbox={list.data?.sandbox} single draft={{ title: it.proj.title, parent: it.proj.parent, ...(it.proj.goal && { goal: it.proj.goal }) }}
          onClose={() => setEditing(false)} onRegistered={(rid) => { setEditing(false); void registered(rid) }} />, document.body)}
    </AskFrame>
  )
}
