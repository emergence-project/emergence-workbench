/**
 * 프로젝트 정보 제안 카드 「프로젝트 정보를 바꿀까요?」 (12/23 피드백 09:12, 사용자 승인 시안 project-edit-propose, 서버 agentInfoCard.ts).
 * 프로젝트 대화가 project_info_propose로 연다. 바꿀 칸을 「변경 전 | 변경 후」로 보인다(ChangeBox.tsx, 12/26): 1 바꾸기 · 2 수정 · 3 바꾸지 않기 · 4 의견 쓰기(12/28, AgentOpinion.tsx). 에이전트와 중앙은 답하지 못한다.
 * 저장은 누른 뒤 이 화면이 프로젝트 수정 창과 같은 길로 한다(infoCard.ts). 카드가 열린 뒤 다른 곳에서 바뀐 칸이 있으면 쓰지 않고 카드에 알린다.
 */
import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { InfoCard as InfoCardItem, InfoPatch } from '@rw/core/contract/projectInfoCard'
import { infoFieldsOf, infoLeft, infoMoved, type InfoField } from '@rw/core/contract/projectInfoValues'
import { agentChatsApi, api, type ChatItem, type ResearchListItem, type ResearchSummary } from './api'
import { ASK_FOCUS, AskFrame, askScope, Choices } from './AgentAskFrame'
import { AskHead, AskWhy } from './AgentAskParts'
import { useOpinion } from './AgentOpinion'
import { cardFigurePreview } from './cardImageReference'
import { Changed, ChangeBox, useProposal } from './ChangeBox'
import { PROJECT_COLOR_LABEL, projectColor } from './format'
import { t } from './i18n'
import { applyInfo, INFO_LABEL, movedText, readInfo, type InfoStore } from './infoCard'
import { CardLabel } from './parts/Card'
import { Tag } from './parts/Tag'
import { ProjectEditDialog } from './ProjectEditDialog'
import { ProjectIntro } from './ProjectIntro'
import { PROJECT_KIND_LABEL, PROJECT_STATE_LABEL } from './projectProfile'
import { qk } from './queries'
import { href } from './router'
import type { RowChat } from './rowChat'

export type { InfoCardItem }
export const infoCardPending = (it: ChatItem): it is InfoCardItem => it.kind === 'info' && !it.answer

const ASKS = () => t('프로젝트 정보를 바꿀까요?', 'Change the project info?')
const none = () => t('없음', 'None')
const names = (it: InfoCardItem) => infoFieldsOf(it.next).map((f) => INFO_LABEL[f]).join(' · ')

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function InfoCardSpot({ it }: { it: InfoCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{ASKS()} · {it.project} · {names(it)}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

/** 짧은 칸의 값 */
function value(p: InfoPatch, f: InfoField): ReactNode {
  switch (f) {
    case 'title': return p.title
    case 'kind': return p.kind && PROJECT_KIND_LABEL[p.kind]
    case 'fields': return p.fields?.length ? p.fields.map((x) => <Tag key={x} label>{x}</Tag>) : none()
    case 'state': return p.state && PROJECT_STATE_LABEL[p.state]
    case 'image': return p.image ? cardFigurePreview(p.image)?.name ?? p.image.split('/').pop() : none()
    case 'color': return p.color ? PROJECT_COLOR_LABEL[p.color] : t('자동', 'Auto')
    case 'question': return p.question
    case 'summary': return p.summary || none()
    case 'folders': return p.folders?.length ? <span className="ac-info-lines">{p.folders.map((x) => <span key={x}>{x}</span>)}</span> : none()
  }
}

/** 한쪽: 이름은 늘, 설명(목록 · 수식 · 링크를 그린다)과 나머지 칸은 바꿀 때만 */
function Pane({ it, v }: { it: InfoCardItem; v: InfoPatch }) {
  const rows = infoFieldsOf(it.next).filter((f) => f !== 'title' && f !== 'question')
  return <>
    <Changed name="title" short className="ac-change-name">{v.title ?? it.project}</Changed>
    {it.next.question !== undefined && <Changed name="question" className="ac-change-text">{v.question ? <ProjectIntro rid={it.rid} text={v.question} /> : <span className="muted">{t('설명 없음', 'No description')}</span>}</Changed>}
    {rows.length > 0 && <dl className="pp-fields ac-change-fields">{rows.map((f) => <Fragment key={f}><dt>{INFO_LABEL[f]}</dt><dd><Changed name={f} short className="ac-info-value">{value(v, f)}</Changed></dd></Fragment>)}</dl>}
  </>
}

/** 수정 창을 열 때 새로 읽은 것 */
interface Editing { summary: ResearchSummary; listed: ResearchListItem; all: ResearchListItem[]; note?: string }

export function InfoCard({ chat, it, onError, dock, pager }: { chat: RowChat; it: InfoCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode }) {
  const { client, busy, warn, setWarn, run, tell } = useProposal<'changed' | 'drop' | 'say'>(chat, it.id, (answer, edited, note) => agentChatsApi.infoCard(chat.id, it.id, answer, edited, note), onError)
  const opinion = useOpinion({
    scope: askScope(chat.id, it.id), busy, send: (note) => run(() => tell('say', false, note)),
    hint: t('↑는 의견만 보냅니다. 프로젝트 정보는 그대로이고 에이전트가 다시 제안합니다. 바꾸기나 바꾸지 않기를 누르면 의견도 함께 갑니다.', '↑ sends only the comment. The project info stays the same and the agent proposes again. Change or Do not change sends the comment with it.'),
  })
  const [editing, setEditing] = useState<Editing | null>(null)
  const saved = useRef(false)
  // 수정 창이 rapi가 바뀔 때마다 다시 읽으므로 한 번만 만든다
  const rapi = useMemo(() => api.research(it.rid), [it.rid])
  const list = () => client.fetchQuery({ queryKey: qk.researches, queryFn: () => api.researches(), staleTime: 0 })
  const refresh = () => { for (const queryKey of [qk.researches, qk.summary(it.rid), qk.project(it.rid)]) void client.invalidateQueries({ queryKey }) }
  const store: InfoStore = {
    rapi,
    listed: async () => (await list()).researches.find((r) => r.id === it.rid),
    setProfile: (patch) => api.setProfile(it.rid, patch),
  }
  const change = () => run(async () => {
    try {
      const moved = await applyInfo(it, store)
      if (moved.length) { setWarn(t(`${movedText(moved)}. 덮어쓰지 않았습니다. 「수정」에서 확인하고 저장해 주세요`, `${movedText(moved)}. Nothing was overwritten. Check it in Edit and save`)); return }
    } finally { refresh() } // 한쪽만 저장된 채 멈춰도 화면은 새 값으로
    await tell('changed', false, opinion.note)
  })
  /** 「수정」: 프로젝트 수정 창을 제안한 값으로 채워 연다 */
  const edit = () => run(async () => {
    const [summary, all, { cur }] = await Promise.all([rapi.summary(), list(), readInfo(store)])
    const listed = all.researches.find((r) => r.id === it.rid)
    if (!listed) throw new Error(t('프로젝트 목록에 없는 프로젝트입니다', 'This project is not on the project list'))
    const moved = infoMoved(it, cur)
    saved.current = false
    setEditing({ summary, listed, all: all.researches, ...(moved.length && { note: t(`${movedText(moved)}. 저장하면 여기 보이는 값으로 바뀝니다`, `${movedText(moved)}. Saving writes the values shown here`) }) })
  })
  /** 수정 창이 닫힘: 저장했을 때만 카드에 답한다 */
  const closed = () => {
    setEditing(null)
    if (!saved.current) return
    refresh()
    run(async () => { const { cur } = await readInfo(store); await tell('changed', infoFieldsOf(infoLeft(it.next, cur)).length > 0, opinion.note) })
  }

  if (it.answer) {
    return <AskFrame dock={dock} kind="permit" done ui="프로젝트 정보 카드" className="ac-fbcard" top={<>
      <CardLabel>{it.answer === 'changed' ? (it.edited ? t('고쳐서 프로젝트 정보를 바꿈', 'Edited and changed the project info') : t('프로젝트 정보를 바꿈', 'Changed the project info')) : it.answer === 'withdrawn' ? t('새 카드로 바뀜', 'Replaced by a newer card') : it.answer === 'said' ? t('의견을 보냄', 'Sent a comment') : t('프로젝트 정보를 바꾸지 않음', 'Did not change the project info')}</CardLabel>
      <a className="kcard-m" data-ui="바꾼 프로젝트 보기" title={it.why} href={href({ page: 'overview', rid: it.rid })}>{it.project} · {names(it)}</a>
    </>} />
  }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="프로젝트 정보 카드" className="ac-fbcard ac-infocard" top={<AskHead kind="offer" q={ASKS()} pager={pager} />}>
      <AskWhy>{it.why}</AskWhy>
      <ChangeBox label={`${t('홈', 'Home')} › ${it.project}`} ui="바꿀 프로젝트 정보" before={<Pane it={it} v={it.now} />} after={<Pane it={it} v={it.next} />} />
      {warn && <p className="error-text ac-info-warn" role="alert" data-ui="프로젝트 정보 카드 알림">{warn}</p>}
      {opinion.box}
      <Choices busy={busy}
        choices={[
          { label: t('바꾸기', 'Change'), ui: '프로젝트 정보 바꾸기 버튼', run: change },
          { label: t('수정', 'Edit'), ui: '프로젝트 정보 수정하기 버튼', left: true, run: edit },
          { label: t('바꾸지 않기', 'Do not change'), ui: '프로젝트 정보 바꾸지 않기 버튼', run: () => run(() => tell('drop', false, opinion.note)) },
          opinion.choice,
        ]} />
      {/* 카드는 떠 있는 상자 안이라 창은 body에 (위치가 카드에 묶이지 않게) */}
      {editing && createPortal(
        <ProjectEditDialog rapi={rapi} summary={editing.summary} listed={editing.listed} all={editing.all} pc={projectColor(it.rid)}
          draft={{ id: it.id, values: it.next, ...(editing.note && { note: editing.note }) }}
          onProfile={async (patch) => { await api.setProfile(it.rid, patch); saved.current = true }}
          onChanged={refresh} onSaved={() => { saved.current = true }} onDone={closed} />, document.body)}
    </AskFrame>
  )
}
