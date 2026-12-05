import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { RuleAnswer } from '@rw/core/contract/rules'
import { answerRule, rulesView, type RuleEntry, type RuleRow, type RulesView } from './api'
import { flash } from './flash'
import { lang, t } from './i18n'
import { qk, queryClient } from './queries'
import { go } from './router'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'

/**
 * 소개 › 실험 · 에이전트 규칙의 두 표 (2026-11-27 사용자 결정 "추천대로", 12/1 쪽 이름 「연구」 → 「실험」).
 * 정본은 저장소의 docs/rules/registry.json 하나이고, 서버가 git 이력에서 잰 값과 사용자 답(피드백 폴더 rules.yaml)을 붙여 준다.
 * 사용자 차례(판정 「결정 필요」에 답이 없는 줄)만 주황이고 펼쳐져 있다. 유지 · 완화 · 지켜봄 · 보류는 글자로만 둔다.
 * 다시 볼 날이 된 실험 줄(서버 revisit.due, 12/1)도 펼쳐져 「그대로 두기」 · 「나중에 다시」를 고른다. 주황은 아니고 알림 종의 「새 소식」에 한 줄이 뜬다.
 */

const VERDICT: Record<RuleEntry['verdict'], string> = {
  keep: t('유지', 'Keep'), relaxed: t('완화', 'Relaxed'), removed: t('없앰', 'Removed'), ask: t('결정 필요', 'Needs decision'),
  watch: t('지켜봄', 'Watching'), hold: t('보류', 'On hold'), reverted: t('되돌림', 'Reverted'),
}
const AUDIENCE: Record<NonNullable<RuleEntry['audience']>, string> = { uses: t('앱을 쓰는 에이전트', 'Agents using the app'), fixes: t('앱을 고치는 에이전트', 'Agents fixing the app'), both: t('둘 다', 'Both') }
const ENFORCE: Record<NonNullable<RuleEntry['enforce']>, string> = { prompt: t('글', 'Written'), code: t('코드', 'Code'), both: t('글과 코드', 'Both') }
const GONE = new Set<RuleEntry['verdict']>(['removed', 'reverted'])

/** 보일 글: 영어 화면이면 목록의 영어 칸(registry.json의 en, 12/2). 없으면 한국어 그대로 */
export const ruleShown = (e: RuleEntry): RuleEntry => (lang === 'en' && e.en ? { ...e, ...e.en } : e)
/** 서버가 붙인 알릴 것(ruleRegistry.ts flagsOf)의 영어 */
const flagShown = (f: string): string => t(f, f
  .replace(/^다시 볼 날\((.+)\)이 지났습니다$/, 'The review date ($1) has passed')
  .replace(/^커밋 (\d+)개 중 (\d+)개\((\d+)%\)가 이 규칙 때문에 줄을 썼습니다$/, '$2 of $1 commits ($3%) wrote a line because of this rule'))

export const useRulesView = () => useQuery({ queryKey: qk.rules, queryFn: rulesView, staleTime: 60_000 })
/** 사용자가 정할 줄: 판정이 결정 필요인데 아직 답이 없는 것 (서버 needsUser와 같다) */
export const needsUser = (r: RuleRow) => r.entry.verdict === 'ask' && !r.answer
/** 레일의 수 · 알림 「답할 것」: 답을 적을 수 있을 때만 센다 */
export function useRuleAsks(): RuleRow[] {
  const v = useRulesView().data
  return v?.answerable ? v.rows.filter(needsUser) : []
}
/** 결정을 기다리는 줄이 있는 소개 쪽 (실험은 research, 규칙은 rules) */
export const askPart = (r: RuleRow) => (r.entry.kind === 'experiment' ? 'research' : 'rules')
/** 다시 볼 날이 된 줄 (알림 종 「새 소식」, 12/1): 답을 적을 수 있을 때만. 내려받은 앱(목록 없음)은 빈 목록 */
const NONE: RuleRow[] = []
export function useRuleReviews(): RuleRow[] {
  const v = useRulesView().data
  return useMemo(() => (v?.answerable ? v.rows.filter((r) => r.revisit?.due) : NONE), [v])
}

/** 알림에서 그 줄로 가기: 소개의 그 쪽을 열고, 줄을 펼쳐 화면 가운데로 */
const FOCUS = 'rw-rule-focus'
let wanted: string | null = null
export function openRule(r: RuleRow) { openRuleEntry(r.entry) }
/** 줄의 id · 갈래만으로 (홈 한 일 달력의 「다시 볼 것」, 12/1) */
export function openRuleEntry(e: { id: string; kind: string }) {
  wanted = e.id
  go({ page: 'about', part: e.kind === 'experiment' ? 'research' : 'rules' })
  window.dispatchEvent(new CustomEvent(FOCUS, { detail: e.id }))
}

const day = (d: string) => d.slice(5).replace('-', '/')
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10) }

function Verdict({ row }: { row: RuleRow }) {
  const you = needsUser(row)
  return (
    <span className={`rt-verdict${you ? ' you' : ''}`}>
      {you && <span className="turn-dot" aria-hidden />}
      {VERDICT[row.entry.verdict]}
      {row.entry.kind === 'safety' && <Tag>{t('안전', 'Safety')}</Tag>}
    </span>
  )
}

const WHEN_REVISITED = t('다시 정할 때', 'When revisited')

function Review({ row }: { row: RuleRow }) {
  const e = row.entry
  if (e.verdict === 'hold') return <span className="muted">{WHEN_REVISITED}</span>
  if (GONE.has(e.verdict)) return <span className="muted">—</span>
  // 「나중에」로 미룬 줄은 다시 알릴 날
  const at = row.revisit?.at ?? e.review
  const due = at <= today()
  return <span className={due ? 'rt-due' : ''}>{day(at)}{due && ` ${t('지남', 'due')}`}</span>
}

/** 잰 것: 의례 줄의 비율 · 지키는 파일을 고친 커밋 수 (git 이력), 없으면 판단 기준(실험) */
function measured(r: RuleRow): string {
  const m = r.measured
  if (m?.attest !== undefined && m.commits) return t(`줄 ${Math.round((100 * m.attest) / m.commits)}%`, `lines ${Math.round((100 * m.attest) / m.commits)}%`)
  if (m?.touch !== undefined) return t(`고친 커밋 ${m.touch}`, `${m.touch} commits`)
  return ruleShown(r.entry).gauge ?? '—'
}

const ANSWER_NAME: Record<RuleAnswer['answer'], string> = { 진행: t('진행', 'Proceed'), 그대로: t('그대로 두기', 'Leave as is'), 나중에: t('나중에 다시', 'Later') }
/** 지금의 답: 결정을 기다리는 줄은 답이 있으면, 다른 줄은 이번 다시 볼 날 뒤에 한 답만 (서버 revisitOf와 같은 뜻) */
const currentAnswer = (r: RuleRow) => (r.answer && (r.entry.verdict === 'ask' || r.answer.at.slice(0, 10) >= r.entry.review) ? r.answer : undefined)

function Answer({ row }: { row: RuleRow }) {
  const [busy, setBusy] = useState(false)
  const ask = row.entry.verdict === 'ask'
  // 다시 볼 날이 된 실험 줄 (12/1): 「나중에」로 미룬 날이 다시 와도 여기
  const review = !ask && !!row.revisit?.due
  const answer = currentAnswer(row)
  if (answer && !review) return <div className="rt-more"><span><b>{t('답', 'Answer')}</b> {ANSWER_NAME[answer.answer]} · {answer.at.replace('T', ' ')} · {answer.answer === '나중에' && row.revisit ? t(`${day(row.revisit.at)}에 다시 알립니다`, `You will be reminded on ${day(row.revisit.at)}`) : t('에이전트가 다음 규칙 점검에서 반영합니다', 'An agent applies it at the next rules review')}</span></div>
  if (!ask && !review) return null
  const send = async (a: RuleAnswer['answer']) => {
    setBusy(true)
    try { queryClient.setQueryData<RulesView>(qk.rules, await answerRule(row.entry.id, a)) } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }) } finally { setBusy(false) }
  }
  if (review) return (
    <div className="rt-btns">
      <button className="btn" data-ui="규칙 그대로 두기" disabled={busy} onClick={() => void send('그대로')}>{t('그대로 두기', 'Leave as is')}</button>
      <button className="btn" data-ui="규칙 나중에 다시" data-tip={t('2주 뒤에 다시 알립니다', 'Reminds you again in two weeks')} disabled={busy} onClick={() => void send('나중에')}>{t('나중에 다시', 'Later')}</button>
      <span className="muted">{t('그만두려면 에이전트에게 말해 주세요', 'To stop it, tell an agent')}</span>
    </div>
  )
  return (
    <div className="rt-btns">
      <button className="btn primary" data-ui="규칙 진행" disabled={busy} onClick={() => void send('진행')}>{t('진행', 'Proceed')}</button>
      <button className="btn" data-ui="규칙 그대로 두기" disabled={busy} onClick={() => void send('그대로')}>{t('그대로 두기', 'Leave as is')}</button>
    </div>
  )
}

/** 펼친 줄: 왜 · 어디 · 잰 것 · 메모 · 코드로 옮길 길 · 답 */
function More({ row }: { row: RuleRow }) {
  const e = ruleShown(row.entry)
  const m = row.measured
  return (
    <>
      <div className="rt-more">
        <span><b>{t('이유', 'Why')}</b> {day(e.since)} · {e.why}</span>
        {e.audience && <span><b>{t('대상', 'For')}</b> {AUDIENCE[e.audience]}</span>}
        <span><b>{t('어디', 'Where')}</b> {e.where}</span>
        {m && <span><b>{t('잰 것', 'Measured')}</b> {t(`최근 커밋 ${m.commits}개`, `${m.commits} recent commits`)}{m.attest !== undefined && t(` 가운데 ${m.attest}개가 이 규칙 때문에 줄을 씀`, `, ${m.attest} wrote a line because of this rule`)}{m.touch !== undefined && t(` · 지키는 파일을 고친 커밋 ${m.touch}개`, ` · ${m.touch} touched the guarded files`)}</span>}
        {e.gauge && <span><b>{t('잴 것', 'Gauge')}</b> {e.gauge}</span>}
        <span><b>{t('메모', 'Note')}</b> {e.note}</span>
        {e.toCode && <span><b>{t('코드로 옮길 길', 'Way to move it into code')}</b> {e.toCode}</span>}
        {row.flags.map((f) => <span key={f} className="rt-due">{flagShown(f)}</span>)}
      </div>
      <Answer row={row} />
    </>
  )
}

function Row({ row, cols }: { row: RuleRow; cols: 'rule' | 'exp' }) {
  const e = row.entry
  const [open, setOpen] = useState(needsUser(row) || !!row.revisit?.due || wanted === e.id)
  const box = useRef<HTMLDivElement>(null)
  // 알림에서 이 줄로 왔으면 펼치고 화면 가운데로 (쪽이 그려진 뒤)
  useEffect(() => {
    const show = (id: unknown) => {
      if (id !== e.id) return
      wanted = null
      setOpen(true)
      window.setTimeout(() => box.current?.scrollIntoView({ block: 'center' }), 50)
    }
    show(wanted)
    const on = (ev: Event) => { if (ev instanceof CustomEvent) show(ev.detail) }
    window.addEventListener(FOCUS, on)
    return () => window.removeEventListener(FOCUS, on)
  }, [e.id])
  return (
    <div className="rt-row" id={`rule-${e.id}`} ref={box}>
      <button className="rt-name" aria-expanded={open} onClick={() => setOpen(!open)}>{ruleShown(e).rule}</button>
      {cols === 'rule' ? <Tag>{ENFORCE[e.enforce ?? 'prompt']}</Tag> : <span className="num">{day(e.since)}</span>}
      <Verdict row={row} />
      <span className="num rt-cut">{measured(row)}</span>
      <span className="num"><Review row={row} /></span>
      {open && <More row={row} />}
    </div>
  )
}

function Head({ cols }: { cols: 'rule' | 'exp' }) {
  return (
    <div className="rt-row head">
      <span>{cols === 'rule' ? t('규칙', 'Rule') : t('실험', 'Experiment')}</span>
      <span>{cols === 'rule' ? t('방식', 'How') : t('시작', 'Since')}</span>
      <span>{t('판정', 'Verdict')}</span>
      <span>{cols === 'rule' ? t('잰 것', 'Measured') : t('잴 것', 'Gauge')}</span>
      <span>{t('다시 볼 날', 'Review')}</span>
    </div>
  )
}

/** 되돌리거나 없앤 줄: 지우지 않고 이유와 함께 접어 둔다 */
function Gone({ rows }: { rows: RuleRow[] }) {
  if (!rows.length) return null
  return (
    <details className="rt-gone">
      <summary>{t(`되돌리거나 없앤 것 ${rows.length}`, `Reverted or removed: ${rows.length}`)}</summary>
      {rows.map((r) => <div key={r.entry.id} className="rt-gone-row"><b>{ruleShown(r.entry).rule}</b> · {VERDICT[r.entry.verdict]} {day(r.entry.review)} · {ruleShown(r.entry).note}</div>)}
    </details>
  )
}

/** 내려받은 앱: 앱 저장소의 목록이 없다 */
const Missing = () => <p className="muted">{t('이 앱에는 규칙 목록이 없습니다. 앱 저장소(docs/rules/registry.json)에서 앱을 돌릴 때 보입니다.', 'This copy of the app has no rule list. It shows when the app runs from its repository (docs/rules/registry.json).')}</p>

function useRows(): { v?: RulesView; error?: string } {
  const q = useRulesView()
  return { v: q.data, error: q.error ? String(q.error) : undefined }
}

/** 소개 › 실험 */
export function ExperimentsTable() {
  const { v, error } = useRows()
  if (error) return <p className="error-text">{error}</p>
  if (!v) return <p className="muted">{t('불러오는 중', 'Loading')}</p>
  if (!v.rows.length) return <Missing />
  const all = v.rows.filter((r) => r.entry.kind === 'experiment')
  const live = all.filter((r) => !GONE.has(r.entry.verdict))
  const count = (vd: RuleEntry['verdict']) => all.filter((r) => r.entry.verdict === vd).length
  return (
    <div className="rt" data-ui="연구 표">
      <div className="rt-meta">{t(`${all.length}개 · 지켜봄 ${count('watch')} · 보류 ${count('hold')} · 되돌림 ${count('reverted')}`, `${all.length} · watching ${count('watch')} · on hold ${count('hold')} · reverted ${count('reverted')}`)}</div>
      <div className="rt-tbl"><Head cols="exp" />{live.map((r) => <Row key={r.entry.id} row={r} cols="exp" />)}</div>
      <Gone rows={all.filter((r) => GONE.has(r.entry.verdict))} />
    </div>
  )
}

type Who = 'all' | 'uses' | 'fixes'
type How = 'all' | 'prompt' | 'code'
const hits = (x: string | undefined, want: string) => want === 'all' || x === want || x === 'both'

/** 소개 › 에이전트 규칙: 대상 × 방식 */
export function RulesTable() {
  const { v, error } = useRows()
  const [who, setWho] = useState<Who>('all')
  const [how, setHow] = useState<How>('all')
  if (error) return <p className="error-text">{error}</p>
  if (!v) return <p className="muted">{t('불러오는 중', 'Loading')}</p>
  if (!v.rows.length) return <Missing />
  const rules = v.rows.filter((r) => r.entry.kind !== 'experiment')
  const live = rules.filter((r) => !GONE.has(r.entry.verdict))
  const shown = live.filter((r) => hits(r.entry.audience, who) && hits(r.entry.enforce, how))
  const n = (f: (r: RuleRow) => boolean) => live.filter(f).length
  const seg = <K extends string>(cur: K, set: (k: K) => void, opts: [K, string][], ui: string) => (
    <Segmented small role="radiogroup" data-ui={ui}>
      {opts.map(([k, label]) => <button key={k} role="radio" aria-checked={cur === k} className={cur === k ? 'on' : ''} onClick={() => set(k)}>{label}</button>)}
    </Segmented>
  )
  // 묶음 없이 하나의 목록 (12/2, 디자인 기준 「목록은 묶음 없이 하나」: 전에는 대상별 묶음). 사용자 차례인 줄이 맨 위, 대상은 대상 필터와 펼친 줄의 「대상」으로 본다
  const rows = [...shown.filter(needsUser), ...shown.filter((r) => !needsUser(r))]
  return (
    <div className="rt" data-ui="규칙 표">
      <div className="rt-meta">{t(`규칙 ${live.length} · 글 ${n((r) => r.entry.enforce === 'prompt')} · 코드 ${n((r) => r.entry.enforce !== 'prompt')} · 최근 ${v.days}일 커밋 ${v.commits}`, `${live.length} rules · written ${n((r) => r.entry.enforce === 'prompt')} · code ${n((r) => r.entry.enforce !== 'prompt')} · ${v.commits} commits in ${v.days} days`)}</div>
      <div className="rt-filters">
        {seg(who, setWho, [['all', t(`전체 ${live.length}`, `All ${live.length}`)], ['uses', t(`앱을 쓰는 ${n((r) => hits(r.entry.audience, 'uses'))}`, `Using ${n((r) => hits(r.entry.audience, 'uses'))}`)], ['fixes', t(`앱을 고치는 ${n((r) => hits(r.entry.audience, 'fixes'))}`, `Fixing ${n((r) => hits(r.entry.audience, 'fixes'))}`)]], '규칙 대상')}
        {seg(how, setHow, [['all', t('전체', 'All')], ['prompt', t('글', 'Written')], ['code', t('코드', 'Code')]], '규칙 방식')}
      </div>
      <div className="rt-tbl">
        <Head cols="rule" />
        {rows.map((r) => <Row key={r.entry.id} row={r} cols="rule" />)}
      </div>
      <Gone rows={rules.filter((r) => GONE.has(r.entry.verdict))} />
    </div>
  )
}
