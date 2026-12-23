import { useState } from 'react'
import { startMeaning, type VerificationBlock } from '../../api/verification'
import { useQueryClient } from '@tanstack/react-query'
import { flash } from '../../flash'
import { t } from '../../i18n'
import { InfoSection } from '../../InfoSection'
import { Banner } from '../../parts/Banner'
import { Button } from '../../parts/Button'
import { Dialog } from '../../parts/Dialog'
import { StatusDot } from '../../parts/StatusDot'
import { Tag } from '../../parts/Tag'
import { qk } from '../../queries'
import { failText, useStart } from '../../TaskStart'
import { BlockText } from './BlockText'

type Meaning = NonNullable<VerificationBlock['meaning']>
const STALE: Record<NonNullable<Meaning['stale']>[number], () => string> = {
  block: () => t('블록의 글', 'the text of the block'), lean: () => t('Lean 문장', 'the Lean statement'), runs: () => t('계산', 'the computation'),
}

/** 뜻 점검의 결과: 검증한 것을 수식으로 옮긴 글과 갈리는 점 */
export function MeaningFacts({ rid, b, m, blocks }: { rid: string; b: VerificationBlock; m: Meaning; blocks: readonly VerificationBlock[] }) {
  return <div className="vf-lean">
    <div><Tag data-ui="뜻 점검 결과">{m.result === 'same' ? t('일치', 'Same') : t('다름', 'Different')}</Tag>{m.stale && <Tag data-ui="뜻 점검 다시 확인"><StatusDot s="blocked" name={t('다시 확인', 'Recheck')} />{t('다시 확인', 'Recheck')}</Tag>}</div>
    {m.stale && <p className="muted">{t(`점검한 뒤의 변경사항: ${m.stale.map((x) => STALE[x]()).join(', ')}`, `Changed since this check: ${m.stale.map((x) => STALE[x]()).join(', ')}`)}</p>}
    {m.differences.length > 0 && <div data-ui="갈리는 점">
      <b>{t('갈리는 점', 'Where they differ')}</b>
      <ul className="vf-files">{m.differences.map((d) => <li key={d}>{d}</li>)}</ul>
      <p className="muted">{t('위 주장의 「의견 보내기」로 답하면 검증한 대화가 고칩니다.', 'Answer with "Send comment" on the claim above, and the conversation that verified it makes the fix.')}</p>
    </div>}
    <b>{t('검증한 식', 'What was verified')}</b>
    <div data-ui="검증한 식"><BlockText rid={rid} b={{ ...b, body: m.statement }} blocks={blocks} /></div>
    <p className="muted">{t('증명하지 않은 다른 에이전트가 코드를 읽고 수식으로 옮긴 글입니다.', 'Written by another agent, which did not do the verification, from reading the code.')} {[m.agent, m.model].filter(Boolean).join(' · ')}</p>
  </div>
}

/** 세부정보의 「뜻 점검」: 검증한 것이 블록의 글과 같은 뜻인지, 검증하지 않은 새 대화에 맡긴다 */
export function MeaningCheck({ rid, b, blocks }: { rid: string; b: VerificationBlock; blocks: readonly VerificationBlock[] }) {
  const [open, setOpen] = useState(false)
  if (!b.checkable && !b.meaning) return null
  return <InfoSection label={t('뜻 점검', 'Meaning check')} ui="블록 뜻 점검">
    {b.meaning ? <MeaningFacts rid={rid} b={b} m={b.meaning} blocks={blocks} /> : <p className="muted">{t('안 함. 검증한 것이 블록의 글과 같은 뜻인지 아직 보지 않았습니다.', 'Not done. Whether what was verified means the same as the block has not been checked yet.')}</p>}
    {b.checkable && b.label && <div className="vf-acts"><Button sm data-ui="뜻 점검 맡기기" onClick={() => setOpen(true)}>{b.meaning ? t('다시 점검', 'Check again') : t('점검 맡기기', 'Have it checked')}</Button></div>}
    {open && b.label && <MeaningDialog rid={rid} label={b.label} onClose={() => setOpen(false)} />}
  </InfoSection>
}

function MeaningDialog({ rid, label, onClose }: { rid: string; label: string; onClose(): void }) {
  const client = useQueryClient(), { pick, start } = useStart(rid)
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const go = async () => {
    if (busy) return
    setBusy(true); setError(null)
    try {
      await startMeaning(rid, { label, start })
      void client.invalidateQueries({ queryKey: qk.agentChats })
      onClose()
      flash(t('새 대화에 맡겼습니다', 'Handed to a new conversation'))
    } catch (e) { setError(failText(e)); setBusy(false) }
  }
  return <Dialog title={t('뜻 점검 맡기기', 'Have the meaning checked')} ui="뜻 점검 창" onClose={onClose} footer={<>
    {pick}<span className="sp" />
    <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
    <Button primary disabled={busy} data-ui="뜻 점검 보내기" onClick={() => void go()}>{t('맡기기', 'Hand over')}</Button>
  </>}>
    {error && <Banner danger>{error}</Banner>}
    <p>{t('새 대화가 코드를 읽어 검증한 것을 수식으로 옮기고, 블록의 글과 견줍니다. 검증한 대화의 설명은 주지 않습니다.', 'A new conversation reads the code, writes what was verified as a formula, and compares it with the block. It is not given the explanation of the conversation that did the verification.')}</p>
  </Dialog>
}
