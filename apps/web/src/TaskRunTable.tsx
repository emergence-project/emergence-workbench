import type { ReactNode } from 'react'
import type { RunRecord, TaskRuns } from '@rw/core/contract/tasks'
import { eulReul, josa, t } from './i18n'
import { Card } from './parts/Card'
import { Facts } from './parts/Facts'
import { ListTable, type ListColumn } from './parts/ListTable'
import { AgentTag } from './parts/NameTag'
import { Tag } from './parts/Tag'
import { OldTag, partName, reviewer, reviewFixes, ReviewTag, type Review } from './ProofReview'
import { checkWhy, RunCheckButton } from './RunCheck'
import { axiomsOf, CHECK_RESULT, compareText, FINDING_METHOD, findingDetails, findingName, isAgainst, otherChat, resultText, supersededBy } from './taskFacts'
import { agentName, shortStamp } from './taskView'

/**
 * 작업 문서의 부록 「실행 · 검증 기록」 (명세 107 C10): 앱 표 부품으로 실행마다 한 줄, 고른 줄의 전부는 표 아래에 편다.
 * 계산 · 형식 검증 · 빌드가 같은 표다. 값은 <작업>.runs.jsonl에 앱이 적은 것이고, Lean 출력은 에이전트가 보고한 글이다.
 */
const RUN_KIND: Record<RunRecord['kind'], string> = { calc: t('계산', 'Computation'), formal: t('형식 검증', 'Formal check'), build: t('빌드', 'Build') }
const kindName = (r: RunRecord) => (r.finding ? FINDING_METHOD[r.finding.method] : RUN_KIND[r.kind])
const FindingTag = ({ f }: { f: NonNullable<RunRecord['finding']> }) => <Tag line={!isAgainst(f)} caution={isAgainst(f)}>{findingName(f)}</Tag>

/** 검산 한 줄: 「R1 일치」 · 「R1 불일치」 … */
const checkName = (r: RunRecord, taskId: string) => (r.checks ? `${r.checks.taskId === taskId ? '' : `${r.checks.taskId} `}${r.checks.runId} ${CHECK_RESULT[r.checks.result]}` : '')

export function TaskRunTable({ taskId, data, picked, onPick, onCheck }: { taskId: string; data: TaskRuns; picked: string | null; onPick(id: string | null): void; /** 독립 검산 열기. 닫은 작업 · 쓰지 못하는 저장소는 주지 않는다 */ onCheck?: ((id: string) => void) | undefined }) {
  const { runs } = data
  const fixed = supersededBy(runs)
  const reviews = data.reviews ?? [], mended = reviewFixes(reviews)
  // 두 기기가 같은 번호를 만들 수 있어 줄의 열쇠는 자리를 붙인다
  const lines: { r?: RunRecord; v?: Review; id: string }[] = [...runs.map((r) => ({ r, id: r.id })), ...reviews.map((v) => ({ v, id: v.id }))]
  if (reviews.length) lines.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)))
  const rows = lines.map((x, i) => ({ ...x, key: lines.findIndex((y) => y.id === x.id) === i ? x.id : `${x.id}#${i}` }))
  const cols: ListColumn<(typeof rows)[number]>[] = [
    { id: 'run', label: t('실행', 'Run'), width: '108px', value: ({ r, v }) => (v ? `${v.id} ${t('증명 검토', 'Proof review')}` : r ? `${r.id} ${kindName(r)}` : ''), cell: ({ r, v }) => (v ? <><b className="mono">{v.id}</b> <span className="muted">{t('증명 검토', 'Proof review')}</span>{mended.has(v.id) && <> <Tag line>{t('정정됨', 'Corrected')}</Tag></>}</> : r ? <><b className="mono">{r.id}</b> <span className="muted">{kindName(r)}</span>{fixed.has(r.id) && <> <Tag line>{t('정정됨', 'Corrected')}</Tag></>}</> : null) },
    { id: 'when', label: t('언제 · 누가', 'When · by'), width: '186px', value: ({ r, v }) => (v ? `${shortStamp(v.at)} ${agentName(v.agent)}` : r ? `${shortStamp(r.at)} ${agentName(r.agent)}` : ''), cell: ({ r, v }) => (v ? <>{shortStamp(v.at)} <AgentTag by={v.agent} /></> : r ? <>{shortStamp(r.at)} <AgentTag by={r.agent} /></> : null) },
    { id: 'cmd', label: t('명령 · 코드', 'Command · code'), width: '130px', grow: true, value: ({ r, v }) => (v ? `${v.claim} · ${partName(v.part)}` : r ? r.cmd : ''), cell: ({ r, v }) => (v ? <>{v.claim} · {partName(v.part)}{v.old && <> <OldTag v={v} /></>}</> : r ? <>{r.dirty && <Tag caution>{t('커밋 안 함', 'Uncommitted')}</Tag>}<code>{r.cmd}</code></> : null) },
    { id: 'result', label: t('결과', 'Result'), width: '150px', value: ({ r, v }) => (v ? v.note : r ? [r.finding && findingName(r.finding), resultText(r)].filter(Boolean).join(' · ') : ''), cell: ({ r, v }) => (v ? v.note : r ? <>{r.finding && <><FindingTag f={r.finding} /> </>}{resultText(r)}</> : null) },
    { id: 'check', label: t('검산', 'Check'), width: '104px', value: ({ r, v }) => (v ? '' : r ? checkName(r, taskId) : ''), cell: ({ r, v }) => (v ? <ReviewTag v={v} fixed={mended.has(v.id)} /> : r ? r.checks ? <Tag line={r.checks.result !== 'match' && r.checks.result !== 'mismatch'} caution={r.checks.result === 'mismatch'}>{r.checks.result === 'match' && <span className="g solved" aria-hidden />}{checkName(r, taskId)}</Tag> : (onCheck && checkWhy(r, data) !== null) ? <RunCheckButton r={r} data={data} onCheck={onCheck} /> : <span className="muted">—</span> : null) },
  ]
  const open = rows.find((x) => x.key === picked)
  return <>
    <div className="td-runs">
      <ListTable rows={rows} cols={cols} rowKey={(x) => x.key} label={t('실행 · 검증 기록', 'Run and check log')} picked={picked} onRow={(x) => onPick(picked === x.key ? null : x.key)} rowUi="실행 줄" rowItem={(x) => x.key} headUi="실행 표 머리" />
    </div>
    {open?.r && <RunDetail taskId={taskId} r={open.r} data={data} onCheck={onCheck} />}
    {open?.v && <ReviewDetail v={open.v} by={mended.get(open.v.id)} />}
    {data.skipped > 0 && <p className="muted">{t(`읽지 못한 줄 ${data.skipped}개는 표에 없습니다.`, `${data.skipped} lines could not be read and are not in the table.`)}</p>}
  </>
}

/** 고른 증명 검토의 전부 */
function ReviewDetail({ v, by }: { v: Review; by: string | undefined }) {
  return <Card data-ui="실행 자세히" data-ui-item={v.id}><Facts>
    <dt>{t('증명 검토', 'Proof review')}</dt><dd><ReviewTag v={v} fixed={!!by} /> <OldTag v={v} /> {v.note}{v.result === 'no-objection' && <div className="muted">{t('반론을 찾지 못했다는 뜻이고, 증명됨이 아닙니다.', 'No objection was found. This does not mean it is proved.')}</div>}</dd>
    <dt>{t('검토한 글', 'Text reviewed')}</dt><dd>{v.claim} · {partName(v.part)}</dd>
    <dt>{t('누가', 'By')}</dt><dd>{reviewer(v)}{v.chat && <> · {t(`대화 ${v.chat}`, `conversation ${v.chat}`)}</>} · {t('원래 대화를 넘기지 않음', 'the original conversation was not sent')}</dd>
    {(v.supersedes || by) && <><dt>{t('정정', 'Correction')}</dt><dd>{[v.supersedes && t(`${v.supersedes}${eulReul(v.supersedes)} 정정함`, `Corrects ${v.supersedes}`), by && t(`${by}${josa(by, '로')} 정정됨`, `Corrected by ${by}`)].filter(Boolean).join(' · ')}</dd></>}
  </Facts></Card>
}

/** 고른 실행의 전부 */
function RunDetail({ taskId, r, data, onCheck }: { taskId: string; r: RunRecord; data: TaskRuns; onCheck: ((id: string) => void) | undefined }) {
  const by = supersededBy(data.runs).get(r.id)
  const base = r.checks?.taskId === taskId ? data.runs.find((x) => x.id === r.checks?.runId) : undefined
  const other = otherChat(base, r)
  const { outside, complete } = axiomsOf(r)
  const unknown = t('모름', 'unknown')
  const row = (name: string, value: ReactNode) => (value ? <><dt>{name}</dt><dd>{value}</dd></> : null)
  return (
    <Card data-ui="실행 자세히" data-ui-item={r.id}>
      <Facts>
        {row(t('명령', 'Command'), <code>{r.cmd}</code>)}
        {row(t('결과', 'Result'), r.result ?? (r.resultFile && <code>{r.resultFile.path}</code>))}
        {r.finding && row(kindName(r), <><FindingTag f={r.finding} /> {[r.finding.tool, ...findingDetails(r.finding)].join(' · ')}</>)}
        {row(t('코드', 'Code'), <>{r.commit ? t(`커밋 ${r.commit.slice(0, 7)}`, `commit ${r.commit.slice(0, 7)}`) : t('커밋 없음', 'No commit')}{r.dirty && <> <Tag caution>{t('커밋하지 않은 코드로 돌림', 'Ran with uncommitted code')}</Tag></>}{r.ext?.map((x) => <div key={x} className="mono">{x}</div>)}</>)}
        {row(t('환경', 'Environment'), [r.env.host, ...r.env.locks].filter(Boolean).join(' · '))}
        {row(t('누가', 'By'), <>{r.model ? `${agentName(r.agent)} · ${r.model}` : agentName(r.agent)} · {r.chat ? t(`대화 ${r.chat}`, `conversation ${r.chat}`) : t('대화 모름', 'unknown conversation')}</>)}
        {row(t('입력', 'Inputs'), r.in?.length ? r.in.map((x) => <div key={x} className="mono">{x}</div>) : null)}
        {row(t('작업물', 'Outputs'), r.out?.length ? r.out.map((o, i) => <div key={i}><span className="mono">{o.output ? `${o.output}${o.version ? ` v${o.version}` : ''}` : o.path}</span>{o.missing && <> <Tag caution>{t('파일 없음', 'File missing')}</Tag></>}</div>) : null)}
        {row(t('비교 기준', 'Comparison'), compareText(r.compare))}
        {r.checks && row(t('검산', 'Check'), <>
          <div>{checkName(r, taskId)} · {other === undefined ? t('대화를 몰라 독립으로 세지 않음', 'conversation unknown, so not counted as independent') : other ? t('다른 대화가 다시 돌림 (독립)', 'rerun in another conversation (independent)') : t('같은 대화 · 자체 검사 (독립으로 세지 않음)', 'same conversation, self-check (not counted as independent)')}</div>
          <div className="muted">{t(`기준 ${r.checks.criterion ?? '없음'} · 실제 ${r.checks.diff ?? '적지 않음'}`, `criterion ${r.checks.criterion ?? 'none'} · actual ${r.checks.diff ?? 'not given'}`)}</div>
          <div className="muted">{t(`모델 원래 ${base?.model ?? unknown} · 검산 ${r.model ?? unknown}`, `model: original ${base?.model ?? unknown} · check ${r.model ?? unknown}`)}</div>
        </>)}
        {onCheck && checkWhy(r, data) && row(t('독립 검산', 'Independent check'), <span className="muted">{t('열 수 없음', 'Not available')}: {checkWhy(r, data)}</span>)}
        {row(t('정정', 'Correction'), [r.supersedes && t(`${r.supersedes}${eulReul(r.supersedes)} 정정함`, `Corrects ${r.supersedes}`), by && t(`${by}${josa(by, '로')} 정정됨`, `Corrected by ${by}`)].filter(Boolean).join(' · '))}
        {row('Lean', (r.lean || r.leanFile) && <>
          <Tag line>{t('에이전트가 보고함', 'Reported by the agent')}</Tag>
          {outside.length > 0 ? <Tag caution>{t(`허용 공리 밖: ${outside.join(', ')}`, `Outside the allowed axioms: ${outside.join(', ')}`)}</Tag> : <span className="muted">{complete ? t('허용 공리만', 'Allowed axioms only') : t('공리 목록을 끝까지 읽지 못함', 'Axiom list not read in full')}</span>}
          {r.lean ? <details><summary className="muted">{t('출력 보기', 'Show output')}</summary><pre className="mono td-lean">{r.lean}</pre></details> : <div className="mono">{r.leanFile?.path}</div>}
        </>)}
      </Facts>
    </Card>
  )
}
