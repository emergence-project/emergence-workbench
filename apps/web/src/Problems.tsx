import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { problemsApi, type Attempt, type DirectionReport, type ProblemDoc, type ProblemRow, type ProblemState, type ProblemStop } from './api/problems'
import { type ProjectKind } from './api'
import { Icon } from './icons'
import { t } from './i18n'
import { oneOf, store } from './store'
import { ATTEMPT_DOT, AttemptRow, errorOf, when, who } from './ProblemAttempt'
import { ClaimPeek, ClaimRow, ClaimView } from './ProblemClaim'
import { FlowsChart, ROOT_ID, TreeChart } from './ProblemChart'
import { Exceptions } from './ProblemExceptions'
import { ANSWER_NAME, ATTEMPT_NAME, ReadOnlyNote } from './problemNames'
import { flowName } from './projectProfile'
import { qk } from './queries'
import { RepoPathContext } from './repoPaths'
import { go, href, type FlowView } from './router'
import { Facts } from './parts/Facts'
import { Empty } from './parts/Empty'
import { Segmented } from './parts/Segmented'
import { TextButton } from './parts/Button'
import { Banner } from './parts/Banner'

/**
 * 흐름: 질문 하나와 그 아래의 주장 · 시도 (11/11 사용자 결정 "메시지 관문", 11/13 "점 = 주장, 시도는 근거").
 * 읽기만 한다 (명세 113, 2026-12-23): 새 질문은 작업에서 시작한다. 아래는 흐름을 쓰던 때의 뜻이다.
 * 흐름은 사용자가 메시지(답이 예 · 아니오일 때의 한 문장)와 독자를 쓰고 시작해야 열린다. 에이전트는 그 아래에 시도 후보를 늘어놓고 하나씩 해 보며,
 * 성립 · 폐기는 일한 쪽이 아닌 쪽이 정한다. 한도나 정체에서는 방향 보고가 오고 사용자가 계속 · 좁히기 · 종료를 정한다.
 * 점 하나는 판단할 수 있는 주장 하나다. 시도는 주장(아직 없으면 질문)을 겨눈 방법 하나로 그 주장의 근거가 되고, 판정은 그 주장이 그 시도의 근거에서 따라 나오는지만 본다.
 * 주장의 상태는 근거(시도와 아래 주장)에서 계산된다. 사실로 받아들이는 승인은 사용자가 흐름을 답과 함께 닫을 때 그 답이 기대는 주장에 한다.
 * 보기는 둘이다: 차트(질문에서 주장이 왼쪽에서 오른쪽으로 갈라지는 나무)와 목록(주장마다 그 아래에 시도). 같은 자료를 다르게 그릴 뿐이다.
 * 파일은 workbench/problems/<id>/ (docs/repo-format.md §16). 에이전트도 MCP 읽기 도구(problem_brief · problem_read)로 읽기만 한다.
 */

const STATE_NAME: Record<ProblemState, string> = { proposed: t('제안', 'Proposed'), draft: t('쓰는 중', 'Draft'), open: t('진행', 'Open'), closed: t('종료', 'Closed') }
const STOP_TEXT: Record<ProblemStop, string> = {
  decision: t('방향 보고: 결정 대기', 'Direction report: no decision made'),
  limit: t('한도 도달', 'Limit reached'),
  stuck: t('폐기 연속', 'Dropped in a row'),
  exhausted: t('후보 없음', 'No candidates left'),
}
/** 흐름 목록 (화면 캐시 qk.problems: 흐름 파일 알림이 오면, 화면이 쓰면 다시 읽는다). 사이드바의 수도 이것을 쓴다 */
/** enabled: 흐름이 제거돼 있으면 false (설정 › 기능, 묻지 않는다) */
export function useProblems(rid: string, enabled = true) {
  return useQuery({ queryKey: qk.problems(rid), queryFn: () => problemsApi(rid).list(), enabled })
}
/** 고른 보기는 이 브라우저에 남긴다. 주소에 보기가 있으면(보기를 고른 뒤, 찍는 화면) 그것이 앞선다 */
const VIEW_KEY = 'rw-flow-view'
export const storedView = (): FlowView => store.get<FlowView>(VIEW_KEY, 'chart', oneOf(['list']))

export function ProblemsPage({ rid, id, kind, view: asked, at, attempt }: { rid: string; id?: string; kind?: ProjectKind; view?: FlowView; at?: string; attempt?: string }) {
  const view = asked ?? storedView()
  const pick = (v: FlowView) => {
    store.set(VIEW_KEY, v)
    go({ page: 'problems', rid, ...(id && { id }), view: v })
  }
  const views = (
    <Segmented small role="radiogroup" aria-label={t('보기', 'View')} data-ui="흐름 보기">
      <button type="button" role="radio" aria-checked={view === 'chart'} className={view === 'chart' ? 'on' : ''} onClick={() => pick('chart')}>{t('차트', 'Chart')}</button>
      <button type="button" role="radio" aria-checked={view === 'list'} className={view === 'list' ? 'on' : ''} onClick={() => pick('list')}>{t('목록', 'List')}</button>
    </Segmented>
  )
  return (
    <div className="ws-doc" data-ui="흐름 쪽">
      <section className="pane" data-ui="본문">
        <div className="scroll">
          <div className="page-body pb-page">{id && attempt ? <ClaimView key={`${id}/${attempt}`} rid={rid} id={id} at={attempt} />
            : id ? <ProblemView key={id} rid={rid} id={id} view={view} views={views} at={at} /> : <ProblemList rid={rid} kind={kind} view={view} views={views} />}</div>
        </div>
      </section>
    </div>
  )
}

// ---------- 목록 ----------

/** 목록 줄 오른쪽: 상태 점과 수(성립 · 폐기 · 판정 대기 · 진행), 끝에 시도 수 / 한도. 이름은 툴팁과 읽어 주는 말에 */
function Counts({ p }: { p: ProblemRow }) {
  const shown = (['holds', 'dropped', 'reported', 'active'] as const).filter((s) => p.counts[s] > 0)
  const said = [t(`시도 ${p.used} / 한도 ${p.limit}`, `Attempts ${p.used} / limit ${p.limit}`), ...shown.map((s) => `${ATTEMPT_NAME[s]} ${p.counts[s]}`)].join(' · ')
  return (
    <span className="pb-nums" role="img" aria-label={said} title={said}>
      <span className="pb-used">{t(`시도 ${p.used}/${p.limit}`, `Attempts ${p.used}/${p.limit}`)}</span>
      {shown.map((s) => <span key={s} className="pb-count"><span className={`g ${ATTEMPT_DOT[s]}`} />{p.counts[s]}</span>)}
    </span>
  )
}

/** 흐름 줄의 옅은 한 줄: 닫았으면 답(없으면 출처), 열려 있으면 멈춘 까닭이나 다음 후보 */
const nowOf = (p: ProblemRow) => (p.state !== 'open' ? (p.answer ? t(`답: ${ANSWER_NAME[p.answer]}`, `Answer: ${ANSWER_NAME[p.answer]}`) : p.source ? t(`출처: ${p.source}`, `Source: ${p.source}`) : '')
  : p.stop ? STOP_TEXT[p.stop] : p.next ? t(`다음 ${p.next.label} ${p.next.method}`, `Next ${p.next.label} ${p.next.method}`) : '')

function Row({ rid, p }: { rid: string; p: ProblemRow }) {
  const now = nowOf(p)
  return (
    <button className="pb-row" data-ui="흐름 줄" data-ui-item={p.question} onClick={() => go({ page: 'problems', rid, id: p.id })}>
      <span className="pb-q">{p.question}</span>
      {p.state === 'open' && <Counts p={p} />}
      {now && <span className="pb-now">{now}</span>}
    </button>
  )
}

/** 차트 줄의 왼쪽 칸: 목록의 흐름 줄과 같은 것(질문 · 수 · 옅은 한 줄)을 세로로 */
function ChartLabel({ rid, p }: { rid: string; p: ProblemRow }) {
  const now = nowOf(p)
  return <>
    <button className="pb-chart-name" data-ui="흐름 줄" data-ui-item={p.question} onClick={() => go({ page: 'problems', rid, id: p.id })}>{p.question}</button>
    {p.state === 'open' && <span className="pb-chart-nums"><Counts p={p} /></span>}
    {now && <span className="pb-now" title={now}>{now}</span>}
  </>
}

function Group({ ui, title, hint, rows, rid, folded, chart }: { ui: string; title: string; hint?: string; rows: ProblemRow[]; rid: string; folded?: boolean; chart?: boolean }) {
  if (!rows.length) return null
  const list = chart
    ? <FlowsChart rid={rid} rows={rows} label={(p) => <ChartLabel rid={rid} p={p} />} onRoot={(p) => go({ page: 'problems', rid, id: p.id })} onPick={(p, c) => go({ page: 'problems', rid, id: p.id, at: c.id })} />
    : <div className="pb-rows">{rows.map((p) => <Row key={p.id} rid={rid} p={p} />)}</div>
  if (folded) return <details className="pb-fold" data-ui={ui}><summary>{title} {rows.length}{hint && <span className="pb-sum-hint">{hint}</span>}</summary>{list}</details>
  return <section className="pb-sec" data-ui={ui}><h3 className="pb-h3">{title} <span className="muted">{rows.length}</span></h3>{list}</section>
}

function ProblemList({ rid, kind, view, views }: { rid: string; kind?: ProjectKind; view: FlowView; views: ReactNode }) {
  const q = useProblems(rid)
  const rows = q.data?.problems ?? []
  const of = (s: ProblemState) => rows.filter((p) => p.state === s)
  return <>
    <h1 className="sr-only">{flowName(kind)}</h1>
    <header className="pb-head bar3">
      {/* 화면 이름은 상단바 · 탭에 있어 큰 제목 없이 수만 (2026-11-29 사용자 결정). 긴 이름(연구 흐름 · 업무 흐름)은 툴팁 */}
      <span className="pb-count muted tip-start" tabIndex={0} data-tip={flowName(kind)}>{q.data ? t(`흐름 ${rows.length}`, `Flows ${rows.length}`) : ''}</span>
      {views}
      <span className="pb-head-acts" />
    </header>
    <ReadOnlyNote />
    {q.error && <Banner danger>{t(`읽지 못했습니다: ${errorOf(q.error)}`, `Could not read: ${errorOf(q.error)}`)}</Banner>}
    {q.data?.diagnostics.map((d) => <Banner key={d.file} data-ui="흐름 파일 오류">{d.file}: {d.message}</Banner>)}
    {q.data && rows.length === 0 && <Empty>{t('흐름이 없습니다.', 'No flows.')}</Empty>}
    <Group ui="진행 흐름" title={t('진행', 'Open')} rows={of('open')} rid={rid} chart={view === 'chart'} />
    <Group ui="쓰는 중 흐름" title={t('쓰는 중', 'Draft')} rows={of('draft')} rid={rid} />
    <Group ui="제안 흐름" title={t('제안', 'Proposed')} hint={t('에이전트가 제안한 질문', 'Questions proposed by agents')} rows={of('proposed')} rid={rid} folded />
    <Group ui="종료 흐름" title={t('종료', 'Closed')} rows={of('closed')} rid={rid} folded chart={view === 'chart'} />
    {q.data && <Exceptions rid={rid} flows={rows} />}
  </>
}

// ---------- 흐름 하나 ----------

function ProblemView({ rid, id, view, views, at }: { rid: string; id: string; view: FlowView; views: ReactNode; at?: string }) {
  const q = useQuery({ queryKey: qk.problem(rid, id), queryFn: () => problemsApi(rid).get(id) })
  if (q.error) return <Banner danger>{t(`읽지 못했습니다: ${errorOf(q.error)}`, `Could not read: ${errorOf(q.error)}`)}</Banner>
  const p = q.data
  if (!p) return <p className="muted">{t('읽는 중…', 'Reading…')}</p>
  const started = p.state === 'open' || p.state === 'closed'
  const report = p.reports.at(-1)
  const pending = p.stop === 'decision' && report ? report : null
  const chart = view === 'chart'
  // 차트 보기에서는 나무가 먼저 보이게 주장을 흐름 열기 위에 둔다. 목록 보기는 읽는 순서대로(열기 · 폐기 사유 · 주장)
  const tree = started && <RepoPathContext.Provider value={{ rid }}><Tree p={p} rid={rid} chart={chart} at={at} /></RepoPathContext.Provider>
  return <>
    <header className="pb-head bar3" data-ui="흐름 머리">
      <span><TextButton className="pb-back" onClick={() => go({ page: 'problems', rid })}>{t('흐름', 'Flows')}</TextButton></span>
      {views}
      <span className="pb-head-acts" />
    </header>
    <ReadOnlyNote />
    <h2 className="pb-title" data-ui="흐름 질문">{p.question}</h2>
    <div className="pb-meta">
      <span>{STATE_NAME[p.state]}</span>
      {p.by !== 'user' && <span>{t(`${who(p.by)}의 제안`, `Proposed by ${who(p.by)}`)}</span>}
      {p.source && <span>{t(`출처: ${p.source}`, `Source: ${p.source}`)}</span>}
      {p.closed && <span>{t(`종료 ${when(p.closed.at)}`, `Closed ${when(p.closed.at)}`)}{p.closed.reason ? `: ${p.closed.reason}` : ''}</span>}
    </div>
    {p.closed?.answer && <p className="pb-answer" data-ui="흐름의 답"><b>{t(`답: ${ANSWER_NAME[p.closed.answer]}`, `Answer: ${ANSWER_NAME[p.closed.answer]}`)}</b>{p.closed.answer === 'yes' ? p.if_yes : p.if_no}</p>}

    {pending && <Direction p={p} report={pending} />}
    {p.stop && p.stop !== 'decision' && <p className="pb-stop" data-ui="멈춤">{STOP_TEXT[p.stop]}</p>}

    {chart && tree}
    <Gate p={p} />

    {p.lessons.length > 0 && <section className="pb-sec" data-ui="폐기 사유">
      <h3 className="pb-h3">{t('폐기 사유', 'Why dropped')} <span className="muted">{p.lessons.length}</span></h3>
      <ul className="pb-lessons">{p.lessons.map((l) => <li key={l.id}><span className="g stopped" aria-hidden /><b>{l.label}</b><span>{l.lesson}{l.reopen && <span className="pb-reopen" title={t('다시 열 조건', 'Reopen if')}><span className="ico" aria-hidden>{Icon.reopen}</span>{l.reopen}</span>}</span></li>)}</ul>
    </section>}

    {!chart && tree}

    {p.reports.some((r) => r.decision) && <details className="pb-fold" data-ui="지난 방향 보고">
      <summary>{t('지난 방향 보고', 'Earlier direction reports')} {p.reports.filter((r) => r.decision).length}</summary>
      {p.reports.filter((r) => r.decision).map((r) => <div key={r.at} className="pb-past"><ReportFacts r={r} /><p className="pb-past-d">{t(`결정 ${when(r.decision?.at)}: `, `Decision ${when(r.decision?.at)}: `)}<b>{VERDICT_NAME[r.decision?.verdict ?? 'continue']}</b>{r.decision?.limit ? t(` · 한도 ${r.decision.limit}`, ` · limit ${r.decision.limit}`) : ''}{r.decision?.note ? ` · ${r.decision.note}` : ''}</p></div>)}
    </details>}

    {started && <Exceptions rid={rid} problem={p.id} />}
  </>
}

const VERDICT_NAME = { continue: t('계속', 'Continue'), narrow: t('좁히기', 'Narrow'), close: t('종료', 'Close') }

/** 흐름 열기: 사용자의 두 줄(메시지 · 독자)과 에이전트의 세 줄(문헌 대조 · 첫 시험 · 채점) */
function Gate({ p }: { p: ProblemDoc }) {
  const none = <span className="muted">{t('없음', 'None')}</span>
  const line = (k: string, by: string, v: ReactNode) => <><dt>{k}<small>{by}</small></dt><dd>{v}</dd></>
  const me = t('사용자', 'You'), agent = t('에이전트', 'Agent')
  return (
    <section className="pb-sec" data-ui="흐름 열기">
      <dl className="pb-gate-list">
        {line(t('예이면', 'If yes'), me, p.if_yes ?? none)}
        {line(t('아니오이면', 'If no'), me, p.if_no ?? none)}
        {line(t('독자', 'Reader'), me, p.reader ?? none)}
        {line(t('문헌 대조', 'Literature'), agent, p.literature.length ? <ul className="pb-lit">{p.literature.map((l, i) => (
          <li key={`${l.ref}/${i}`}><span className="pb-ref">{l.ref}</span> {l.fact}</li>
        ))}</ul> : none)}
        {line(t('첫 시험', 'First test'), agent, p.first_test ?? none)}
        {line(t('채점', 'Grading'), agent, p.grading ?? <span className="muted">{t('탐색 (기준 없음)', 'Exploratory (no rule)')}</span>)}
      </dl>
    </section>
  )
}

function ReportFacts({ r }: { r: DirectionReport }) {
  return (
    <Facts>
      {r.for_yes && <><dt>{t('예 근거', 'For yes')}</dt><dd>{r.for_yes}</dd></>}
      {r.for_no && <><dt>{t('아니오 근거', 'For no')}</dt><dd>{r.for_no}</dd></>}
      {r.neither && <><dt>{t('무관', 'For neither')}</dt><dd>{r.neither}</dd></>}
    </Facts>
  )
}

const WHY: Record<DirectionReport['why'], string> = { limit: t('한도 도달', 'limit reached'), stuck: t('폐기 연속', 'dropped in a row'), exhausted: t('후보 없음', 'no candidates left'), asked: t('에이전트 요청', 'asked by the agent') }

/** 결정하지 않은 방향 보고. 읽기만 한다 */
function Direction({ p, report }: { p: ProblemDoc; report: DirectionReport }) {
  return (
    <section className="pb-decision" data-ui="방향 보고">
      <h3 className="pb-h3">{t('방향 보고', 'Direction report')} <span className="muted">{who(report.by)} · {when(report.at)} · {WHY[report.why]}</span></h3>
      <p className="pb-msg"><span>{t('예이면', 'If yes')}</span> {p.if_yes}<br /><span>{t('아니오이면', 'If no')}</span> {p.if_no}</p>
      <ReportFacts r={report} />
    </section>
  )
}

// ---------- 주장과 시도 ----------

const depthStyle = (depth: number): CSSProperties => ({ paddingLeft: `calc(${depth} * var(--sp-5))` })

function Tree({ p, rid, chart, at }: {
  p: ProblemDoc; rid: string
  /** 차트 보기: 주장의 나무를 차트로 그리고 고른 점의 미리보기만 그 아래에 둔다. 전부는 주장 화면에서 본다 */
  chart: boolean
  /** 처음부터 골라 둘 점: 주장 번호나 0(질문) (여러 흐름의 차트에서 점을 눌러 왔을 때, 주장 화면에서 돌아왔을 때) */
  at?: string
}) {
  // 차트에서는 고른 점(주장 번호 · 0), 목록에서는 펼친 시도
  const [shown, setShown] = useState<string | null>(at ?? null)
  const section = useRef<HTMLElement>(null), peek = useRef<HTMLDivElement>(null)
  // 차트에서 점을 고르면 미리보기가 차트 아래에 뜬다. 화면 아래로 잘리면 이 절을 맨 위로 올려 차트와 미리보기가 함께 보이게 한다
  useEffect(() => {
    const el = chart && shown ? peek.current : null
    if (!el) return
    const bottom = el.closest('.scroll')?.getBoundingClientRect().bottom ?? window.innerHeight
    if (el.getBoundingClientRect().bottom > bottom) section.current?.scrollIntoView({ block: 'start' })
  }, [chart, shown])
  const toggle = (id: string) => setShown(shown === id ? null : id)
  const picked = chart ? p.claims.find((c) => c.id === shown) : undefined
  const peeking = chart && (!!picked || shown === ROOT_ID)
  /** 미리보기에서 주장 화면으로. 돌아오면 같은 점이 골라져 있게 지금 주소에 고른 점을 남긴다 */
  const open = (cid: string, sel = cid) => {
    try { history.replaceState(history.state, '', href({ page: 'problems', rid, id: p.id, at: sel })) } catch { /* 무시 */ }
    go({ page: 'problems', rid, id: p.id, attempt: cid })
  }
  const row = (a: Attempt, depth: number) => (
    <AttemptRow key={a.id} a={a} open={shown === a.id} next={!!a.next && !p.stop} style={depthStyle(depth)} onToggle={() => toggle(a.id)} />
  )
  const tries = (cid: string | undefined) => p.attempts.filter((a) => a.claim === cid)
  const empty = p.claims.length + p.attempts.length === 0
  return (
    <section className="pb-sec" data-ui="주장 목록" ref={section}>
      <h3 className="pb-h3">{t('주장', 'Claims')} <span className="muted">{p.claims.length}</span><span className="muted">{t(`시도 ${p.used} / 한도 ${p.limit}`, `Attempts ${p.used} / limit ${p.limit}`)}</span></h3>
      {empty && <Empty>{t('주장도 시도도 없습니다.', 'No claims or attempts.')}</Empty>}
      {chart ? !empty && <>
        <div className="pb-chart" data-ui="흐름 차트"><TreeChart flow={p} selected={shown} rootName={t('질문', 'Question')} onRoot={() => toggle(ROOT_ID)} onPick={(c) => toggle(c.id)} /></div>
        {peeking ? <div ref={peek}><ClaimPeek p={p} claim={picked} onOpen={() => open(picked?.id ?? ROOT_ID)} onGo={(x) => open(x, picked?.id ?? ROOT_ID)} /></div>
          : <p className="pb-peek-none">{t('점을 누르면 그 주장과 근거가 여기에 보입니다.', 'Pick a dot to see that claim and its grounds here.')}</p>}
      </> : !empty && <div className="pb-tree">
        {tries(undefined).map((a) => row(a, 0))}
        {p.claims.map((c) => <Fragment key={c.id}>
          <ClaimRow c={c} style={depthStyle(c.depth)} onOpen={() => open(c.id)} />
          {tries(c.id).map((a) => row(a, c.depth + 1))}
        </Fragment>)}
      </div>}
    </section>
  )
}
