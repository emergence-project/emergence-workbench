import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { runCheckBlock, type RunCheckBlock } from '@rw/core'
import type { Claim, RunRecord, TaskRuns } from '@rw/core/contract/tasks'
import type { ChatRow } from '@rw/core/contract/agentChats'
import { openChatInSidebar } from './agentPanelOpen'
import { tasksApi, type Task } from './api'
import { flash } from './flash'
import { eulReul, t } from './i18n'
import { Banner } from './parts/Banner'
import { Button, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { Dialog } from './parts/Dialog'
import { Facts } from './parts/Facts'
import { MoreMenu } from './parts/MoreMenu'
import { SendBox } from './parts/SendArea'
import { qk } from './queries'
import { compareText, resultText } from './taskFacts'
import { failText, useStart } from './TaskStart'

/**
 * 독립 검산 (명세 110): 계산 실행 하나를, 원래 대화를 보지 않은 새 대화가 다시 돌리게 맡긴다.
 * 여는 곳은 셋(주장의 계산 근거 줄 · 부록 표 · 부록 머리)이고 창은 하나다. 열지 못하는 실행은 단추를 끄고 까닭을 보인다(규칙은 runCheckBlock, 서버와 같다).
 */

const WHY: Record<RunCheckBlock, string> = {
  kind: t('계산 실행만 검산합니다', 'Only a computation can be checked'),
  check: t('이미 다시 돌린 실행입니다', 'This run is itself a check'),
  same: t('같은 번호의 실행이 둘 이상입니다', 'More than one run has this number'),
  'no-commit': t('커밋이 적혀 있지 않아 다시 돌릴 코드를 모릅니다', 'No commit is recorded, so the code to rerun is unknown'),
  dirty: t('커밋하지 않은 코드로 돌려 같은 코드를 꺼낼 수 없습니다', 'It ran with uncommitted code, which cannot be restored'),
  lost: t('그 커밋이 이 컴퓨터에 없습니다', 'Its commit is not on this computer'),
}
const block = (r: RunRecord, data: TaskRuns) => runCheckBlock(r, data.duplicates, data.lost ?? [])
/** 검산할 것이 아닌 줄(형식 검증 · 빌드 · 검산)에는 단추도 까닭도 두지 않는다 */
export const checkWhy = (r: RunRecord, data: TaskRuns): string | null | undefined => { const b = block(r, data); return b === 'kind' || b === 'check' ? null : b && WHY[b] }

export function RunCheckButton({ r, data, onCheck }: { r: RunRecord | undefined; data: TaskRuns | undefined; onCheck(id: string): void }) {
  const why = r && data && checkWhy(r, data)
  if (!r || !data || why === null) return null
  // 표의 줄도 누를 수 있다: 줄을 고르지 않고 창만 연다
  return <TextButton muted type="button" data-ui="독립 검산" disabled={!!why} title={why} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onCheck(r.id) }}>{t('독립 검산', 'Independent check')}</TextButton>
}

/** 부록 머리의 메뉴: 검산할 실행이나 증명 검토 고르기. onReview는 검토할 증명이 있을 때만 준다 */
export function RunCheckMenu({ data, onCheck, onReview }: { data: TaskRuns; onCheck(id: string): void; onReview?: (() => void) | undefined }) {
  const rows = data.runs.flatMap((r) => { const why = checkWhy(r, data); return why === null ? [] : [{ r, why }] })
  if (!rows.length && !onReview) return null
  return <MoreMenu pop chip={{ label: t('독립 검산', 'Independent check') }} tip={t('검산할 실행이나 증명 고르기', 'Pick a run or a proof to check')} title={t('검산할 것', 'What to check')} ui="독립 검산 메뉴"
    items={[
      ...rows.map(({ r, why }, i) => ({ id: `${r.id}#${i}`, label: r.id, desc: resultText(r).slice(0, 60), disabled: !!why, tip: why, onClick: () => onCheck(r.id) })),
      ...(onReview ? [{ id: 'review', label: t('증명 검토', 'Proof review'), desc: t('3절의 증명에서 반론 찾기', 'Look for objections in section 3'), onClick: onReview }] : []),
    ]} />
}

/** 맡겼고 아직 보고하지 않은 검산 · 검토 대화 */
export function OngoingChecks({ rid, taskId, chats }: { rid: string; taskId: string; chats: readonly ChatRow[] }) {
  const on = chats.flatMap((c) => {
    const a = c.asked
    if (!a || a.kind === 'meaning' || a.kind === 'proposals' || a.task !== taskId || a.reported || c.archived) return []
    return [{ id: c.id, what: a.kind === 'review' ? t(`${a.claim} 증명 검토를 맡겼습니다`, `Proof review of ${a.claim} handed over`) : t(`${a.run} 독립 검산을 맡겼습니다`, `Independent check of ${a.run} handed over`) }]
  })
  if (!on.length) return null
  return <Card data-ui="도는 검산">{on.map((c) => <div key={c.id} className="td-line">
    <span>{c.what}</span><span className="muted">{t('결과는 아래 표에 붙습니다', 'The result is added to the table below')}</span>
    <span className="sp" /><TextButton type="button" onClick={() => openChatInSidebar(rid, c.id)}>{t('대화 열기 ›', 'Open conversation ›')}</TextButton>
  </div>)}</Card>
}

export function RunCheckDialog({ rid, task, claims, r, onClose }: { rid: string; task: Task; claims: readonly Claim[]; r: RunRecord; onClose(): void }) {
  const client = useQueryClient()
  const { pick, start } = useStart(rid, task.agent)
  const base = compareText(r.compare) ?? ''
  const [criterion, setCriterion] = useState(base), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const submit = async () => {
    if (busy) return
    setBusy(true); setError(null)
    try {
      await tasksApi(rid).checkRun(task.id, r.id, { start, ...(criterion.trim() && { criterion: criterion.trim() }) })
      void client.invalidateQueries({ queryKey: qk.agentChats })
      onClose()
      flash(t('새 대화에 검산을 맡겼습니다', 'Check handed to a new conversation'))
    } catch (e) { setError(failText(e)); setBusy(false) }
  }
  const about = claims.filter((c) => c.evidence.some((e) => e.kind === 'run' && e.ref === r.id))
  return (
    <Dialog title={t(`독립 검산 · 실행 ${r.id}`, `Independent check · run ${r.id}`)} ui="독립 검산" wide onClose={onClose} footer={<>
      {pick}
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy} data-ui="검산 맡기기" onClick={() => void submit()} title="⌘↵">{t('맡기기', 'Hand over')}</Button>
    </>}>
      <SendBox className="tk-form" onSend={() => void submit()}>
        {error && <Banner danger>{error}</Banner>}
        <p>{t(`새 대화가 ${r.id}${eulReul(r.id)} 다시 돌려 결과를 견줍니다. 코드는 임시 폴더에 꺼내므로 프로젝트 파일은 그대로입니다.`, `A new conversation reruns ${r.id} and compares the results. The code goes to a temporary folder, so project files stay as they are.`)}</p>
        <Facts data-ui="검산에 넣는 것">
          <dt>{t('넘기는 것', 'Sent')}</dt><dd>
            {about.map((c) => <div key={c.id}>{c.id}: {c.statement}{c.condition && <span className="muted"> ({c.condition})</span>}</div>)}
            <div><code>{r.cmd}</code></div>
            <div className="muted">{[t(`커밋 ${r.commit?.slice(0, 7)}`, `commit ${r.commit?.slice(0, 7)}`), t('환경', 'environment'), r.in?.length && t(`입력 파일 ${r.in.length}개와 해시`, `${r.in.length} input file(s) with hashes`)].filter(Boolean).join(' · ')}</div>
            <div>{t('견줄 값', 'Value to compare')}: {resultText(r)}</div>
          </dd>
          <dt>{t('넘기지 않는 것', 'Not sent')}</dt><dd className="muted">{t('원래 대화 · 작성자 · 판정 · 앞선 검산 · 3절 과정', 'The original conversation, its author, your verdicts, earlier checks, section 3')}</dd>
        </Facts>
        <label className="field"><span>{t('비교 기준', 'Criterion')} <em>{base ? t('원래 실행의 비교 기준을 넣어 두었습니다. 비우면 차이만 보고합니다', "Filled from the original run. Leave empty to get the difference only") : t('비우면 차이만 보고합니다', 'Leave empty to get the difference only')}</em></span>
          <input autoFocus maxLength={500} value={criterion} placeholder={t('예: rtol 1e-2', 'e.g. rtol 1e-2')} onChange={(e) => setCriterion(e.target.value)} /></label>
      </SendBox>
    </Dialog>
  )
}
