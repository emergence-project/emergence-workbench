import { LIBRARY_RID } from '@rw/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { conceptsApi } from '../../api/concepts'
import { promoteBlock, promotePlan, type VerificationBlock } from '../../api/verification'
import { flash } from '../../flash'
import { t } from '../../i18n'
import { Banner } from '../../parts/Banner'
import { Button } from '../../parts/Button'
import { Dialog } from '../../parts/Dialog'
import { Empty } from '../../parts/Empty'
import { Select } from '../../parts/Select'
import { qk } from '../../queries'
import { failText, useStart } from '../../TaskStart'
import { BlockName, StateTag } from './blockParts'
import { pairText, useCheck } from './CheckSettings'
import { PairPick } from './PairPick'
import { showBlock, usePair } from './pick'

/** 승인한 블록을 여러 연구가 함께 쓰는 개념노트로 옮긴다 (명세 123) */
export function PromoteButton({ rid, b, label }: { rid: string; b: VerificationBlock; label: string }) {
  const [open, setOpen] = useState(false)
  return <>
    <Button sm data-ui="라이브러리에 올리기" onClick={() => setOpen(true)}>{t('라이브러리에 올리기', 'Move to the library')}</Button>
    {open && <PromoteDialog rid={rid} b={b} label={label} onClose={() => setOpen(false)} />}
  </>
}

const FOUND = 30
/** 이름으로 찾은 개념노트. 글자를 칠 때마다가 아니라 잠깐 멈춘 뒤에 찾는다 */
function useConcepts(q: string) {
  const [term, setTerm] = useState(q)
  useEffect(() => { const id = setTimeout(() => setTerm(q), 200); return () => clearTimeout(id) }, [q])
  return useQuery({ queryKey: [...qk.library, 'promote', term], queryFn: () => conceptsApi.list({ q: term.trim() || undefined, limit: FOUND, showEmpty: true }), placeholderData: (was) => was })
}

function PromoteDialog({ rid, b, label, onClose }: { rid: string; b: VerificationBlock; label: string; onClose(): void }) {
  const client = useQueryClient(), pair = usePair().data, versions = useCheck(rid).data?.pair
  const plan = useQuery({ queryKey: [...qk.verification(rid), 'promote', label], queryFn: () => promotePlan(rid, label), gcTime: 0 })
  const { pick, start } = useStart(LIBRARY_RID)
  const [q, setQ] = useState(''), [concept, setConcept] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const items = useConcepts(q).data?.items ?? [], chosen = items.some((x) => x.id === concept) ? concept : ''
  const moves = plan.data?.moves ?? [], stop = plan.error?.message ?? plan.data?.stop
  const submit = async () => {
    setBusy(true); setError(null)
    try {
      await promoteBlock(rid, { label, concept: chosen, seen: moves.map((m) => m.label), start })
      for (const queryKey of [qk.verification(rid), qk.verification(LIBRARY_RID), qk.verificationAll, qk.blocks(rid), qk.blocks(LIBRARY_RID), qk.tasks(LIBRARY_RID), qk.agentChats]) void client.invalidateQueries({ queryKey })
      onClose()
      showBlock(LIBRARY_RID, { doc: chosen, n: 0, label })
      flash(t('라이브러리로 옮기고 새 대화에 검사를 맡겼습니다', 'Moved to the library and handed the check to a new conversation'))
    } catch (e) { setError(failText(e)); setBusy(false) }
  }
  return <Dialog title={t('라이브러리에 올리기', 'Move to the library')} ui="라이브러리에 올리기 창" onClose={onClose} footer={<>
    {pick}<span className="sp" />
    <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
    <Button primary disabled={busy || !chosen || !moves.length || !!stop || !pair?.rid} data-ui="라이브러리에 올리기 확인" onClick={() => void submit()}>{t('올리기', 'Move')}</Button>
  </>}>
    <div className="tk-form">
      {(error ?? stop) && <Banner danger>{error ?? stop}</Banner>}
      <div><BlockName b={b} /></div>
      <div className="muted">{t('블록을 개념노트로 옮기고, 원래 자리에는 끼워 넣습니다. 새 대화가 코드를 옮기고 다시 검사하면, 라이브러리에서 한 번 더 승인합니다.', 'Moves the block to a concept note and embeds it where it was. A new conversation moves the code and checks it again, then you approve it once more in the library.')}</div>
      {!plan.data && !plan.error ? <Empty>{t('불러오는 중…', 'Loading…')}</Empty> : moves.length > 1 && <div data-ui="함께 올릴 블록">
        <div>{t(`참조하는 블록 ${moves.length - 1}개도 함께 옮깁니다.`, `Also moves the referenced blocks: ${moves.length - 1}.`)}</div>
        <ul className="ask-items">{moves.filter((m) => m.label !== label).map((m) => <li key={m.label}><span className="ask-item-label"><BlockName b={m} /></span><span className="ask-item-meta">{m.note} <StateTag s={m.state} /></span></li>)}</ul>
      </div>}
      <label className="field"><span>{t('개념노트 찾기', 'Find a concept note')}</span>
        <input type="search" autoFocus value={q} placeholder={t('이름', 'Name')} data-ui="올릴 개념노트 찾기" onChange={(e) => setQ(e.target.value)} />
      </label>
      <label className="field"><span>{t('옮길 개념노트', 'Concept note')}</span>
        <Select data-ui="올릴 개념노트 고르기" value={chosen} onChange={(e) => setConcept(e.target.value)}>
          <option value="">{items.length ? t('고르지 않음', 'Not chosen') : t('찾은 노트 없음', 'No notes found')}</option>
          {items.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
        </Select>
      </label>
      <PairPick />
      {versions && !versions.same && <div className="muted">{t('Lean 버전: ', 'Lean versions: ')}{pairText(versions)}</div>}
    </div>
  </Dialog>
}
