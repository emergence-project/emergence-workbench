import { syncEveryLabel } from '@rw/core'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, FEEDBACK_EVENT, records, type FeedbackItem } from './api'
import { uiShown } from './uiNames'
import { Icon } from './icons'
import { FeedbackFocus, FocusMissing, showFeedbackAt, useFeedbackFocus, useFeedbackMoves, useFocusOpen } from './feedbackFocus'
import { feedbackSummary, feedbackWhen } from './feedbackFormat'
import { FeedbackMore, InstantToggle, IssueButton } from './FeedbackSend'
import { railCount } from './feedbackBuckets'
import { filterFeedback, firstPick, hiddenAgentTurn, inTurn, oneTurn, sortFeedback, TYPE_KEYS, typeKey, type Sort, type SortCol, type TurnPick, type TypeKey } from './feedbackListFilter'
import { confirmOnly, PASSED_TIP, ROW_STATES, rowState, waitName, type ChatNow, type RowState } from './feedbackRowState'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { countBadge } from './format'
import { plural, t } from './i18n'
import { feedbackKindName as kindName } from './feedbackTags'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { qk } from './queries'
import { agentChatsApi } from './api/agentChats'
import { isLive } from './AgentChats'
import { flash } from './flash'
import { Account } from './FeedbackConversation'
import { FeedbackEntry, kindOf, Spot, whoOf } from './FeedbackReport'
import { usePluginFeedbackBranch } from './plugins'
import { Segmented } from './parts/Segmented'
import { Button, IconButton, TextButton } from './parts/Button'
import { Banner } from './parts/Banner'
import { PaneHead } from './parts/PageHead'
const FEEDBACK_STATE = [...qk.feedback, 'state'] as const, FEEDBACK_UNPUBLISHED = [...qk.feedback, 'unpublished'] as const

export { needsAnswer, needsConfirm, stateOf } from './feedbackBuckets'
export { Compose } from './FeedbackAnswer'
export { FeedbackText } from './FeedbackReport'

/**
 * 피드백 모아 보기 (12/2 사용자 결정 「이대로 만들기」, 시안 feedback-redesign): feedback/의 모든 날짜 파일과 처리 기록(feedback/status.yaml).
 * 처리 기록은 코딩 에이전트가 고치거나 답할 때 적는다. 기록이 없으면 에이전트 차례.
 * 머리줄: 왼쪽 「피드백 n」 · 차례 칩(모두 · 내 차례 · 에이전트 차례 · 끝남) · 깔때기(유형), 가운데는 갈래 자리(PR3), 오른쪽 자동 처리 · ⋯.
 * 표 한 장: 시각 · 남긴 이 · 상태 · 유형 · 피드백 · 부위 · ›. 줄을 누르면 그 아래에 보고서와 대화가 펼쳐진다(한 번에 하나).
 */
const TURN_NAME: Record<TurnPick, string> = { all: t('모두', 'All'), mine: t('내 차례', 'Your turn'), agent: t('에이전트 차례', 'Agent\'s turn'), done: t('끝남', 'Done') }
const keyOf = (e: FeedbackItem) => `${e.source ?? ''} ${e.date} ${e.time} ${e.target} ${e.n}`

/** 맡은 대화의 지금 (만드는 중 · PR): 대화 목록 하나로 모든 줄을 센다 */
function useChatNow(): (e: FeedbackItem) => ChatNow | undefined {
  const list = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  return useMemo(() => {
    const chats = list.data?.app ? list.data.chats : []
    return (e: FeedbackItem) => {
      const c = chats.find((x) => x.feedback === e.key || !!x.bundle?.includes(e.key))
      return c && { running: isLive(c.state), ...(c.pr && { pr: c.pr.number }) }
    }
  }, [list.data])
}

/** proposals = 에이전트 제안 갈래로 연다 (#/feedback/proposals, 빈 글이 아니면 그 보고를 펼친다) */
export function FeedbackPage({ focus, proposals }: { focus?: string; proposals?: string } = {}) {
  const client = useQueryClient()
  // 피드백은 프로젝트 파일이 아니라 프로젝트 알림과 상관없다: 화면을 열 때와 피드백을 남기거나 고칠 때(FEEDBACK_EVENT) 다시 읽는다
  const all = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll(), refetchOnMount: 'always' })
  const entries = all.data?.entries ?? null
  const error = all.error?.message ?? null
  const statusError = all.data?.statusError ?? null
  const user = all.data?.user ?? null
  // 차례 칩 (12/2): 처음 읽을 때 내 차례가 있으면 내 차례, 없으면 모두. 화면을 떠나면 처음으로
  const [picked, setPicked] = useState<TurnPick | null>(null)
  const pick = picked ?? (entries ? firstPick(entries) : 'all')
  useEffect(() => { if (entries && !picked) setPicked(firstPick(entries)) }, [entries, picked])
  const [hiddenTypes, setHiddenTypes] = useState<ReadonlySet<string>>(new Set())
  const [open, showOpen] = useState<string | null>(null)
  const keyAt = (k: string | null) => (k ? entries?.find((e) => keyOf(e) === k)?.key : undefined)
  /** 펼치고 접을 때마다 주소도 그 항목으로 (에이전트에게 가는 「지금 화면」이 이 주소다) */
  const setOpen = (k: string | null) => { showOpen(k); showFeedbackAt({ key: keyAt(k) }) }
  // 가운데 갈래 (12/2 시안): 사용자 피드백 | 에이전트 제안. 에이전트 제안(플러그인 proposals)이 꺼져 있으면 갈래 단추가 없다
  const { on: proposalsOn, raised, Page: ProposalsPage } = usePluginFeedbackBranch()
  const [branch, setBranch] = useState<'user' | 'agent'>(proposals !== undefined ? 'agent' : 'user')
  useEffect(() => { if (proposals !== undefined) setBranch('agent') }, [proposals])
  const branches = proposalsOn
    ? <Segmented small className="fbp-branch" role="radiogroup" data-ui="피드백 갈래">
      <button type="button" role="radio" aria-checked={branch === 'user'} className={branch === 'user' ? 'on' : ''} onClick={() => { setBranch('user'); showFeedbackAt({ key: keyAt(open) }) }}>{t('사용자 피드백', 'User feedback')}</button>
      <button type="button" role="radio" aria-checked={branch === 'agent'} className={branch === 'agent' ? 'on' : ''} onClick={() => setBranch('agent')}>{raised > 0 && <span className="turn-dot" role="img" aria-label={t('올라온 제안이 있음', 'Raised proposals')} />}{t('에이전트 제안', 'Agent proposals')}</button>
    </Segmented>
    : <div className="fbp-branch" />
  useEffect(() => {
    const on = () => void client.invalidateQueries({ queryKey: qk.feedback })
    window.addEventListener(FEEDBACK_EVENT, on)
    return () => window.removeEventListener(FEEDBACK_EVENT, on)
  }, [client])

  // 주소가 가리키는 항목(#/feedback/<키>): 유형 거르기를 풀고 그 항목이 든 차례를 고른다
  const reveal = (item: FeedbackItem) => { setHiddenTypes(new Set()); setPicked(inTurn(item, 'all') ? 'all' : 'done') }
  const missing = useFeedbackFocus(focus, entries, reveal)
  useFeedbackMoves((at) => {
    if (at.proposals) return setBranch('agent')
    setBranch('user')
    const item = at.key ? entries?.find((e) => e.key === at.key) : undefined
    if (item) reveal(item)
    if (item || !at.key) showOpen(item ? keyOf(item) : null)
  })

  const list = useMemo(() => entries ?? [], [entries])
  const counts = useMemo((): Record<TurnPick, number> => {
    const n = (p: TurnPick) => list.filter((e) => inTurn(e, p)).length
    return { all: n('all'), mine: n('mine'), agent: n('agent'), done: n('done') }
  }, [list])
  // 보던 항목은 답한 뒤 고른 차례에서 빠져도 펼친 채 남긴다 (다음에 고를 때 정리)
  const shown = useMemo(() => {
    const rows = filterFeedback(list, pick, hiddenTypes)
    const keep = open ? list.find((e) => keyOf(e) === open && !rows.includes(e)) : undefined
    return keep ? [...rows, keep] : rows
  }, [list, pick, hiddenTypes, open])
  const waiting = useMemo(() => hiddenAgentTurn(list, pick), [list, pick])
  const turnItems = (['all', 'mine', 'agent', 'done'] as const).map((p, i): MoreItem => ({
    label: TURN_NAME[p], note: String(counts[p]), checked: pick === p, radio: { group: t('차례', 'Turn'), ui: '피드백 차례 고르기' }, divider: i === 3,
    lead: p === 'mine' ? <span className="turn-dot" /> : p === 'agent' ? <span className="fbp-dot agent" /> : p === 'done' ? <span className="fbp-dot done" /> : undefined,
    onClick: () => { setPicked(p); setOpen(null) },
  }))
  const allTypes: TypeKey[] = [...TYPE_KEYS, '없음']
  const typeItems: MoreItem[] = [
    ...allTypes.filter((k) => k !== '없음' || hiddenTypes.has(k) || list.some((e) => typeKey(e) === k)).map((k) => ({
      label: k === '없음' ? t('유형 없음', 'No type') : kindName(k), checked: !hiddenTypes.has(k), note: String(list.filter((e) => typeKey(e) === k).length), ui: '피드백 유형 거르기',
      onClick: () => setHiddenTypes((v) => { const next = new Set(v); if (!next.delete(k)) next.add(k); return next }),
    })),
    { label: t('모두 보기', 'Show all'), divider: true, ui: '피드백 유형 모두 보기', disabled: hiddenTypes.size === 0, onClick: () => setHiddenTypes(new Set()) },
  ]

  if (branch === 'agent' && ProposalsPage) return <ProposalsPage branches={branches} focus={proposals || undefined} />
  return (
    <Account.Provider value={user}><FeedbackFocus.Provider value={focus}>
    <main className="stage full" data-ui="피드백">
      <section className="pane">
        <PaneHead className="bar3 fbp-toolbar" ui="머리줄">
          {/* 왼쪽: 수 · 차례 칩 · 유형 깔때기 (12/2 시안 1절) */}
          <div className="fbp-picks fbp-filters">
            <span className="fbp-count" data-ui="피드백 수">{t(`피드백 ${list.length}`, `Feedback ${list.length}`)}</span>
            <MoreMenu pop align="start" ui="피드백 차례" tip={t('차례 고르기', 'Pick a turn')} title={t('차례', 'Turn')} items={turnItems}
              chip={{ label: <>{pick === 'mine' && <span className="turn-dot" />}{TURN_NAME[pick]} <b className={pick === 'mine' && counts.mine ? 'fbp-chip-n mine' : 'fbp-chip-n'}>{counts[pick]}</b></> }} />
            <MoreMenu pop small align="start" icon={Icon.filter} tip={t('유형으로 필터', 'Filter by type')} title={t('유형', 'Type')} ui="피드백 필터" on={hiddenTypes.size > 0} items={typeItems} />
          </div>
          {branches}
          <div className="fbp-tools">
            <InstantToggle />
            <IssueButton list={shown} />
            <PublishButton />
            <FeedbackMore list={shown} />
          </div>
        </PaneHead>
        <div className="scroll">
          <div className="page-body fbp-wide">
            {error && <p className="error-text">{error}</p>}
            {missing && <FocusMissing focus={focus!} />}
            {statusError && <Banner danger data-ui="처리 기록 오류">{t('feedback/status.yaml을 읽지 못해 처리 기록 없이 보여 줍니다 (모두 에이전트 차례로 보임)', 'Could not read feedback/status.yaml, so items are shown without handling records (all appear as the agent\'s turn)')}: {statusError}</Banner>}
            {!entries && !error && <p className="muted">{t('불러오는 중…', 'Loading…')}</p>}
            {entries && list.length === 0 && <p className="muted">{t('아직 피드백이 없습니다.', 'No feedback yet.')}</p>}
            {entries && list.length > 0 && <FeedbackTable list={shown} above={waiting && <p className="muted fbp-rest" data-ui="에이전트 차례 안내">{t(`에이전트 차례 ${waiting.n}개는 이 목록에 없습니다 (가장 최근 ${feedbackWhen(waiting.latest.date, waiting.latest.time)})`, `${plural(waiting.n, 'item')} on the agent's turn not in this list (latest ${feedbackWhen(waiting.latest.date, waiting.latest.time)})`)} · <TextButton type="button" onClick={() => { setPicked('agent'); setOpen(null) }}>{t('에이전트 차례 보기', "Show the agent's turn")}</TextButton></p>} open={open} setOpen={setOpen}
              empty={pick === 'mine'
                ? <>{t('답할 피드백이 없습니다', 'No feedback to answer')} · <TextButton type="button" data-ui="모두 보기" onClick={() => setPicked('all')}>{t('모두 보기', 'Show all')}</TextButton></>
                : <>{t('고른 차례 · 유형의 피드백이 없습니다', 'No feedback for this turn and type')}{hiddenTypes.size > 0 && <> · <TextButton type="button" onClick={() => setHiddenTypes(new Set())}>{t('모두 보기', 'Show all')}</TextButton></>}</>} />}
          </div>
        </div>
      </section>
    </main>
    </FeedbackFocus.Provider></Account.Provider>
  )
}

const STATE_NAME: Record<RowState['state'], string> = {
  '진행 승인': t('진행 승인', 'Approve to build'), '일부 반영': t('일부 반영', 'Partly done'), '반영 확인': t('반영 확인', 'Check result'), '답 확인': t('답 확인', 'Check answer'), '답 필요': t('답 필요', 'Needs your answer'),
  '만드는 중': t('만드는 중', 'Building'), '에이전트 차례': t('에이전트 차례', 'Agent\'s turn'), 기다림: t('기다림', 'Waiting'), 끝남: t('끝남', 'Done'),
}
/** fold = 표가 좁을 때 접는 열 (feedback.css). 줄의 td와 colgroup에도 같은 클래스를 적는다 */
const COLS: { col: SortCol | null; name: string; fold?: string }[] = [
  { col: 'when', name: t('시각', 'Time') }, { col: 'who', name: t('남긴 이', 'By'), fold: 'fbp-fold-narrow' }, { col: 'state', name: t('상태', 'Status') },
  { col: 'type', name: t('유형', 'Type'), fold: 'fbp-fold-narrow' }, { col: null, name: t('피드백', 'Feedback') }, { col: 'spot', name: t('부위', 'Part'), fold: 'fbp-fold-mid' },
]

/** 상태 칸: 사용자 차례는 주황 점 + 이름, 에이전트 차례는 점 없이 흐리게, 뒤에 흐린 #PR */
function StateCell({ row }: { row: RowState }) {
  return <span className={`fbp-st${row.mine ? ' mine' : row.state === '끝남' ? ' done' : ' agent'}`} title={row.stopped ? t('중단함', 'Stopped') : row.waits ? t(`PR #${row.waits}이 합쳐지면 자동으로 이어집니다`, `Carries on by itself once PR #${row.waits} is merged`) : undefined}>
    {row.mine && <span className={confirmOnly(row) ? 'turn-dot pale' : 'turn-dot'} role="img" aria-label={t('내 차례', 'Your turn')} />}{row.stopped ? t('중단', 'Stopped') : row.waits ? waitName(row.waits) : STATE_NAME[row.state]}{row.extra && <span className="fbp-st-x" title={row.state === '일부 반영' ? PASSED_TIP : undefined}>{row.extra}</span>}
  </span>
}

/**
 * 표 한 장 (12/2 시안 2절): 시각 · 남긴 이 · 상태 · 유형 · 피드백 · 부위 · ›. 정렬하지 않았으면 차례 순서(내 차례 → 에이전트 차례 → 끝남), 머리를 누르면 그 열로.
 * 줄의 승인 · 반려는 없다: 펼친 보고서의 행동 줄에서. 한 번에 하나만 펼친다
 */
function FeedbackTable({ list, above, open, setOpen, empty }: { list: FeedbackItem[]; above?: ReactNode; open: string | null; setOpen(k: string | null): void; empty: ReactNode }) {
  const chatNow = useChatNow()
  const [sort, setSort] = useState<Sort | null>(null)
  useFocusOpen(list, setOpen, keyOf)
  const rows = useMemo(() => new Map(list.map((e) => [e, rowState(e, chatNow(e))])), [list, chatNow])
  const value = (e: FeedbackItem, col: SortCol): string => col === 'who' ? whoOf(e) : col === 'state' ? String(ROW_STATES.indexOf(rows.get(e)!.state)) : col === 'type' ? kindName(kindOf(e)) : col === 'spot' ? uiShown(e.target) : `${e.date} ${e.time}`
  const sorted = sortFeedback(list, sort, value)
  const head = (c: typeof COLS[number]) => {
    const col = c.col
    if (!col) return <th key={c.name}>{c.name}</th>
    const on = sort?.col === col || (!sort && col === 'when' && oneTurn(list))
    const arrow = on ? (sort ? (sort.desc ? ' ↓' : ' ↑') : ' ↓') : ''
    // 누를 때마다: 그 열(시각은 최근 것부터) → 거꾸로 → 정렬 없음(차례 순서)
    const first = col === 'when'
    const next = () => setSort(sort?.col !== col ? { col, desc: first } : sort.desc === first ? { col, desc: !first } : null)
    return <th key={c.name} className={c.fold} aria-sort={sort?.col === col ? (sort.desc ? 'descending' : 'ascending') : undefined}><TextButton inherit type="button" on={sort?.col === col} className="fbp-sort" title={t('이 열로 정렬', 'Sort by this column')} onClick={next}>{c.name}{arrow}</TextButton></th>
  }
  const row = (e: FeedbackItem) => {
    const k = keyOf(e)
    const r = rows.get(e)!
    const text = feedbackSummary(e.status?.clean ?? e.text)
    const isOpen = open === k
    return [
      <tr key={k} className={`fbp-row${isOpen ? ' on' : ''}${r.mine ? '' : ' fbp-row-quiet'}`} data-ui="피드백 줄" data-ui-item={`${e.date} ${e.time} ${e.target}`} data-fb-key={e.key} onClick={() => { if (!window.getSelection()?.toString()) setOpen(isOpen ? null : k) /* 글을 끌어 고르는 동안에는 펼치지 않는다 */ }}>
        <td className="mono fbp-when">{feedbackWhen(e.date, e.time)}</td>
        <td className="fbp-cell fbp-who fbp-fold-narrow">{whoOf(e)}</td>
        <td className="fbp-cell-state"><StateCell row={r} /></td>
        <td className="fbp-cell fbp-fold-narrow">{kindName(kindOf(e))}</td>
        <td className="fbp-cell-text" title={e.status?.understood ?? text}>{text}{e.merged && <span className="muted"> +{e.merged.length}</span>}</td>
        <td className="fbp-cell fbp-fold-mid">{e.target && <Spot e={e} />}</td>
        <td className="fbp-cell-open"><IconButton type="button" sm className="fbp-open" aria-expanded={isOpen} aria-label={`${isOpen ? t('접기', 'Collapse') : t('펼치기', 'Expand')}: ${e.date} ${e.time} ${text.slice(0, 40)}`} onClick={(ev) => { ev.stopPropagation(); setOpen(isOpen ? null : k) }}>{Icon.forward}</IconButton></td>
      </tr>,
      isOpen && <tr key={`${k}-open`} className="fbp-row-open"><td colSpan={7}><FeedbackEntry e={e} row={r} onFold={() => setOpen(null)} /></td></tr>,
    ]
  }
  return (
    <div className="fbp-table-box">{above}<table className="fbp-table" data-ui="피드백 표">
      <colgroup><col className="c-when" /><col className="c-who fbp-fold-narrow" /><col className="c-state" /><col className="c-kind fbp-fold-narrow" /><col /><col className="c-spot fbp-fold-mid" /><col className="c-open" /></colgroup>
      <thead><tr>{COLS.map(head)}<th><span className="sr-only">{t('자세히', 'Details')}</span></th></tr></thead>
      <tbody>
        {/* 한 겹으로 펴서 열쇠로 맞춘다: 차례가 바뀌어 줄이 옮겨 가도 펼친 보고서(보던 판 · 고치던 글)가 새로 그려지지 않게 */}
        {sorted.length ? sorted.flatMap(row) : <tr className="fbp-empty-row"><td colSpan={7}><div className="fbp-empty" data-ui="답할 피드백 없음">{empty}</div></td></tr>}
      </tbody>
    </table></div>
  )
}

/** 왼쪽 띠의 피드백 버튼에 붙는 수: 답할 것 + 확인할 것. 피드백 화면의 "확인 필요" 수와 같다. 피드백이 바뀌면 다시 센다 */
export function FeedbackRailCount() {
  // 피드백은 프로젝트 파일이 아니라 프로젝트 알림과 상관없다: 피드백을 남기거나 고칠 때(FEEDBACK_EVENT)와 10분마다만 다시 센다 (화면 캐시)
  const client = useQueryClient()
  // 피드백 화면과 같은 키라 요청 하나를 나눠 쓴다. 받지 못하면 수를 보이지 않는다
  const all = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll() })
  const n = all.data ? railCount(all.data.entries) : null
  /** 이 맥에서 남겼지만 아직 GitHub에 등록하지 않은 피드백 수 (10/15 피드백: 등록할 것도 띠에 보이게). 올리지 않는 모드면 0 */
  const state = useQuery({ queryKey: FEEDBACK_STATE, queryFn: () => api.feedbackState() })
  const unpublished = useQuery({ queryKey: FEEDBACK_UNPUBLISHED, queryFn: () => records.feedbackUnpublished() })
  const unregistered = state.data?.publishable && unpublished.data ? unpublished.data.count ?? unpublished.data.files.length : 0
  const [tick, setTick] = useState(0)
  useEffect(() => { if (tick) void client.invalidateQueries({ queryKey: qk.feedback }) }, [tick, client])
  useEffect(() => {
    const on = () => setTick((t) => t + 1)
    window.addEventListener(FEEDBACK_EVENT, on)
    const timer = window.setInterval(on, 10 * 60_000)
    return () => { window.removeEventListener(FEEDBACK_EVENT, on); window.clearInterval(timer) }
  }, [])
  // 남긴 피드백은 30초 뒤 저절로 등록된다(서버): 그 뒤에 한 번 더 읽어 표시를 지운다
  useEffect(() => {
    if (!unregistered) return
    const timer = window.setTimeout(() => setTick((t) => t + 1), 45_000)
    return () => window.clearTimeout(timer)
  }, [unregistered, tick])
  const turn = n ? n.ask + n.confirm : 0 // 11/23: 진한 수는 답할 것(결정 필요)만, 확인만 남으면 옅은 수
  if (!turn && !unregistered) return null
  const why = [
    turn ? t(`확인 필요 — 결정 ${n!.ask} · 확인 ${n!.confirm}`, `Needs review: decide ${n!.ask} · confirm ${n!.confirm}`) : '',
    unregistered ? t(`등록할 피드백 ${unregistered} (피드백 화면 오른쪽 위 "피드백 등록")`, `${plural(unregistered, 'feedback item')} to register ("Register feedback" at the top right of the feedback page)`) : '',
  ].filter(Boolean).join('\n')
  if (!turn) return <span className="rail-count dot" data-ui="등록할 피드백 표시" role="img" aria-label={why} title={why} />
  return <span {...countBadge(n!.ask || n!.confirm, !n!.ask)} data-ui="내 차례 수" title={`${t('피드백', 'Feedback')}\n${why}`} />
}

/** 앱 문서 왼쪽 목록의 「피드백」 줄에 붙는 수 (명세 142). 레일과 같은 자료를 같은 함수로 센다. 다시 받는 일은 늘 떠 있는 레일이 맡아 여기서는 읽기만 한다 */
export function FeedbackTurnCount() {
  const all = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll() })
  const n = all.data ? railCount(all.data.entries) : null
  if (!n || !(n.ask + n.confirm)) return null
  return <span {...countBadge(n.ask || n.confirm, !n.ask)} title={t(`확인 필요 — 결정 ${n.ask} · 확인 ${n.confirm}`, `Needs review: decide ${n.ask} · confirm ${n.confirm}`)} />
}

/**
 * 피드백 › 피드백 등록 (10/8 피드백: "GitHub에 올리기" 대신): 이 맥에서 남겼지만 아직 GitHub에 없는 피드백만 올려 클라우드의 Claude가 읽게 한다.
 * GitHub에 새 버전이 있어도 앱 코드는 받지 않고 피드백만 그 위에 얹는다.
 * 늘 같은 자리에 둔다 (올릴 것이 없으면 흐리게). 올리지 않는 모드(개발용 예제)에서만 숨긴다.
 * 실사용 앱은 피드백을 남기면 30초 뒤 저절로 올린다(서버). 버튼은 바로 올리거나, 자동 올리기가 실패했을 때 다시 올리는 데 쓴다.
 */
const NO_FILES: string[] = []

function PublishButton() {
  const client = useQueryClient()
  // 띠의 수와 같은 키 (피드백을 남기거나 고치면, 저절로 등록된 뒤에도 띠가 다시 받는다)
  const state = useQuery({ queryKey: FEEDBACK_STATE, queryFn: () => api.feedbackState(), refetchOnMount: 'always' })
  const unpublished = useQuery({ queryKey: FEEDBACK_UNPUBLISHED, queryFn: () => records.feedbackUnpublished(), refetchOnMount: 'always' })
  const files = unpublished.data?.files ?? NO_FILES
  /** 올릴 피드백 항목 수 (파일 수가 아니다: 답 여럿도 reviews.yaml 한 파일) */
  const count = unpublished.data ? unpublished.data.count ?? unpublished.data.files.length : 0
  const [busy, setBusy] = useState(false)
  const publishable = !!state.data?.publishable
  const delay = state.data?.delay ?? null
  const auto = { on: !!state.data?.autoPublish && delay !== null, error: state.data?.lastAutoPublish?.error ?? null }
  // 자동 등록이 실패하면 한 번 알린다(같은 까닭은 다시 띄우지 않음). 닫을 때까지 남고 「다시 등록」
  const shownError = useRef<string | null>(null)
  useEffect(() => {
    if (!auto.error || files.length === 0 || shownError.current === auto.error) return
    shownError.current = auto.error
    flash(`${t('자동으로 등록하지 못했습니다', 'Automatic registration failed')}: ${auto.error}`, { label: t('다시 등록', 'Register again'), run: () => void publish() }, { error: true })
  })

  const publish = async () => {
    setBusy(true)
    // 결과는 화면 아래 알림으로 (11/20 시안 2절: 머리줄에 글이 끼면 배치가 밀린다). 실패는 닫을 때까지 남기고 「다시 등록」
    try { flash((await records.publishFeedback()).message) } catch (e) { flash(e instanceof Error ? e.message : String(e), { label: t('다시 등록', 'Register again'), run: () => void publish() }, { error: true }) } finally {
      setBusy(false); void client.invalidateQueries({ queryKey: qk.feedback })
    }
  }

  return (
    <>
      {publishable && (
        <Button primary={files.length > 0} data-ui="GitHub에 올리기" disabled={busy || files.length === 0} style={{ marginRight: 'var(--sp-2)' }} onClick={() => void publish()}
          title={files.length > 0 ? `${auto.on ? t(`남긴 뒤 ${syncEveryLabel(delay ?? 30)} 지나면 자동으로 등록됩니다. 지금 바로 등록하려면 누르세요.\n`, `Feedback is registered automatically ${syncEveryLabel(delay ?? 30, false)} after you leave it. Click to register now.\n`) : ''}${t('아직 GitHub에 없는 피드백만 GitHub에 올려 등록합니다. 다른 파일은 올리지 않습니다', 'Pushes only feedback not yet on GitHub. No other files are pushed')}\n\n${files.join('\n')}` : t('남긴 피드백이 모두 GitHub에 등록되어 있습니다', 'All feedback is registered on GitHub')}>
          {busy ? t('등록 중…', 'Registering…') : files.length > 0 ? `${t('피드백 등록', 'Register feedback')} · ${count}` : t('모두 등록함', 'All registered')}
        </Button>
      )}
    </>
  )
}
