// 피드백 화면의 「에이전트 제안」 갈래 (12/2 사용자 결정, 시안 feedback-redesign #agent, docs/feedback/README.md 9절).
// 표: 시각 · 분야 · 유형 · 중요도 · 긴급성 · 내용 · 검수 · ›. 펼치면 보고서(오른쪽 위 상태, 근거 · 영향 · 제안 · 검수) + 대화.
// 거른 것은 표 아래 「검수에서 거른 것」, 줄마다 까닭 한 줄 + 「되살리기」. 부품 · 모양은 사용자 피드백 표 · 보고서와 같은 것을 쓴다 (feedback.css)
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { levelOf, REPORT_ID } from '@rw/core/plugins/proposals'
import { CENTRAL_REPORTER, REPORT_KINDS, REPORT_TYPES, type EvidenceKind, type ReportAnswer, type ReportKind, type ReportLevel, type ReportState, type ReportType, type ReportUrgency, type Screened, type ScreenVerdict } from '@rw/core/contract/proposals'
import { ComposeBox } from '../../parts/Conversation'
import { api } from '../../api'
import { qk } from '../../queries'
import { showFeedbackAt, useFeedbackMoves } from '../../feedbackFocus'
import { flash } from '../../flash'
import { t } from '../../i18n'
import { Icon } from '../../icons'
import { MemoText } from '../../memo'
import { MoreMenu, type MoreItem } from '../../parts/MoreMenu'
import { groupMockups, MockupThumbs, mockupUrl } from '../../FeedbackMockups'
import { PictureGallery, type GalleryPicture } from '../../PictureGallery'
import { go } from '../../router'
import { PROPOSALS_KEY, proposalsApi, type Report, type Reports } from './api'
import { Tag } from '../../parts/Tag'
import { Button, IconButton, TextButton } from '../../parts/Button'
import { PaneHead } from '../../parts/PageHead'

/** 머리줄 칩의 고르기: 올림 · 검수 대기 · 받음 · 거름 */
const PICKS: ReportState[] = ['올림', '대기', '받음', '거름']
const PICK_NAME: Record<ReportState, string> = { 올림: t('올림', 'Raised'), 대기: t('검수 대기', 'Waiting'), 받음: t('받음', 'Accepted'), 거름: t('거름', 'Dropped') }
const STATE_NAME: Record<ReportState, string> = { 올림: t('올림', 'Raised'), 대기: t('대기', 'Waiting'), 받음: t('받음', 'Accepted'), 거름: t('거름', 'Dropped') }
const VERDICT_NAME: Record<ScreenVerdict, string> = { 올림: t('올림', 'Raised'), 합침: t('합침', 'Merged'), 거름: t('거름', 'Dropped'), 보류: t('보류', 'Held') }
const ANSWER_NAME: Record<ReportAnswer, string> = { 받음: t('받음', 'Accepted'), 거절: t('거절', 'Rejected'), 되살림: t('되살림', 'Restored'), 의견: t('의견', 'Note') }
/** 보고 칸의 값은 파일에 한국어로 남고, 영어 화면에서는 이름만 바꾼다 */
const KIND_NAME: Record<ReportKind, string> = { 버그: t('버그', 'Bug'), '토큰 낭비': t('토큰 낭비', 'Token waste'), '작업 환경': t('작업 환경', 'Work setup'), 디자인: t('디자인', 'Design'), '도구 · 기능 필요': t('도구 · 기능 필요', 'Tool or feature') }
const TYPE_NAME: Record<ReportType, string> = { 수정: t('수정', 'Fix'), 제안: t('제안', 'Proposal'), 질문: t('질문', 'Question') }
const LEVEL_NAME: Record<ReportLevel, string> = { 높음: t('높음', 'High'), 중간: t('중간', 'Medium'), 낮음: t('낮음', 'Low') }
const URGENCY_NAME: Record<ReportUrgency, string> = { 지금: t('지금', 'Now'), '이번 주': t('이번 주', 'This week'), 언젠가: t('언젠가', 'Someday') }
const EVIDENCE_NAME: Record<EvidenceKind, string> = { 재현: t('재현', 'Repro'), 측정: t('측정', 'Measure'), 그림: t('그림', 'Picture'), '도구 기록': t('도구 기록', 'Tool log') }
/** 피드백 표의 시각과 같은 꼴 (올해면 월-일 시:분, feedbackFormat.ts feedbackWhen) */
const when = (at: string) => `${at.startsWith(`${new Date().getFullYear()}-`) ? at.slice(5, 10) : at.slice(0, 10)} ${at.slice(11, 16)}`

/** 에이전트 제안 자료 (피드백 화면의 갈래 단추도 올림 수를 읽는다) */
export function useProposals(enabled = true) {
  return useQuery({ queryKey: PROPOSALS_KEY, queryFn: proposalsApi.reports, enabled })
}
export const raisedCount = (d: Reports | undefined) => d?.reports.filter((r) => r.state === '올림').length ?? 0

/** 「에이전트 제안」 갈래 한 장: 머리줄(branches = 가운데 갈래 단추)과 표 */
/** focus = 주소가 가리키는 보고 id (#/feedback/proposals/<id>): 그 보고가 든 칩을 고르고 펼친다 */
export function ProposalsPage({ branches, focus }: { branches: ReactNode; focus?: string }) {
  const q = useProposals()
  // 저절로 여는 횟수(설정 › 에이전트, 서버를 정했으면 서버의 값). 끔이면 「다음 검수 22:00」이라고 하지 않는다 (12/27)
  const settings = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 })
  const list = useMemo(() => q.data?.reports ?? [], [q.data])
  const count = (p: ReportState) => list.filter((r) => r.state === p).length
  const [picked, setPicked] = useState<ReportState | null>(null)
  const pick = picked ?? (count('올림') ? '올림' : '대기')
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const [open, setOpen] = useState<string | null>(focus ?? null)
  const aimed = focus ? list.find((x) => x.id === focus) : undefined
  // 주소가 바뀌거나 처음 읽었을 때만: 목록을 다시 읽을 때마다 하면 사용자가 그 뒤에 펼친 제안이 닫힌다
  useEffect(() => { if (aimed) { setPicked(aimed.state); setOpen(aimed.id) } }, [focus, !!aimed]) // eslint-disable-line react-hooks/exhaustive-deps
  // 펼친 것은 주소에만 적어 focus가 그대로다: 처음 연 제안으로 돌아가는 「합칠 곳」 링크는 여기서 듣는다 (사용자 피드백과 같게, 12/27)
  useFeedbackMoves((at) => {
    const r = at.report ? list.find((x) => x.id === at.report) : undefined
    if (r) { setPicked(r.state); setOpen(r.id) }
  })
  // 펼친 제안을 주소에도 (사용자 피드백 표와 같게, 12/26)
  useEffect(() => showFeedbackAt({ proposals: true, report: open ?? undefined }), [open])
  const client = useQueryClient()
  const screen = useMutation({
    mutationFn: proposalsApi.screenNow,
    onSuccess: (r) => { flash(r.chat ? t('검수 대화를 열었습니다', 'Opened a screening conversation') : r.reason ?? t('검수 대화를 열지 않았습니다', 'No screening conversation opened')); void client.invalidateQueries({ queryKey: PROPOSALS_KEY }) },
    onError: (e: Error) => flash(e.message, undefined, { error: true }),
  })
  const pass = (r: Report) => !hidden.has(r.kind) && !hidden.has(levelOf(r).type)
  const rows = list.filter((r) => r.state === pick && pass(r))
  // 거른 것은 표 아래 묶음으로 (거름을 골랐으면 그것만 위에)
  const dropped = pick === '거름' ? [] : list.filter((r) => r.state === '거름' && pass(r))
  const pickItems = PICKS.map((p, i): MoreItem => ({
    label: PICK_NAME[p], note: String(count(p)), checked: pick === p, radio: { group: t('검수', 'Screening'), ui: '제안 검수 고르기' }, divider: i === 2,
    lead: p === '올림' ? <span className="turn-dot" /> : <span className={`fbp-dot ${p === '대기' ? 'agent' : 'done'}`} />,
    onClick: () => { setPicked(p); setOpen(null) },
  }))
  const toggle = (k: string) => setHidden((v) => { const n = new Set(v); if (!n.delete(k)) n.add(k); return n })
  const filterItems: MoreItem[] = [
    ...REPORT_KINDS.map((k): MoreItem => ({ label: KIND_NAME[k], checked: !hidden.has(k), note: String(list.filter((r) => r.kind === k).length), ui: '제안 분야 거르기', onClick: () => toggle(k) })),
    ...REPORT_TYPES.map((k, i): MoreItem => ({ label: TYPE_NAME[k], checked: !hidden.has(k), divider: i === 0, note: String(list.filter((r) => levelOf(r).type === k).length), ui: '제안 유형 거르기', onClick: () => toggle(k) })),
    { label: t('모두 보기', 'Show all'), divider: true, ui: '제안 모두 보기', disabled: hidden.size === 0, onClick: () => setHidden(new Set()) },
  ]
  return (
    <main className="stage full" data-ui="피드백">
      <section className="pane">
        <PaneHead className="bar3 fbp-toolbar" ui="머리줄">
          <div className="fbp-picks fbp-filters">
            <span className="fbp-count" data-ui="제안 수">{t(`제안 ${list.length}`, `Proposals ${list.length}`)}</span>
            <MoreMenu pop align="start" ui="제안 검수" tip={t('검수로 고르기', 'Pick by screening')} title={t('검수', 'Screening')} items={pickItems}
              chip={{ label: <>{pick === '올림' && <span className="turn-dot" />}{PICK_NAME[pick]} <b className={pick === '올림' && count('올림') ? 'fbp-chip-n mine' : 'fbp-chip-n'}>{count(pick)}</b></> }} />
            <MoreMenu pop small align="start" icon={Icon.filter} tip={t('분야 · 유형으로 필터', 'Filter by area and type')} title={t('분야 · 유형', 'Area · type')} ui="제안 필터" on={hidden.size > 0} items={filterItems} />
          </div>
          {branches}
          <div className="fbp-tools">
            {q.data && <span className="muted fbx-next" data-ui="다음 검수">{q.data.running ? t('검수 중', 'Screening now') : settings.data?.screens === 0 ? t(`자동 검수 끔 · 대기 ${q.data.waiting}`, `Automatic screening off · ${q.data.waiting} waiting`) : t(`다음 검수 ${q.data.next} · 대기 ${q.data.waiting}`, `Next screening ${q.data.next} · ${q.data.waiting} waiting`)}</span>}
            <Button type="button" data-ui="지금 검수" disabled={screen.isPending || !!q.data?.running} title={t('검수 대화를 지금 엽니다 (횟수 제한 없음)', 'Open the screening conversation now (no daily limit)')} onClick={() => screen.mutate()}>{t('지금 검수', 'Screen now')}</Button>
          </div>
        </PaneHead>
        <div className="scroll">
          <div className="page-body fbp-wide">
            {q.error && <p className="error-text">{q.error.message}</p>}
            {!q.data && !q.error && <p className="muted">{t('불러오는 중…', 'Loading…')}</p>}
            {q.data && !q.data.on && <p className="muted">{t('보고를 둘 피드백 폴더가 없습니다.', 'There is no feedback folder for reports.')}</p>}
            {q.data?.on && (
              <div className="fbp-table-box"><table className="fbp-table" data-ui="에이전트 제안 표">
                <colgroup><col className="c-when" /><col className="c-who fbp-fold-mid" /><col className="c-kind c-type fbp-fold-mid" /><col className="c-kind c-level fbp-fold-narrow" /><col className="c-kind c-urgency fbp-fold-narrow" /><col /><col className="c-kind c-screen" /><col className="c-open" /></colgroup>
                <thead><tr>
                  <th>{t('시각', 'Time')}</th><th className="fbp-fold-mid">{t('분야', 'Area')}</th><th className="fbp-fold-mid">{t('유형', 'Type')}</th><th className="fbp-fold-narrow">{t('중요도', 'Importance')}</th><th className="fbp-fold-narrow">{t('긴급성', 'Urgency')}</th><th>{t('내용', 'Report')}</th><th>{t('검수', 'Screening')}</th><th><span className="sr-only">{t('자세히', 'Details')}</span></th>
                </tr></thead>
                <tbody>
                  {rows.length ? rows.flatMap((r) => ReportRow({ r, open: open === r.id, setOpen })) : <tr className="fbp-empty-row"><td colSpan={8}><div className="fbp-empty" data-ui="제안 없음">{pick === '올림' ? t('올라온 제안이 없습니다', 'No raised proposals') : t('고른 검수 · 분야 · 유형의 제안이 없습니다', 'No proposals for this screening, area and type')}</div></td></tr>}
                  {dropped.length > 0 && <tr className="fbx-group" data-ui="검수에서 거른 것"><td colSpan={8}>{t('검수에서 거른 것', 'Dropped by the screening')} <span className="muted">— {t('복원하면 검수자가 다음부터 참고합니다.', 'Restored ones guide the next screening.')}</span></td></tr>}
                  {dropped.flatMap((r) => ReportRow({ r, open: open === r.id, setOpen }))}
                </tbody>
              </table></div>
            )}
          </div>
        </div>
      </section>
    </main>
  )
}

/** 사용자의 답 (받기 · 거절 · 되살리기 · 의견) */
function useAnswer(r: Report) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (b: { answer: ReportAnswer; note?: string }) => proposalsApi.answer(r.id, b),
    onSuccess: (_v, b) => {
      void client.invalidateQueries({ queryKey: PROPOSALS_KEY })
      if (b.answer === '받음') { void client.invalidateQueries({ queryKey: ['feedback'] }); flash(t('피드백으로 옮겼습니다', 'Moved to feedback')) }
    },
    onError: (e: Error) => flash(e.message, undefined, { error: true }),
  })
}

/** 표의 한 줄 (펼쳤으면 그 아래 보고서 줄까지) */
function ReportRow({ r, open, setOpen }: { r: Report; open: boolean; setOpen(id: string | null): void }): ReactNode[] {
  const { importance, urgency, type } = levelOf(r)
  const dropped = r.state === '거름'
  return [
    <tr key={r.id} className={`fbp-row${open ? ' on' : ''}${r.state === '올림' ? '' : ' fbp-row-quiet'}`} data-ui="제안 줄" data-ui-item={r.id} onClick={() => setOpen(open ? null : r.id)}>
      <td className="mono fbp-when">{when(r.at)}</td>
      <td className="fbp-cell fbp-fold-mid">{KIND_NAME[r.kind]}</td>
      <td className="fbp-cell fbp-fold-mid">{TYPE_NAME[type]}</td>
      <td className="fbp-cell fbp-fold-narrow">{importance === '높음' ? <b>{LEVEL_NAME[importance]}</b> : LEVEL_NAME[importance]}</td>
      <td className="fbp-cell fbp-fold-narrow">{URGENCY_NAME[urgency]}</td>
      <td className="fbp-cell-text" title={r.what}>{r.what}{dropped && r.screen && <WhyLine r={r} />}</td>
      <td className="fbp-cell-state"><ScreenState r={r} /></td>
      <td className="fbp-cell-open">{dropped && !r.rejected ? <Restore r={r} /> : <IconButton type="button" sm className="fbp-open" aria-expanded={open} aria-label={`${open ? t('접기', 'Collapse') : t('펼치기', 'Expand')}: ${r.what.slice(0, 40)}`} onClick={(ev) => { ev.stopPropagation(); setOpen(open ? null : r.id) }}>{Icon.forward}</IconButton>}</td>
    </tr>,
    open && <tr key={`${r.id}-open`} className="fbp-row-open"><td colSpan={8}><ReportCard r={r} onFold={() => setOpen(null)} /></td></tr>,
  ]
}

/**
 * 거른 까닭 한 줄 (12/2 피드백 「제안 줄」: 까닭을 모두 늘어놓아 표가 읽히지 않았다): 합침은 「합침 → 합칠 곳」, 거름은 「거름 · 기준 n · 첫 까닭」,
 * 사용자가 거절했으면 그 말. 넘치면 …(가리키면 전체), 까닭 전체는 줄을 펼친 보고서의 검수 칸에
 */
function WhyLine({ r }: { r: Report }) {
  if (r.rejected) {
    const no = [...(r.answers ?? [])].reverse().find((a) => a.answer === '거절')
    return <div className="fbx-why" title={no?.note}>{t('거절', 'Rejected')}{no?.note ? ` · ${no.note}` : ''}</div>
  }
  const s = r.screen!
  if (s.verdict === '합침') return <div className="fbx-why" title={s.into}>{t('합침 →', 'Merged into')} {s.into ? <IntoLink into={s.into} /> : '-'}</div>
  return <div className="fbx-why" title={s.reasons.join('\n')}>{VERDICT_NAME[s.verdict]}{s.criterion ? ` · ${t(`기준 ${s.criterion}`, `criterion ${s.criterion}`)}` : ''}{s.reasons[0] ? ` · ${s.reasons[0]}` : ''}</div>
}

/** 합칠 곳: 보고 id면 그 보고, 피드백 키면 그 피드백을 연다. 열린 PR(「#번호」)은 글만 */
function IntoLink({ into }: { into: string }) {
  if (/^#\d+$/.test(into)) return <span>{into}</span>
  const report = REPORT_ID.test(into)
  return <TextButton type="button" data-ui="합칠 곳" onClick={(e) => { e.stopPropagation(); go(report ? { page: 'feedback', proposals: true, report: into } : { page: 'feedback', key: into }) }}>{into}</TextButton>
}

/** 보고서 검수 칸의 판정 줄: 판정 · 기준 · 합칠 곳, 다시 판정했으면 그 전 판정 (판정만 있으면 오른쪽 위 상태와 같아 그리지 않는다) */
function VerdictLine({ s }: { s: Screened }) {
  if (!s.criterion && !s.into && !s.before) return null
  return (
    <div className="fbx-verdict" data-ui="검수 판정">
      <b>{VERDICT_NAME[s.verdict]}</b>
      {s.criterion ? ` · ${t(`기준 ${s.criterion}`, `criterion ${s.criterion}`)}` : ''}
      {s.verdict === '합침' && s.into && <> → <IntoLink into={s.into} /></>}
      {s.before && <span className="muted"> · {t(`다시 판정 (전: ${VERDICT_NAME[s.before]})`, `judged again (was ${VERDICT_NAME[s.before]})`)}</span>}
    </div>
  )
}

/** 검수 칸: 올림은 사용자 차례라 주황 점, 나머지는 무채색 (보류는 「대기 · 보류」) */
function ScreenState({ r }: { r: Report }) {
  const mine = r.state === '올림'
  return <span className={`fbp-st${mine ? ' mine' : ' agent'}`}>{mine && <span className="turn-dot" role="img" aria-label={t('내 차례', 'Your turn')} />}{STATE_NAME[r.state]}{r.held && <span className="fbp-st-x">{t('보류', 'held')}</span>}</span>
}

function Restore({ r }: { r: Report }) {
  const a = useAnswer(r)
  return <TextButton type="button" data-ui="복원" disabled={a.isPending} title={t('거른 것을 올림으로 되살립니다. 검수자가 다음부터 참고합니다', 'Raise it again. The screening takes it into account next time')} onClick={(e) => { e.stopPropagation(); a.mutate({ answer: '되살림' }) }}>{t('복원', 'Restore')}</TextButton>
}

const Row = ({ name, ui, children }: { name: string; ui?: string; children: ReactNode }) => <div className="fbp-rep-row" data-ui={ui}><dt>{name}</dt><dd className="fbp-rep-cell">{children}</dd></div>

/** 펼친 보고서 + 대화 (사용자 피드백의 보고서와 같은 모양) */
function ReportCard({ r, onFold }: { r: Report; onFold(): void }) {
  const { importance, urgency, type } = levelOf(r)
  const a = useAnswer(r)
  const [note, setNote] = useState('')
  const [focus, setFocus] = useState(false)
  useEffect(() => { if (focus) setFocus(false) }, [focus])
  const open = r.state === '대기' || r.state === '올림'
  const sendNote = () => a.mutate({ answer: '의견', note }, { onSuccess: () => setNote('') })
  return (
    <article className={`fbp-entry${r.state === '올림' ? ' mine' : ''}`} data-ui="에이전트 보고서" data-ui-item={r.id}>
      <section className="fbp-rep">
        <div className="fbp-rep-head">
          <Tag>{KIND_NAME[r.kind]}</Tag><Tag>{TYPE_NAME[type]}</Tag><Tag>{t(`중요도 ${importance}`, `Importance: ${LEVEL_NAME[importance]}`)}</Tag><Tag>{URGENCY_NAME[urgency]}</Tag>
          <span className="sp" />
          <span className="fbx-state" data-ui="보고서 상태"><ScreenState r={r} />{r.screen && <span className="muted">{t(`검수 ${when(r.screen.at)}`, `Screened ${when(r.screen.at)}`)}</span>}</span>
          <IconButton type="button" className="fbp-foldback" data-ui="접기" data-tip={t('접기', 'Collapse')} aria-label={t('접기', 'Collapse')} onClick={onFold}>{Icon.fold}</IconButton>
        </div>
        <h3 className="fbp-rep-title">{r.what}</h3>
        <dl className="fbp-rep-table" data-ui="보고 요약">
          <Row name={t('근거', 'Evidence')} ui="근거"><ol className="fbx-list">{r.evidence.map((e, i) => <li key={i}><span className="muted">[{EVIDENCE_NAME[e.kind]}]</span> {e.text}</li>)}</ol></Row>
          {r.impact && <Row name={t('영향', 'Impact')}><MemoText text={r.impact} /></Row>}
          {r.proposal && <Row name={t('제안', 'Proposal')}><MemoText text={r.proposal} /></Row>}
          {(r.files?.length || r.target) && <Row name={t('관련', 'Related')}>{r.target && <span>{r.target}</span>}{r.files?.map((f) => <code key={f} className="fbx-file">{f}</code>)}</Row>}
          {r.pictures?.length ? <Row name={t('그림', 'Pictures')} ui="보고 그림"><ReportPictures paths={r.pictures} /></Row> : null}
          <Row name={t('검수', 'Screening')} ui="검수 칸">{r.screen ? <><VerdictLine s={r.screen} /><ol className="fbx-list">{r.screen.reasons.map((x, i) => <li key={i}>{x}</li>)}</ol></> : <span className="muted">{t(`아직입니다. 다음 검수 때 봅니다`, 'Not yet. The next screening looks at it')}</span>}</Row>
        </dl>
        <div className="fbp-foot">
          <span className="muted fbp-foot-hint">{r.state === '받음' ? t('피드백으로 옮겼습니다.', 'Moved to feedback.') : open ? t(`승인하면 「${type}」 피드백으로 옮겨 처리합니다.`, `Accept to move it to feedback as a ${TYPE_NAME[type].toLowerCase()}.`) : r.rejected ? t('거절한 제안입니다.', 'You rejected this.') : t('검수가 거른 제안입니다.', 'The screening dropped this.')}</span>
          <span className="sp" />
          {r.state === '받음' && r.key && <TextButton type="button" data-ui="받은 피드백 열기" onClick={() => go({ page: 'feedback', key: r.key })}>{t('피드백 열기', 'Open the feedback')}</TextButton>}
          {open && <TextButton type="button" data-ui="제안 거절" disabled={a.isPending} onClick={() => a.mutate({ answer: '거절' })}>{t('거절', 'Reject')}</TextButton>}
          {r.state === '거름' && !r.rejected && <Restore r={r} />}
          <Button type="button" data-ui="의견 남기기" onClick={() => setFocus(true)}>{t('의견 보내기', 'Send a reply')}</Button>
          {open && <Button type="button" primary data-ui="제안 받기" disabled={a.isPending} title={t('이 보고를 피드백 항목으로 옮깁니다', 'Move this report to feedback')} onClick={() => a.mutate({ answer: '받음' })}>{t('승인 · 피드백으로', 'Accept · to feedback')}</Button>}
        </div>
        <div className="muted fbx-meta">{[t(`보고한 대화 ${chatName(r.chat)}`, `Reported in ${chatName(r.chat)}`), r.by, r.model, t(`보고 ${when(r.at)}`, `Reported ${when(r.at)}`)].filter(Boolean).join(' · ')}</div>
      </section>
      <div className="fbp-talk-head" data-ui="대화 머리"><b>{t('대화', 'Conversation')}</b></div>
      <Talk r={r} />
      <ComposeBox value={note} onChange={setNote} focus={focus} placeholder={t('의견 · 고칠 점 (다음 검수가 읽습니다)', 'A note or what to change (the next screening reads it)')}
        send={{ onSend: sendNote, disabled: a.isPending || !note.trim(), tip: note.trim() ? undefined : t('글을 적어야 보낼 수 있습니다', 'Write a reply to send') }} />
    </article>
  )
}

/** 보고에 붙은 그림 · 시안 (같은 이름의 그림과 html은 한 시안): 작은 그림, 누르면 크게 */
function ReportPictures({ paths }: { paths: string[] }) {
  const [big, setBig] = useState<number | null>(null)
  const ms = groupMockups(paths)
  const shown: GalleryPicture[] = ms.filter((m) => m.pic).map((m) => ({ src: mockupUrl(m.pic ?? ''), label: m.name, tab: m.name, alt: m.name, ...(m.html && { html: mockupUrl(m.html) }) }))
  return <>
    <MockupThumbs ms={ms} onOpen={setBig} />
    {big !== null && <PictureGallery pictures={shown} start={big} onClose={() => setBig(null)} />}
  </>
}

/** 보고한 대화의 이름: 중앙은 대화 id 대신 central로 적힌다 (12/2) */
const chatName = (chat: string) => (chat === CENTRAL_REPORTER ? t('중앙 대화', 'the central conversation') : chat)

interface Say { key: string; me: boolean; who: string; at: string; text: ReactNode; tag?: string; changes?: string[] }

/** 대화: 에이전트가 먼저(보고), 검수 말풍선, 내 답. 상태가 바뀐 것은 말풍선 밖 「ㄴ」 줄 */
function Talk({ r }: { r: Report }) {
  const says: Say[] = [{ key: 'report', me: false, who: t(`${r.by ?? 'Claude'} · ${chatName(r.chat)}에서`, `${r.by ?? 'Claude'} · in ${chatName(r.chat)}`), at: r.at, text: t(`앱 문제를 보고했습니다: ${r.what}`, `Reported an app problem: ${r.what}`) }]
  if (r.screen) says.push({ key: 'screen', me: false, who: t('검수', 'Screening'), at: r.screen.at, text: r.screen.reasons.join(' '), changes: [r.screen.before ? t(`상태 — ${r.screen.before} → ${r.screen.verdict} (다시 판정)`, `Status — ${VERDICT_NAME[r.screen.before]} → ${VERDICT_NAME[r.screen.verdict]} (judged again)`) : t(`상태 — 검수 대기 → ${r.screen.verdict}`, `Status — waiting → ${VERDICT_NAME[r.screen.verdict]}`), t(`검수 — 근거 ${r.screen.reasons.length}줄을 적음`, `Screening — wrote ${r.screen.reasons.length} lines`)] })
  for (const [i, x] of (r.answers ?? []).entries()) says.push({ key: `a${i}`, me: true, who: t('나', 'Me'), at: x.at, tag: ANSWER_NAME[x.answer], text: x.note ?? (x.answer === '받음' ? t('피드백으로 옮김', 'Moved to feedback') : x.answer === '되살림' ? t('거른 것을 되살림', 'Restored') : t('거절함', 'Rejected')) })
  says.sort((a, b) => a.at.localeCompare(b.at))
  return (
    <ol className="fbt-list" data-ui="주고받은 기록">
      {says.map((s) => [
        <li key={s.key} className={`fbt-item${s.me ? ' me' : ''}`} data-ui={s.me ? '사용자 글' : '에이전트 글'}>
          <div className="fbt-who">{s.who} · {when(s.at)}</div>
          <div className={s.me ? 'ac-me fbt-bub' : 'fbt-bub fbt-bub-ag'}>{s.tag && <Tag className="fbt-tag">{s.tag}</Tag>}{s.text}</div>
        </li>,
        s.changes && <li key={`${s.key}-c`} className="fbt-item"><Changes list={s.changes} /></li>,
      ])}
    </ol>
  )
}

/** 「ㄴ 바뀐 것 n」 줄 (기록 카드와 같은 부품) */
function Changes({ list }: { list: string[] }) {
  const [open, setOpen] = useState(false)
  const title = t(`변경사항 ${list.length}`, `${list.length} changes`)
  return <div className="kcard-thread">{open
    ? <><div className="kcard-thread-head">{title} <TextButton type="button" onClick={() => setOpen(false)}>{t('접기', 'Collapse')}</TextButton></div>{list.map((c) => <div key={c} className="kcard-thread-say">{c}</div>)}</>
    : <button type="button" className="kcard-thread-line" aria-expanded={false} onClick={() => setOpen(true)}>{title} ›</button>}</div>
}
