import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCmdEnter } from './cmdEnter'
import { SendBox } from './SendArea'
import { Author } from './Author'
import { LIBRARY_RID, splitNoteFixes } from '@rw/core'
import { agentChatsApi, commentsApi, type ChatRow, type CommentEntry, type CommentKind, type RecordFile } from './api'
import { askClaude, askErrors, asking, askKey, useAskTick, useSlot } from './Comments'
import { flash } from './flash'
import { useRecordActions, type RecordWrites } from './useRecordActions'
import { MemoText } from './memo'
import { RepoPathContext } from './repoPaths'
import { Icon } from './icons'
import { askConfirm } from './askText'
import { onListKey } from './listInput'
import { go } from './router'
import { filterByStatus, filterRecords, isTalkKind, isUserTurnRecord, recordKind, recordWhen, rebaseRecordEdit, sortRecords, todoTalks, USER_ANSWER_BY, type PanelFilter, type RecordEdit, type StatusFilter } from './recordsPanelHelpers'
import { kindLabel, stateLabel } from './recordLabels'
import { SayCard } from './Conversation'
import { t } from './i18n'
import { uiShown } from './uiNames'
import { chooseRecordFilter } from './workRecords'
import { foldedCount, recordOpenKey, useRecordOpen } from './recordFold'
import { useQuery } from '@tanstack/react-query'
import { qk } from './queries'
import { liveChat, workedFor } from './recordChat'
import { openChatInSidebar } from './agentPanelOpen'
import { InlineEdits } from './InlineEdits'
import { draftMap } from './unsent'
import { MoreMenu, type MoreItem } from './MoreMenu'

/** 붙은 곳의 이름과 툴팁 (주면 줄 번호 대신). 없으면 줄 · 쪽 번호 */
export type RecordPlaceOf = (c: CommentEntry) => { label: string; tip: string } | undefined

export function RecordList({ rid, file, filter, status, onGo, items: suppliedItems, work = false, showSource = work, placeOf, pick, lead, liftTurns = false }: {
  rid: string; file: RecordFile; filter: PanelFilter
  /** 오른쪽 사이드바의 상태 고르기 (10/18): 진행 중 | 완료. 주면 그 상태만, 내 차례 먼저 · 최근 것 먼저로 */
  status?: StatusFilter
  onGo(c: CommentEntry): void
  items?: CommentEntry[]; work?: boolean
  /** 줄 아래 왼쪽 링크에 붙은 대상 이름도 적는다 (기록 탭 · 프로젝트의 모든 기록을 모아 볼 때, 10/18) */
  showSource?: boolean
  placeOf?: RecordPlaceOf
  /** 여럿 선택 중 (11/28): 줄마다 체크 상자를 보이고 행동은 숨긴다 */
  pick?: { has(c: CommentEntry): boolean; toggle(c: CommentEntry): void }
  /** 답하기를 주 버튼으로 둘 기록 (11/29 사용자 결정: 화면 맨 위 내 차례 카드 하나만). 여러 목록을 잇는 화면이 정해 넘긴다. null이면 없음, 주지 않으면 이 목록의 첫 내 차례 */
  lead?: string | null
  /** 할 일에 딸린 내 차례 질문을 할 일 아래 대화에서 빼고 「에이전트 질문 n · 위에서 답하기」로만 (목록 맨 위에 카드로 따로 두는 RecordBoard, 11/29) */
  liftTurns?: boolean
}) {
  const active = useSlot(rid, file.target, false).active
  // 409면 다시 읽고 띄운다. 적던 글은 남는다 (기록 줄의 고치기 칸)
  const { busy, error, run } = useRecordActions(rid, { conflict: t('그사이 기록이 바뀌어 다시 읽었습니다. 적던 글은 남아 있습니다. 내용을 확인하고 다시 고쳐 주세요.', 'The records changed meanwhile and were reloaded. Your text is kept. Check the content and edit again.') })
  useAskTick()
  const act = (operation: (w: RecordWrites) => Promise<unknown>) => run(file.target, operation)
  const kindItems = filterRecords(file.comments, filter)
  const listed = suppliedItems ?? (status ? sortRecords(filterByStatus(kindItems, status)) : kindItems)
  // 할 일에 대해 물은 질문 · 지시 (10/19 결정 "할 일에 에이전트에게"): 그 할 일 아래 대화로 보이고, 할 일이 목록에 있으면 따로 줄을 두지 않는다
  const talks = useMemo(() => todoTalks(file.comments, liftTurns), [file.comments, liftTurns])
  const linked = useMemo(() => new Map([...talks].map(([id, x]) => [id, x.records])), [talks])
  const shownTodos = new Set(listed.filter((x) => x.kind === '할 일').map((x) => x.id))
  const items = listed.filter((x) => !(x.todo && shownTodos.has(x.todo) && linked.get(x.todo)?.includes(x)))
  /** 할 일 아래 입력란에서 보내기: 같은 종류의 열린 대화가 있으면 이어 쓰고, 없으면 새 질문 · 지시를 그 할 일에 잇는다 */
  const askTodo = async (todo: CommentEntry, kind: '질문' | '지시', text: string): Promise<boolean> => {
    const last = linked.get(todo.id)?.at(-1)
    if (last && last.kind === kind && last.state !== '끝냄' && !last.by) {
      const ok = await act((w) => w.reply(file.target, last.id, text))
      return ok
    }
    let id = ''
    const ok = await act(async (w) => { id = (await w.add(file.target, { kind, title: file.title, ...(file.source && { source: file.source }), text, todo: todo.id })).entry.id })
    return ok
  }
  // 기록마다 에이전트 대화 (10/28 시안 QHNCb6oYYUN4FtFLkqh2bJ): 일하는 중 줄 · 「대화 보기」. 대화는 이 맥의 앱 설정 폴더에 있다
  const chats = useQuery({ queryKey: qk.agentChatList(rid), queryFn: () => agentChatsApi.list(rid) }).data?.chats
  const chatOf = (id: string) => chats?.find((x) => x.record?.target === file.target && x.record.id === id)
  const askError = (suppliedItems ?? file.comments).map((c) => askErrors.get(askKey(rid, file.target, c.id))).find(Boolean)
  const leadId = lead === undefined ? items.find(isUserTurnRecord)?.id : lead
  return <>
    {(error ?? askError) && <div className="banner danger" role="alert">{error ?? askError}</div>}
    {!items.length && suppliedItems === undefined && <p className="empty records-empty">{kindItems.length && status ? (status === '완료' ? t('완료한 기록이 없습니다.', 'No done records.') : t('진행 중인 기록이 없습니다.', 'No records in progress.'))
      : filter === '전체' ? t('아직 기록이 없습니다. 아래에서 적어 보세요.', 'No records yet. Write one below.') : t(`${filter} 기록이 없습니다.`, `No ${kindLabel(filter).toLowerCase()} records.`)}</p>}
    {items.map((c) => <RecordRow key={c.id} active={active === c.id} c={c} hash={file.hash} busy={busy} onGo={() => onGo(c)} chat={chatOf(c.id)} lead={c.id === leadId}
      asking={asking.has(askKey(rid, file.target, c.id))} onAsk={() => void askClaude(rid, file.target, c.id)}
      onState={(state) => act((w) => w.setState(file.target, c.id, state, file.hash))}
      onPin={(pinned) => act((w) => w.update(file.target, c.id, { pinned, baseHash: file.hash }))}
      picked={pick?.has(c)} onPick={pick ? () => pick.toggle(c) : undefined}
      onEdit={(text, baseHash, kind) => act((w) => w.update(file.target, c.id, { text, baseHash, ...(kind && kind !== c.kind && { kind }) }))}
      // 이어 물은 질문도 맥의 Claude가 언제 답할지는 설정 › 에이전트 › 질문 · 지시 처리를 따른다 (서버가 받음, 10/28 피드백 22:19)
      onReply={(text) => act((w) => w.reply(file.target, c.id, text))}
      onDelete={async () => {
        // Capture the read hash before the confirmation: an appended answer must cause a conflict.
        const baseHash = file.hash
        if (await askConfirm({ title: t('이 기록을 지울까요?', 'Delete this record?'), hint: t('되돌릴 수 없습니다. 원문과 다른 기록은 남습니다. 답이 달린 기록은 지울 수 없습니다.', 'This cannot be undone. The source text and other records stay. Records with answers cannot be deleted.'), ok: t('삭제', 'Delete') })) {
          await act((w) => w.remove(file.target, c.id, baseHash))
        }
      }} rid={rid} file={file} work={work} showSource={showSource} place={placeOf?.(c)}
      talk={c.kind === '할 일' && rid !== LIBRARY_RID ? {
        records: linked.get(c.id) ?? [], lifted: talks.get(c.id)?.lifted ?? 0, send: (kind, text) => askTodo(c, kind, text),
        // 대화 속 질문 · 지시도 기록 줄처럼 끝내고 지우고 다시 묻는다 (10/20 검토: 묻기가 실패하면 기다림에서 멈췄다)
        asking: (r) => asking.has(askKey(rid, file.target, r.id)),
        onAsk: (r) => void askClaude(rid, file.target, r.id),
        onState: (r, state) => act((w) => w.setState(file.target, r.id, state, file.hash)),
        onDelete: async (r) => {
          const baseHash = file.hash
          if (await askConfirm({ title: t('이 기록을 지울까요?', 'Delete this record?'), hint: t('되돌릴 수 없습니다. 할 일과 다른 기록은 남습니다.', 'This cannot be undone. The to-do and other records stay.'), ok: t('삭제', 'Delete') })) {
            await act((w) => w.remove(file.target, r.id, baseHash))
          }
        },
      } : undefined}
      todoText={c.todo ? file.comments.find((x) => x.id === c.todo)?.body : undefined} />)}
  </>
}

// 지시로는 바꾸지 않는다 (11/21 안 A: 지시는 에이전트 입력란에서). 예전 지시 기록을 고칠 때만 지시가 보인다
const EDIT_KINDS = ['메모', '할 일', '질문'] as const satisfies readonly CommentKind[]
const editKinds = (kind: string): readonly CommentKind[] => kind === '지시' ? [...EDIT_KINDS, '지시'] : EDIT_KINDS

export interface RecordRowProps {
  c: CommentEntry; active: boolean; hash: string; busy: boolean; asking: boolean; onAsk(): void; onGo(): void
  /** 이 화면 맨 위 내 차례 카드: 답하기가 주 버튼 (11/29) */
  lead?: boolean
  onState(state: '대기' | '끝냄'): Promise<boolean>
  /** 위에 고정 · 풀기 (없으면 메뉴에 두지 않는다: 일지 줄) */
  onPin?(pinned: boolean): Promise<boolean>
  /** 여럿 선택 중이면 체크 상자 (picked가 정해져 있을 때) */
  picked?: boolean; onPick?(): void
  onEdit(text: string, baseHash: string, kind?: CommentKind): Promise<boolean>; onDelete(): Promise<void>; rid: string
  /** 질문 · 지시 아래에 이어 쓰기 (10/15) */
  onReply?(text: string): Promise<boolean>
  file: Pick<RecordFile, 'target' | 'title'>; work?: boolean; showSource?: boolean; dateLabel?: string; journal?: boolean
  /** 붙은 곳을 줄 번호 대신 이 이름으로 (개념노트의 절 이름, 10/18) */
  place?: { label: string; tip: string }
  /** 할 일에 대해 에이전트에게 (10/19): 이 할 일에 이은 질문 · 지시와 보내기 */
  talk?: TodoTalkActions & { records: CommentEntry[]; send(kind: '질문' | '지시', text: string): Promise<boolean>
    /** 대화에서 빼어 목록 맨 위 카드로 둔 에이전트 질문 수 */
    lifted?: number }
  /** 이 질문 · 지시가 묻는 할 일 글 (할 일과 따로 보일 때, 10/19) */
  todoText?: string
  /** 이 기록의 에이전트 대화 (있으면 「대화 보기」, 일하는 중이면 맨 아래 한 줄과 ■) */
  chat?: ChatRow
}

export function RecordRow({ c, active, lead = false, hash, busy, asking: asking_, onAsk, onGo, onState, onPin, picked, onPick, onEdit, onDelete, onReply, rid, file, work = false, showSource = work, dateLabel, journal = false, place, talk: todoTalk, todoText, chat }: RecordRowProps) {
  const [talkOpen, setTalkOpen] = useState(false)
  const row = useRef<HTMLElement>(null)
  useEffect(() => { if (active) row.current?.scrollIntoView({ block: 'nearest' }) }, [active])
  const [edit, setEdit] = useState<RecordEdit | null>(null)
  useEffect(() => { setEdit((current) => current ? rebaseRecordEdit(current, c.body, hash) : null) }, [c.body, hash])
  const conflict = edit !== null && edit.hash !== hash
  const kind = recordKind(c)
  const when = recordWhen(c.id)
  const date = dateLabel ?? when.label
  const hasPlace = !c.lost && Boolean(c.line || c.page)
  // 쓴 이 (10/15): 정보 줄에 by가 없으면 사용자. 에이전트가 물은 질문이 대기면 사용자 차례(주황)
  const turn = isUserTurnRecord(c)
  const talk = isTalkKind(kind)
  // 답하기 입력란은 오른쪽 아래 ↩로 연다 (11/28: 내 차례 카드도 접어 둔다). 적던 답이 있으면 열어 둔다
  const [replying, setReplying] = useState(() => unsentReplies.has(`${rid}:${c.id}`))
  // 고친 곳 (10/28 사용자 정정): 수정 검토 화면으로 가지 않고 기록 아래에 펼쳐 그 자리에서 고쳐 승인한다
  const [editsOpen, setEditsOpen] = useState(false)
  // 내가 쓴 질문 · 지시에 아직 답이 없으면 덧붙일 대화가 없어 글을 고친다 (10/19 피드백 10:36)
  const unanswered = !c.by && c.answers.length === 0
  // 대화가 일하는 동안은 답하기 · 반짝이를 숨긴다 (멈추기는 맨 아래 줄의 ■)
  const live = liveChat(chat)
  const showReply = Boolean(onReply) && talk && c.state !== '끝냄' && !live && replying && !unanswered
  // 고칠 때 종류 바꾸기 (10/21): 내가 쓰고 답이 없는 메모 · 할 일 · 질문 · 지시만. 할 일 · 바뀐 곳에 이은 질문과 일지 줄은 그대로
  const kindEditable = !journal && !c.by && c.answers.length === 0 && !c.todo && !c.edit && (editKinds(kind) as readonly string[]).includes(kind)
  const [editKind, setEditKind] = useState<CommentKind>(kind as CommentKind)
  useEffect(() => { if (!edit) setEditKind(kind as CommentKind) }, [edit, kind])
  const save = async () => { if (edit && !conflict && edit.text.trim() && await onEdit(edit.text, edit.hash, kindEditable ? editKind : undefined)) setEdit(null) }
  // 대화 접기 (10/28 피드백 20:57): 답이 둘 이상이면 마지막 답만, 마지막 답도 길면 다섯 줄까지. 펼친 것은 기록마다 기억한다
  const [open, setOpen] = useRecordOpen(recordOpenKey(rid, file.target, c.id))
  const folded = foldedCount(c.answers.length, open)
  const shown = c.answers.map((a, i) => ({ a, i })).slice(folded)
  const clampLast = (i: number, body: ReactNode) => i === c.answers.length - 1 && !open ? <Clamp onMore={() => setOpen(true)}>{body}</Clamp> : body
  // 글 속 저장소 경로는 링크로, 누르면 파일 탭 (10/19). 지식 라이브러리 기록은 프로젝트 탭이 없어 글 그대로
  const paths = useMemo(() => rid === LIBRARY_RID ? null : { rid, from: { target: file.target, id: c.id } }, [rid, file.target, c.id])
  // 카드 겉의 자주 쓰는 동작 (11/30 피드백 09:36 시안 H-5 안 B): 수정 · 위에 고정 · 에이전트에게를 꺼내 놓고,
  // 넓은 기록 화면은 아이콘 + 이름, 좁은 칸은 아이콘만(이름은 툴팁). 드문 것((메모) 완료로 넘기기 · 삭제)만 ⋯ 안 (11/28의 「겉에는 ✓와 ⋯만」을 바꿈)
  const memoOpen = kind === '메모' && !c.unsorted
  const outside: { label: string; ui: string; icon: ReactNode; disabled?: boolean; onClick(): void }[] = [
    { label: t('수정', 'Edit'), ui: '기록 수정', icon: Icon.pencil, onClick: () => setEdit((current) => current ?? { text: c.body, original: c.body, hash }) },
    ...(onPin ? [{ label: c.pinned ? t('고정 풀기', 'Unpin') : t('위에 고정', 'Pin to top'), ui: '위에 고정', icon: Icon.pin, onClick: () => void onPin(!c.pinned) }] : []),
    // 그냥 남긴 메모의 「답 요청」 (11/21 안 A3): 누르면 이 메모가 질문이 되고 에이전트가 읽고 답한다
    ...(kind === '메모' && !c.by && c.src !== 'app' && c.state !== '끝냄' ? [{ label: asking_ ? t('에이전트에게 보내는 중…', 'Sending to the agent…') : t('답 요청', 'Ask for an answer'), ui: '답 요청', icon: Icon.spark, disabled: asking_, onClick: onAsk }] : []),
    // 아직 대화가 없는 내 질문 · 지시는 설정과 상관없이 여기서 지금 보낸다 (10/28 23:51 피드백)
    ...(talk && !c.by && !chat && c.state !== '끝냄' ? [{ label: asking_ ? t('Claude가 답을 쓰는 중…', 'Claude is writing an answer…') : t('에이전트에게 보내기', 'Send to agent'), ui: '에이전트에게 보내기', icon: Icon.spark, disabled: asking_, onClick: onAsk }] : []),
  ]
  const moreItems: MoreItem[] = [
    ...(memoOpen ? [{ label: c.state === '끝냄' ? t('다시 열기', 'Reopen') : t('완료로 넘기기', 'Move to done'), ui: '메모 완료', onClick: () => void onState(c.state === '끝냄' ? '대기' : '끝냄') }] : []),
    { label: t('삭제', 'Delete'), ui: '기록 삭제', divider: memoOpen, danger: true, onClick: () => void onDelete() },
  ]
  return <RepoPathContext.Provider value={paths}><article ref={row} className={`record-row${work ? ' record-row-work' : ''}${active ? ' on' : ''}${turn ? ' turn' : ''}${c.state === '끝냄' ? ' done' : ''}${c.split ? ' split' : ''}`} data-ui="기록 줄" data-ui-item={c.id}
    onClick={(e) => { if (!(e.target as Element).closest('button, input, textarea, a, summary')) onGo() }}>
    {/* 카드 모양 (11/28 결정 「기록 카드」): 왼쪽 위 중요한 것(차례 점 · 종류 · 고정 · 어디), 오른쪽 위 끝내기 ✓와 ⋯,
        왼쪽 아래 참고할 것(쓴 이 · 시각 · 딸린 것), 오른쪽 아래 답하는 행동. 넓은 곳(work)은 아이콘 옆에 이름을 함께 적는다 */}
    <div className="record-row-head">
      {onPick && <input type="checkbox" className="record-pick" data-ui="기록 선택" aria-label={t('선택', 'Select')} checked={picked ?? false} onChange={onPick} />}
      {/* 내 차례는 주황 점과 주황 테두리만, 이름은 툴팁 (11/29 사용자 결정: 「내 차례」 주황 글자를 뺌) */}
      {turn && <span className="record-turn" data-tip={t('내 차례', 'Your turn')}><span className="turn-dot" role="img" aria-label={t('내 차례', 'Your turn')} /></span>}
      {kind === '할 일' ? <input type="checkbox" className="record-marker" aria-label={c.state === '끝냄' ? t('완료 풀기', 'Mark not done') : t('완료', 'Mark done')} checked={c.state === '끝냄'} disabled={busy} onChange={() => void onState(c.state === '끝냄' ? '대기' : '끝냄')} />
        : c.unsorted ? <span className="record-marker unsorted" aria-label={t('분류 전', 'Unsorted')} />
          : <span className="record-marker" aria-hidden>{kind === '질문' ? Icon.ask : kind === '지시' ? Icon.send : Icon.memo}</span>}
      <span className="record-kind">{kindLabel(kind)}</span>
      {c.pinned && <span className="record-pin" data-ui="고정 표시" data-tip={work ? undefined : t('위에 고정', 'Pinned')} aria-label={t('위에 고정', 'Pinned')}>{Icon.pin}<span className="record-wide">{t('고정', 'Pinned')}</span></span>}
      {/* 어디 (붙은 곳): 누르면 그 노트 · 화면을 열고 본문의 그 자리로 간다. 프로젝트에 붙은 기록은 갈 곳이 없어 기록 탭에서만 이름을 적는다 */}
      {showSource && file.target === 'project' && !hasPlace ? work && <span className="record-source">{t('이 프로젝트', 'This project')}</span>
        : (showSource || hasPlace) && <button className="a record-goto" title={place ? `${t('그 자리로 가기', 'Go to the spot')} · ${place.tip}` : t('그 자리로 가기', 'Go to the spot')} onClick={onGo}>
          {[showSource && (file.target === 'project' ? t('이 프로젝트', 'This project') : file.title), hasPlace && (place?.label ?? (c.page ? t(`${c.page}쪽`, `p. ${c.page}`) : t(`${c.line}줄`, `line ${c.line}`)))].filter(Boolean).join(' · ')}</button>}
      {!onPick && <div className={`record-actions${work ? ' hover-actions' : ''}`} data-ui="고치기·지우기">
        {/* 끝내기 ✓는 끝낼 것이 있는 카드에만 (11/28): 질문 · 지시. 할 일은 왼쪽 체크 상자가 끝내기이고, 메모는 처리할 것이 없어 ⋯ 안에 둔다 */}
        {talk && <button className="icon-btn sm" data-tip={c.state === '끝냄' ? t('다시 열기', 'Reopen') : t('완료', 'Close')} aria-label={c.state === '끝냄' ? t('다시 열기', 'Reopen') : t('완료', 'Close')} disabled={busy} onClick={() => void onState(c.state === '끝냄' ? '대기' : '끝냄')}>{c.state === '끝냄' ? Icon.reopen : Icon.check}</button>}
        {outside.map((a) => <button key={a.ui} className="icon-btn sm record-act" data-ui={a.ui} data-tip={work ? undefined : a.label} aria-label={a.label}
          disabled={busy || a.disabled} onClick={a.onClick}>{a.icon}<span className="record-wide">{a.label}</span></button>)}
        <MoreMenu small items={moreItems} disabled={busy} />
      </div>}
    </div>
    <div className="record-content">
      {todoText && <div className="record-part" title={todoText}>{Icon.todo}<span>{t('할 일', 'To-do')} “{todoText.split('\n')[0]}”</span></div>}
      {c.part && <div className="record-part" title={c.part}>{Icon.point}<span>{uiShown(c.part)}{c.partText && ` “${c.partText}”`}</span></div>}
      {c.quote && <blockquote className="record-quote" style={c.color ? { borderColor: `var(--paint-${c.color})` } : undefined}>{c.quote}</blockquote>}
      {edit ? <SendBox className="record-edit" onSend={() => void save()} onKeyDown={(e) => { if (e.key === 'Escape') setEdit(null) }}>
        {conflict && <div className="record-conflict" role="alert"><p>{t('다른 곳에서 글을 고쳤습니다. 새 글을 확인한 뒤 적던 글로 저장할 수 있습니다.', 'The text was edited elsewhere. Review the new text, then you can save yours.')}</p><MemoText text={c.body} /><button className="btn sm" disabled={busy} onClick={() => setEdit({ ...edit, original: c.body, hash })}>{t('새 글 확인함', 'Reviewed new text')}</button></div>}
        <textarea autoFocus aria-label={t('기록 수정', 'Edit record')} rows={3} value={edit.text} disabled={busy} onChange={(e) => setEdit({ ...edit, text: e.target.value })}
          onKeyDown={(e) => onListKey(e, (text) => setEdit({ ...edit, text }))} />
        <div className="record-edit-actions">
          {kindEditable && <div className="segmented small" role="group" aria-label={t('기록 종류', 'Record kind')} data-ui="기록 종류 바꾸기">{editKinds(kind).map((k) => <button key={k} type="button" className={editKind === k ? 'on' : ''} aria-pressed={editKind === k} disabled={busy} onClick={() => setEditKind(k)}>{kindLabel(k)}</button>)}</div>}
          <span className="sp" />
          <button className="btn sm" disabled={busy} onClick={() => setEdit(null)}>{t('취소', 'Cancel')}</button><button className="btn primary sm" disabled={busy || conflict || !edit.text.trim()} onClick={() => void save()}>{t('저장', 'Save')}</button></div>
      </SendBox> : <div className="record-body"><MemoText text={c.body} /></div>}
      {/* 기록 탭은 답을 대화로(내 글 오른쪽, 에이전트 글 왼쪽), 오른쪽 사이드바는 좁아서 답을 차례로 쌓는다 (10/15) */}
      {work ? c.answers.length > 0 && <ul className="fbp-thread record-thread" data-ui="기록 대화">
        {shown.map(({ a, i }) => a.by === '앱' ? <li key={i} className="fbp-say-wait muted">{a.body}</li>
          : <SayCard key={i} me={a.by === USER_ANSWER_BY} ui={a.by === USER_ANSWER_BY ? '사용자 글' : '에이전트 글'} name={a.by === USER_ANSWER_BY ? t('사용자', 'User') : <Author by={a.by} />} when={a.at}>
            {clampLast(i, <AnswerBody answer={a} />)}
          </SayCard>)}
      </ul>
        : shown.map(({ a, i }) => <RecordAnswer key={i} answer={a} clamp={(body) => clampLast(i, body)} />)}
      {/* 답하기는 대화 맨 아래에 (10/19 피드백 11:31: 긴 대화 위로 올라가 누르지 않게). 내가 쓰고 아직 답이 없으면 두지 않는다(고치기는 위 연필, 10:36) */}
      {live && chat && <RecordWorking chat={chat} />}
      {/* 아랫줄 (11/28): 왼쪽은 참고할 것(쓴 이 · 시각 · 딸린 것)을 옅은 글 한 줄로, 오른쪽은 답하는 행동. 긴 대화 아래에 둔다(10/19 11:31) */}
      <div className="record-meta">
        <span className="record-meta-left">
          {/* 쓴 이는 에이전트 · 앱 · 작성자 없음일 때만 (사용자가 쓴 것이 기본이라 적지 않는다). by = 에이전트, src app = 앱이 저절로, 둘 다 없는 새 기록 = 앱 밖에서 직접 쓴 것(오류) */}
          {(c.by || c.noAuthor || c.src === 'app') && <span className={`record-by${c.noAuthor ? ' no-author' : ''}`} title={c.by ? t('쓴 에이전트', 'Written by an agent') : c.noAuthor ? t('앱이나 MCP를 거치지 않고 파일에 직접 쓴 기록입니다', 'Written straight into the file, not through the app or MCP') : t('앱이 자동으로 남긴 기록', 'Left by the app')}>{c.by ? <Author by={c.by} /> : c.noAuthor ? t('작성자 없음', 'No author') : t('앱', 'App')}</span>}
          {date && <span className="record-when" title={dateLabel ? undefined : when.title}>{date}</span>}
          {c.lost && <span>{t('자리를 잃음', 'Position lost')}</span>}
          {journal && <span>{t('일지', 'Journal')}</span>}{c.unsorted && <span className="tag">{t('분류 전', 'Unsorted')}</span>}{c.split && <span className="tag">{t('나눔', 'Split')}</span>}
          {kind === '할 일' && !work && rid !== LIBRARY_RID && <button className="a" onClick={() => { chooseRecordFilter('할 일'); go({ page: 'records', rid }) }}>{t('할 일 목록', 'To-do list')} ›</button>}
          {!!todoTalk?.lifted && <span data-ui="위로 올린 질문">{t(`에이전트 질문 ${todoTalk.lifted} · 위에서 답하기`, `${todoTalk.lifted} agent question(s) · answer above`)}</span>}
          {todoTalk && (todoTalk.records.length > 0 ? <span>{talkSummary(todoTalk.records)}</span>
            : <button className="a" data-ui="에이전트에게" aria-expanded={talkOpen} onClick={() => setTalkOpen((v) => !v)}>{t('에이전트에게', 'Ask the agent')}</button>)}
          {/* 딸린 것: 답이 있을 때만. 둘 이상이면 누르면 앞 답을 펼친다 */}
          {talk && c.answers.length > 1 ? <button className="a" data-ui="대화 접기" aria-expanded={open} data-tip={open ? t('앞 답 접기', 'Fold earlier answers') : t(`앞 답 ${folded}개 펼치기`, `Show ${folded} earlier ${folded === 1 ? 'answer' : 'answers'}`)} onClick={() => setOpen(!open)}>{t('답', 'Answers')} {c.answers.length} {open ? '⌄' : '›'}</button>
            : talk && c.answers.length === 1 && <span>{t('답', 'Answers')} 1</span>}
          {talk && !turn && (work || c.state) && <span>{work ? stateLabel(c.state ?? (c.answers.length ? '답함' : '대기')) : c.state === '대기' ? t('에이전트 대기', 'Waiting for agent') : stateLabel(c.state!)}</span>}
          {/* 이 기록의 대화가 노트를 고쳤으면 고친 곳을 이 자리에 펼친다 (10/28 정정: 페이지를 옮기지 않고, 넓게 볼 때만 수정 검토로) */}
          {chat && chat.changed.length > 0 && <button className="a" data-ui="수정 검토에서 보기" aria-expanded={editsOpen} onClick={() => setEditsOpen(!editsOpen)}>{editsOpen ? t('고친 곳 접기', 'Hide changes') : t('고친 곳 검토 ›', 'Review changes ›')}</button>}
          {/* 대화 보기 (10/28 시안): 기록에는 결과만, 풀어 쓴 대화는 오른쪽 사이드바 에이전트 칸에서 연다 */}
          {chat && <button className="a record-chat-link" data-ui="대화 보기" onClick={() => openChatInSidebar(rid, chat.id)}>{Icon.bot}{t('대화 보기', 'View conversation')} ›</button>}
        </span>
        <span className="record-meta-right">
          {/* 고치게 하기 (11/21): 부른 에이전트는 읽기만 한다. 고치는 일이라고 답했으면 여기서 눌러야 같은 대화가 노트를 고치고, 고친 것은 수정 검토로 간다 */}
          {chat?.needsEdit && !live && c.state !== '끝냄' && <button className="btn sm" data-ui="고치게 하기" disabled={busy} data-tip={t('이 대화가 노트를 고칩니다. 고친 것은 수정 검토에서 승인합니다', 'This conversation changes the note. You approve the changes in change review')} onClick={() => void commentsApi(rid).fix(file.target, c.id).catch((e: Error) => flash(e.message))}>{t('고치게 하기', 'Have it changed')}</button>}
          {/* 답하기: 아이콘 하나로 오른쪽 아래에 고정 (11/28). 화면 맨 위 내 차례 카드만 주 버튼(11/29). 내가 쓰고 아직 답이 없으면 두지 않는다(고치기는 ⋯ 안, 10/19 10:36) */}
          {!onPick && onReply && talk && c.state !== '끝냄' && !live && !unanswered && !replying && <button className={`btn sm record-reply-btn${turn && lead ? ' primary' : ''}`} data-ui="답하기" data-tip={work ? undefined : t('답하기', 'Reply')} aria-label={t('답하기', 'Reply')} disabled={busy} onClick={() => setReplying(true)}>{Icon.reply}<span className="record-wide">{t('답하기', 'Reply')}</span></button>}
        </span>
      </div>
      {editsOpen && chat && <InlineEdits rid={rid} files={chat.changed} />}
      {showReply && onReply && <RecordReply keep={`${rid}:${c.id}`} busy={busy} asked={Boolean(c.by)} onReply={async (text) => { const ok = await onReply(text); if (ok) setReplying(false); return ok }}
        onCancel={() => setReplying(false)} />}
      {todoTalk && (todoTalk.records.length > 0 || talkOpen) && <TodoTalk records={todoTalk.records} busy={busy} actions={todoTalk}
        onSend={async (k, text) => { const ok = await todoTalk.send(k, text); if (ok) setTalkOpen(false); return ok }} onCancel={todoTalk.records.length ? undefined : () => setTalkOpen(false)} />}
    </div>
  </article></RepoPathContext.Provider>
}

/** 기록의 대화가 일하는 동안 맨 아래 한 줄 (10/28 시안 1-3): 숨 쉬는 점 · 무엇을 하는지 · 걸린 시간, 오른쪽 ■ 멈추기(그 차례만 끊고 맥락은 남는다) */
function RecordWorking({ chat }: { chat: ChatRow }) {
  const rid = chat.rid
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(h) }, [])
  const [stopping, setStopping] = useState(false)
  const wait = chat.state === 'waiting'
  const label = wait ? t('Claude가 허락을 기다려요', 'Claude is waiting for your permission') : chat.state === 'queued' ? t('차례를 기다리는 중', 'Waiting in line') : t('Claude가 답을 쓰는 중', 'Claude is writing an answer')
  const took = workedFor(chat.since, now)
  return <div className={`record-working${wait ? ' wait' : ''}`} role="status" data-ui="답 쓰는 중">
    {wait ? <span className="turn-dot" aria-hidden /> : <span className="record-working-dot" aria-hidden />}
    {wait ? <button className="a" onClick={() => openChatInSidebar(rid, chat.id)}>{label}</button> : <span className="record-working-label">{label}</span>}
    {took && <span className="record-working-time">· {took}</span>}
    <span className="sp" />
    <button className="icon-btn sm tip-end" data-ui="답 멈추기" data-tip={t('멈추기', 'Stop')} aria-label={t('멈추기', 'Stop')} disabled={stopping}
      onClick={() => { setStopping(true); void agentChatsApi.stop(chat.id).catch(() => undefined).finally(() => setStopping(false)) }}><span className="record-stop-sq" aria-hidden /></button>
  </div>
}

/** 할 일 아래 줄의 대화 요약: "· 지시 1 · 에이전트 대기" */
function talkSummary(records: CommentEntry[]): string {
  const counts = (['질문', '지시'] as const).map((k) => [k, records.filter((r) => r.kind === k).length] as const).filter(([, n]) => n > 0)
  const last = records.at(-1)!
  const waiting = last.state === '대기' && !last.by
  return `· ${[...counts.map(([k, n]) => `${kindLabel(k)} ${n}`), waiting ? t('에이전트 대기', 'Waiting for agent') : stateLabel(last.state ?? '답함')].join(' · ')}`
}

/**
 * 할 일에 대해 에이전트에게 묻기 · 맡기기 (10/19 결정, 시안 2절 "채팅 모양"): 이은 질문 · 지시를 기록 대화와 같은 말풍선으로
 * (내 글 오른쪽, 에이전트 글 왼쪽), 아래 입력란의 오른쪽 아래 버튼이 종류다. 에이전트가 답하기 전에는 기다림 한 줄.
 */
interface TodoTalkActions {
  asking(r: CommentEntry): boolean; onAsk(r: CommentEntry): void
  onState(r: CommentEntry, state: '대기' | '끝냄'): Promise<boolean>; onDelete(r: CommentEntry): Promise<void>
}

function TodoTalk({ records, busy, actions, onSend, onCancel }: { records: CommentEntry[]; busy: boolean; actions: TodoTalkActions; onSend(kind: '질문' | '지시', text: string): Promise<boolean>; onCancel?(): void }) {
  const [text, setText] = useState('')
  const last = records.at(-1)
  const lastWord = last?.answers.at(-1)
  const waiting = !!last && last.state === '대기' && !last.by && (!lastWord || lastWord.by === USER_ANSWER_BY)
  const send = async (kind: '질문' | '지시') => { if (text.trim() && !busy && await onSend(kind, text.trim())) setText('') }
  const label = records.length ? t('이어서 묻거나 덧붙이기', 'Ask more or add to it') : t('이 할 일에 대해 에이전트에게 묻기', 'Ask the agent about this to-do')
  return <div className="todo-talk" data-ui="할 일 대화">
    {records.length > 0 && <ul className="fbp-thread">
      {records.flatMap((r) => [
        <SayCard key={r.id} me ui="사용자 글" name={t('사용자', 'User')} tag={kindLabel(recordKind(r))} when={recordWhen(r.id).label}
          end={<span className="record-actions" data-ui="고치기·지우기">
            {r.state !== '끝냄' && <button className="icon-btn sm" data-ui="에이전트에게 보내기" data-tip={actions.asking(r) ? t('Claude가 답을 쓰는 중…', 'Claude is writing an answer…') : t('에이전트에게 보내기', 'Send to agent')} aria-label={t('에이전트에게 보내기', 'Send to agent')} disabled={busy || actions.asking(r)} onClick={() => actions.onAsk(r)}>{Icon.spark}</button>}
            <button className="icon-btn sm" data-tip={r.state === '끝냄' ? t('다시 열기', 'Reopen') : t('완료', 'Close')} aria-label={r.state === '끝냄' ? t('다시 열기', 'Reopen') : t('완료', 'Close')} disabled={busy} onClick={() => void actions.onState(r, r.state === '끝냄' ? '대기' : '끝냄')}>{r.state === '끝냄' ? Icon.reopen : Icon.check}</button>
            {r.answers.length === 0 && <button className="icon-btn sm tip-end" data-tip={t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} disabled={busy} onClick={() => void actions.onDelete(r)}>{Icon.trash}</button>}
          </span>}><MemoText text={r.body} /></SayCard>,
        ...r.answers.map((a, i) => a.by === '앱' ? <li key={`${r.id}-${i}`} className="fbp-say-wait muted">{a.body}</li>
          : <SayCard key={`${r.id}-${i}`} me={a.by === USER_ANSWER_BY} ui={a.by === USER_ANSWER_BY ? '사용자 글' : '에이전트 글'} name={a.by === USER_ANSWER_BY ? t('사용자', 'User') : <Author by={a.by} />} when={a.at}>
            <MemoText text={a.body} />
          </SayCard>),
      ])}
    </ul>}
    {waiting ? <p className="fbp-say-wait muted">{t('에이전트의 답을 기다립니다', 'Waiting for the agent to answer')}</p>
      : <div className="ac-composer ac-composer-sm fbp-compose record-reply" data-ui="할 일 입력란">
        <div className="ac-input"><textarea rows={2} value={text} disabled={busy} aria-label={label} placeholder={label} autoFocus={!records.length}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => onListKey(e, setText)} /></div>
        <div className="fbp-compose-row"><span className="sp" />
          {onCancel && <button className="btn sm" disabled={busy} onClick={onCancel}>{t('취소', 'Cancel')}</button>}
          {/* 지시 버튼은 뺐다 (11/21 안 A): 맡길 일은 에이전트 입력란에서. 예전에 이은 지시는 위 대화에 그대로 보인다 */}
          <button className="btn primary sm tip-end" disabled={busy || !text.trim()} data-tip={t('에이전트가 읽고 답합니다. 맡길 일은 에이전트 탭에서 보냅니다', 'The agent reads and answers. Hand work over in the Agent tab')} onClick={() => void send(last?.kind === '지시' && last.state !== '끝냄' ? '지시' : '질문')}>{t('보내기', 'Send')}</button>
        </div>
      </div>}
  </div>
}

/** 기록 파일에 적을 때 머리처럼 보이는 줄 앞에 붙인 \를 보일 때만 뗀다 */
const unguard = (s: string) => s.replace(/^\\(?=#{1,6} )/gm, '')

function RecordAnswer({ answer, clamp = (body) => body }: { answer: CommentEntry['answers'][number]; clamp?(body: ReactNode): ReactNode }) {
  const mine = answer.by === USER_ANSWER_BY
  return <div className={`cmt-answer${mine ? ' mine' : ''}`}><div className="cmt-answer-head">{mine ? <span>{t('사용자', 'User')}</span> : <><span>{t('답', 'Answer')}</span><span className="cmt-answer-by" title={answer.by}>· <Author by={answer.by} /></span></>}<span className="muted cmt-time">· {answer.at}</span></div>
    {clamp(<AnswerBody answer={answer} />)}
  </div>
}

/** 마지막 답이 다섯 줄을 넘으면 접고 「더 보기」 (10/28 피드백 20:57). 누르면 그 기록을 펼친다 */
function Clamp({ onMore, children }: { onMore(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const check = () => setOver(el.scrollHeight > el.clientHeight + 1)
    check()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check)
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [])
  return <>
    <div ref={box} className={`record-clamp${over ? ' over' : ''}`}>{children}</div>
    {over && <button className="a record-more" data-ui="더 보기" onClick={onMore}>{t('더 보기', 'Show more')}</button>}
  </>
}

/**
 * 답 글과 고침 제안(바꿀 글 → 바꾼 글). 「노트에 적용」은 10/28 결정으로 없앴다: 에이전트의 노트 고침은 모두 수정 검토로 가서 고친 뒤 승인한다.
 * 그 전에 받은 답의 제안은 읽을 수 있게 그대로 보인다
 */
function AnswerBody({ answer }: { answer: CommentEntry['answers'][number] }) {
  const { text, fixes } = useMemo(() => splitNoteFixes(answer.body), [answer.body])
  return <>
    {text && <MemoText text={text} />}
    {fixes.length > 0 && <div className="record-fixes" data-ui="고침 제안">
      {fixes.map((f, i) => <div className="record-fix" key={i}>
        <pre className="record-fix-before"><span className="record-fix-label">{t('바꿀 글', 'Text to replace')}{'\n'}</span>{unguard(f.before)}</pre>
        <pre className="record-fix-after"><span className="record-fix-label">{t('바꾼 글', 'Replacement')}{'\n'}</span>{unguard(f.after)}</pre>
      </div>)}
    </div>}
  </>
}

/** 질문 · 지시 아래 답하기 (10/15, 10/21 "이어 쓰기"에서 이름 바꿈). 에이전트가 물은 것이면 답이 되어 답함, 내가 쓴 것이면 다시 에이전트 차례 */
const unsentReplies = draftMap<string>()
function RecordReply({ keep, busy, asked, onReply, onCancel }: { keep: string; busy: boolean; asked: boolean; onReply(text: string): Promise<boolean>; onCancel?(): void }) {
  // 적던 답은 다른 화면을 보고 와도 남는다 (보내면 지움, 앱을 다시 열면 없음)
  const [text, setText] = useState(() => unsentReplies.get(keep) ?? '')
  useEffect(() => { if (text) unsentReplies.set(keep, text); else unsentReplies.delete(keep) }, [keep, text])
  // 보내면 이 칸이 먼저 사라져(답하기 접힘 · 내 차례 풀림) setText가 닿지 않는다: 적던 글을 여기서 지운다
  const send = async () => { if (text.trim() && !busy && await onReply(text.trim())) { unsentReplies.delete(keep); setText('') } }
  const sendKey = useCmdEnter(() => void send())
  const label = asked ? t('에이전트에게 답하기', 'Answer the agent') : t('이어서 묻거나 덧붙이기', 'Ask more or add to it')
  return <div className="ac-composer ac-composer-sm fbp-compose record-reply" data-ui="이어 쓰기" onKeyDown={sendKey.onKeyDown} onCompositionEnd={sendKey.onCompositionEnd}>
    <div className="ac-input"><textarea rows={2} value={text} disabled={busy} aria-label={label} placeholder={label}
      onChange={(e) => setText(e.target.value)} onKeyDown={(e) => onListKey(e, setText)} /></div>
    <div className="fbp-compose-row"><span className="sp" />{onCancel && <button className="btn sm" disabled={busy} onClick={onCancel}>{t('취소', 'Cancel')}</button>}<button className="btn primary sm" data-tip={t('답하기 (⌘↵)', 'Reply (⌘↵)')} disabled={busy || !text.trim()} onClick={() => void send()}>{t('답하기', 'Reply')}</button></div>
  </div>
}
