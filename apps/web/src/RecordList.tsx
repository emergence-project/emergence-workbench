import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { SendBox } from './parts/SendArea'
import { LIBRARY_RID, localDate, stripDue } from '@rw/core'
import { monthDay } from './format'
import { agentChatsApi, commentsApi, type ChatRow, type CommentEntry, type CommentKind, type RecordFile } from './api'
import { askClaude, askErrors, asking, askKey, useAskTick, useSlot } from './Comments'
import { flash } from './flash'
import { useRecordActions, type RecordWrites } from './useRecordActions'
import { MemoText } from './memo'
import { RepoPathContext } from './repoPaths'
import { Icon } from './icons'
import { askConfirm } from './askText'
import { Clamp } from './parts/Clamp'
import { ListArea } from './parts/ListArea'
import { go } from './router'
import { filterByStatus, filterRecords, hasNewAnswer, isAgentAskTurn, isTalkKind, recordDue, recordKind, recordWhen, rebaseRecordEdit, sortRecords, todoParts, todoTalks, USER_ANSWER_BY, type PanelFilter, type RecordEdit, type StatusFilter } from './recordsPanelHelpers'
import { kindLabel, recordTitleLabel, stateLabel } from './recordLabels'
import { SayCard } from './parts/Conversation'
import { t } from './i18n'
import { uiShown } from './uiNames'
import { focusTodo, todoKey } from './workRecords'
import { recordOpenKey, useRecordOpen } from './recordFold'
import { useQuery } from '@tanstack/react-query'
import { qk } from './queries'
import { liveChat } from './recordChat'
import { openChatInSidebar } from './agentPanelOpen'
import { InlineEdits } from './InlineEdits'
import { Card, CardActions, CardAct, CardLabel, CardTurn, type CardKind } from './parts/Card'
import { AgentTag, UserTag } from './parts/NameTag'
import { RecordReply, RecordThread, unsentReplies } from './RecordThread'
import { draftMap } from './unsent'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { Empty } from './parts/Empty'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { recordLocks } from './recordLocks'
import { RecordTask } from './TaskStart'
import { TodoDue } from './RecordLine'
import { RecordPlaceChip } from './RecordPlaceChip'
import { RECORD_KIND_ICON } from './recordKindIcon'
import { Banner } from './parts/Banner'

/** 붙은 곳의 이름과 툴팁 (주면 줄 번호 대신). 없으면 줄 · 쪽 번호 */
export type RecordPlaceOf = (c: CommentEntry) => { label: string; tip: string } | undefined

export function RecordList({ rid, file, filter, status, onGo, items: suppliedItems, work = false, showSource = work, placeOf, pick, liftTurns = false, onFold, byPlace = false }: {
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
  /** 할 일에 딸린 내 차례 질문을 할 일 아래 대화에서 빼고 「에이전트 질문 n · 위에서 답하기」로만 (목록 맨 위에 카드로 따로 두는 RecordBoard, 11/29) */
  liftTurns?: boolean | 'asked'
  /** 펼친 카드를 한 줄로 접기 (넓은 기록 화면, 12/26). 있으면 상단줄 끝에 접기 단추가 있고, 카드를 눌러도 접는다 */
  onFold?(c: CommentEntry): void
  /** 노트별 칸 안의 카드: 칸 머리에 노트 이름이 있어 카드에는 적지 않는다 (12/26) */
  byPlace?: boolean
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
    const ok = await act(async (w) => { await w.add(file.target, { kind, title: file.title, ...(file.source && { source: file.source }), text, todo: todo.id }) })
    return ok
  }
  // 기록마다 에이전트 대화 (10/28 시안 QHNCb6oYYUN4FtFLkqh2bJ): 일하는 중 줄 · 「대화 보기」. 대화는 이 맥의 앱 설정 폴더에 있다
  const chats = useQuery({ queryKey: qk.agentChatList(rid), queryFn: () => agentChatsApi.list(rid) }).data?.chats
  const chatOf = (id: string) => chats?.find((x) => x.record?.target === file.target && x.record.id === id)
  const askError = (suppliedItems ?? file.comments).map((c) => askErrors.get(askKey(rid, file.target, c.id))).find(Boolean)
  return <>
    {(error ?? askError) && <Banner danger>{error ?? askError}</Banner>}
    {!items.length && suppliedItems === undefined && <Empty className="records-empty">{kindItems.length && status ? (status === '완료' ? t('완료한 기록이 없습니다.', 'No done records.') : t('진행 중인 기록이 없습니다.', 'No records in progress.'))
      : filter === '전체' ? t('아직 기록이 없습니다. 아래에서 적어 보세요.', 'No records yet. Write one below.') : t(`${filter} 기록이 없습니다.`, `No ${kindLabel(filter).toLowerCase()} records.`)}</Empty>}
    {items.map((c) => <RecordRow key={c.id} active={active === c.id} c={c} hash={file.hash} busy={busy} onGo={() => onGo(c)} onFold={onFold && (() => onFold(c))} byPlace={byPlace} chat={chatOf(c.id)}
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
/** 본문줄의 모양: 질문 · 지시는 물음과 딸린 답, 메모는 옅은 글, 할 일은 굵은 한 줄 */
const CARD_KIND: Record<string, CardKind> = { 질문: 'ask', 지시: 'ask', '할 일': 'todo', 메모: 'memo' }

/** 고치다 저장하지 않은 기록 글 (기록마다). 다른 화면을 보고 와도 남고, 저장하거나 취소하면 지운다 */
const unsavedEdits = draftMap<{ edit: RecordEdit; kind: CommentKind }>()

export interface RecordRowProps {
  c: CommentEntry; active: boolean; hash: string; busy: boolean; asking: boolean; onAsk(): void; onGo(): void
  /** 작은 카드로 접기 */
  onFold?(): void; byPlace?: boolean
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
  /** 이 기록의 에이전트 대화 (있으면 「대화 보기」, 일하는 중이면 「답변 중…」 줄과 멈추기) */
  chat?: ChatRow
}

/**
 * 기록 카드 (12/1 사용자 결정 「카드 통일」, 틀은 Card.tsx): 상단줄 왼쪽 차례 점 · 종류 아이콘과 이름 · 상태 태그 · 덧붙임(고정됨 · 붙은 곳),
 * 오른쪽 주요 행동(질문 = 답하기 · ✓, 할 일 = ✓, 메모 = 없음)과 ⋯(수정 · 고정 · 답 요청 · 에이전트에게 보내기 · 종류 바꾸기 · 완료로 넘기기 · 삭제).
 * 본문줄은 종류마다 다르고 딸린 답은 「ㄴ」자 선(RecordThread.tsx), 하단줄은 쓴 이 · 시각 · 상태 글 · 딸린 것 ›(행동 단추 없음).
 * 좁은 기록 칸과 넓은 기록 화면(work)이 같은 자리이고, 넓으면 주요 행동에 이름이 붙는다
 */
export function RecordRow({ c, active, hash, busy, asking: asking_, onAsk, onGo, onFold, byPlace = false, onState, onPin, picked, onPick, onEdit, onDelete, onReply, rid, file, work = false, showSource = work, dateLabel, journal = false, place, talk: todoTalk, todoText, chat }: RecordRowProps) {
  const [talkOpen, setTalkOpen] = useState(false)
  const row = useRef<HTMLElement>(null)
  useEffect(() => { if (active) row.current?.scrollIntoView({ block: 'nearest' }) }, [active])
  const editKey = `${rid}:${file.target}:${c.id}`
  const [edit, setEdit] = useState<RecordEdit | null>(() => unsavedEdits.get(editKey)?.edit ?? null)
  const closeEdit = () => { unsavedEdits.delete(editKey); setEdit(null) }
  useEffect(() => { setEdit((current) => current ? rebaseRecordEdit(current, c.body, hash) : null) }, [c.body, hash])
  const conflict = edit !== null && edit.hash !== hash
  const kind = recordKind(c)
  const when = recordWhen(c.id)
  const date = dateLabel ?? when.label
  const hasPlace = !c.lost && Boolean(c.line || c.page)
  // 쓴 이 (10/15): 정보 줄에 by가 없으면 사용자. 에이전트가 물은 질문이 대기면 사용자 차례(주황 점)
  // 상단줄 점은 에이전트가 물은 것만. 내 기록의 새 답은 딸린 답 줄의 점이 맡는다(둘 다 내 차례로 센다, 12/1)
  const turn = isAgentAskTurn(c)
  const talk = isTalkKind(kind)
  const done = c.state === '끝냄'
  // 답하기 입력란은 상단줄 오른쪽 ↩로 연다 (11/28: 내 차례 카드도 접어 둔다). 적던 답이 있으면 열어 둔다
  const [replying, setReplying] = useState(() => unsentReplies.has(`${rid}:${c.id}`))
  // 고친 곳 (10/28 사용자 정정): 수정 검토 화면으로 가지 않고 기록 아래에 펼쳐 그 자리에서 고쳐 승인한다
  const [editsOpen, setEditsOpen] = useState(false)
  // 내가 쓴 질문 · 지시에 아직 답이 없으면 덧붙일 대화가 없어 글을 고친다 (10/19 피드백 10:36)
  const unanswered = !c.by && c.answers.length === 0
  // 대화가 일하는 동안은 답하기를 숨긴다 (멈추기는 「답변 중…」 줄의 멈추기)
  const live = liveChat(chat)
  const canReply = Boolean(onReply) && talk && !done && !live && !unanswered
  // 고칠 때 종류 바꾸기 (10/21): 내가 쓰고 답이 없는 메모 · 할 일 · 질문 · 지시만. 할 일 · 바뀐 곳에 이은 질문과 일지 줄은 그대로
  const kindEditable = !journal && !c.by && c.answers.length === 0 && !c.todo && !c.edit && (editKinds(kind) as readonly string[]).includes(kind)
  const [editKind, setEditKind] = useState<CommentKind>(() => unsavedEdits.get(editKey)?.kind ?? kind as CommentKind)
  useEffect(() => { if (!edit) setEditKind(kind as CommentKind) }, [edit, kind])
  useEffect(() => {
    if (!edit) return
    if (edit.text !== edit.original || editKind !== kind) unsavedEdits.set(editKey, { edit, kind: editKind })
    else unsavedEdits.delete(editKey)
  }, [edit, editKind, kind, editKey])
  const save = async () => { if (edit && !conflict && edit.text.trim() && await onEdit(edit.text, edit.hash, kindEditable ? editKind : undefined)) closeEdit() }
  // 할 일에는 「작업으로 전환했습니다」 한 줄만 답으로 달린다: 아래 작업 링크가 같은 것을 보이므로 답으로 그리지 않는다
  const said = kind === '할 일' ? c.answers.filter((a) => a.by !== '앱') : c.answers
  // 딸린 답은 접어 두고 「답변 n ›」 한 줄로 (12/1). 펼친 것은 기록마다 기억한다
  const [open, setOpen] = useRecordOpen(recordOpenKey(rid, file.target, c.id))
  // 글 속 저장소 경로는 링크로, 누르면 파일 탭 (10/19). 지식 라이브러리 기록은 프로젝트 탭이 없어 글 그대로
  const paths = useMemo(() => rid === LIBRARY_RID ? null : { rid, from: { target: file.target, id: c.id } }, [rid, file.target, c.id])
  const memoOpen = kind === '메모' && !c.unsorted
  // ⋯ 안 (12/1): 상태와 상관없이 언제든 하는 관리. 11/30의 「자주 쓰는 동작은 카드 겉에」를 바꿨다(겉에는 차례를 끝내는 행동만)
  // 답이 달린 기록 · 완료 기록은 고치지 않고, 답이 달린 기록은 지우지 않는다 (명세 59: 할 수 없는 일은 메뉴에 두지 않는다)
  const locks = recordLocks(c)
  const moreItems: MoreItem[] = [
    ...(kind === '할 일' && !work && rid !== LIBRARY_RID ? [{ label: t('할 일 목록에서 보기', 'Show in the to-do list'), ui: '할 일 목록에서 보기', onClick: () => openTodo() }] : []),
    ...(locks.edit ? [{ label: t('수정', 'Edit'), ui: '기록 수정', onClick: () => setEdit((current) => current ?? { text: c.body, original: c.body, hash }) }] : []),
    ...(onPin ? [{ label: c.pinned ? t('고정 풀기', 'Unpin') : t('위에 고정', 'Pin to top'), ui: '위에 고정', onClick: () => void onPin(!c.pinned) }] : []),
    // 그냥 남긴 메모의 「답 요청」 (11/21 안 A3): 누르면 이 메모가 질문이 되고 에이전트가 읽고 답한다
    ...(kind === '메모' && !c.by && c.src !== 'app' && !done ? [{ label: asking_ ? t('에이전트에게 보내는 중…', 'Sending to the agent…') : t('답 요청', 'Ask for an answer'), ui: '답 요청', disabled: asking_, onClick: onAsk }] : []),
    // 아직 대화가 없는 내 질문 · 지시는 설정과 상관없이 여기서 지금 보낸다 (10/28 23:51 피드백)
    ...(talk && !c.by && !chat && !done ? [{ label: asking_ ? t('Claude가 답을 쓰는 중…', 'Claude is writing an answer…') : t('에이전트에게 보내기', 'Send to agent'), ui: '에이전트에게 보내기', disabled: asking_, onClick: onAsk }] : []),
    // 고치게 하기 (11/21): 부른 에이전트는 읽기만 한다. 고치는 일이라고 답했으면 여기서 눌러야 같은 대화가 노트를 고치고, 고친 것은 수정 검토로 간다
    ...(chat?.needsEdit && !live && !done ? [{ label: t('고치게 하기', 'Have it changed'), ui: '고치게 하기', onClick: () => void commentsApi(rid).fix(file.target, c.id).catch((e: Error) => flash(e.message)) }] : []),
    // 종류 바꾸기: 글은 두고 종류만. 조건은 고칠 때와 같다 (kindEditable)
    ...(kindEditable ? editKinds(kind).map((k, i): MoreItem => ({ label: kindLabel(k), checked: k === kind, radio: { group: t('종류 바꾸기', 'Change kind'), ui: '기록 종류 바꾸기' }, divider: i === 0, lead: <span className="record-kind-ico">{RECORD_KIND_ICON[k]}</span>,
      onClick: () => { if (k !== kind) void onEdit(c.body, hash, k) } })) : []),
    ...(memoOpen ? [{ label: done ? t('다시 열기', 'Reopen') : t('완료로 넘기기', 'Move to done'), ui: '메모 완료', divider: true, onClick: () => void onState(done ? '대기' : '끝냄') }] : []),
    ...(locks.remove ? [{ label: t('삭제', 'Delete'), ui: '기록 삭제', divider: !memoOpen, danger: true, onClick: () => void onDelete() }] : []),
  ]
  // 오른쪽 기록 칸의 할 일 (12/25 피드백 13:39): 카드를 누르면 기록 화면의 할 일 목록에서 그 할 일을 연다. 붙은 곳으로 가기는 상단줄의 곳 이름이 한다.
  // 지식 라이브러리에는 기록 화면이 없고, 여럿 선택 · 고치는 중에는 화면을 옮기지 않는다
  const inTodoList = kind === '할 일' && !work && rid !== LIBRARY_RID
  const openTodo = () => { focusTodo(todoKey({ target: file.target, id: c.id })); go({ page: 'records', rid }) }
  const opensTodo = inTodoList && !onPick && !edit
  const closeLabel = done ? t('다시 열기', 'Reopen') : t('완료', 'Close')
  const goTip = place ? `${t('그 자리로 가기', 'Go to the spot')} · ${place.tip}` : t('그 자리로 가기', 'Go to the spot')
  const spot = place?.label ?? (c.page ? t(`${c.page}쪽`, `p. ${c.page}`) : t(`${c.line}줄`, `line ${c.line}`))
  const top = <>
    {onPick && <input type="checkbox" className="record-pick" data-ui="기록 선택" aria-label={t('선택', 'Select')} checked={picked ?? false} onChange={onPick} />}
    {/* 내 차례는 주황 점만, 이름은 툴팁 (11/29 「내 차례」 글자를 뺌, 12/1 주황 테두리도 뺌) */}
    {turn && <CardTurn />}
    {/* 고치는 중이면 표지 자리가 종류 고르기 (12/1) */}
    {edit && kindEditable ? <Segmented small role="group" aria-label={t('기록 종류', 'Record kind')} data-ui="기록 종류 바꾸기">
      {editKinds(kind).map((k) => <button key={k} type="button" className={editKind === k ? 'on' : ''} aria-pressed={editKind === k} disabled={busy} onClick={() => setEditKind(k)}>{RECORD_KIND_ICON[k]}{kindLabel(k)}</button>)}
    </Segmented> : <CardLabel icon={RECORD_KIND_ICON[kind] ?? Icon.memo}>{kindLabel(kind)}</CardLabel>}
    {kind === '할 일' && !edit && <TodoDue c={c} done={done} />}
    {c.unsorted && <Tag>{t('분류 전', 'Unsorted')}</Tag>}
    {c.pinned && <span className="kcard-m kcard-fixed" data-ui="고정 표시">{t('고정됨', 'Pinned')}</span>}
    {/* 어디 (붙은 곳): 누르면 그 노트 · 화면을 열고 본문의 그 자리로 간다. 프로젝트에 붙은 기록은 갈 곳이 없어 기록 탭에서만 이름을 적는다. 칸에서 펼친 카드는 칸이 좁아 하단줄에 작은 카드와 같은 칩으로 둔다 (12/26) */}
    {onFold ? null : showSource && file.target === 'project' && !hasPlace ? work && <span className="kcard-m">{t('이 프로젝트', 'This project')}</span>
      : (showSource || hasPlace) && <button className="kcard-m record-goto" title={goTip} onClick={onGo}>
        {[showSource && (file.target === 'project' ? t('이 프로젝트', 'This project') : recordTitleLabel(file.title)), hasPlace && spot].filter(Boolean).join(' · ')}</button>}
    {/* 오른쪽: 차례를 끝내는 행동 둘까지와 ⋯. 여럿 선택 · 고치는 중에는 숨긴다 */}
    {!onPick && !edit && <CardActions data-ui="고치기·지우기">
      {canReply && !replying && <CardAct icon={Icon.reply} label={t('답하기', 'Reply')} data-ui="답하기" disabled={busy} onClick={() => setReplying(true)} />}
      {(talk || kind === '할 일') && <CardAct icon={done ? Icon.reopen : Icon.check} label={closeLabel} data-ui="기록 완료" disabled={busy} onClick={() => void onState(done ? '대기' : '끝냄')} />}
      <MoreMenu small items={moreItems} disabled={busy} />
      {onFold && <IconButton sm data-ui="기록 접기" className="tip-end record-fold" data-tip={t('접기', 'Collapse')} aria-label={t('접기', 'Collapse')} aria-expanded onClick={onFold}>{Icon.caret}</IconButton>}
    </CardActions>}
  </>
  const bottom = <>
    {onFold && !byPlace && file.target !== 'project' && <RecordPlaceChip file={file} onOpen={onGo} />}
    {onFold && hasPlace && <TextButton data-ui="그 자리로 가기" title={goTip} onClick={onGo}>{spot}</TextButton>}
    {/* 쓴 이: 에이전트 로고 + 이름, 내가 쓴 질문 · 지시는 사진 + 「나」(메모 · 할 일은 내가 쓴 것이 기본이라 적지 않는다). by = 에이전트, src app = 앱이 저절로, 둘 다 없는 새 기록 = 앱 밖에서 직접 쓴 것(오류) */}
    {c.by ? <span className="record-by" title={t('쓴 에이전트', 'Written by an agent')}><AgentTag by={c.by} /></span>
      : c.noAuthor ? <span className="record-by no-author" title={t('앱이나 MCP를 거치지 않고 파일에 직접 쓴 기록입니다', 'Written straight into the file, not through the app or MCP')}>{t('작성자 없음', 'No author')}</span>
        : c.src === 'app' ? <span className="record-by" title={t('앱이 자동으로 남긴 기록', 'Left by the app')}>{t('앱', 'App')}</span>
          : talk && !journal && <span className="record-by"><UserTag /></span>}
    {date && <span className="kcard-when" title={dateLabel ? undefined : when.title}>{date}</span>}
    {c.lost && <span>{t('자리를 잃음', 'Position lost')}</span>}
    {journal && <span>{t('일지', 'Journal')}</span>}{c.split && <Tag>{t('나눔', 'Split')}</Tag>}
    {talk && !turn && (work || c.state) && <span>{work ? stateLabel(c.state ?? (c.answers.length ? '답함' : '대기')) : c.state === '대기' ? t('에이전트 대기', 'Waiting for agent') : stateLabel(c.state!)}</span>}
    {!!todoTalk?.lifted && <span data-ui="위로 올린 질문">{t(`내 차례 ${todoTalk.lifted} · 위에서 답하기`, `${todoTalk.lifted} for you · answer above`)}</span>}
    {todoTalk && (todoTalk.records.length > 0 ? <span>{talkSummary(todoTalk.records)}</span>
      : <TextButton data-ui="에이전트에게" aria-expanded={talkOpen} onClick={() => setTalkOpen((v) => !v)}>{t('에이전트에게', 'Ask the agent')} ›</TextButton>)}
    {/* 이 기록의 대화가 노트를 고쳤으면 고친 곳을 이 자리에 펼친다 (10/28 정정: 페이지를 옮기지 않고, 넓게 볼 때만 수정 검토로) */}
    {chat && chat.changed.length > 0 && <TextButton data-ui="수정 검토에서 보기" aria-expanded={editsOpen} onClick={() => setEditsOpen(!editsOpen)}>{editsOpen ? t('고친 곳 접기', 'Hide changes') : t('고친 곳 검토 ›', 'Review changes ›')}</TextButton>}
    {/* 대화 보기 (10/28 시안): 기록에는 결과만, 풀어 쓴 대화는 오른쪽 사이드바 에이전트 칸에서 연다 */}
    {chat && <TextButton data-ui="대화 보기" onClick={() => openChatInSidebar(rid, chat.id)}>{t('대화 보기', 'View conversation')} ›</TextButton>}
  </>
  return <RepoPathContext.Provider value={paths}><Card ref={row} kind={CARD_KIND[kind] ?? 'memo'} on={active} link={opensTodo} wide={work && !onFold} data-ui="기록 줄" data-ui-item={c.id}
    className={`record-row${turn ? ' turn' : ''}${done ? ' done' : ''}${c.split ? ' split' : ''}`} top={top} bottom={bottom}
    onClick={(e) => {
      const at = e.target as Element
      if (at.closest('button, input, textarea, a, summary')) return
      if (onFold) { if (!at.closest('.todo-talk, .record-thread') && !window.getSelection()?.toString()) onFold() }
      else if (!opensTodo) onGo()
      // 할 일 아래 대화를 읽거나 글을 끌어 고르는 동안에는 화면을 옮기지 않는다
      else if (!at.closest('.todo-talk') && !window.getSelection()?.toString()) openTodo()
    }}>
    {todoText && <div className="record-part" title={todoText}>{Icon.todo}<span>{t('할 일', 'To-do')} “{todoText.split('\n')[0]}”</span></div>}
    {c.part && <div className="record-part" title={c.part}>{Icon.point}<span>{uiShown(c.part)}{c.partText && ` “${c.partText}”`}</span></div>}
    {/* 가리킨 곳(인용)은 글 위에. 고치는 중에도 입력란 위에 그대로 둔다 */}
    {c.quote && <blockquote className="kcard-quote" style={c.color ? { borderColor: `var(--paint-${c.color})` } : undefined}>{c.quote}</blockquote>}
    {edit && conflict && <div className="record-conflict" role="alert"><p>{t('다른 곳에서 글을 고쳤습니다. 새 글을 확인한 뒤 적던 글로 저장할 수 있습니다.', 'The text was edited elsewhere. Review the new text, then you can save yours.')}</p><MemoText text={c.body} /><Button sm disabled={busy} onClick={() => setEdit({ ...edit, original: c.body, hash })}>{t('새 글 확인함', 'Reviewed new text')}</Button></div>}
    {/* 고치는 중 (12/1): 입력란 상자 안 오른쪽 아래에 취소 · 저장(채우지 않은 단추), ⌘↵ · Esc */}
    {edit ? <SendBox className="kcard-edit" data-ui="기록 수정 입력란" onSend={() => void save()} onKeyDown={(e) => { if (e.key === 'Escape') closeEdit() }}>
      <ListArea autoFocus aria-label={t('기록 수정', 'Edit record')} rows={3} value={edit.text} disabled={busy} onText={(text) => setEdit({ ...edit, text })} />
      <div className="kcard-edit-row">
        <span className="t-meta">{t('⌘↵ 저장 · Esc 취소', '⌘↵ save · Esc cancel')}</span><span className="sp" />
        <Button sm disabled={busy} onClick={closeEdit}>{t('취소', 'Cancel')}</Button>
        <Button sm disabled={busy || conflict || !edit.text.trim()} onClick={() => void save()}>{Icon.check}{t('저장', 'Save')}</Button>
      </div>
    </SendBox> : <div className={`kcard-text record-body${c.by ? ' is-asked' : ''}`}>{kind === '할 일' ? <TodoText text={recordDue(c) ? stripDue(c.body) : c.body} full={!!onFold} /> : <MemoText text={c.body} />}</div>}
    {/* 답이 달린 메모도 답을 보인다 (12/14 피드백 15:09): 답이 있으면 지우기 · 고치기가 잠기는데, 답이 안 보이면 왜 잠겼는지 알 수 없다 */}
    {(talk || said.length > 0) && <RecordThread answers={said} open={open} onOpen={setOpen} full={!!onFold} fresh={talk && hasNewAnswer(c)} chat={live ? chat : undefined} waiting={asking_} />}
    {talk && !journal && !edit && <RecordTask rid={rid} target={file.target} record={c} live={live} />}
    {editsOpen && chat && <InlineEdits rid={rid} files={chat.changed} cards={false} />}
    {canReply && replying && onReply && <RecordReply keep={`${rid}:${c.id}`} busy={busy} asked={Boolean(c.by)} onReply={async (text) => { const ok = await onReply(text); if (ok) setReplying(false); return ok }}
      onCancel={() => setReplying(false)} />}
    {todoTalk && (todoTalk.records.length > 0 || talkOpen) && <TodoTalk records={todoTalk.records} busy={busy} actions={todoTalk}
      onSend={async (k, text) => { const ok = await todoTalk.send(k, text); if (ok) setTalkOpen(false); return ok }} onCancel={todoTalk.records.length ? undefined : () => setTalkOpen(false)} />}
    {kind === '할 일' && !journal && !edit && <RecordTask rid={rid} target={file.target} record={c} live={live} />}
  </Card></RepoPathContext.Provider>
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
            {r.state !== '끝냄' && <IconButton sm muted data-ui="에이전트에게 보내기" data-tip={actions.asking(r) ? t('Claude가 답을 쓰는 중…', 'Claude is writing an answer…') : t('에이전트에게 보내기', 'Send to agent')} aria-label={t('에이전트에게 보내기', 'Send to agent')} disabled={busy || actions.asking(r)} onClick={() => actions.onAsk(r)}>{Icon.spark}</IconButton>}
            <IconButton sm muted data-tip={r.state === '끝냄' ? t('다시 열기', 'Reopen') : t('완료', 'Close')} aria-label={r.state === '끝냄' ? t('다시 열기', 'Reopen') : t('완료', 'Close')} disabled={busy} onClick={() => void actions.onState(r, r.state === '끝냄' ? '대기' : '끝냄')}>{r.state === '끝냄' ? Icon.reopen : Icon.check}</IconButton>
            {r.answers.length === 0 && <IconButton sm muted className="tip-end" data-tip={t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} disabled={busy} onClick={() => void actions.onDelete(r)}>{Icon.trash}</IconButton>}
          </span>}><MemoText text={r.body} /></SayCard>,
        ...r.answers.map((a, i) => a.by === '앱' ? <li key={`${r.id}-${i}`} className="fbp-say-wait muted">{a.body}</li>
          : <SayCard key={`${r.id}-${i}`} me={a.by === USER_ANSWER_BY} ui={a.by === USER_ANSWER_BY ? '사용자 글' : '에이전트 글'} name={a.by === USER_ANSWER_BY ? t('사용자', 'User') : <AgentTag by={a.by} />} when={a.at}>
            <MemoText text={a.body} />
          </SayCard>),
      ])}
    </ul>}
    {waiting ? <p className="fbp-say-wait muted">{t('에이전트의 답을 기다립니다', 'Waiting for the agent to answer')}</p>
      : <div className="ac-composer ac-composer-sm fbp-compose record-reply" data-ui="할 일 입력란">
        <div className="ac-input"><ListArea rows={2} value={text} disabled={busy} aria-label={label} placeholder={label} autoFocus={!records.length} onText={setText} /></div>
        <div className="fbp-compose-row"><span className="sp" />
          {onCancel && <Button sm disabled={busy} onClick={onCancel}>{t('취소', 'Cancel')}</Button>}
          {/* 지시 버튼은 뺐다 (11/21 안 A): 맡길 일은 에이전트 입력란에서. 예전에 이은 지시는 위 대화에 그대로 보인다 */}
          <Button sm className="tip-end" disabled={busy || !text.trim()} data-tip={t('에이전트가 읽고 답합니다. 맡길 일은 에이전트 탭에서 보냅니다', 'The agent reads and answers. Hand work over in the Agent tab')} onClick={() => void send(last?.kind === '지시' && last.state !== '끝냄' ? '지시' : '질문')}>{t('보내기', 'Send')}</Button>
        </div>
      </div>}
  </div>
}

/** 할 일의 글: 첫 줄이 제목(굵게), 둘째 줄부터 본문 (12/25 사용자 결정 「제목 칸을 따로 두지 않고 첫 줄을 제목으로」) */
function TodoText({ text, full }: { text: string; /** 펼친 카드: 이미 눌러 펼쳤으므로 본문을 다시 접지 않는다 (12/26) */ full: boolean }) {
  const { title, rest } = todoParts(text)
  return <>
    <span className="record-todo-title">{title}</span>
    {rest && <div className="record-todo-rest">{full ? <MemoText text={rest} /> : <Clamp lines={3} slack={2} ui="할 일 더 보기"><MemoText text={rest} /></Clamp>}</div>}
  </>
}
