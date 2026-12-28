import { useQuery } from '@tanstack/react-query'
import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { RecordHeadSlot } from './recordHeadSlot'
import { originState, useOriginOf } from './recordOrigin'
import { unsentReplies } from './RecordThread'
import { agentChatsApi, type CommentEntry, type CommentFile, type RecordFile } from './api'
import { asking, askKey, useAskTick } from './Comments'
import { isoDay, recordDay } from './format'
import { Icon } from './icons'
import { flash } from './flash'
import { plural, t } from './i18n'
import { deleteHint } from './recordLocks'
import { askConfirm } from './askText'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { RecordList, type RecordPlaceOf } from './RecordList'
import { previewText, RecordLine } from './RecordLine'
import { RecordColumn, RecordTile } from './RecordColumns'
import { RecordHead } from './RecordHead'
import { RECORD_KIND_ICON } from './recordKindIcon'
import { cardClass, CardLabel } from './parts/Card'
import { useRecordActions, type RecordWrites } from './useRecordActions'
import { flatRecords, hasMemoAnswer, hasNewAnswer, isDoneRecord, isTalkKind, isUserTurnRecord, talksInTodo, turnsIn, foldedTurns, recordDue, recordKind, recordWhen, SIDE_KINDS, sideKindOf, wideKindOf, type RecordAt, type SideKind, type SideOrder } from './recordsPanelHelpers'
import { kindLabel, recordTitleLabel } from './recordLabels'
import { placesOf } from './workRecords'
import { qk } from './queries'
import { liveChat } from './recordChat'
import { Empty } from './parts/Empty'
import { IconButton } from './parts/Button'

/** 넓은 기록 화면의 종류에만 더하는 「지시」 (옛 기록 종류). 오른쪽 기록 칸에는 없다(지시 기록은 질문에). 작업 파일은 작업 목록(TaskListPage)에 있다 (명세 108) */
export const INSTRUCTION_KIND = '지시'
export type BoardKind = SideKind | typeof INSTRUCTION_KIND
/**
 * 넓은 메모 화면이 보일 것 (명세 108 C4, 12/26 머릿줄로 꺼냄 RecordHead.tsx): 모두 · 내 차례는 머릿줄 탭, 나머지 넷은 필터 메뉴. 종류는 세 칸으로 나란히 보이고, 다른 화면이 종류 하나로 열면 그 칸만 보인다.
 * 노트는 이것과 따로 고른다(BoardState.place): 고른 노트 안에서도 내 차례만 볼 수 있다
 */
export type RecordView = 'all' | 'turn' | 'fresh' | 'working' | 'due' | 'old' | `kind:${BoardKind}`
/** 넓은 화면의 칸 차례: 답을 기다리는 질문, 마감이 있는 할 일, 메모 */
const COLUMNS: readonly SideKind[] = ['질문', '할 일', '메모']
/** 7일 넘게 열린 질문: 닫지 않은 질문 · 지시 가운데 적은 지 7일이 지난 것 */
const OLD_DAYS = 7
export function matchView({ file, c }: RecordAt, view: RecordView, working: (r: RecordAt) => boolean, now = new Date()): boolean {
  if (view === 'all') return true
  // 할 일 카드 안에 둔 답도 그 할 일로 찾는다
  if (!view.startsWith('kind:') && foldedTurns(file, c).some((x) => matchView({ file, c: x }, view, working, now))) return true
  if (view === 'turn') return !isDoneRecord(c) && isUserTurnRecord(c)
  // 질문을 고르면 옛 지시도 함께 (오른쪽 칸의 「질문」과 같게)
  if (view.startsWith('kind:')) return wideKindOf(c) === view.slice(5) || (view === 'kind:질문' && wideKindOf(c) === INSTRUCTION_KIND)
  if (view === 'fresh') return isTalkKind(c.kind) && hasNewAnswer(c) || hasMemoAnswer(c)
  // 에이전트가 답하는 중인 질문은 아직 내 차례가 아니라 foldedTurns에 없다: 할 일에 딸린 질문을 모두 본다 (12/28)
  if (view === 'working') return [c, ...talksInTodo(file.comments, c)].some((x) => working({ file, c: x }))
  if (view === 'due') return !isDoneRecord(c) && recordDue(c) !== null
  const day = recordDay(c.id)
  return isTalkKind(c.kind) && !isDoneRecord(c) && day !== '' && day < isoDay(new Date(now.getTime() - OLD_DAYS * 86_400_000))
}
/** 목록 안에서 기록 하나를 가리키는 이름 (여럿 선택 · 펼친 완료 줄) */
export const pickKey = (target: string, id: string) => `${target}\n${id}`

/** 둘째 줄과 목록의 상태. 화면이 들고 있어 바깥에서 고른 종류 · 곳 · 고른 기록에 맞출 수 있다 */
export function useBoardState(first?: () => RecordView, firstPlace?: () => string | null) {
  const [kinds, setKinds] = useState<ReadonlySet<BoardKind>>(() => new Set(SIDE_KINDS))
  const [order, setOrder] = useState<SideOrder>('new')
  // 완료한 것은 처음 접어 둔다 (끝낸 기록은 숨김, 10/18 결정)
  const [doneOpen, setDoneOpen] = useState(false)
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  // 여럿 선택: null이면 끔
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null)
  // 보기 (넓은 화면만, 머릿줄)
  const [view, setView] = useState<RecordView>(first ?? 'all')
  // 넓은 화면에서 고른 노트 (12/26 사용자 「세 칸을 지킨 채로 노트를 골라 보기」). null이면 모든 노트
  const [place, setPlace] = useState<string | null>(firstPlace ?? null)
  return { place, setPlace, kinds, setKinds, order, setOrder, doneOpen, setDoneOpen, unfolded, setUnfolded, picked, setPicked, view, setView }
}
export type BoardState = ReturnType<typeof useBoardState>

/**
 * 기록 목록 (11/28 결정 「목록 하나」): 내가 답할 것, 고정한 것, 나머지, 맨 아래 접힌 완료.
 * 오른쪽 사이드바 기록 칸은 머리줄 안의 수 · 필터 · 정렬 · 선택(12/28)과 한 목록, 넓은 메모 화면(wide, 명세 108)은 목록 페이지 머릿줄(PageHead: 보기 · 필터 · 선택)과 종류별 세 칸(RecordColumns)이다
 */
/**
 * 필터의 「곳」으로 쓸 수 있는 곳인가: 메모 · 할 일 · 질문 기록이 있는 곳 (하이라이트만 있는 노트는 아님).
 * 목록과 입력란(남길 곳)이 같은 판정을 쓴다
 */
export const isRecordPlace = (files: RecordFile[], place: string | null): place is string =>
  !!place && files.some((f) => f.target === place && f.comments.some((c) => sideKindOf(c) !== null))

/** 문서 안의 자리: 절 이름 · 줄 · 쪽 */
const spotOf = (c: CommentEntry, placeOf?: RecordPlaceOf) => c.lost || !(c.line || c.page) ? undefined : placeOf?.(c)?.label ?? (c.page ? t(`${c.page}쪽`, `p. ${c.page}`) : t(`${c.line}줄`, `line ${c.line}`))

export function RecordBoard({ rid, state, files, allKinds, showSource, placeOf, onOpen, wide = false, onAdd, top, between, head, footer, ready, listUi, emptyText }: {
  rid: string; state: BoardState; files: RecordFile[]; allKinds: readonly BoardKind[]; showSource: boolean
  placeOf?: RecordPlaceOf; onOpen(file: RecordFile, c?: CommentEntry): void
  wide?: boolean
  /** 넓은 화면의 칸마다 ＋: 그 종류로 입력란을 연다 */
  onAdd?(kind: SideKind): void
  /** 맨 위 묶음 (검토 대기 문서): 거르지 않을 때만. turns = 그 가운데 내 차례 수 (없으면 count 전부, 명세 59) */
  top?: { node: ReactNode; count: number; turns?: number } | null
  between?: ReactNode; head?: ReactNode
  /** filtered: 거름, place: 넓은 화면에서 고른 곳(없으면 null) */
  footer?(filtered: boolean, place: string | null): ReactNode
  /** 목록을 받았고 오류가 없다: 비었다는 글을 보인다 */
  ready: boolean
  listUi: string; emptyText: string
}) {
  const { kinds, setKinds, setOrder, doneOpen, setDoneOpen, unfolded, setUnfolded, picked, setPicked } = state
  // 넓은 화면은 지시 기록을 지시로, 오른쪽 칸은 예전처럼 질문으로 센다
  const kindOf = wide ? wideKindOf : sideKindOf
  // 일하는 중인 기록 (기록 카드의 「답변 중…」과 같은 셈, RecordList)
  useAskTick()
  const chats = useQuery({ queryKey: qk.agentChatList(rid), queryFn: () => agentChatsApi.list(rid) }).data?.chats
  const originOf = useOriginOf(useMemo(() => files.flatMap((f) => f.comments), [files]))
  const working = ({ file, c }: RecordAt) => asking.has(askKey(rid, file.target, c.id)) || originState(rid, file.target, c, originOf(c)) === 'works' || liveChat(chats?.find((x) => x.record?.target === file.target && x.record.id === c.id))
  const { setPlace } = state
  // 받은 목록에 없는 곳은 모든 노트로 본다
  const place = wide && isRecordPlace(files, state.place) ? state.place : null
  // 쓸 수 없는 곳(하이라이트만 있는 노트 등)은 받은 뒤 푼다: 입력란도 같은 판정이라 남길 곳이 어긋나지 않는다
  useEffect(() => { if (ready && state.place && !place) setPlace(null) }, [ready, place, state.place, setPlace])
  const view: RecordView = wide ? state.view : 'all'
  const shownFiles = useMemo(() => place ? files.filter((f) => f.target === place) : files, [files, place])
  // 마감 있는 할 일은 마감이 이른 것부터
  const order = wide ? view === 'due' ? 'due' : 'new' : state.order
  const everything = useMemo(() => flatRecords(shownFiles, new Set(allKinds), 'new', kindOf, true), [shownFiles, allKinds, kindOf])
  const allPlaces = useMemo(() => wide ? placesOf(flatRecords(files, new Set(allKinds), 'new', kindOf, true)) : [], [wide, files, allKinds, kindOf])
  const sorted = useMemo(() => flatRecords(shownFiles, wide ? new Set(allKinds) : kinds, order, kindOf, true), [shownFiles, wide, allKinds, kinds, order, kindOf])
  const viewed = (rows: RecordAt[]) => view === 'all' ? rows : rows.filter((r) => matchView(r, view, working))
  const flat = { open: viewed(sorted.open), done: viewed(sorted.done) }
  const filtered = wide ? view !== 'all' : allKinds.some((k) => !kinds.has(k))
  const above = top && top.count > 0 && !place && (!filtered || view === 'turn') ? top : null
  const turnRows = flat.open.filter((r) => turnsIn(r) > 0)
  // 적던 답이 남은 카드는 펼친 채로 연다: 접힌 카드에는 입력란이 없어 적던 글이 숨는다 (12/26)
  useEffect(() => {
    const kept = files.flatMap((f) => f.comments.filter((c) => unsentReplies.has(`${rid}:${c.id}`)).map((c) => pickKey(f.target, c.id)))
    if (kept.length) setUnfolded((v) => kept.every((k) => v.has(k)) ? v : new Set([...v, ...kept]))
  }, [ready, rid]) // eslint-disable-line react-hooks/exhaustive-deps
  // 고정한 것은 내 차례 바로 다음에 (flatRecords가 이미 내 차례 · 고정 · 나머지 차례로 둔다)
  const pinnedRows = flat.open.filter((r) => !turnsIn(r) && r.c.pinned)
  const restRows = flat.open.filter((r) => !turnsIn(r) && !r.c.pinned)
  // 「내 차례 n」은 사이드바의 주황 수와 같게 (명세 59): 에이전트가 물은 기록 + 맨 위 묶음의 내 차례. 넓은 화면의 머릿줄은 거르기와 상관없이 전체를 센다
  const counted = wide ? everything.open : flat.open, countedTop = wide && !place ? top : above
  const turns = counted.reduce((n, r) => n + turnsIn(r), 0) + (countedTop ? countedTop.turns ?? countedTop.count : 0)
  const openCount = counted.length + (countedTop?.count ?? 0)
  const shownCount = flat.open.length + (above?.count ?? 0)
  const pick = picked ? {
    has: (file: RecordFile) => (c: CommentEntry) => picked.has(pickKey(file.target, c.id)),
    toggle: (file: RecordFile) => (c: CommentEntry) => setPicked((current) => {
      const next = new Set(current ?? []), key = pickKey(file.target, c.id)
      if (!next.delete(key)) next.add(key)
      return next
    }),
  } : null
  const unfold = (r: RecordAt, on: boolean) => setUnfolded((v) => { const k = pickKey(r.file.target, r.c.id); if (v.has(k) === on) return v; const next = new Set(v); if (on) next.add(k); else next.delete(k); return next })
  // 한 줄에서 바로 완료 · 다시 열기 (12/26)
  const quick = useRecordActions(rid, { report: 'flash' })
  const close = (r: RecordAt) => void quick.run(r.file.target, (w) => w.setState(r.file.target, r.c.id, isDoneRecord(r.c) ? '대기' : '끝냄', r.file.hash))
  const card = (r: RecordAt) => <RecordList key={pickKey(r.file.target, r.c.id)} rid={rid} file={r.file} filter="전체" items={[r.c]} work={wide} showSource={wide || showSource} placeOf={placeOf} onGo={(c) => onOpen(r.file, c)} liftTurns="asked" onFold={() => unfold(r, false)} byPlace={wide ? !!place : !showSource} />
  /** 넓은 화면의 완료: 한 줄씩, 펼친 것은 카드로 */
  const lines = (rows: RecordAt[]) => <div className="record-items">{rows.map((r) => {
    const k = pickKey(r.file.target, r.c.id)
    if (!pick && unfolded.has(k)) return card(r)
    return <RecordLine key={k} rid={rid} file={r.file} c={r.c} source working={working(r)} busy={quick.busy} picked={picked?.has(k)} onPick={pick ? () => pick.toggle(r.file)(r.c) : undefined} onOpen={() => unfold(r, true)} onDone={() => close(r)} />
  })}</div>
  /** 종류별 세 칸 (12/26): 질문 · 할 일 · 메모를 나란히. 칸 안은 내 차례 · 고정 · 최근 것, 할 일은 마감이 이른 것부터. 노트를 고르거나 걸러도 칸은 제자리에 있고, 종류 하나로 열 때만 그 칸만 보인다 */
  const columns = () => {
    const cols = COLUMNS.map((kind) => ({ kind, rows: kind === '할 일' ? viewed(flatRecords(shownFiles, new Set([kind]), 'due', kindOf).open) : flat.open.filter((r) => matchView(r, `kind:${kind}`, working)) })).filter((x) => !view.startsWith('kind:') || x.rows.length || view === `kind:${x.kind}`)
    return <div className={`record-cols n${cols.length}`} data-ui="기록 세 칸">{cols.map((x) => <RecordColumn key={x.kind} {...x} isOpen={isOpen} onAdd={() => onAdd?.(x.kind)} render={tile} />)}</div>
  }
  const isOpen = (r: RecordAt) => unfolded.has(pickKey(r.file.target, r.c.id))
  const tile = (r: RecordAt) => {
    const k = pickKey(r.file.target, r.c.id)
    if (!pick && unfolded.has(k)) return card(r)
    return <RecordTile key={k} rid={rid} r={r} mark={!wide} spot={spotOf(r.c, placeOf)} byPlace={wide ? !!place : !showSource} working={working(r)} busy={quick.busy} picked={picked?.has(k)} onPick={pick ? () => pick.toggle(r.file)(r.c) : undefined} onOpen={() => unfold(r, true)} onDone={() => close(r)} onGo={() => onOpen(r.file, r.c)} />
  }
  // 여럿을 한꺼번에 (11/28): 화면이 본 판의 hash로 시작해, 쓸 때마다 돌려받은 hash를 이어 쓴다. 그사이 바깥에서 바뀐 파일은 거기서 멈추고 다시 읽는다
  const bulk = useRecordActions(rid, { report: 'flash' })
  const pickedRows = picked ? [...everything.open, ...everything.done].filter((r) => picked.has(pickKey(r.file.target, r.c.id))) : []
  const runBulk = async (does: (w: RecordWrites, r: RecordAt, hash: string) => Promise<CommentFile> | null, said: (n: number) => string) => {
    let ok = 0, skipped = 0
    const hashes = new Map(files.map((file) => [file.target, file.hash]))
    for (const r of pickedRows) {
      const done = await bulk.run(r.file.target, async (w) => {
        const next = does(w, r, hashes.get(r.file.target)!)
        if (!next) { skipped++; return }
        hashes.set(r.file.target, (await next).hash); ok++
      })
      if (!done) break
    }
    const left = pickedRows.length - ok - skipped
    flash(`${said(ok)}${left > 0 ? t(` · ${left}개는 하지 못했습니다`, ` · ${left} not done`) : ''}`)
    setPicked(null)
  }
  const allPinned = pickedRows.length > 0 && pickedRows.every((r) => r.c.pinned)
  const bulkDone = () => runBulk((w, r, hash) => isDoneRecord(r.c) || r.c.state === '끝냄' ? null : w.setState(r.file.target, r.c.id, '끝냄', hash), (n) => t(`${n}개를 완료로 넘겼습니다`, `Moved ${n} to done`))
  const bulkPin = () => runBulk((w, r, hash) => Boolean(r.c.pinned) === !allPinned ? null : w.update(r.file.target, r.c.id, { pinned: !allPinned, baseHash: hash }), (n) => allPinned ? t(`${n}개의 고정을 풀었습니다`, `Unpinned ${n}`) : t(`${n}개를 위에 고정했습니다`, `Pinned ${n}`))
  const bulkDelete = async () => {
    const n = pickedRows.length
    if (!await askConfirm({ title: t(`기록 ${n}개를 지울까요?`, `Delete ${plural(n, 'record')}?`), hint: deleteHint(pickedRows.map((r) => r.c), t('원문과 다른 기록은 남습니다.', 'The source text and other records stay.')), ok: t('삭제', 'Delete') })) return
    await runBulk((w, r, hash) => w.remove(r.file.target, r.c.id, hash, r.c.answers.length > 0), (done) => t(`${done}개를 지웠습니다`, `Deleted ${done}`))
  }
  const count = (kind: BoardKind) => everything.open.filter((r) => kindOf(r.c) === kind).length
  const kindItems: MoreItem[] = allKinds.map((kind) => ({ label: kindLabel(kind), checked: kinds.has(kind), note: String(count(kind)), onClick: () => setKinds((current) => { const next = new Set(current); if (!next.delete(kind)) next.add(kind); return next }) }))
  const doneCount = flat.done.length
  const pickButton = <IconButton sm className="tip-end" data-ui="기록 선택 켜기" data-tip={t('선택: 여럿을 골라 한꺼번에', 'Select several at once')} aria-label={t('선택', 'Select')} disabled={!flat.open.length && !flat.done.length} onClick={() => setPicked(new Set())}>{Icon.pick}</IconButton>
  const turnText = turns > 0 && <> · <b className="turn">{t(`내 차례 ${turns}`, `Your turn ${turns}`)}</b></>
  const second = wide ? ' wide' : ''
  // 오른쪽 사이드바에서는 이 줄이 머리줄 안에 선다 (12/28). 그 자리가 없으면(폰 · 넓은 화면) 목록 위에
  const slot = useContext(RecordHeadSlot)
  const headRow = picked ? <div className={`records-second picking${second}`} data-ui="기록 여럿 선택" role="toolbar" aria-label={t('고른 기록에 할 일', 'Actions for the selected records')}>
      <span className="records-count">{t(`${picked.size}개 선택`, `${picked.size} selected`)}</span>
      <span className="sp" />
      <IconButton sm data-ui="선택 완료" data-tip={t('완료로 넘기기', 'Move to done')} aria-label={t('완료로 넘기기', 'Move to done')} disabled={!picked.size || bulk.busy} onClick={() => void bulkDone()}>{Icon.check}</IconButton>
      <IconButton sm data-ui="선택 고정" data-tip={allPinned ? t('고정 풀기', 'Unpin') : t('위에 고정', 'Pin to top')} aria-label={allPinned ? t('고정 풀기', 'Unpin') : t('위에 고정', 'Pin to top')} disabled={!picked.size || bulk.busy} onClick={() => void bulkPin()}>{Icon.pin}</IconButton>
      <IconButton sm data-ui="선택 삭제" data-tip={t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} disabled={!picked.size || bulk.busy} onClick={() => void bulkDelete()}>{Icon.trash}</IconButton>
      <IconButton sm className="tip-end" data-ui="선택 취소" data-tip={t('선택 취소', 'Cancel selection')} aria-label={t('선택 취소', 'Cancel selection')} disabled={bulk.busy} onClick={() => setPicked(null)}>{Icon.x}</IconButton>
    </div> : wide ? <RecordHead state={state} view={view} total={openCount} turns={turns} count={(v) => everything.open.filter((r) => matchView(r, v, working)).length} place={place} places={allPlaces} onOpenPlace={() => { const f = files.find((x) => x.target === place); if (f) onOpen(f) }} doneCount={doneCount}>{pickButton}</RecordHead> : <div className="records-second" data-ui="기록 둘째 줄">
      <span className="records-count" data-ui="기록 수">{t(`${openCount}개`, `${openCount}`)}{turnText}</span>
      <span className="sp" />
      <MoreMenu small icon={Icon.filter} tip={t('필터', 'Filter')} ui="기록 필터" on={filtered} items={[
        ...kindItems,
        { label: t('완료한 것도 보기', 'Show done too'), checked: doneOpen, note: String(doneCount), divider: true, onClick: () => setDoneOpen((v) => !v) },
      ]} />
      {/* 정렬은 하나만 고르는 값이라 고르면 메뉴가 닫힌다 (11/30) */}
      <MoreMenu small icon={Icon.sort} tip={t('정렬', 'Sort')} ui="기록 정렬" on={order !== 'new'} items={[
        { label: t('최근 것 먼저', 'Newest first'), checked: order === 'new', radio: { group: t('정렬', 'Sort') }, onClick: () => setOrder('new') },
        { label: t('오래된 것 먼저', 'Oldest first'), checked: order === 'old', radio: { group: t('정렬', 'Sort') }, onClick: () => setOrder('old') },
        { label: t('마감 순', 'By deadline'), checked: order === 'due', radio: { group: t('정렬', 'Sort') }, onClick: () => setOrder('due') },
      ]} />
      {pickButton}
    </div>
  return <>
    {slot && !wide ? createPortal(headRow, slot) : headRow}
    {between}
    <div className={`records-list${second}`} data-ui={listUi}>
      {head}
      {/* 내 차례 · 고정 · 나머지를 따로 이어 붙인다: 할 일에 딸린 내 차례 질문이 그 할 일과 한 덩어리가 되면 할 일 아래로 숨는다 */}
      {(shownCount > 0 || !!place) && <div className="record-flat">
        {above?.node}
        {!wide ? <>{[...turnRows, ...pinnedRows, ...restRows].map(tile)}</> : columns()}
      </div>}
      {ready && !shownCount && !place && <Empty className="records-empty">{filtered ? t('고른 기록이 없습니다.', 'No records match.') : doneCount ? t('남은 기록이 없습니다.', 'No open records.') : emptyText}</Empty>}
      {/* 완료한 것은 맨 아래에 접어 둔다 (11/21 시안 코멘트) */}
      {doneCount > 0 && <details className="record-done-fold" data-ui="완료한 기록" open={doneOpen} onToggle={(e) => setDoneOpen(e.currentTarget.open)}>
        <summary>{t('완료', 'Done')} <span className="n">{doneCount}</span></summary>
        {/* 한 줄 카드 (11/28 틀 ③): 끝난 것은 훑기만 하므로 종류 · 본문 한 줄 · 시각. 누르면 그 줄만 카드로 펼친다 (여럿 선택 중에는 카드로) */}
        {doneOpen && wide && lines(flat.done)}
        {doneOpen && !wide && flat.done.map((r) => {
          const k = pickKey(r.file.target, r.c.id)
          if (pick || unfolded.has(k)) return tile(r)
          const kind = sideKindOf(r.c), at = recordWhen(r.c.id)
          return <button key={k} type="button" className={cardClass({ line: true, link: true, className: 'record-line' })} data-ui="한 줄 기록" data-ui-item={r.c.body.slice(0, 20)} data-tip={t('펼치기', 'Expand')}
            onClick={() => setUnfolded((v) => new Set(v).add(k))}>
            <span className="kcard-top">
              <CardLabel icon={RECORD_KIND_ICON[recordKind(r.c) === '지시' ? '지시' : kind ?? '메모']}>{previewText(r.c.body)}</CardLabel>
              <span className="kcard-m kcard-fixed kcard-when" title={at.title}>{at.label}</span>
            </span>
          </button>
        })}
      </details>}
      {footer?.(filtered || !!place, place)}
    </div>
  </>
}
