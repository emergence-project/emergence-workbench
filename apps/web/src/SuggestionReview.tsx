import { LIBRARY_RID } from '@rw/core'
import { isInfo } from '@rw/core/contract/conceptInfo'
import { InfoText } from './ConceptInfoDiff'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { agentEditsApi, type EditSuggestion } from './api'
import { paintChange } from './diffPaint'
import { openChatInSidebar } from './agentPanelOpen'
import { Card, CardAct, CardActions, CardLabel, CardThread, CardTurn } from './parts/Card'
import { bumpPending, load, noteTarget, type CommentTarget } from './Comments'
import { conceptTarget } from './commentStore'
import { ComposeBox } from './parts/Conversation'
import { Icon } from './icons'
import { MoreMenu } from './parts/MoreMenu'
import { AgentTag } from './parts/NameTag'
import { openRight } from './noteScreen'
import type { RenderOptions } from './ObsidianMarkdown'
import { renderNote } from './noteRender'
import { editAsset } from './editRender'
import { qk } from './queries'
import { newText } from './reviewItems'
import { href } from './router'
import { showSuggestionSpot } from './suggestionView'
import { str } from './store'
import { keptDrafts } from './unsent'
import { t } from './i18n'
import { TextButton } from './parts/Button'

/** 개념노트 제안의 범위 (GET /api/agent-edits?scope=library) */
export const LIBRARY_SCOPE = 'library'

/** 적다 만 의견 (제안 id → 글): 칸을 닫거나 다른 문서로 가도 남고, 저절로 하는 새로 고침이 지우지 않는다 (unsent.ts) */
export const opinions = keptDrafts('suggestion', str)

/** 의견을 남길 기록 대상: 개념노트는 라이브러리의 concept-<id>, 노트는 그 프로젝트의 노트 기록. 기록을 붙이지 않는 노트는 null */
export function recordPlace(s: EditSuggestion): { rid: string; target: CommentTarget } | null {
  if (s.target.kind === 'task') return null
  if (s.target.kind === 'concept') return { rid: LIBRARY_RID, target: conceptTarget(s.target.id, s.title) }
  const target = noteTarget(s.target.file, s.title)
  return target && { rid: s.target.rid, target }
}

/** 시:분 (오늘 안의 맡을 시간) */
const clock = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/**
 * 제안의 판단 카드 (12/1 「카드 통일」 다 갈래, 시안 8절): 내가 쓴 문단을 에이전트가 바꾸자고 한 것 하나.
 * 상단줄 = 차례 점 · 「제안」 · 덧붙임(문단 · 내가 적은 정보) … 댓글 · 승인 · ⋯(거절).
 * 본문줄 = 한 상자에 붙은 바뀐 줄 둘: − 바꿀 글(빨강 기호) · + 새 글(청록 기호). 기호 칸은 세로 선으로 나누고 기호는 칸 가운데 (12/28). 댓글 입력란은 상자 아래 「ㄴ」으로. 바뀐 낱말이나 문장만 분홍 · 초록으로 칠하고, 모두 새로 쓴 글만 줄째 칠한다. 하단줄 = 쓴 에이전트 · 이유 · 시각.
 * 승인을 눌러야 파일에 쓴다(내 이름 + 에이전트 Co-Authored-By로 커밋). 거절은 제안만 지운다(이력에 남지 않는다).
 * 댓글(12/1 사용자 결정, 12/28에 「의견 보내기」에서 수정 검토와 같은 이름으로): 의견이 그 제안을 만든 에이전트 대화로 가고, 그 에이전트가 같은 문단의 새 제안으로 바꾼다(「대화 보기 ›」).
 * 그 대화가 없으면(앱 밖 에이전트 · 예전 제안) 의견이 그 문단의 질문 기록으로 남고 이 컴퓨터의 에이전트가 한 번 고쳐 쓴다(「기록 보기 ›」).
 * 그 대화가 만들 때 정한 시간(기본 30분) 안에 의견을 맡지 않으면 맡음이 풀려 같은 한 번짜리 실행이 맡는다(12/8 #928). 기다리는 동안 그 시각을 적는다.
 * 쓰는 동안 「다시 제안 중…」이 보이고 승인은 막힌다(거절은 된다). 못 바꿨으면 까닭이 카드에 남고 제안은 예전 글 그대로다.
 * 이름은 12/1에 「받기 · 버리기」에서 「승인 · 거절」로 바꿨다(보이는 말만. data-ui와 API의 take는 그대로).
 * 본문과 떨어진 에이전트 대화의 카드라 번호가 없다. 번호는 문서 옆의 「수정 검토」 칸(ReviewPane.tsx)과 본문에 있다 (12/27). 왼쪽 「수정 검토」 화면은 카드 대신 ReviewNote.tsx의 줄을 쓴다 (12/28)
 */
export function SuggestionCard({ s, rid, options }: { s: EditSuggestion; rid: string; options: RenderOptions }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const [opinion, setOpinion] = useState<string | null>(() => opinions.get(s.id) ?? null)
  /** 의견을 보낸 뒤 목록이 revising을 알려 오기 전까지: 서버가 답한 그 제안 (의견이 간 대화 reviseChat이 여기 있다) */
  const [sent, setSent] = useState<EditSuggestion | null>(null)
  // LaTeX 노트는 수정 검토의 다른 곳처럼 원문 그대로 보인다: 마크다운으로 그리면 명령이 깨진다
  const tex = s.target.kind === 'note' && s.target.file.endsWith('.tex')
  const asset = editAsset(s.target)
  const text = (md: string) => (tex ? <pre className="ae-text">{md}</pre> : <div className="ob-md ns-text" dangerouslySetInnerHTML={{ __html: renderNote(md, options, asset, undefined, md, true) }} />)
  const before = useMemo(() => text(s.before), [s.before, options, tex]) // eslint-disable-line react-hooks/exhaustive-deps -- text는 이 셋과 바뀌지 않는 대상만 쓴다
  /** 개념노트의 새 글이면 붙을 자리의 문단 없이 그 글만 (12/28) */
  const added = newText(s)
  const after = useMemo(() => text(added ?? s.after), [added, s.after, options, tex]) // eslint-disable-line react-hooks/exhaustive-deps -- 위와 같다
  /** 개념노트의 정보 한 칸을 바꾸자는 제안 (12/23) */
  const info = isInfo(s.before)
  const diff = useRef<HTMLDivElement>(null)
  // 바뀐 낱말(많이 바뀌었으면 문장)만 칠하고 줄 전체의 칠은 끈다 (12/27). 글이 바뀌면 지우고 다시 칠한다
  useLayoutEffect(() => {
    const root = diff.current
    const from = root?.querySelector('.kcard-diff-del > :last-child'), to = root?.querySelector('.kcard-diff-add > :last-child')
    if (!root || !from || !to || info) return
    const undo = paintChange(from, to)
    if (!undo) return
    root.classList.add('by-word')
    return () => { root.classList.remove('by-word'); undo() }
  }, [before, after, info])
  const place = useMemo(() => recordPlace(s), [s])
  const write = (text: string | null) => { if (text) opinions.set(s.id, text); else opinions.delete(s.id); setOpinion(text) }
  // 개념노트의 제안은 어느 화면에서 정하든 라이브러리 범위의 목록이다 (프로젝트 탭에서 연 개념노트 포함)
  const refresh = () => {
    void client.invalidateQueries({ queryKey: qk.agentEdits(s.target.kind === 'concept' ? LIBRARY_SCOPE : rid) })
    if (s.target.kind === 'task') void client.invalidateQueries({ queryKey: qk.tasks(rid) })
  }
  const decide = async (take: boolean) => {
    setBusy(true); setFail(null)
    try {
      await agentEditsApi.decideSuggestion(s.id, take)
      opinions.delete(s.id)
      refresh()
    } catch (e) { setFail(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const send = async () => {
    const text = opinion?.trim()
    if (!text || !(place || s.chat)) return
    setBusy(true); setFail(null)
    try {
      const r = await agentEditsApi.sendOpinion(s.id, text)
      // 의견을 기록에 남겼으면 다시 읽는다: 원래 대화가 없으면 질문 기록, 있으면 그 대화로 보내고 메모 기록 (12/8 #928)
      if (r.file && place) { void load(place.rid, place.target.target, true); bumpPending() }
      write(null); setSent(r.suggestion)
      refresh()
    } catch (e) { setFail(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  // 새 글이 왔거나(시각이 바뀜) 다시 제안이 끝났으면 「보냄」 표시를 거둔다
  useEffect(() => { if (s.revising || s.reviseError) setSent(null) }, [s.revising, s.reviseError])
  const now = revisingNow(s, sent), revising = !!now.revising
  return (
    <Card kind="suggest" className="ns-card" data-ui="제안" data-ui-item={s.section ?? s.title}
      top={<>
        <CardTurn />
        <CardLabel>{t('제안', 'Suggestion')}</CardLabel>
        <span className="kcard-m">{info ? t('내가 적은 정보', 'Your info') : t('문단', 'Paragraph')}</span>
        <CardActions>
          {/* 정보의 제안은 본문에 자리가 없다. 작업의 제안은 그 절 바로 아래에 있다 */}
          {!info && s.target.kind !== 'task' && <CardAct icon={Icon.gotoSpot} label={t('노트에서 이 자리로', 'Go to this spot in the note')} data-ui="노트에서 이 자리로" onClick={() => showSuggestionSpot(s.id, s.target, s.before)} />}
          {(place || s.chat) && <CardAct icon={Icon.comment} label={t('댓글', 'Comment')} data-ui="제안 의견" aria-expanded={opinion !== null} disabled={busy || revising}
            tip={t('댓글: 에이전트가 읽고 다시 제안합니다', 'Comment: the agent reads it and revises the suggestion')} onClick={() => setOpinion(opinion === null ? opinions.get(s.id) ?? '' : null)} />}
          <CardAct icon={Icon.approve} label={t('승인', 'Approve')} data-ui="제안 받기" disabled={busy || revising} tip={t('승인: 이 글을 파일에 씁니다', 'Approve: writes this text into the file')} onClick={() => void decide(true)} />
          <MoreMenu small items={[{ label: t('거절', 'Reject'), ui: '제안 버리기', disabled: busy, onClick: () => void decide(false) }]} />
        </CardActions>
      </>}
      bottom={<>
        <span className="record-by">{s.by ? <AgentTag by={s.by} /> : t('에이전트', 'Agent')}</span>
        {s.reason && <span className="ns-why">{s.reason}</span>}
        <span className="kcard-when">{when(s.at)}</span>
      </>}>
      <div className="kcard-diff" data-ui="제안 바뀐 줄" ref={diff}>
        {info ? <>
          <div className="kcard-diff-del"><span className="kcard-diff-sign" role="img" aria-label={t('바꿀 글', 'Text to replace')}>−</span><InfoText text={s.before} other={s.after} side="del" /></div>
          <div className="kcard-diff-add"><span className="kcard-diff-sign" role="img" aria-label={t('새 글', 'New text')}>+</span><InfoText text={s.after} other={s.before} side="add" /></div>
        </> : <>
        {s.before && added === undefined && <div className="kcard-diff-del"><span className="kcard-diff-sign" role="img" aria-label={t('바꿀 글', 'Text to replace')}>−</span>{before}</div>}
        {s.after
          ? <div className="kcard-diff-add"><span className="kcard-diff-sign" role="img" aria-label={t('새 글', 'New text')}>+</span>{after}</div>
          : <p className="muted ns-none">{t('이 문단을 지우자는 제안', 'Suggests removing this paragraph')}</p>}
        </>}
      </div>
      {opinion !== null && !revising && <CardThread><div className="kcard-thread-say rvp-reply" data-ui="제안 의견 칸"><div className="kcard-thread-head" />
        <ComposeBox value={opinion} onChange={(v) => write(v)} focus placeholder={t('에이전트에게 답하기', 'Answer the agent')}
          send={{ onSend: () => void send(), disabled: busy || !opinion.trim() }} />
      </div></CardThread>}
      <ReviseLine s={now} rid={rid} />
      {fail && <p className="error-text">{fail}</p>}
    </Card>
  )
}

/** 의견을 보낸 뒤(sent = 서버가 답한 그 제안) 목록이 알려 오기 전까지도 다시 제안하는 중으로 본다 */
export const revisingNow = (s: EditSuggestion, sent: EditSuggestion | null): EditSuggestion =>
  (sent && sent.at === s.at && !s.revising && !s.reviseError ? { ...s, revising: true, ...(sent.reviseChat && { reviseChat: sent.reviseChat }), ...(sent.reviseUntil && { reviseUntil: sent.reviseUntil }), ...(sent.reviseWaiting && { reviseWaiting: true }) } : s)

/** 에이전트가 답을 쓰는 동안에도 사용자가 고친 글은 저장한다. 제안 그대로인 글은 곧 바뀔 수 있어 승인처럼 막는다 (12/28) */
export const canSaveNow = (s: EditSuggestion | null | undefined, text: string): boolean => !s?.revising || text.trim() !== s.after.trim()

/** 답을 쓰는 동안 저장 단추 옆의 한 줄: 저장하면 제안이 끝나므로 답을 어디서 보는지 알린다 */
export function SaveWhileAnswering({ s, text }: { s: EditSuggestion | null | undefined; text: string }) {
  if (!s?.revising) return null
  return <span className="t-meta" data-ui="답 쓰는 중 저장 안내" role="status">{!canSaveNow(s, text)
    ? t('에이전트가 답을 쓰는 중입니다. 글을 고치면 저장할 수 있습니다.', 'The agent is answering. You can save once you change the text.')
    : s.reviseChat ? t('저장하면 에이전트의 답은 대화에서 볼 수 있습니다.', 'After you save, the agent\'s answer is in the conversation.')
      : t('저장하면 에이전트의 답은 이 문서의 기록에서 볼 수 있습니다.', 'After you save, the agent\'s answer is in this document\'s records.')}</span>
}

/** 의견을 보낸 제안의 지금: 「다시 제안 중…」이나 못 바꾼 까닭 한 줄 (판단 카드와 오른쪽 「수정 검토」 칸이 함께 쓴다) */
export function ReviseLine({ s, rid }: { s: EditSuggestion; rid: string }) {
  /** 의견이 간 대화 (그 제안을 만든 대화). 없이 다시 쓰는 중이면 이 컴퓨터의 에이전트가 한 번 고쳐 쓴다 */
  const chat = s.reviseChat
  // 이 문서의 프로젝트 대화면 오른쪽 사이드바에서, 아니면(다른 프로젝트 · 라이브러리 · 앱 고치기 대화) 에이전트 화면에서 연다
  const chatLink = chat && (chat.rid === rid && s.target.kind !== 'concept'
    ? <TextButton type="button" data-ui="대화 보기" onClick={() => openChatInSidebar(chat.rid, chat.id)}>{t('대화 보기', 'Open conversation')} ›</TextButton>
    : <TextButton data-ui="대화 보기" href={href({ page: 'agent', id: chat.id })}>{t('대화 보기', 'Open conversation')} ›</TextButton>)
  if (!s.revising) return s.reviseError ? <p className="error-text" data-ui="제안 다시 쓰기 실패">{t(`다시 제안하지 못했습니다: ${s.reviseError}`, `Could not suggest again: ${s.reviseError}`)} {chatLink}</p> : null
  if (chatLink) return <p className="t-meta ns-sent" data-ui="제안 다시 쓰는 중" role="status">{s.reviseUntil
    // 그 대화가 아직 의견을 맡지 않았으면 이때까지 기다린다 (12/8 #928). 지나면 이 컴퓨터의 에이전트가 맡는다
    ? t(`다시 제안 중… 이 제안을 만든 대화에 의견을 보냈습니다. ${clock(s.reviseUntil)}까지 그 대화가 맡지 않으면 이 컴퓨터의 에이전트가 고칩니다.`, `Suggesting again… Your comment went to the conversation that made this suggestion. If it does not take the comment by ${clock(s.reviseUntil)}, an agent on this computer revises it.`)
    : s.reviseWaiting ? t('기다리는 중 · 의견을 받은 대화의 차례가 끝나면 답합니다.', 'Waiting: the conversation that got your comment answers when its turn ends.')
      // 「수정 검토」에서 다른 대화를 골라 보냈다 (12/28)
      : chat.id !== s.chat ? t('답을 쓰는 중… 고른 대화에 의견을 보냈습니다.', 'Answering… Your comment went to the conversation you picked.')
        : t('다시 제안 중… 이 제안을 만든 대화에 의견을 보냈습니다.', 'Suggesting again… Your comment went to the conversation that made this suggestion.')} {chatLink}</p>
  return <p className="t-meta ns-sent" data-ui="제안 다시 쓰는 중" role="status">{s.reviseReleased
    ? t('다시 제안 중… 이 제안을 만든 대화가 정한 시간 안에 의견을 맡지 않아 이 컴퓨터의 에이전트가 고칩니다. 의견은 이 문서의 기록에 남겼습니다.', 'Suggesting again… The conversation that made this suggestion did not take the comment in time, so an agent on this computer revises it. Your comment is saved in this document\'s records.')
    : t('다시 제안 중… 이 제안을 만든 대화가 없어 이 컴퓨터의 에이전트가 고칩니다. 의견은 이 문서의 기록에 남겼습니다.', 'Suggesting again… The conversation that made this suggestion is gone, so an agent on this computer revises it. Your comment is saved in this document\'s records.')} <TextButton type="button" onClick={() => openRight('records')}>{t('기록 보기', 'Open records')} ›</TextButton></p>
}
