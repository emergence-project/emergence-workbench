import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { agentChatsApi, type CommentEntry, type CommentFile, type RecordFile } from './api'
import { asking, askKey, useAskTick } from './Comments'
import { isoDay, recordDay } from './format'
import { Icon } from './icons'
import { flash } from './flash'
import { t } from './i18n'
import { askConfirm } from './askText'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { RecordList, type RecordPlaceOf } from './RecordList'
import { RecordLine, showsCard } from './RecordLine'
import { RecordHead } from './RecordHead'
import { RECORD_KIND_ICON } from './recordKindIcon'
import { cardClass, CardLabel } from './parts/Card'
import { useRecordActions, type RecordWrites } from './useRecordActions'
import { flatRecords, hasNewAnswer, isDoneRecord, isTalkKind, isUserTurnRecord, recordDue, recordKind, recordRuns, recordWhen, SIDE_KINDS, sideKindOf, wideKindOf, type RecordAt, type SideKind, type SideOrder } from './recordsPanelHelpers'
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
 * 넓은 메모 화면이 보일 것 (명세 108 C4, 12/26 머릿줄로 꺼냄 RecordHead.tsx): 모두 · 내 차례 · 종류 하나는 머릿줄 탭, 나머지 넷과 곳 하나는 필터 메뉴.
 * 곳은 기록 대상 id다. 묶기는 문서별(기본) · 최근 것 먼저
 */
export type RecordView = 'all' | 'turn' | 'fresh' | 'working' | 'due' | 'old' | `kind:${BoardKind}` | `place:${string}`
export type RecordGroup = 'doc' | 'new'
/** 7일 넘게 열린 질문: 닫지 않은 질문 · 지시 가운데 적은 지 7일이 지난 것 */
const OLD_DAYS = 7
export function matchView({ file, c }: RecordAt, view: RecordView, working: (r: RecordAt) => boolean, now = new Date()): boolean {
  if (view === 'all') return true
  if (view === 'turn') return !isDoneRecord(c) && isUserTurnRecord(c)
  if (view.startsWith('place:')) return file.target === view.slice(6)
  // 질문을 고르면 옛 지시도 함께 (오른쪽 칸의 「질문」과 같게)
  if (view.startsWith('kind:')) return wideKindOf(c) === view.slice(5) || (view === 'kind:질문' && wideKindOf(c) === INSTRUCTION_KIND)
  if (view === 'fresh') return isTalkKind(c.kind) && hasNewAnswer(c)
  if (view === 'working') return working({ file, c })
  if (view === 'due') return !isDoneRecord(c) && recordDue(c) !== null
  const day = recordDay(c.id)
  return isTalkKind(c.kind) && !isDoneRecord(c) && day !== '' && day < isoDay(new Date(now.getTime() - OLD_DAYS * 86_400_000))
}
/** 목록 안에서 기록 하나를 가리키는 이름 (여럿 선택 · 펼친 완료 줄) */
export const pickKey = (target: string, id: string) => `${target}\n${id}`

/** 둘째 줄과 목록의 상태. 화면이 들고 있어 바깥에서 고른 종류 · 곳 · 고른 기록에 맞출 수 있다 */
export function useBoardState(first?: () => RecordView) {
  const [kinds, setKinds] = useState<ReadonlySet<BoardKind>>(() => new Set(SIDE_KINDS))
  const [order, setOrder] = useState<SideOrder>('new')
  // 완료한 것은 처음 접어 둔다 (끝낸 기록은 숨김, 10/18 결정)
  const [doneOpen, setDoneOpen] = useState(false)
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  // 여럿 선택: null이면 끔
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null)
  // 보기 · 묶기 · 접은 묶음 (넓은 화면만, 머릿줄)
  const [view, setView] = useState<RecordView>(first ?? 'all')
  const [group, setGroup] = useState<RecordGroup>('doc')
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  return { kinds, setKinds, order, setOrder, doneOpen, setDoneOpen, unfolded, setUnfolded, picked, setPicked, view, setView, group, setGroup, folded, setFolded }
}
export type BoardState = ReturnType<typeof useBoardState>

/**
 * 기록 목록 (11/28 결정 「목록 하나」): 내가 답할 것, 고정한 것, 나머지, 맨 아래 접힌 완료.
 * 오른쪽 사이드바 기록 칸은 둘째 줄(수 · 필터 · 정렬 · 선택)과 한 목록, 넓은 메모 화면(wide, 명세 108)은 목록 페이지 머릿줄(PageHead: 수 · 보기 · 묶기 · 선택)과 문서별 묶음이다.
 * 묶음 머리는 「완료」 접기 줄(record-done-fold)을 그대로 쓴다
 */
/**
 * 필터의 「곳」으로 쓸 수 있는 곳인가: 메모 · 할 일 · 질문 기록이 있는 곳 (하이라이트만 있는 노트는 아님).
 * 목록과 입력란(남길 곳)이 같은 판정을 쓴다
 */
export const isRecordPlace = (files: RecordFile[], place: string | null): place is string =>
  !!place && files.some((f) => f.target === place && f.comments.some((c) => sideKindOf(c) !== null))

export function RecordBoard({ rid, state, files, allKinds, showSource, placeOf, onOpen, wide = false, top, between, head, footer, ready, listUi, emptyText }: {
  rid: string; state: BoardState; files: RecordFile[]; allKinds: readonly BoardKind[]; showSource: boolean
  placeOf?: RecordPlaceOf; onOpen(file: RecordFile, c?: CommentEntry): void
  wide?: boolean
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
  const chats = useQuery({ queryKey: qk.agentChatList(rid), queryFn: () => agentChatsApi.list(rid), enabled: wide }).data?.chats
  const working = ({ file, c }: RecordAt) => asking.has(askKey(rid, file.target, c.id)) || liveChat(chats?.find((x) => x.record?.target === file.target && x.record.id === c.id))
  const { setView } = state
  const place = wide && state.view.startsWith('place:') ? state.view.slice(6) : null
  // 쓸 수 없는 곳(하이라이트만 있는 노트 등)은 받은 뒤 푼다: 입력란도 같은 판정이라 남길 곳이 어긋나지 않는다
  useEffect(() => { if (ready && place && !isRecordPlace(files, place)) setView('all') }, [ready, place, files, setView])
  const view: RecordView = wide && !(place && !isRecordPlace(files, place)) ? state.view : 'all'
  // 마감 있는 할 일은 마감이 이른 것부터
  const order = wide ? view === 'due' || view === 'kind:할 일' ? 'due' : 'new' : state.order
  const everything = useMemo(() => flatRecords(files, new Set(allKinds), 'new', kindOf), [files, allKinds, kindOf])
  const sorted = useMemo(() => flatRecords(files, wide ? new Set(allKinds) : kinds, order, kindOf), [files, wide, allKinds, kinds, order, kindOf])
  const viewed = (rows: RecordAt[]) => view === 'all' ? rows : rows.filter((r) => matchView(r, view, working))
  const flat = { open: viewed(sorted.open), done: viewed(sorted.done) }
  const filtered = wide ? view !== 'all' : allKinds.some((k) => !kinds.has(k))
  const above = top && top.count > 0 && (!filtered || view === 'turn') ? top : null
  const turnRows = flat.open.filter((r) => isUserTurnRecord(r.c))
  // 고정한 것은 내 차례 바로 다음에 (flatRecords가 이미 내 차례 · 고정 · 나머지 차례로 둔다)
  const pinnedRows = flat.open.filter((r) => !isUserTurnRecord(r.c) && r.c.pinned)
  const restRows = flat.open.filter((r) => !isUserTurnRecord(r.c) && !r.c.pinned)
  // 「내 차례 n」은 사이드바의 주황 수와 같게 (명세 59): 에이전트가 물은 기록 + 맨 위 묶음의 내 차례. 넓은 화면의 머릿줄은 거르기와 상관없이 전체를 센다
  const counted = wide ? everything.open : flat.open, countedTop = wide ? top : above
  const turns = counted.filter((r) => isUserTurnRecord(r.c)).length + (countedTop ? countedTop.turns ?? countedTop.count : 0)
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
  const runs = (rows: RecordAt[], source = showSource) => recordRuns(rows).map((run) =>
    <RecordList key={`${run.file.target}|${run.items[0]!.id}`} rid={rid} file={run.file} filter="전체" items={run.items} work={wide} showSource={source} placeOf={placeOf} onGo={(c) => onOpen(run.file, c)}
      pick={pick ? { has: pick.has(run.file), toggle: pick.toggle(run.file) } : undefined} liftTurns />)
  const unfold = (r: RecordAt, on: boolean) => setUnfolded((v) => { const k = pickKey(r.file.target, r.c.id); if (v.has(k) === on) return v; const next = new Set(v); if (on) next.add(k); else next.delete(k); return next })
  // 한 줄에서 바로 완료 · 다시 열기 (12/26)
  const quick = useRecordActions(rid, { report: 'flash' })
  /** 넓은 화면의 목록: 한 줄씩, 펼친 것과 내 차례는 카드로 */
  const lines = (rows: RecordAt[], source: boolean) => <div className="record-items">{rows.map((r) => {
    const k = pickKey(r.file.target, r.c.id)
    if (!pick && showsCard(r.c, unfolded.has(k))) return <RecordList key={k} rid={rid} file={r.file} filter="전체" items={[r.c]} work showSource placeOf={placeOf} onGo={(c) => onOpen(r.file, c)} liftTurns onFold={unfolded.has(k) ? () => unfold(r, false) : undefined} />
    return <RecordLine key={k} rid={rid} file={r.file} c={r.c} source={source} working={working(r)} busy={quick.busy} picked={picked?.has(k)} onPick={pick ? () => pick.toggle(r.file)(r.c) : undefined}
      onOpen={() => unfold(r, true)} onDone={() => void quick.run(r.file.target, (w) => w.setState(r.file.target, r.c.id, isDoneRecord(r.c) ? '대기' : '끝냄', r.file.hash))} />
  })}</div>
  const list = (rows: RecordAt[], source = showSource) => wide ? lines(rows, source) : <div className="record-flat">{runs(rows, source)}</div>
  /** 문서별 묶음 (명세 108 C4): 곳의 차례는 프로젝트 · 주제 · 노트 · 원고 · 그 밖, 묶음 안은 고정 · 최근 것. 내 차례는 묶음 위에 따로 (12/26) */
  const groups = () => placesOf({ open: [...pinnedRows, ...restRows], done: [] }).map((p) => {
    const open = !state.folded.has(p.target), rows = flat.open.filter((r) => r.file.target === p.target && !isUserTurnRecord(r.c))
    return <details key={p.target} className="record-done-fold" data-ui="기록 묶음" data-ui-item={p.title} open={open}
      onToggle={(e) => { const now = e.currentTarget.open; state.setFolded((v) => { if (v.has(p.target) === !now) return v; const next = new Set(v); if (now) next.delete(p.target); else next.add(p.target); return next }) }}>
      <summary>{recordTitleLabel(p.title)} <span className="n">{p.count}</span></summary>
      {open && list(rows, false)}
    </details>
  })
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
    const deletable = pickedRows.filter((r) => r.c.answers.length === 0)
    if (!deletable.length) return flash(t('답이 달린 기록은 지울 수 없습니다', 'Records with answers cannot be deleted'))
    if (!await askConfirm({ title: t(`기록 ${deletable.length}개를 지울까요?`, `Delete ${deletable.length} ${deletable.length === 1 ? 'record' : 'records'}?`), hint: t('되돌릴 수 없습니다. 원문과 다른 기록은 남습니다. 답이 달린 기록은 지우지 않고 남깁니다.', 'This cannot be undone. The source text and other records stay. Records with answers are kept.'), ok: t('삭제', 'Delete') })) return
    await runBulk((w, r, hash) => r.c.answers.length ? null : w.remove(r.file.target, r.c.id, hash), (n) => t(`${n}개를 지웠습니다`, `Deleted ${n}`))
  }
  const count = (kind: BoardKind) => everything.open.filter((r) => kindOf(r.c) === kind).length
  const kindItems: MoreItem[] = allKinds.map((kind) => ({ label: kindLabel(kind), checked: kinds.has(kind), note: String(count(kind)), onClick: () => setKinds((current) => { const next = new Set(current); if (!next.delete(kind)) next.add(kind); return next }) }))
  const doneCount = flat.done.length
  const pickButton = <IconButton sm className="tip-end" data-ui="기록 선택 켜기" data-tip={t('선택: 여럿을 골라 한꺼번에', 'Select several at once')} aria-label={t('선택', 'Select')} disabled={!flat.open.length && !flat.done.length} onClick={() => setPicked(new Set())}>{Icon.pick}</IconButton>
  const turnText = turns > 0 && <> · <b className="turn">{t(`내 차례 ${turns}`, `Your turn ${turns}`)}</b></>
  const second = wide ? ' wide' : ''
  return <>
    {picked ? <div className={`records-second picking${second}`} data-ui="기록 여럿 선택" role="toolbar" aria-label={t('고른 기록에 할 일', 'Actions for the selected records')}>
      <span className="records-count">{t(`${picked.size}개 선택`, `${picked.size} selected`)}</span>
      <span className="sp" />
      <IconButton sm data-ui="선택 완료" data-tip={t('완료로 넘기기', 'Move to done')} aria-label={t('완료로 넘기기', 'Move to done')} disabled={!picked.size || bulk.busy} onClick={() => void bulkDone()}>{Icon.check}</IconButton>
      <IconButton sm data-ui="선택 고정" data-tip={allPinned ? t('고정 풀기', 'Unpin') : t('위에 고정', 'Pin to top')} aria-label={allPinned ? t('고정 풀기', 'Unpin') : t('위에 고정', 'Pin to top')} disabled={!picked.size || bulk.busy} onClick={() => void bulkPin()}>{Icon.pin}</IconButton>
      <IconButton sm data-ui="선택 삭제" data-tip={t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} disabled={!picked.size || bulk.busy} onClick={() => void bulkDelete()}>{Icon.trash}</IconButton>
      <IconButton sm className="tip-end" data-ui="선택 취소" data-tip={t('선택 취소', 'Cancel selection')} aria-label={t('선택 취소', 'Cancel selection')} disabled={bulk.busy} onClick={() => setPicked(null)}>{Icon.x}</IconButton>
    </div> : wide ? <RecordHead state={state} view={view} total={openCount} turns={turns} count={(v) => everything.open.filter((r) => matchView(r, v, working)).length} places={placesOf(everything)} doneCount={doneCount}>{pickButton}</RecordHead> : <div className="records-second" data-ui="기록 둘째 줄">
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
    </div>}
    {between}
    <div className={`records-list${second}`} data-ui={listUi}>
      {head}
      {/* 내 차례 · 고정 · 나머지를 따로 이어 붙인다: 할 일에 딸린 내 차례 질문이 그 할 일과 한 덩어리가 되면 할 일 아래로 숨는다 */}
      {shownCount > 0 && <div className="record-flat">
        {above?.node}
        {!wide ? <>{runs(turnRows)}{runs(pinnedRows)}{runs(restRows)}</> : <>
          {turnRows.length > 0 && <section data-ui="기록 내 차례"><h3 className="record-group-h">{t('내 차례', 'Your turn')} <span className="n">{turnRows.length}</span></h3>{list(turnRows, true)}</section>}
          {state.group === 'doc' ? groups() : pinnedRows.length + restRows.length > 0 && <section><h3 className="record-group-h">{t('최근 것', 'Recent')} <span className="n">{pinnedRows.length + restRows.length}</span></h3>{list([...pinnedRows, ...restRows], true)}</section>}
        </>}
      </div>}
      {ready && !shownCount && <Empty className="records-empty">{filtered ? t('고른 기록이 없습니다.', 'No records match.') : doneCount ? t('남은 기록이 없습니다.', 'No open records.') : emptyText}</Empty>}
      {/* 완료한 것은 맨 아래에 접어 둔다 (11/21 시안 코멘트) */}
      {doneCount > 0 && <details className="record-done-fold" data-ui="완료한 기록" open={doneOpen} onToggle={(e) => setDoneOpen(e.currentTarget.open)}>
        <summary>{t('완료', 'Done')} <span className="n">{doneCount}</span></summary>
        {/* 한 줄 카드 (11/28 틀 ③): 끝난 것은 훑기만 하므로 종류 · 본문 한 줄 · 시각. 누르면 그 줄만 카드로 펼친다 (여럿 선택 중에는 카드로) */}
        {doneOpen && wide && list(flat.done, true)}
        {doneOpen && !wide && flat.done.map((r) => {
          const k = pickKey(r.file.target, r.c.id)
          if (pick || unfolded.has(k)) return <div key={k}>{list([r])}</div>
          const kind = sideKindOf(r.c), at = recordWhen(r.c.id)
          return <button key={k} type="button" className={cardClass({ line: true, link: true, className: 'record-line' })} data-ui="한 줄 기록" data-ui-item={r.c.body.slice(0, 20)} data-tip={t('펼치기', 'Expand')}
            onClick={() => setUnfolded((v) => new Set(v).add(k))}>
            <span className="kcard-top">
              <CardLabel icon={RECORD_KIND_ICON[recordKind(r.c) === '지시' ? '지시' : kind ?? '메모']}>{r.c.body.replace(/\s+/g, ' ')}</CardLabel>
              <span className="kcard-m kcard-fixed kcard-when" title={at.title}>{at.label}</span>
            </span>
          </button>
        })}
      </details>}
      {footer?.(filtered, place)}
    </div>
  </>
}
