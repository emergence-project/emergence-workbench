import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { handBlock, type VerificationBlock } from '../../api/verification'
import { flash } from '../../flash'
import { t } from '../../i18n'
import { Banner } from '../../parts/Banner'
import { Button } from '../../parts/Button'
import { Dialog } from '../../parts/Dialog'
import { SendBox } from '../../parts/SendArea'
import { VoiceArea } from '../../parts/VoiceArea'
import { useTaskScan } from '../../projectQueries'
import { qk } from '../../queries'
import { failText, useStart } from '../../TaskStart'
import { BlockName } from './blockParts'
import { useCodeRid } from './pick'

/** 블록 하나를 에이전트에게 맡기는 단추 (명세 123): 작업 하나와 새 대화 하나가 생기고, 이 블록이 그 작업의 주장이 된다 */
export function HandOver({ rid, b }: { rid: string; b: VerificationBlock }) {
  const scan = useTaskScan(rid).data
  const [open, setOpen] = useState(false), code = useCodeRid(rid)
  if (!scan || code === undefined) return null
  if (code === null) return <p className="muted">{t('검증 코드를 둘 프로젝트를 고르면 맡길 수 있습니다', 'Choose the project that keeps the code to hand this over')}</p>
  if (!scan.format2) return <p className="muted">{t('이 프로젝트는 작업 형식 2를 켜지 않아 맡길 수 없습니다', 'This project has not turned on task format 2, so blocks cannot be handed over')}</p>
  return <>
    <Button sm data-ui="블록 맡기기" onClick={() => setOpen(true)}>{t('맡기기', 'Hand over')}</Button>
    {open && <HandOverBlockDialog rid={rid} b={b} onClose={() => setOpen(false)} />}
  </>
}

function HandOverBlockDialog({ rid, b, onClose }: { rid: string; b: VerificationBlock; onClose(): void }) {
  const client = useQueryClient()
  const { pick, start } = useStart(rid)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    if (busy) return
    setBusy(true); setError(null)
    try {
      await handBlock(rid, { block: { doc: b.doc, n: b.n, kind: b.kind, title: b.title, body: b.body }, ...(note.trim() && { note: note.trim() }), start })
      void client.invalidateQueries({ queryKey: qk.agentChats })
      await Promise.all([qk.tasks(rid), qk.verification(rid)].map((queryKey) => client.invalidateQueries({ queryKey })))
      onClose()
      flash(t('새 대화에 맡겼습니다', 'Handed to a new conversation'))
    } catch (e) { setError(failText(e)); setBusy(false) }
  }
  return (
    <Dialog title={t('블록 맡기기', 'Hand over the block')} ui="블록 맡기기" onClose={onClose} footer={<>
      {pick}
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy} data-ui="블록 맡기기 보내기" onClick={() => void submit()} title="⌘↵">{t('맡기기', 'Hand over')}</Button>
    </>}>
      <SendBox className="tk-form" onSend={() => void submit()}>
        {error && <Banner danger>{error}</Banner>}
        <div><BlockName b={b} /></div>
        <div className="muted">{b.kind === 'definition'
          ? t('작업 하나를 만들고, 새 대화가 답을 아는 예에서 이 정의를 확인합니다.', 'Creates a task, and a new conversation checks this definition on examples with known answers.')
          : t('작업 하나를 만들고, 새 대화가 반례부터 찾은 뒤 근거를 보고합니다.', 'Creates a task, and a new conversation looks for a counterexample first, then reports evidence.')}</div>
        <label className="field"><span>{t('덧붙일 말', 'Note to add')} <em>{t('선택', 'Optional')}</em></span><VoiceArea autoFocus rows={3} aria-label={t('덧붙일 말', 'Note to add')} value={note} onText={setNote} /></label>
      </SendBox>
    </Dialog>
  )
}
