// 프로젝트 첫 화면의 줄 목록 위젯 (결과 판정 · 확인할 것 · 할 일 · 기록 · 수정 검토 · 작업물, 흐름은 흐름 플러그인 plugins/flow). 격자와 배치는 parts/WidgetGrid.tsx, 화면은 OverviewPage.tsx
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { t } from './i18n'
import { go } from './router'
import { Empty } from './parts/Empty'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { Tag } from './parts/Tag'
import { TextButton } from './parts/Button'
import { fitClass, MoreToggle } from './parts/WidgetGrid'
import { useAgentEdits, useRecords } from './projectQueries'
import { useOutputs, STATE_LABEL, formatLabel } from './outputsView'
import { recordLine, userTurnRecords } from './workRecords'
import { chooseTaskFilter, sortTaskList, taskListRow } from './taskList'
import { useTasks } from './WorkTasks'
import { StatusDot } from './parts/StatusDot'
import { monthDay } from './format'
import { SecHead } from './parts/PageHead'

/** 줄 목록 위젯의 한 묶음. rows는 줄을 그리는 함수: "전체"에서는 묶음 이름을 줄 오른쪽 태그로 넘긴다. onMore는 그 묶음의 화면(확인할 것의 「모두 보기」가 묶음 하나일 때 간다) */
export interface NowGroupSpec { key: string; title: string; short?: string; count: number; turn?: string; ui: string; onMore?(): void; rows: ((tag?: string) => ReactNode)[]; empty?: string }

/** 줄마다의 아래 끝(bottoms, 위에서부터)으로 상자 아래 끝(end) 안에 드는 줄 수를 센다. 적어도 한 줄은 보인다 */
export function rowsThatFit(bottoms: number[], end: number): number {
  const over = bottoms.findIndex((b) => b > end)
  return Math.max(1, over < 0 ? bottoms.length : over)
}

/**
 * 줄 목록 패널 (첫 화면의 한 위젯에서 시작, 12/5 위젯마다 씀): 위에 태그(전체 · 묶음마다 이름과 수)를 두고 고른 것의 목록만 보인다. 전체는 사용자 차례부터
 * 묶음 순서로 섞고 줄 오른쪽에 묶음 태그. 칸 높이는 위젯 크기로 정해져 들어가는 줄만 보이고, 못 보인 줄은 머리줄 「n개 더 보기 ▾」로 펴
 * 목록만 칸 안에서 내린다 (12/6 사용자 결정 「더 보기로 통일」. 그 전 10/15 결정은 목록 아래 "+n"을 누르면 그 화면으로 가고 칸 안 스크롤은 없었다).
 */
export function NowPanel({ title, tip, ui, id, groups, fitKey, onAll, allUi, titleUi, error, filters = true, count: headCount, allLabel, onMore }: {
  title: string; tip?: string; ui: string; id?: string; groups: NowGroupSpec[]; fitKey: string; onAll(): void
  /** 「모두 보기 ›」 · 제목 단추의 부위 이름 */
  allUi: string; titleUi?: string
  error?: string | null
  /** 묶음 고르기 줄 (확인할 것은 묶음이 둘 이상일 때만, 12/6) */
  filters?: boolean
  /** 제목 옆 옅은 수. onMore가 있으면 내 차례 수라 주황 알약 */
  count?: number
  /** 「모두 보기 ›」 대신 쓸 말 */
  allLabel?: string
  /** 못 보인 줄을 칸 안에서 펴지 않고 그 목록을 연다 (결과 판정, 명세 114) */
  onMore?(): void
}) {
  const ref = useRef<HTMLElement>(null)
  const [size, setSize] = useState(0)
  const [pick, setPick] = useState('all')
  const [open, setOpen] = useState(false)
  const active = groups.find((g) => g.key === pick && g.count > 0) ?? null
  const items = active ? active.rows.map((row) => row()) : groups.flatMap((g) => g.rows.map((row) => row(g.key === 'blocked' || groups.length === 1 ? undefined : g.short ?? g.title)))
  const [fit, setFit] = useState({ key: '', n: items.length })
  // 내용·고른 태그·칸 크기가 바뀌면 모두 펼친 뒤 다시 맞춘다 (그리는 중에 바로 되돌린다)
  const key = `${fitKey}|${active?.key ?? 'all'}|${size}|${open}`
  if (fit.key !== key) setFit({ key, n: items.length })
  const n = fit.key === key ? fit.n : items.length
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (open) {
      // 펼쳐도 넘치지 않으면(목록이 줄었음) 접는다: 숨긴 것이 없는데 「접기」만 남지 않게
      const wrap = el.querySelector('.now-list-wrap')
      if (wrap && wrap.scrollHeight <= wrap.clientHeight + 1) setOpen(false)
      return
    }
    if (n <= 1) return
    // 목록이 목록 상자(칸 안 남은 높이로 줄어든다) 아래 끝을 넘으면 들어가는 줄만. 한 번에 센다: 한 줄씩 줄이며 다시 그리면
    // 50줄 넘게 넘칠 때 React가 끝없는 되풀이로 보고 화면을 멈춘다 (12/26)
    const wrap = el.querySelector('.now-list-wrap'), list = wrap?.querySelector('.now-list')
    if (!wrap || !list) return
    const end = wrap.getBoundingClientRect().bottom + 1
    if (list.getBoundingClientRect().bottom <= end) return
    setFit({ key, n: Math.min(n - 1, rowsThatFit([...list.children].map((row) => row.getBoundingClientRect().bottom), end)) })
  }, [n, key, open])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    // 접은 화면(2칸 · 폰)에서는 위젯이 내용 높이라, 줄 수를 줄이면 높이도 줄어 다시 펼치기를 되풀이한다. 그때는 위젯의 최대 높이로 센다
    const height = () => {
      const body = el.closest('.wg-body')
      const cap = body ? parseFloat(getComputedStyle(body).maxHeight) : NaN
      return Number.isFinite(cap) ? cap : el.clientHeight
    }
    const ro = new ResizeObserver(() => setSize(el.clientWidth * 10000 + height()))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const total = groups.reduce((sum, g) => sum + g.count, 0)
  const more = (onMore ? total : items.length) - n
  const empty = groups.length === 1 && groups[0]!.count === 0 ? groups[0]!.empty : undefined
  // 수는 사용자 차례인 칸에만 주황 알약, 나머지 수는 툴팁 (10/18 시안 3절)
  const turnTotal = groups.reduce((n, g) => n + (g.turn ? g.count : 0), 0)
  const count = (g: NowGroupSpec) => g.turn ? <span className="rail-count" title={g.turn}>{g.count}</span> : null
  return (
    <aside className="now" id={id} data-ui={ui} ref={ref}>
      <SecHead>
        <h2 title={tip}><TextButton inherit data-ui={titleUi} onClick={onAll}>{title}</TextButton>{headCount !== undefined && headCount > 0 && (onMore ? <> <span className="rail-count">{headCount}</span></> : <span className="count"> {headCount}</span>)}</h2>
        {onMore ? more > 0 && <TextButton sm muted className="wg-more" data-ui="작업 더 보기" onClick={onMore}>{t(`${more}개 더 보기 ›`, `${more} more ›`)}</TextButton> : <MoreToggle more={more} open={open} ui="작업 더 보기" onToggle={() => setOpen((v) => !v)} />}
        <TextButton sm className="now-all" data-ui={allUi} onClick={onAll}>{allLabel ?? t('모두 보기 ›', 'See all ›')}</TextButton>
      </SecHead>
      {empty ? <Empty>{empty}</Empty> : <>
        {/* 하나만 고르는 한 줄 선택 칸, 이름은 줄 태그와 같은 짧은 이름 (10/18 시안 3절). 넷 이상(전체 + 묶음 셋 이상)이면 고르기 상자,
            사용자 차례의 수는 상자 옆 주황 알약 하나로 (11/29 사용자 결정 「넷 이상 버튼 묶음」) */}
        {!filters ? null : groups.length + 1 >= 4 ? (
          <div className="now-filters now-pick">
            {/* 고른 묶음의 부위 이름을 피드백 부위에 덧붙인다 (세그먼트였을 때는 묶음 버튼마다 이름이 있었다, 11/30 #802 검토) */}
            <Select mini aria-label={t('작업 필터', 'Work filter')} data-ui="작업 필터" data-ui-item={active?.title} value={active?.key ?? 'all'} onChange={(e) => { setPick(e.target.value); setOpen(false) }}>
              <option value="all">{t(`전체 ${total}`, `All ${total}`)}</option>
              {groups.map((g) => <option key={g.key} value={g.key}>{`${g.short ?? g.title} ${g.count}`}</option>)}
            </Select>
            {turnTotal > 0 && <span className="rail-count" title={groups.filter((g) => g.turn).map((g) => `${g.title} ${g.count}`).join(' · ')}>{turnTotal}</span>}
          </div>
        ) : (
          <Segmented small full className="now-filters" role="group" aria-label={t('작업 필터', 'Work filter')} data-ui="작업 필터">
            <button className={active ? '' : 'on'} aria-pressed={!active} title={t(`전체 ${total}`, `All ${total}`)} onClick={() => { setPick('all'); setOpen(false) }}>{t('전체', 'All')}</button>
            {groups.map((g) => (
              <button key={g.key} className={active === g ? 'on' : ''} data-ui={g.ui} aria-pressed={active === g} title={`${g.title} ${g.count}`} onClick={() => { setPick(g.key); setOpen(false) }}>{g.short ?? g.title}{count(g)}</button>
            ))}
          </Segmented>
        )}
        {/* 접은 상자는 맨 위부터 보인다 (펼쳐 내린 자리에 남으면 앞쪽 줄이 가려진다) */}
        <div ref={(w) => { if (w && !open) w.scrollTop = 0 }} className={`now-list-wrap ${fitClass(open)}`}>
          <ul className={"now-list"}>{items.slice(0, n)}</ul>
        </div>
      </>}
      {error && <p className="error-text">{error}</p>}
    </aside>
  )
}

/** 줄 목록 위젯의 한 줄: 표시 · 제목 한 줄 · 설명 한 줄(있으면) · 오른쪽 끝(마감·행동, 전체에서는 묶음 태그). 줄을 누르면 그 항목으로, 전체 글은 툴팁 */
export function NowRow({ ui, item, mark, title, sub, end, tag, full, onOpen }: {
  ui: string; item: string; mark?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode; tag?: string; full: string; onOpen(): void
}) {
  return (
    <li className="now-row" data-ui={ui} data-ui-item={item} role="link" tabIndex={0} title={full}
      onClick={onOpen} onKeyDown={(event) => { if (event.key === 'Enter') onOpen() }}>
      {mark ?? <span className="now-mark" aria-hidden />}
      <span className="now-text"><span className="now-title">{title}</span>{sub && <span className="now-sub">{sub}</span>}</span>
      {(end || tag) && <span className="now-end">{end}{tag && <Tag className="now-tag">{tag}</Tag>}</span>}
    </li>
  )
}

/** 줄 맞추기를 다시 할 열쇠: 묶음과 수 */
export const keyOf = (groups: NowGroupSpec[]) => groups.map((g) => `${g.key}${g.count}`).join(' ')

/** 결과 판정에 보이는 작업 수. 나머지는 「n개 더 보기 ›」가 여는 작업 목록에서 본다 */
const JUDGE_ROWS = 3

/** 결과 판정 (2 × 2, 명세 114): 내 차례 작업 셋까지. 여기서 판정하지 않고 그 작업으로 보낸다. 수는 왼쪽 목차의 「작업」 배지와 같은 셈이다 */
export function JudgeWidget({ rid }: { rid: string }) {
  const { tasks, loaded, error } = useTasks(rid)
  const mine = sortTaskList(tasks.map(taskListRow).filter((r) => r.turn === 'mine')).open
  const openTurn = () => { chooseTaskFilter('turn'); go({ page: 'tasks', rid }) }
  const group: NowGroupSpec = {
    key: 'judge', title: t('결과 판정', 'Results to judge'), count: mine.length, ui: '판정할 작업',
    empty: loaded || error ? t('판정할 작업이 없습니다.', 'Nothing to judge.') : t('읽는 중…', 'Loading…'),
    rows: mine.slice(0, JUDGE_ROWS).map((r) => () => (
      <NowRow key={r.task.id} ui="판정할 작업 줄" item={r.task.id} mark={<StatusDot s={r.dot} name={r.text} />} title={r.task.title} sub={r.text}
        full={`${r.task.title}\n${r.text}`} onOpen={() => go({ page: 'task', rid, task: r.task.id })} />
    )),
  }
  return <NowPanel title={t('결과 판정', 'Results to judge')} ui="결과 판정 패널" allUi="판정 작업 모두 보기" allLabel={t('작업 ›', 'Tasks ›')} groups={[group]} fitKey={mine.map((r) => `${r.task.id}${r.text}`).join()}
    onAll={() => { chooseTaskFilter('all'); go({ page: 'tasks', rid }) }} onMore={openTurn} filters={false} count={mine.length} error={error && t(`작업 파일을 읽지 못했습니다: ${error}`, `Task files could not be read: ${error}`)} />
}

/** 기록 (2 × 3): 내가 답할 것(에이전트가 물은 질문 · 판단할 지시)과 최근 기록 */
export function RecordsWidget({ rid }: { rid: string }) {
  const files = useRecords(rid).data?.files
  const open = () => go({ page: 'records', rid })
  const turn = userTurnRecords(files ?? [])
  const turnIds = new Set(turn.map((r) => `${r.file.target}/${r.entry.id}`))
  // 최근 기록: 기록 id(c-YYYYMMDD-HHMM…)의 시각 순, 내가 답할 것은 빼고
  const recent = (files ?? []).flatMap((file) => file.comments.map((entry) => ({ file, entry }))).filter((r) => !turnIds.has(`${r.file.target}/${r.entry.id}`))
    .sort((a, b) => b.entry.id.localeCompare(a.entry.id)).slice(0, 40)
  const row = (r: { file: { target: string; title: string }; entry: { id: string; kind: string; body: string; quote?: string } }, ui: string) => (tag?: string) => (
    <NowRow key={`${r.file.target}/${r.entry.id}`} tag={tag} ui={ui} item={recordLine(r.entry)} title={recordLine(r.entry) || r.entry.kind}
      sub={`${r.entry.kind} · ${r.file.title}`} full={`${recordLine(r.entry)}\n${r.file.title}`} onOpen={open} />
  )
  const groups: NowGroupSpec[] = [
    { key: 'turn', title: t('답할 것', 'To answer'), count: turn.length, turn: t('에이전트가 물은 기록 · 판단할 지시', 'Agent questions and instructions to judge'), ui: '답할 기록', rows: turn.map((r) => row(r, '답할 기록 줄')) },
    { key: 'recent', title: t('최근', 'Recent'), count: recent.length, ui: '최근 기록', rows: recent.map((r) => row(r, '최근 기록 줄')) },
  ].filter((g) => g.count > 0)
  const shown = groups.length ? groups : [{ key: 'recent', title: t('최근', 'Recent'), count: 0, ui: '최근 기록', rows: [], empty: files ? t('기록이 없습니다.', 'No records yet.') : t('읽는 중…', 'Loading…') }]
  return <NowPanel title={t('기록', 'Records')} ui="기록 패널" allUi="기록 모두 보기" groups={shown} fitKey={keyOf(shown)} onAll={open} filters={shown.length > 1} count={turn.length || undefined} />
}

/** 수정 검토 (1 × 2): 에이전트가 고친 노트와 수정 요청 */
export function ReviewsWidget({ rid }: { rid: string }) {
  const list = useAgentEdits(rid).data
  const open = (key?: string) => go({ page: 'edits', rid, ...(key && { key }) })
  const items = list ? [
    ...list.attempts.map((a) => ({ key: `a-${a.key}`, title: a.title, sub: t('수정 요청', 'Edit request'), go: () => open() })),
    ...list.reviews.map((r) => ({ key: `r-${r.key}`, title: r.title, sub: t(`변경사항 ${r.changes}`, `${r.changes} changed`), go: () => open(r.key) })),
  ] : []
  const group: NowGroupSpec = {
    key: 'edits', title: t('수정 검토', 'Edit review'), count: items.length, ui: '검토할 고침',
    empty: list ? t('검토할 고침이 없습니다.', 'Nothing to review.') : t('읽는 중…', 'Loading…'),
    rows: items.map((e) => () => <NowRow key={e.key} ui="검토할 고침 줄" item={e.title} title={e.title} sub={e.sub} full={`${e.title}\n${e.sub}`} onOpen={e.go} />),
  }
  return <NowPanel title={t('수정 검토', 'Edit review')} ui="수정 검토 패널" allUi="수정 검토 모두 보기" groups={[group]} fitKey={keyOf([group])} onAll={() => open()} filters={false} count={items.length} />
}

/** 작업물 (1 × 2): 최근 작업물, 보관한 것은 빼고 */
export function OutputsWidget({ rid }: { rid: string }) {
  const rows = useOutputs(rid).data?.outputs
  const open = () => go({ page: 'outputs', rid })
  const live = (rows ?? []).filter((o) => o.state !== 'archived').sort((a, b) => b.updated.localeCompare(a.updated))
  const group: NowGroupSpec = {
    key: 'outputs', title: t('작업물', 'Outputs'), count: live.length, ui: '최근 작업물',
    empty: rows ? t('작업물이 없습니다.', 'No outputs yet.') : t('읽는 중…', 'Loading…'),
    rows: live.map((o) => () => (
      <NowRow key={o.id} ui="작업물 줄" item={o.name} title={o.name} full={o.description ? `${o.name}\n${o.description}` : o.name} onOpen={open}
        sub={`${formatLabel(o)} · ${STATE_LABEL[o.state]()}`} end={<span className="due">{monthDay(o.updated.slice(0, 10), true)}</span>} />
    )),
  }
  return <NowPanel title={t('작업물', 'Outputs')} ui="작업물 패널" allUi="작업물 모두 보기" groups={[group]} fitKey={keyOf([group])} onAll={open} filters={false} count={live.length} />
}
