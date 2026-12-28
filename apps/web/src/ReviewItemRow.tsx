import { useQuery, useQueryClient } from '@tanstack/react-query'
import { claimLinks } from '@rw/core'
import { isInfo } from '@rw/core/contract/conceptInfo'
import { useEffect, useMemo, useState, type ReactNode, type Ref } from 'react'
import { agentEditsApi, commentsApi, type CommentTo, type EditSuggestion } from './api'
import { useChatList } from './AgentChatParts'
import { openChatInSidebar } from './agentPanelOpen'
import { ClaimSources } from './ClaimSources'
import { ReplyBox, WaitingLine } from './CommentReceiver'
import { openCommentChat } from './commentSpot'
import type { Receiver } from './commentTo'
import { bumpPending, load } from './Comments'
import { InfoEdit, InfoText } from './ConceptInfoDiff'
import { onlySpacing } from './diffPaint'
import { changedRuns } from './diffWeave'
import { answerText, talksOf, talkTurn, talkWhen } from './editTalk'
import { hunkAt, newText, type ReviewItem } from './reviewItems'
import { useHunkDraft } from './hunkEdit'
import { plural, t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { Button, IconButton, TextButton } from './parts/Button'
import { CardThread } from './parts/Card'
import { ComposeBox } from './parts/Conversation'
import { AppNotes } from './RecordThread'
import { withAppNotes } from './appNotes'
import { AgentTag, UserTag } from './parts/NameTag'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { inBodyKind, type Draw } from './reviewPlace'
import { canSaveNow, opinions, recordPlace, ReviseLine, revisingNow, SaveWhileAnswering } from './SuggestionReview'
import { beginBodyEdit } from './suggestionView'
import { localStamp, shortStamp } from './taskView'

const when = (iso: string) => shortStamp(localStamp(Date.parse(iso)))

/** 제안 아래에 이어지는 말 하나. app = 앱이 남긴 알림, chat = 답한 대화(id), key = 대화에서 그 댓글을 찾는 열쇠, waits = 아직 읽지 않은 댓글이 간 대화 */
interface Say { me?: boolean; by?: string; at: string; text: string; app?: boolean; chat?: string; key?: string; waits?: string }

/** 바뀐 낱말만. 절반 넘게 바뀌었거나 새로 넣은 · 지운 문단이면 두 글을 위아래로 보이고, 본문에서도 보이는 것은 몇 줄로 줄인다 */
function ChangedWords({ x, draw, inBody }: { x: ReviewItem; draw: Draw; inBody: boolean }) {
  // 개념노트의 새 글은 붙을 자리의 문단 없이 그 글만, 줄이지 않고 보인다: 여기서 읽고 승인한다 (12/28)
  const added = newText(x.s), before = added === undefined ? x.before : '', after = added ?? x.after, tex = x.target.kind === 'note' && x.target.file.endsWith('.tex')
  const view = useMemo(() => {
    if (isInfo(before) || isInfo(after) || typeof document === 'undefined') return null
    const plain = (md: string) => { const el = document.createElement('pre'); el.textContent = md; return el }
    const a = tex ? plain(before) : draw(before), b = tex ? plain(after) : draw(after)
    // 본문에 보이지 않는 것(고치는 중 등)은 바뀐 낱말만으로는 어디인지 알 수 없어 두 글을 다 보인다
    const runs = before && after && (inBody || tex) ? changedRuns(a, b) : null
    return { runs, del: before ? a.innerHTML : '', ins: after ? b.innerHTML : '' }
  }, [before, after, draw, tex, inBody])
  if (isInfo(before) || isInfo(after)) return <div className="rvp-info"><InfoText text={before} other={after} side="del" /><InfoText text={after} other={before} side="add" /></div>
  if (!view) return <div className="rvp-words"><p>{before}</p><p>{after}</p></div>
  if (view.runs?.length) return <div className={`rvp-words ob-md${tex ? ' is-tex' : ''}`}>{view.runs.map((r, i) => <span key={i} className="rvp-run">
    {i > 0 && <span className="muted"> … </span>}
    {r.del && <span className="rv-del" dangerouslySetInnerHTML={{ __html: r.del }} />}{r.del && r.ins && ' '}
    {r.ins && <span className="rv-ins" dangerouslySetInnerHTML={{ __html: r.ins }} />}
  </span>)}</div>
  if (view.runs) return <p className="ae-none">{onlySpacing(before, after) ? t('띄어쓰기 · 줄바꿈만 바뀜', 'Only spacing or line breaks changed') : t('글은 같고 모양만 바뀜', 'Same text, only the formatting changed')}</p>
  return <div className={`rvp-both${inBody && added === undefined ? ' is-cut' : ''}`}>
    {view.del && <div className={`ob-md rvp-del${tex ? ' is-tex' : ''}`} dangerouslySetInnerHTML={{ __html: view.del }} />}
    {view.ins && <div className={`ob-md rvp-ins${tex ? ' is-tex' : ''}`} dangerouslySetInnerHTML={{ __html: view.ins }} />}
  </div>
}

/** 이미 들어간 고침에서 주고받은 말: 그 노트의 기록 가운데 이 바뀐 곳에서 물은 것과 답 (10/14) */
function useEditTalk(x: ReviewItem): { says: Say[]; waiting: boolean; can: boolean } {
  const { rid = '', target = '' } = x.edit?.rv.record ?? {}
  // 기록 파일이 아직 없으면(404) 물은 것이 없다
  const records = useQuery({ queryKey: qk.editTalk(rid, target), queryFn: () => commentsApi(rid).read(target).then((f) => f.comments.filter((c) => c.edit), () => []), enabled: !!rid && !!target }).data
  return useMemo(() => {
    const talks = x.edit && records ? talksOf(x.edit.h, records) : [], asked = new Map(x.edit?.rv.asked?.map((a) => [a.id, a]))
    const last = talks.at(-1)
    return {
      // 고른 대화로 간 댓글은 답을 기다리는 동안에도 이어 쓸 수 있다: 그 대화의 다음 차례에 함께 읽힌다 (12/28)
      can: !!rid && !!target, waiting: talkTurn(talks) === 'agent' && !(last && asked.has(last.id)),
      says: talks.flatMap((c): Say[] => {
        const to = asked.get(c.id), from = to && { chat: to.chat.id, key: c.id }
        return [{ me: true, at: talkWhen(c.id), text: c.body, key: c.id, ...(c.state === '대기' && to && (to.waiting ? { waits: to.chat.id } : { chat: to.chat.id })) },
          ...c.answers.map((a): Say => (a.by === '앱' ? { app: true, at: '', text: a.body }
            : a.by === '사용자' ? { me: true, at: talkWhen(a.at), text: a.body } : { by: a.by, at: talkWhen(a.at), text: answerText(a.body), ...from }))]
      }),
    }
  }, [x.edit, records, rid, target])
}

const SayHead = ({ s, link }: { s: Say; link?: ReactNode }) => <div className="kcard-thread-head">{s.me ? <UserTag /> : <AgentTag by={s.by ?? t('에이전트', 'Agent')} />}<span>{s.at}</span>{link}</div>

/** 왼쪽 「수정 검토」 화면의 줄 (12/28 사용자가 고른 시안): 번호 대신 절 이름, 바뀐 낱말 대신 문단(body)이 왼쪽에, 이유와 단추는 오른쪽에 */
export interface PageRow {
  /** 문단 위의 절 이름과 펼치기 */
  head: ReactNode
  /** 바뀐 문단. 고치는 중이면 그 자리의 편집기 */
  body: ReactNode
  /** 바로 위 제안과 이유가 같다: 되풀이하지 않는다 */
  sameReason: boolean
  /** 이유를 적지 않은 고침의 에이전트와 시각 */
  by?: string; at?: string
}

/**
 * 「수정 검토」 칸의 제안 하나 (12/27 사용자가 고른 시안): 번호 · 바뀐 낱말 · 에이전트의 이유가 첫 댓글이고, 주고받은 말은 「ㄴ」로 이어진다.
 * 단추는 어느 제안이나 같은 차례다: 댓글 · 수정 · 거절 · 승인. 누르면 본문의 그 자리로 간다. page를 주면 왼쪽 「수정 검토」 화면의 두 칸 줄이다
 */
export function ReviewItemRow({ x, n, label, page, scope, on, applied, draw, inBody, bodyShown, busy, chat, onPick, onDecide, onSent, itemRef }: {
  x: ReviewItem; n?: number; /** 번호 옆의 이름: 다른 제안이 이름만으로 접혀 있을 때 */ label?: string | undefined; page?: PageRow; scope: string; on: boolean
  /** 「노트에 반영됨」 태그를 여기에 둔다 (묶음 머리가 보이면 머리에) */
  applied: boolean
  draw: Draw
  /** 본문에 이 제안의 표시가 있다 */
  inBody: boolean
  /** 읽는 본문이 떠 있다 (고치는 중이 아니다) */
  bodyShown: boolean
  busy: boolean; chat?: { rid: string; id: string }
  /** onDecide가 돌려주는 글 = 정하지 못한 까닭 */
  onPick(): void; onDecide(take: boolean, text?: string): Promise<string | null>; onSent(): void; itemRef: Ref<HTMLElement>
}) {
  const d = hunkAt(x), client = useQueryClient()
  const edit = useHunkDraft(d.rv, d.h, 'edit'), ask = useHunkDraft(d.rv, d.h, 'ask'), talk = useEditTalk(x)
  const [opinion, setOpinion] = useState(() => (x.s && opinions.get(x.s.id)) ?? '')
  /** 의견을 보낸 뒤 목록이 revising을 알려 오기 전까지: 서버가 답한 그 제안 */
  const [sent, setSent] = useState<EditSuggestion | null>(null)
  const text = x.s ? opinion : ask.text ?? ''
  const [open, setOpen] = useState(() => !!text)
  const [sending, setSending] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const place = useMemo(() => (x.s ? recordPlace(x.s) : null), [x.s])
  const info = isInfo(x.before) || isInfo(x.after)
  const held: Say[] = x.s?.talk?.map((s) => ({ ...s, at: when(s.at) })) ?? []
  const first: Say | undefined = held[0] ?? (x.reason || x.s ? { by: x.by, at: x.at ? when(x.at) : '', text: x.reason ?? '' } : page ? { by: page.by, at: page.at ? when(page.at) : '', text: '' } : undefined)
  const replies = x.s ? held.slice(1) : talk.says
  const canTalk = x.s ? !!(place || x.s.chat) : talk.can
  useEffect(() => { if (x.s?.revising || x.s?.reviseError) setSent(null) }, [x.s?.revising, x.s?.reviseError])
  const now = x.s && revisingNow(x.s, sent)
  const revising = !!now?.revising, stop = busy || sending
  const write = (v: string) => { if (!x.s) { ask.write(v); return } if (v) opinions.set(x.s.id, v); else opinions.delete(x.s.id); setOpinion(v) }
  /** 이 댓글의 받을 대화로 고른 것 (12/28): 보내면 다시 처음 값으로 */
  const [picked, setPicked] = useState<Receiver | null>(null)
  const rows = useChatList().data?.chats
  const chatOf = (id: string) => rows?.find((c) => c.id === id)
  /** 받은 대화로 가는 링크: 그 대화의 이 댓글 자리를 연다 */
  const toChat = (id: string, label: string, key?: string) => { const c = chatOf(id); return c && <TextButton type="button" sm data-ui="댓글의 대화" title={c.title} onClick={() => openCommentChat(c, key)}><span className="cr-name">{label || c.title}</span> ›</TextButton> }
  const openIt = t('대화 보기', 'Open conversation')
  /** 「새 대화로 바꾸기」: 아직 읽지 않은 댓글을 거두고 글을 입력란에 되돌려, 새 대화의 모델을 고르고 보내게 한다 */
  const takeBack = async (which: { suggestion: string } | { key: string; record: string }) => {
    setSending(true); setFail(null)
    try {
      const back = await agentEditsApi.withdrawComment(which)
      setSent(null); setPicked('new'); setOpen(true)
      write([back.text, text.trim()].filter(Boolean).join('\n\n'))
      if (place) { void load(place.rid, place.target.target, true); bumpPending() }
      onSent()
    } catch (e) { setFail(e instanceof Error ? e.message : String(e)) } finally { setSending(false) }
  }
  const send = async (to?: CommentTo) => {
    const say = text.trim()
    if (!say) return
    setSending(true); setFail(null)
    const more = { ...(to && { to }), ...(n && { n }) }
    try {
      if (x.s) {
        const r = await agentEditsApi.sendOpinion(x.s.id, say, more)
        // 의견을 기록에도 남겼으면 다시 읽는다 (12/8 #928)
        if (r.file && place) { void load(place.rid, place.target.target, true); bumpPending() }
        write(''); setSent(r.suggestion)
      } else {
        await agentEditsApi.discuss(d.rv.key, x.edit!.rv.hash, d.h.id, '수정', say, more)
        ask.close()
      }
      setPicked(null)
      if (to && 'new' in to) void client.invalidateQueries({ queryKey: qk.agentChats })
      onSent()
    } catch (e) { setFail(e instanceof Error ? e.message : String(e)) } finally { setSending(false) }
  }
  /** 에이전트가 답을 쓰는 중에도 고친 글은 저장한다 (본문에서 수정과 같다, 12/28) */
  const canSave = edit.text !== null && !stop && canSaveNow(now, edit.text)
  const save = () => { if (canSave && edit.text !== null) void onDecide(true, edit.text).then((why) => { if (why === null) edit.close() }) }
  const pick = (e: React.MouseEvent) => {
    if (e.target instanceof Element && e.target.closest('button, a, textarea, input, summary') || window.getSelection()?.isCollapsed === false) return
    onPick()
  }
  const act = (icon: ReactNode, label: string, ui: string, onClick: () => void, tip = label, expanded?: boolean) =>
    <IconButton type="button" sm data-ui={ui} data-tip={tip} aria-label={label} aria-expanded={expanded} disabled={stop || (revising && ui === '제안 받기')} onClick={onClick}>{icon}</IconButton>
  const sources = x.target.kind === 'note' ? claimLinks(x.after) : []
  const name = page ? t(`제안 — ${x.section ?? x.title}`, `Suggestion: ${x.section ?? x.title}`) : t(`제안 ${n}`, `Suggestion ${n}`)
  const tag = applied && <Tag line>{t('노트에 반영됨', 'In the note')}</Tag>
  const buttons = <>
        <span className="sp" />
        {canTalk && act(Icon.comment, t('댓글', 'Comment'), '제안 의견', () => setOpen(!open), t('댓글: 묻거나 고칠 점을 적으면 에이전트가 답하거나 다시 고칩니다', 'Comment: the agent answers or revises'), open)}
        {act(Icon.pencil, t('수정', 'Edit'), '고치기 버튼', () => { onPick(); if (edit.text === null) { beginBodyEdit(x.id); edit.write(x.after) } }, inBody ? t('수정: 본문에서 바로 고쳐 승인합니다', 'Edit: change this text in the note and approve it') : t('수정: 이 글을 직접 고쳐 승인합니다', 'Edit: change this text yourself and approve it'))}
        {act(Icon.x, t('거절', 'Reject'), '제안 버리기', () => void onDecide(false), x.edit ? t('거절: 이 부분을 수정 전 글로 되돌립니다', 'Reject: put back the text from before the edit') : t('거절: 제안을 버립니다 (노트는 그대로)', 'Reject: drop the suggestion (the note stays as it is)'))}
        {act(Icon.approve, t('승인', 'Approve'), '제안 받기', () => void onDecide(true), x.edit ? t('승인 (파일은 그대로)', 'Approve (the file stays as it is)') : t('승인: 이 글을 노트에 씁니다', 'Approve: writes this text into the note'))}
  </>
  /** 바뀐 글 아래: 출처와, 본문에 자리가 없는 것의 편집 칸 */
  const below = <>
      {sources.length > 0 && <p className="t-meta rvp-note" data-ui="출처 줄">{t('출처 링크', 'Source link')}: <ClaimSources rid={scope} refs={sources} /></p>}
      {edit.text !== null && inBody && !page && <p className="t-meta rvp-note" data-ui="본문에서 수정하는 중">{t('본문에서 수정하는 중', 'Editing in the note')}</p>}
      {edit.text !== null && !inBody && <div className="rvp-edit" onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); save() }
        else if (e.key === 'Escape' && edit.text === x.after) { e.stopPropagation(); edit.close() }
      }}>
        {info ? <InfoEdit value={edit.text} onChange={edit.write} />
          : <textarea className="ae-edit" aria-label={t('고칠 글', 'Text to edit')} value={edit.text} readOnly={stop} rows={Math.min(12, Math.max(3, edit.text.split('\n').length + 1))} onChange={(e) => edit.write(e.target.value)} autoFocus />}
        {edit.moved && <p className="error-text" role="alert">{t('적는 사이 이 제안이 바뀌었습니다. 저장하면 위의 지금 글 대신 적은 글이 들어갑니다.', 'This suggestion changed while you were writing. Saving puts your text in place of the current one above.')}</p>}
        <div className="ie-edit-acts">
          <SaveWhileAnswering s={now} text={edit.text} />
          <Button sm disabled={stop} onClick={edit.close}>{t('취소', 'Cancel')}</Button>
          <Button sm primary disabled={!canSave} data-tip="⌘↵" onClick={save}>{t('저장하고 승인', 'Save and approve')}</Button>
        </div>
      </div>}
  </>
  /** 이유 아래에 이어지는 말과 알림 */
  const talks = <>
      {(open || replies.length > 0) && <CardThread>
        {!open && <button type="button" className="kcard-thread-line" data-ui="답변 펼치기" onClick={() => setOpen(true)}>{t(`답변 ${replies.length}`, plural(replies.length, 'reply', 'replies'))} ›</button>}
        {open && withAppNotes(replies, (s) => !!s.app, (s) => !s.app && !s.me).map(({ item: s, notes }, i) => s.app
          ? <div key={i} className="kcard-thread-line is-wait">{s.text}</div>
          : <div key={i} className="kcard-thread-say" data-ui={s.me ? '사용자 글' : '에이전트 글'}><SayHead s={s} link={s.chat && !s.me && toChat(s.chat, '', s.key)} /><MemoText text={s.text} /><AppNotes texts={notes.map((x) => x.text)} />
            {s.waits && x.edit && <WaitingLine name={chatOf(s.waits)?.title} disabled={stop} onSwitch={() => void takeBack({ key: d.rv.key, record: s.key! })} link={toChat(s.waits, openIt, s.key)} />}
            {s.me && s.chat && <p className="t-meta cr-wait" role="status">{t('답을 쓰는 중…', 'Answering…')} {toChat(s.chat, openIt, s.key)}</p>}
          </div>)}
        {open && !revising && <div className="kcard-thread-say rvp-reply"><div className="kcard-thread-head" />
          {!x.s && talk.waiting ? <div data-ui="제안 의견 칸"><ComposeBox value={text} onChange={write} placeholder={t('에이전트에게 답하기', 'Answer the agent')} waiting={t('기다리는 중 · 에이전트의 차례가 끝나면 답합니다.', 'Waiting: the agent answers when its turn ends.')} /></div>
            : <ReplyBox scope={scope} editKey={x.s?.key ?? d.rv.key} target={x.target} value={text} onChange={write} focus={!replies.length} stop={stop} picked={picked} onPick={setPicked} onSend={(to) => void send(to)} />}
        </div>}
      </CardThread>}
      {open && chat && !revising && <TextButton type="button" sm muted data-ui="대화 보기" onClick={() => openChatInSidebar(chat.rid, chat.id)}>{t('이 제안을 만든 대화 보기', 'Open the conversation that made this')} ›</TextButton>}
      {now && (now.revising && now.reviseWaiting && now.reviseChat
        ? <WaitingLine name={chatOf(now.reviseChat.id)?.title} disabled={stop} onSwitch={() => void takeBack({ suggestion: now.id })} link={toChat(now.reviseChat.id, openIt, now.id)} /> : <ReviseLine s={now} rid={scope} />)}
      {fail && <p className="error-text">{fail}</p>}
  </>
  const root = { ref: itemRef, 'data-ui': '제안', 'data-ui-item': x.section ?? x.title, 'data-review-id': x.id, tabIndex: 0, 'aria-label': name, onClick: pick }
  if (page) return (
    <article {...root} className={`rvp-item rvn-item${on ? ' is-on' : ''}`}>
      <div className="rvn-text">
        <div className="rvn-sec">{page.head}{tag}</div>
        <div data-ui="제안 바뀐 줄">{page.body}</div>
        {below}
      </div>
      <div className="rvn-side">
        <div className="rvp-top">{first && <SayHead s={first} />}{buttons}</div>
        {first?.text && <div className="rvp-say" data-ui="고친 이유">{page.sameReason ? <p className="muted">{t('위와 같은 이유', 'Same reason as above')}</p> : <MemoText text={first.text} />}</div>}
        {talks}
      </div>
    </article>
  )
  return (
    <article {...root} className={`rvp-item${on ? ' is-on' : ''}`}>
      <div className="rvp-top"><b title={x.section}>{name}</b>{label && <span className="rvp-name">{label}</span>}{tag}{buttons}</div>
      <div data-ui="제안 바뀐 줄"><ChangedWords x={x} draw={draw} inBody={inBody} /></div>
      {bodyShown && !inBody && inBodyKind(x) && <p className="t-meta rvp-note">{t('본문에서 자리를 찾지 못했습니다.', 'Its place in the note was not found.')}</p>}
      {below}
      {first && <div className="rvp-say" data-ui="고친 이유"><SayHead s={first} />{first.text && <MemoText text={first.text} />}</div>}
      {talks}
    </article>
  )
}
