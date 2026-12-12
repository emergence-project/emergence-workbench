import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { CommentEntry, CommentFile, RecordFile } from './api'
import { Icon } from './icons'
import { flash } from './flash'
import { t } from './i18n'
import { askConfirm } from './askText'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { RECORD_KIND_ICON, RecordList, type RecordPlaceOf } from './RecordList'
import { cardClass, CardLabel } from './parts/Card'
import { useRecordActions, type RecordWrites } from './useRecordActions'
import { flatRecords, isDoneRecord, isUserTurnRecord, recordKind, recordRuns, recordWhen, SIDE_KINDS, sideKindOf, wideKindOf, type RecordAt, type SideKind, type SideOrder } from './recordsPanelHelpers'
import { kindLabel } from './recordLabels'
import { PLACE_KIND_LABEL, placesOf } from './workRecords'
import { ApproveConfirmAll } from './TurnGroup'
import { Empty } from './parts/Empty'
import { IconButton } from './parts/Button'

/**
 * 넓은 기록 화면의 필터에만 더하는 종류 「지시」 (11/30 사용자 결정 「안 A」: 맡긴 일을 기록 종류 지시로 합침, 그 전 11/29는 「맡긴 일」).
 * 지시 기록과 종결 조건이 있는 지시(작업 파일, extra)를 함께 거른다. 오른쪽 기록 칸에는 없다(지시 기록은 질문에)
 */
export const INSTRUCTION_KIND = '지시'
export type BoardKind = SideKind | typeof INSTRUCTION_KIND
const pickKey = (target: string, id: string) => `${target}\n${id}`

/** 둘째 줄과 목록의 상태. 화면이 들고 있어 바깥에서 고른 종류 · 곳 · 고른 기록에 맞출 수 있다 */
export function useBoardState(first?: () => { kinds: readonly BoardKind[]; place: string | null }) {
  const [start] = useState(() => first?.())
  const [kinds, setKinds] = useState<ReadonlySet<BoardKind>>(() => new Set(start?.kinds ?? SIDE_KINDS))
  const [order, setOrder] = useState<SideOrder>('new')
  // 완료한 것은 처음 접어 둔다 (끝낸 기록은 숨김, 10/18 결정)
  const [doneOpen, setDoneOpen] = useState(false)
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  // 여럿 선택: null이면 끔
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null)
  // 곳 (넓은 화면만): null = 모든 곳
  const [place, setPlace] = useState<string | null>(start?.place ?? null)
  // 지시 › 종결 조건 있음 (넓은 화면만, 11/30): 켜면 지시 중 작업 파일이 있는 것만
  const [endOnly, setEndOnly] = useState(false)
  return { kinds, setKinds, order, setOrder, doneOpen, setDoneOpen, unfolded, setUnfolded, picked, setPicked, place, setPlace, endOnly, setEndOnly }
}
export type BoardState = ReturnType<typeof useBoardState>

/** 기록이 아닌 줄 (종결 조건이 있는 지시 = 작업 파일): 시점(숫자만, 앞 14자리)으로 기록 사이에 끼운다 */
export interface BoardRow { key: string; stamp: string; node: ReactNode }
export interface BoardExtra {
  /** 필터 메뉴의 수: 끝나지 않은 것 */
  count: number
  /** 내가 답할 것 (기록의 내 차례 앞) */
  turns: BoardRow[]
  /** 확인만 (기록의 내 차례 뒤, 옅게, 머리 없이): 줄들과 그 수, 둘째 줄 「확인만 모두 승인」이 부르는 것 */
  confirm: { node: ReactNode; count: number; approveAll(): Promise<unknown> } | null
  rest: BoardRow[]
  done: BoardRow[]
}
export const stampOf = (s: string) => s.replace(/\D/g, '').slice(0, 14).padEnd(14, '0')
const recordStamp = (id: string) => { const m = /^c-(\d{8})-(\d{4})(\d{2})?/.exec(id); return m ? `${m[1]}${m[2]}${m[3] ?? '00'}` : '' }
export type Item = { r: RecordAt } | { x: BoardRow }
/** 시간 순으로 잇기: 기록 줄은 이미 그 순서다 (마감 순이면 최근 것부터) */
export function merge(rows: RecordAt[], extra: BoardRow[], order: SideOrder): Item[] {
  const later = (a: string, b: string) => order === 'old' ? a <= b : a >= b
  const xs = [...extra].sort((a, b) => a.stamp === b.stamp ? 0 : later(a.stamp, b.stamp) ? -1 : 1)
  const out: Item[] = []
  let i = 0, j = 0
  while (i < rows.length || j < xs.length) {
    if (j >= xs.length || (i < rows.length && later(recordStamp(rows[i]!.c.id), xs[j]!.stamp))) out.push({ r: rows[i++]! })
    else out.push({ x: xs[j++]! })
  }
  return out
}

/**
 * 기록의 둘째 줄과 목록 하나 (11/28 결정 「목록 하나」): 내가 답할 것, 고정한 것, 나머지, 맨 아래 접힌 완료.
 * 오른쪽 사이드바 기록 칸과 넓은 기록 화면(11/29 결정)이 함께 쓴다. 넓은 화면은 wide로 둘째 줄을 머리 높이로 두고,
 * 필터에 지시(지시 기록과 종결 조건이 있는 지시 extra)와 곳(places)을, 줄 끝에 action(＋ 맡기기)을 더한다
 */
/**
 * 필터의 「곳」으로 쓸 수 있는 곳인가: 메모 · 할 일 · 질문 기록이 있는 곳 (하이라이트만 있는 노트는 아님).
 * 목록과 입력란(남길 곳)이 같은 판정을 쓴다
 */
export const isRecordPlace = (files: RecordFile[], place: string | null): place is string =>
  !!place && files.some((f) => f.target === place && f.comments.some((c) => sideKindOf(c) !== null))

export function RecordBoard({ rid, state, files, allKinds, showSource, placeOf, onOpen, wide = false, places = false, extra, top, action, between, head, footer, ready, listUi, emptyText }: {
  rid: string; state: BoardState; files: RecordFile[]; allKinds: readonly BoardKind[]; showSource: boolean
  placeOf?: RecordPlaceOf; onOpen(file: RecordFile, c?: CommentEntry): void
  wide?: boolean; places?: boolean; extra?: BoardExtra
  /** 내가 답할 것 맨 위의 묶음 (검토 대기 문서): 종류 · 곳을 거르지 않을 때만 */
  /** 맨 위 묶음. turns = 그 가운데 내 차례 수 (없으면 count 전부, 명세 59) */
  top?: { node: ReactNode; count: number; turns?: number } | null
  action?: ReactNode; between?: ReactNode; head?: ReactNode
  /** filtered: 종류를 거름, place: 넓은 화면에서 고른 곳(없으면 null) */
  footer?(filtered: boolean, place: string | null): ReactNode
  /** 목록을 받았고 오류가 없다: 비었다는 글을 보인다 */
  ready: boolean
  listUi: string; emptyText: string
}) {
  const { kinds, setKinds, order, setOrder, doneOpen, setDoneOpen, unfolded, setUnfolded, picked, setPicked } = state
  // 지시 종류가 있는 목록(넓은 화면)은 지시 기록을 지시로, 없으면 예전처럼 질문으로 센다
  const instructions = allKinds.includes(INSTRUCTION_KIND)
  const kindOf = instructions ? wideKindOf : sideKindOf
  // 곳을 고르면 작업 파일이 없으니 「종결 조건 있음」은 쓰지 않는다(켜 둔 채 곳을 고르면 지시가 다 숨고 체크도 끌 수 없었다, 11/30 검토)
  const endOnly = instructions && state.endOnly && state.place === null
  // 종결 조건 있음이면 지시 기록은 빼고 작업 파일만
  const recordKinds = useMemo(() => endOnly ? new Set([...kinds].filter((k) => k !== INSTRUCTION_KIND)) : kinds, [endOnly, kinds])
  const placeList = useMemo(() => places ? placesOf(flatRecords(files, new Set(SIDE_KINDS))) : [], [places, files])
  const place = places && isRecordPlace(files, state.place) ? state.place : null
  // 쓸 수 없는 곳(하이라이트만 있는 노트 등)은 받은 뒤 지운다: 입력란도 같은 판정이라 남길 곳이 어긋나지 않는다
  const { setPlace } = state
  useEffect(() => { if (places && ready && state.place && !isRecordPlace(files, state.place)) setPlace(null) }, [places, ready, state.place, files, setPlace])
  const shown = useMemo(() => place ? files.filter((f) => f.target === place) : files, [files, place])
  const flat = useMemo(() => flatRecords(shown, recordKinds, order, kindOf), [shown, recordKinds, order, kindOf])
  const everything = useMemo(() => flatRecords(shown, new Set(allKinds), 'new', kindOf), [shown, allKinds, kindOf])
  const filtered = allKinds.some((k) => !kinds.has(k)) || endOnly
  const more = extra && kinds.has(INSTRUCTION_KIND) && !place ? extra : null
  const above = top && top.count > 0 && !filtered && !place ? top : null
  const turnRows = flat.open.filter((r) => isUserTurnRecord(r.c))
  // 고정한 것은 맡긴 일과 섞지 않고 내 차례 바로 다음에 (flatRecords가 이미 내 차례 · 고정 · 나머지 차례로 둔다)
  const pinnedRows = flat.open.filter((r) => !isUserTurnRecord(r.c) && r.c.pinned)
  const restRows = flat.open.filter((r) => !isUserTurnRecord(r.c) && !r.c.pinned)
  // 「내 차례 n」은 왼쪽 사이드바 "기록"의 주황 수와 같게 (명세 59, myTurnCount): 에이전트가 물은 기록 + 판단할 맡긴 일 + 맨 위 묶음의 검토할 문서
  const turns = turnRows.length + (more?.turns.length ?? 0) + (above ? above.turns ?? above.count : 0)
  const openCount = flat.open.length + (more ? more.turns.length + (more.confirm?.count ?? 0) + more.rest.length : 0) + (above?.count ?? 0)
  const pick = picked ? {
    has: (file: RecordFile) => (c: CommentEntry) => picked.has(pickKey(file.target, c.id)),
    toggle: (file: RecordFile) => (c: CommentEntry) => setPicked((current) => {
      const next = new Set(current ?? []), key = pickKey(file.target, c.id)
      if (!next.delete(key)) next.add(key)
      return next
    }),
  } : null
  const runs = (rows: RecordAt[]) => recordRuns(rows).map((run) =>
    <RecordList key={`${run.file.target}|${run.items[0]!.id}`} rid={rid} file={run.file} filter="전체" items={run.items} work={wide} showSource={showSource} placeOf={placeOf} onGo={(c) => onOpen(run.file, c)}
      pick={pick ? { has: pick.has(run.file), toggle: pick.toggle(run.file) } : undefined} liftTurns />)
  const list = (rows: RecordAt[]) => <div className="record-flat">{runs(rows)}</div>
  /** 이어진 기록은 한 덩어리로, 기록이 아닌 줄은 그 자리에 */
  const items = (list: Item[]) => {
    const out: ReactNode[] = []
    let rows: RecordAt[] = []
    const flush = () => { if (rows.length) out.push(...runs(rows)); rows = [] }
    for (const it of list) if ('r' in it) rows.push(it.r); else { flush(); out.push(<div key={it.x.key} className="record-extra">{it.x.node}</div>) }
    flush()
    return out
  }
  // 여럿을 한꺼번에 (11/28): 화면이 본 판의 hash로 시작해, 쓸 때마다 돌려받은 hash를 이어 쓴다. 그사이 바깥에서 바뀐 파일은 거기서 멈추고 다시 읽는다
  const bulk = useRecordActions(rid, { report: 'flash' })
  const pickedRows = picked ? [...everything.open, ...everything.done].filter((r) => picked.has(pickKey(r.file.target, r.c.id))) : []
  const runBulk = async (does: (w: RecordWrites, r: RecordAt, hash: string) => Promise<CommentFile> | null, said: (n: number) => string) => {
    let ok = 0, skipped = 0
    const hashes = new Map(shown.map((file) => [file.target, file.hash]))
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
  // 메뉴의 수는 지금 곳에서 보일 것 (곳을 고르면 종결 조건이 있는 지시는 0, 고를 수 없다)
  const taskCount = place ? 0 : extra?.count ?? 0
  const count = (kind: BoardKind) => everything.open.filter((r) => kindOf(r.c) === kind).length + (kind === INSTRUCTION_KIND ? taskCount : 0)
  const kindItems: MoreItem[] = allKinds.flatMap((kind) => [
    { label: kindLabel(kind), checked: kinds.has(kind), note: String(count(kind)), onClick: () => setKinds((current) => { const next = new Set(current); if (!next.delete(kind)) next.add(kind); return next }) },
    // 지시 아래 「종결 조건 있음」 (11/30 안 A): 맡긴 일 파일이 있는 지시만. 11/29 「종류로 거르기는 필터 메뉴 안의 체크 항목」
    ...(kind === INSTRUCTION_KIND && extra ? [{ label: t('종결 조건 있음', 'Has completion criteria'), ui: '종결 조건 있음 필터', sub: true, checked: endOnly, note: String(taskCount),
      disabled: !kinds.has(INSTRUCTION_KIND) || place !== null, onClick: () => state.setEndOnly((v) => !v) }] : []),
  ])
  const doneExtra = more?.done ?? []
  const doneCount = flat.done.length + doneExtra.length
  const placeItem: MoreItem[] = places ? [{ label: t('곳', 'Place'), ui: '기록 곳', divider: true, onClick: () => undefined, select: {
    value: place ?? '', onChange: (v) => state.setPlace(v || null),
    options: [{ value: '', label: t('전체', 'All') }, ...placeList.map((p) => ({ value: p.target, label: `${p.title} (${p.count})`, group: PLACE_KIND_LABEL[p.kind] }))],
  } }] : []
  const second = wide ? ' wide' : ''
  return <>
    {picked ? <div className={`records-second picking${second}`} data-ui="기록 여럿 선택" role="toolbar" aria-label={t('고른 기록에 할 일', 'Actions for the selected records')}>
      <span className="records-count">{t(`${picked.size}개 선택`, `${picked.size} selected`)}</span>
      <span className="sp" />
      <IconButton sm data-ui="선택 완료" data-tip={t('완료로 넘기기', 'Move to done')} aria-label={t('완료로 넘기기', 'Move to done')} disabled={!picked.size || bulk.busy} onClick={() => void bulkDone()}>{Icon.check}</IconButton>
      <IconButton sm data-ui="선택 고정" data-tip={allPinned ? t('고정 풀기', 'Unpin') : t('위에 고정', 'Pin to top')} aria-label={allPinned ? t('고정 풀기', 'Unpin') : t('위에 고정', 'Pin to top')} disabled={!picked.size || bulk.busy} onClick={() => void bulkPin()}>{Icon.pin}</IconButton>
      <IconButton sm data-ui="선택 삭제" data-tip={t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} disabled={!picked.size || bulk.busy} onClick={() => void bulkDelete()}>{Icon.trash}</IconButton>
      <IconButton sm className="tip-end" data-ui="선택 취소" data-tip={t('선택 취소', 'Cancel selection')} aria-label={t('선택 취소', 'Cancel selection')} disabled={bulk.busy} onClick={() => setPicked(null)}>{Icon.x}</IconButton>
    </div> : <div className={`records-second${second}`} data-ui="기록 둘째 줄">
      <span className="records-count" data-ui="기록 수">{t(`${openCount}개`, `${openCount}`)}{turns > 0 && <> · <b className="turn">{t(`내 차례 ${turns}`, `Your turn ${turns}`)}</b></>}</span>
      <span className="sp" />
      <MoreMenu small icon={Icon.filter} tip={t('필터', 'Filter')} ui="기록 필터" on={filtered || place !== null} items={[
        ...kindItems,
        ...placeItem,
        { label: t('완료한 것도 보기', 'Show done too'), checked: doneOpen, note: String(doneCount), divider: true, onClick: () => setDoneOpen((v) => !v) },
      ]} />
      {/* 정렬은 하나만 고르는 값이라 고르면 메뉴가 닫힌다 (11/30) */}
      <MoreMenu small icon={Icon.sort} tip={t('정렬', 'Sort')} ui="기록 정렬" on={order !== 'new'} items={[
        { label: t('최근 것 먼저', 'Newest first'), checked: order === 'new', radio: { group: t('정렬', 'Sort') }, onClick: () => setOrder('new') },
        { label: t('오래된 것 먼저', 'Oldest first'), checked: order === 'old', radio: { group: t('정렬', 'Sort') }, onClick: () => setOrder('old') },
        { label: t('마감 순', 'By deadline'), checked: order === 'due', radio: { group: t('정렬', 'Sort') }, onClick: () => setOrder('due') },
      ]} />
      <IconButton sm className="tip-end" data-ui="기록 선택 켜기" data-tip={t('선택: 여럿을 골라 한꺼번에', 'Select several at once')} aria-label={t('선택', 'Select')} disabled={!flat.open.length && !flat.done.length} onClick={() => setPicked(new Set())}>{Icon.pick}</IconButton>
      {/* 확인만은 묶음 머리 없이 내 차례 아래에 옅게 이어지고, 한꺼번에 승인은 이 줄의 행동이다 (11/30 사용자 결정 「내 차례는 한 목록」) */}
      {more?.confirm && <ApproveConfirmAll className="records-approve" count={more.confirm.count} onApprove={more.confirm.approveAll} />}
      {action}
    </div>}
    {between}
    <div className={`records-list${second}`} data-ui={listUi}>
      {head}
      {/* 내 차례 · 고정 · 나머지를 따로 이어 붙인다: 할 일에 딸린 내 차례 질문이 그 할 일과 한 덩어리가 되면 할 일 아래로 숨는다 */}
      {openCount > 0 && <div className="record-flat">
        {above?.node}
        {more?.turns.map((x) => <div key={x.key} className="record-extra">{x.node}</div>)}
        {runs(turnRows)}
        {more?.confirm && more.confirm.count > 0 && <div className="record-extra">{more.confirm.node}</div>}
        {runs(pinnedRows)}
        {/* 마감 순이면 할 일이 먼저 마감대로, 종결 조건이 있는 지시는 할 일이 아닌 기록 사이에 최근 것부터 */}
        {order === 'due' ? <>{runs(restRows.filter((r) => r.c.kind === '할 일'))}{items(merge(restRows.filter((r) => r.c.kind !== '할 일'), more?.rest ?? [], order))}</>
          : items(merge(restRows, more?.rest ?? [], order))}
      </div>}
      {ready && !openCount && <Empty className="records-empty">{filtered ? t('고른 종류의 기록이 없습니다.', 'No records of the chosen kinds.') : doneCount ? t('남은 기록이 없습니다.', 'No open records.') : emptyText}</Empty>}
      {/* 완료한 것은 맨 아래에 접어 둔다 (11/21 시안 코멘트) */}
      {doneCount > 0 && <details className="record-done-fold" data-ui="완료한 기록" open={doneOpen} onToggle={(e) => setDoneOpen(e.currentTarget.open)}>
        <summary>{t('완료', 'Done')} <span className="n">{doneCount}</span></summary>
        {/* 한 줄 카드 (11/28 틀 ③): 끝난 것은 훑기만 하므로 종류 · 본문 한 줄 · 시각. 누르면 그 줄만 카드로 펼친다 (여럿 선택 중에는 카드로) */}
        {doneOpen && merge(flat.done, doneExtra, order).map((it) => {
          if ('x' in it) return <div key={it.x.key}>{it.x.node}</div>
          const r = it.r, k = pickKey(r.file.target, r.c.id)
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
