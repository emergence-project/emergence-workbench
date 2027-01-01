import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { namedParts, premiseText, proofText } from '@rw/core'
import type { Claim, TaskRuns, TaskSections } from '@rw/core/contract/tasks'
import { useAgentKinds } from './AgentPick'
import { agentOf } from './agentKind'
import { agentTrouble } from './agentTrouble'
import { tasksApi, type Task } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { Banner } from './parts/Banner'
import { Button } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { EvidenceRow, Facts } from './parts/Facts'
import { Select } from './parts/Select'
import { SendBox } from './parts/SendArea'
import { Tag, TagButton } from './parts/Tag'
import { qk } from './queries'
import { failText, useStart } from './TaskStart'
import { agentName } from './taskView'

/**
 * 증명 검토 (명세 110 C8 · C9): 주장 하나의 글로 쓴 증명에서, 원래 대화를 보지 않은 새 대화가 반론을 찾게 맡긴다.
 * 「반론 못 찾음」은 증명됨이 아니다: 확인 표시(초록 점)를 달지 않는다.
 */
export type Review = NonNullable<TaskRuns['reviews']>[number]
const RESULT: Record<Review['result'], string> = { objection: t('반론 있음', 'Objection'), 'no-objection': t('반론 못 찾음', 'No objection found'), inconclusive: t('판단 불가', 'Undecided') }
export const partName = (part: string | undefined) => (part === undefined ? t('과정 전체', 'All of Process') : t(`과정 「${part}」`, `Process, "${part}"`))
/** 옛 글을 본 반론과 정정한 반론은 주의가 아니다 */
export const ReviewTag = ({ v, fixed }: { v: Review; fixed: boolean }) => { const on = v.result === 'objection' && !v.old && !fixed; return <Tag line={!on} caution={on}>{RESULT[v.result]}</Tag> }
export const OldTag = ({ v }: { v: Review }) => (v.old ? <Tag line title={t('검토한 뒤 주장 · 조건 · 증명 글이 바뀌었습니다', 'The claim, condition or proof changed after the review')}>{t('옛 글을 검토함', 'Reviewed older text')}</Tag> : null)
/** 검토한 에이전트와 모델. default는 모델 이름이 아니라 그 에이전트의 기본값이라 적지 않는다 */
export const reviewer = (v: Review) => [agentName(v.agent), v.model !== 'default' && v.model].filter(Boolean).join(' · ')
/** 정정한 검토 id → 정정한 줄 */
export const reviewFixes = (all: readonly Review[]) => new Map(all.flatMap((v) => (v.supersedes ? [[v.supersedes, v.id] as const] : [])))

/** 주장 카드의 검토 줄 */
export function ReviewLines({ claim, reviews, onRun }: { claim: string; reviews: readonly Review[]; onRun(id: string): void }) {
  const fixed = reviewFixes(reviews)
  return <>{reviews.filter((v) => v.claim === claim && !fixed.has(v.id)).map((v, i) => <EvidenceRow key={`${v.id}#${i}`}>
    <TagButton line type="button" className="mono" data-ui="실행 칩" title={t('부록의 이 검토로', 'Go to this review in the appendix')} onClick={() => onRun(v.id)}>{v.id}</TagButton>
    <ReviewTag v={v} fixed={false} /><OldTag v={v} />
    <span>{v.note}</span><span className="muted">{[partName(v.part), t('다른 대화', 'another conversation'), reviewer(v)].join(' · ')}</span>
  </EvidenceRow>)}</>
}

interface Props { rid: string; task: Task; claims: readonly Claim[]; sections: TaskSections; onClose(): void }
/** 원래와 다른 에이전트를 먼저 골라 둔다. 쓸 수 있는 것이 없으면 같은 에이전트다 */
export function ReviewDialog(p: Props) {
  const mine = agentOf(p.task.agent)
  const other = useAgentKinds(true)?.find((k) => k.id !== mine && !k.existingOnly && !agentTrouble(k))?.id
  return <ReviewForm key={other ?? 'same'} {...p} first={other ?? mine} />
}

function ReviewForm({ rid, task, claims, sections, first, onClose }: Props & { first: string }) {
  const client = useQueryClient()
  const { pick, start } = useStart(rid, first)
  const parts = namedParts(sections.process), premise = premiseText(sections.plan)
  const [id, setId] = useState(() => (claims.find((c) => c.evidence.some((e) => e.kind === 'reason')) ?? claims[0])?.id ?? '')
  const [part, setPart] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const claim = claims.find((c) => c.id === id), proof = proofText(sections.process, part || undefined)
  const submit = async () => {
    if (busy || !claim || !proof) return
    setBusy(true); setError(null)
    try {
      await tasksApi(rid).review(task.id, { claim: claim.id, ...(part && { part }), start })
      void client.invalidateQueries({ queryKey: qk.agentChats })
      onClose()
      flash(t('새 대화에 증명 검토를 맡겼습니다', 'Proof review handed to a new conversation'))
    } catch (e) { setError(failText(e)); setBusy(false) }
  }
  return (
    <Dialog title={t('증명 검토', 'Proof review')} ui="증명 검토" wide onClose={onClose} footer={<>
      {pick}
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !claim || !proof} data-ui="검토 맡기기" onClick={() => void submit()} title="⌘↵">{t('맡기기', 'Hand over')}</Button>
    </>}>
      <SendBox className="tk-form" onSend={() => void submit()}>
        {error && <Banner danger>{error}</Banner>}
        <p>{t('새 대화가 증명을 한 단계씩 따져 반론을 찾습니다. 반론을 찾지 못해도 증명된 것은 아닙니다.', 'A new conversation checks the proof step by step and looks for objections. Finding none does not prove the claim.')}</p>
        <label className="field"><span>{t('주장', 'Claim')}</span>
          <Select autoFocus value={id} onChange={(e) => setId(e.target.value)}>{claims.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.statement}</option>)}</Select></label>
        <label className="field"><span>{t('검토할 증명', 'Proof to review')}</span>
          <Select value={part} onChange={(e) => setPart(e.target.value)}><option value="">{partName(undefined)}</option>{parts.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}</Select></label>
        <Facts data-ui="검토에 넣는 것">
          <dt>{t('넘기는 것', 'Sent')}</dt><dd>
            {claim && <div>{claim.id}: {claim.statement}{claim.condition && <span className="muted"> ({claim.condition})</span>}</div>}
            <div>{t(`증명 ${proof?.length ?? 0}자`, `Proof, ${proof?.length ?? 0} characters`)}</div>
            <div>{!premise ? t('요청이 비어 정의와 가정은 없음', 'The request is empty, so no definitions or assumptions') : premise.whole ? t('요청 전체 (정의 · 가정 제목이 따로 없음)', 'All of the request (no separate heading for definitions or assumptions)') : t('요청의 정의와 가정', 'Definitions and assumptions of the request')}</div>
          </dd>
          <dt>{t('넘기지 않는 것', 'Not sent')}</dt><dd className="muted">{t('원래 대화 · 작성자 · 판정 · 앞선 검토 · 실행 기록', 'The original conversation, its author, your verdicts, earlier reviews, the run log')}</dd>
        </Facts>
      </SendBox>
    </Dialog>
  )
}
