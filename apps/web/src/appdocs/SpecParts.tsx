import { useState, type ReactNode } from 'react'
import { BRIEF_COUNT, REPORT_PARTS, specAsks, writtenUnits, type SpecCondition, type SpecDoc, type SpecMethod } from '@rw/core'
import { monthDay } from '../format'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { TextButton } from '../parts/Button'
import { SpecAsks } from './AskBoard'
import { CourseAsks, CourseJudged, courseRows, CourseTop, ProgressMarks, ProgressRows, type CourseProps } from './Course'
import { Fold } from './docParts'
import type { DocsModel } from './model'
import { firstLine, withoutQuestions, type ReportName, type SpecReport } from './text'

export const PART_NAMES: Record<ReportName, string> = {
  목표: t('목표', 'Goal'), 배경: t('배경', 'Background'), 변경: t('변경', 'Change'), '정할 것': t('정할 것', 'To decide'), 위험: t('위험', 'Risk'), '확인할 것': t('확인할 것', 'To check'),
  '작업 계획': t('작업 계획', 'Work plan'), '완료 조건': t('완료 조건', 'Done when'), '하지 않을 것': t('하지 않을 것', 'Not doing'), '건드릴 영역': t('건드릴 영역', 'Areas touched'), 참고: t('참고', 'Notes'), 승인: t('승인', 'Approval'),
}
type Part = SpecReport['parts'][number]
/** 물음의 답이 갈 곳: 이 글이나 그 초안 */
export interface AnswerAt { model: DocsModel; path: string; from: string | undefined }
interface PartsProps { answer: AnswerAt; report: SpecReport; spec: SpecDoc; risk: string[]; opts: RenderOptions; /** 승인한 명세의 진행 (Course.tsx) */ course: CourseProps | null; /** 앱이 적는 것: 고위험 파일 · 견준 결과 */ facts: ReactNode; /** 「앱에서 승인」을 누를 수 있다: 누르기 전에 읽을 칸을 펼친다 */ again: boolean; /** 그 번호의 빈 칸을 연다. 고칠 수 없는 글이면 없다 */ onWrite: ((n: number) => void) | undefined }

/** 더 승인할 것이 없는 명세: 읽을 것이 「승인할 내용」에서 진행으로 바뀐다. 승인한 뒤 글이 바뀌었거나 앱에서 한 번 더 승인할 명세는 읽고 승인해야 하므로 아니다 */
export const isSettled = (spec: SpecDoc, again: boolean) => spec.approved && !spec.changedSections.length && !again

/** 명세를 보고서처럼 보인다 (12/26 사용자 결정). 칸의 번호와 이름은 모든 명세에서 같고, 승인하기 전과 뒤에 펼쳐 두는 칸이 다르다 */
export function SpecParts(p: PartsProps) {
  return <>
    {p.course && <CourseAsks {...p.course} />}
    {isSettled(p.spec, p.again) ? <Settled {...p} /> : <>{p.course && <CourseTop {...p.course} />}<ToApprove {...p} /></>}
  </>
}

/** 번호가 있고 답한 물음 */
const saidAsks = (spec: SpecDoc) => spec.questions.flatMap((q) => (q.id && q.answer ? [{ id: `${spec.file}#${q.id}`, q, was: q.answer }] : []))
/** 글에 적힌 차례 */
const specOrder = <T extends { q: SpecDoc['questions'][number] }>(spec: SpecDoc, asks: T[]): T[] => spec.questions.flatMap((q) => asks.filter((x) => x.q === q))

/** 승인하기 전: 「승인할 내용」 여섯 칸은 펼치고, 「자세한 내용」 여섯 칸은 한 줄씩 두고 누르면 편다 */
function ToApprove({ report, spec, risk, opts, facts, course, answer, onWrite }: PartsProps) {
  const detail = report.parts.slice(BRIEF_COUNT).filter((p) => p.text !== null)
  // 진행이 있는 명세의 물음은 맨 위에 이미 있다 (CourseAsks)
  const asks = course ? [] : specAsks(spec)
  // 답한 물음은 답 한 줄로 접고, 승인하기 전에는 바꿀 수 있다. 바깥 초안의 답은 그 PR의 에이전트가 적으므로 여기서 바꾸지 않는다 (AskBoard)
  const said = course || spec.approved || spec.archived ? [] : saidAsks(spec)
  return <>
    <section className="ad-parts" data-ui="승인할 내용">
      <p className="ad-parts-name">{t('승인할 내용', 'What you approve')}{spec.approved && <span data-ui="승인할 내용의 승인">{t('승인함', 'Approved')}</span>}</p>
      {report.parts.slice(0, BRIEF_COUNT).map((p) => (p.name === '정할 것' && (asks.length || said.length) ? <Decide key={p.n} part={p} n={asks.length} asks={specOrder(spec, [...asks, ...said])} answer={answer} opts={opts} /> : <OpenPart key={p.n} part={p}><Written part={p} opts={opts} onWrite={onWrite} /></OpenPart>))}
      {facts}
    </section>
    {detail.length > 0 && <FoldedParts ui="자세한 내용" name={t('자세한 내용', 'Details')} parts={detail} report={report} spec={spec} risk={risk} opts={opts} onWrite={onWrite} />}
  </>
}

/** 「승인할 내용」 여섯 칸만: 목표에서 명세를 펼쳤을 때 (GoalBundle.tsx). 승인한 명세의 진행 중 물음은 명세의 글에서 답한다 */
export function SpecBrief({ report, spec, opts, answer }: Pick<PartsProps, 'report' | 'spec' | 'opts' | 'answer'>) {
  const asks = specAsks(spec), said = spec.approved ? [] : saidAsks(spec)
  return <>{report.parts.slice(0, BRIEF_COUNT).map((p) => (p.name === '정할 것' && (asks.length || said.length) ? <Decide key={p.n} part={p} n={asks.length} asks={specOrder(spec, [...asks, ...said])} answer={answer} opts={opts} /> : <OpenPart key={p.n} part={p}><Written part={p} opts={opts} onWrite={undefined} /></OpenPart>))}</>
}

/** 승인한 뒤 (12/26 사용자 결정, 시안 spec-after-approval): 「지금 어디까지」에 7 작업 계획 · 8 완료 조건 · 6 확인할 것을 펼치고, 승인한 글은 한 줄씩 접는다 */
function Settled({ report, spec, risk, opts, course, facts, onWrite }: PartsProps) {
  const part = (name: ReportName) => report.parts.find((p) => p.name === name)!, plan = part('작업 계획'), done = part('완료 조건'), check = part('확인할 것')
  const moving = !!course && courseRows(course.spec, course.course, course.held).length > 0, c = spec.conditions
  // 1–5번은 적지 않았어도 그렇다고 보이고, 7번부터의 없는 칸은 보이지 않는다
  const rest = report.parts.filter((p) => ![plan, done, check].includes(p) && (p.n <= BRIEF_COUNT || p.text !== null))
  return <>
    <section className="ad-parts" data-ui="지금 어디까지">
      <p className="ad-parts-name">{t('지금 어디까지', 'Where it stands')}</p>
      <OpenPart part={plan} side={course && <ProgressMarks {...course} named />}>
        {moving ? <><div data-ui="진행"><ProgressRows {...course} /></div><Original part={plan} opts={opts} /></> : <Written part={plan} opts={opts} onWrite={onWrite} />}
      </OpenPart>
      <OpenPart part={done} side={c.countable && c.total > 0 && <span className="muted" data-ui="끝난 조건 수">{c.done}/{c.total}</span>}>
        {c.countable && c.list.length > 0 ? <><ul className="info-list ag-plain ad-lines">{c.list.map((x) => <ConditionRow key={x.id} c={x} archived={spec.archived} />)}</ul><Original part={done} opts={opts} /></> : <Written part={done} opts={opts} onWrite={onWrite} />}
      </OpenPart>
      <OpenPart part={check}><Written part={check} opts={opts} onWrite={onWrite} /></OpenPart>
    </section>
    {course && <CourseJudged {...course} />}
    <FoldedParts ui="승인한 내용" name={[t('승인한 내용', 'What you approved'), spec.approvedOn && monthDay(spec.approvedOn)].filter(Boolean).join(' · ')} parts={rest} report={report} spec={spec} risk={risk} opts={opts} onWrite={onWrite} />
    {facts}
  </>
}

/** 빈 칸은 고를 글이 없어 「쓰기」로 연다. 승인 칸은 단추가 적는다 */
export function Unwritten({ n, onWrite }: { n: number; onWrite: PartsProps['onWrite'] }) {
  const name = REPORT_PARTS[n - 1]!
  return <p className="muted">{t('적혀 있지 않음', 'Not written')}{onWrite && name !== '승인' && <> · <TextButton data-ui="빈 칸 쓰기" aria-label={`${PART_NAMES[name]} · ${t('쓰기', 'Write')}`} onClick={() => onWrite(n)}>{t('쓰기', 'Write')}</TextButton></>}</p>
}
const Written = ({ part: { n, text }, opts, onWrite }: { part: Part; opts: RenderOptions; onWrite: PartsProps['onWrite'] }) => (text !== null ? <ObsidianMarkdown text={text} options={opts} /> : <Unwritten n={n} onWrite={onWrite} />)

/** 승인하기 전의 「4 정할 것」: 답할 물음은 카드에서 고르고, 답한 물음은 답 한 줄로, 나머지 글은 적힌 대로 보인다 */
function Decide({ part, n, asks, answer, opts }: { part: Part; /** 답하지 않은 물음의 수 */ n: number; asks: (ReturnType<typeof specAsks>[number] & { was?: string })[]; answer: AnswerAt; opts: RenderOptions }) {
  const rest = withoutQuestions(part.text ?? '', asks.map((x) => x.q.id))
  return <OpenPart part={part} n={n}>
    {rest && <ObsidianMarkdown text={rest} options={opts} />}
    <SpecAsks {...answer} asks={asks} opts={opts} />
  </OpenPart>
}

function OpenPart({ part, n, side, children }: { part: Part; /** 답할 것의 수 */ n?: number; side?: ReactNode; children: ReactNode }) {
  return <div className="ad-part" data-ui="명세의 칸" data-ui-item={part.name}>
    <h2><span className="ad-part-n">{part.n}</span>{PART_NAMES[part.name]}{!!n && <> <span className="rail-count">{n}</span></>}{side && <span className="ad-part-side">{side}</span>}</h2>
    <div className="ad-part-text">{children}</div>
  </div>
}

/** 앱이 줄로 보인 칸의 원문: 줄에 다 담지 못한 것(방법 · 근거의 링크)을 여기서 읽는다 */
function Original({ part, opts }: { part: Part; opts: RenderOptions }) {
  const [on, set] = useState(false)
  return part.text === null ? null : <div className="ad-part-orig" data-ui="칸의 원문"><TextButton sm muted data-ui="칸의 원문 보기" aria-expanded={on} onClick={() => set(!on)}>{on ? t('명세에 적은 글 접기 ▴', 'Hide the written text ▴') : t('명세에 적은 글 보기 ▾', 'Show the written text ▾')}</TextButton>
    {on && <ObsidianMarkdown text={part.text} options={opts} />}</div>
}

const METHOD: Record<SpecMethod, string> = { 시험: t('시험', 'Test'), 그림: t('그림', 'Picture'), '사용자 확인': t('사용자 확인', 'Your check') }
/** 조건 끝의 「(시험 · 그림)」은 오른쪽에 따로 보인다. 다른 말이 섞인 괄호는 남긴다 */
export const conditionTitle = (text: string) => text.replace(/\s*\(([^()]*)\)\.?\s*$/, (all, inside: string) => (inside.split(/\s*[·,]\s*/).every((x) => x in METHOD) ? '' : all))
/** 근거가 가리키는 것의 수: PR 번호 · 주소 · 파일 */
const evidenceCount = (v: string) => v.match(/\[[^\]]*\]\([^)]*\)|`[^`]+`|https?:\/\/[^\s)]+|#\d+/g)?.length ?? 0
/** 완료 조건의 점과 그 뜻, 줄 끝에 적는 근거의 말. 한 곳에서 정해 점과 글이 어긋나지 않게 한다: 「아직 근거 없음」은 「확인 전」일 때만이다 */
export function conditionLook(c: SpecCondition): { dot: [cls: string, name: string]; proof: string | null } {
  const n = c.evidence ? evidenceCount(c.evidence) : 0, proof = !c.evidence ? null : n ? t(`근거 ${n}`, `Evidence ${n}`) : t('근거 있음', 'Has evidence')
  if (c.done) return { dot: ['solved', t('확인함', 'Checked')], proof }
  if (c.rejected) return { dot: ['blocked', t('사용자가 「아님」으로 답함', 'You answered no')], proof }
  // 사용자 확인뿐인 조건은 근거가 없어도 된다 (built)
  if (c.evidence || (c.checked && c.built)) return { dot: ['in-progress', c.evidence ? t('근거는 있고 확인이 남음', 'Has evidence, still to be checked') : t('확인이 남음', 'Still to be checked')], proof }
  if (c.checked) return { dot: ['in-progress', t('체크만 있고 근거가 없음', 'Ticked, but no evidence')], proof: t('체크만 있음', 'Only ticked') }
  return { dot: ['none', t('확인 전', 'Not checked')], proof: t('아직 근거 없음', 'No evidence yet') }
}

function ConditionRow({ c, archived }: { c: SpecCondition; archived: boolean }) {
  const { dot: [cls, name], proof: said } = conditionLook(c)
  const proof = c.rejected ? t('아님', 'Not right') : c.confirmed ? `${t('확인함', 'Checked')} ${monthDay(c.confirmed)}` : !c.evidence && (c.user || archived) ? null : said
  return <li className="info-row ad-unit" data-ui="완료 조건 줄" data-ui-item={c.id}>
    <span className={`g ${cls}`} role="img" aria-label={name} title={name} />
    <span className="now-text"><span className="ad-line-title">{c.id}. {conditionTitle(c.text)}</span></span>
    <span className="muted info-row-meta">{[...c.methods.map((m) => METHOD[m]), proof].filter(Boolean).join(' · ')}</span>
  </li>
}

/** 한 줄씩 접은 칸들. 누르면 그 칸만 편다 */
function FoldedParts({ ui, name, parts, report, spec, risk, opts, onWrite }: { onWrite: PartsProps['onWrite']; ui: string; name: string; parts: Part[]; report: SpecReport; spec: SpecDoc; risk: string[]; opts: RenderOptions }) {
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set()), all = parts.every((p) => open.has(p.n))
  const flip = (n: number) => setOpen((was) => { const now = new Set(was); if (!now.delete(n)) now.add(n); return now })
  const hint = ({ name, text }: Part): string => {
    if (text === null) return t('적혀 있지 않음', 'Not written')
    if (name === '작업 계획') { const units = writtenUnits(text); if (units.length) return units.map((u) => `PR ${u.id}${u.name ? ` ${u.name}` : ''}`).join(' · ') }
    if (name === '완료 조건' && spec.conditions.countable && spec.conditions.total) return `${spec.conditions.done}/${spec.conditions.total}`
    if (name === '건드릴 영역' && spec.paths.length) return [t(`파일 ${spec.paths.length}`, `Files: ${spec.paths.length}`), ...(risk.length ? [t(`고위험 · 잠긴 파일 ${risk.length}`, `High-risk or locked: ${risk.length}`)] : [])].join(' · ')
    return name === '참고' && report.extra.length ? report.extra.join(' · ') : firstLine(text)
  }
  return <section className="ad-parts" data-ui={ui}>
    <p className="ad-parts-name">{name}<Fold on={all} set={(on) => setOpen(new Set(on ? parts.map((p) => p.n) : []))} /></p>
    {parts.map((p) => <div key={p.n} className="ad-part-fold" data-ui="명세의 칸" data-ui-item={p.name}>
      <button className="ad-part-row" data-ui="칸 펼치기" aria-expanded={open.has(p.n)} onClick={() => flip(p.n)}>
        <span className="ad-part-title"><span className="ad-part-n">{p.n}</span>{PART_NAMES[p.name]}</span><span className="ad-part-hint">{!open.has(p.n) && hint(p)}</span><span className="muted" aria-hidden>{open.has(p.n) ? '▴' : '▾'}</span>
      </button>
      {open.has(p.n) && <div className="ad-part-text"><Written part={p} opts={opts} onWrite={onWrite} /></div>}
    </div>)}
  </section>
}
