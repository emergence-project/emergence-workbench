import { LIBRARY_RID } from '@rw/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useProjects } from '../../AgentChatParts'
import { setPairedCode } from '../../api/verification'
import { flash } from '../../flash'
import { t } from '../../i18n'
import { Select } from '../../parts/Select'
import { qk } from '../../queries'
import { failText } from '../../TaskStart'
import { usePair } from './pick'

/** 라이브러리의 검증 코드를 둘 프로젝트를 고른다. 라이브러리에는 글과 판정만 두고, 여러 연구가 함께 쓰는 코드는 한 저장소에 둔다 (명세 123) */
export function PairPick() {
  const client = useQueryClient(), pair = usePair().data, list = useProjects() ?? [], [busy, setBusy] = useState(false)
  const pick = async (rid: string | null) => {
    setBusy(true)
    try {
      client.setQueryData(qk.verificationPair, await setPairedCode(rid))
      void client.invalidateQueries({ queryKey: qk.verification(LIBRARY_RID) })
    } catch (e) { flash(failText(e), undefined, { error: true }) }
    setBusy(false)
  }
  if (!pair) return null
  return <label className="field"><span>{t('검증 코드를 둘 프로젝트', 'Project that keeps the code')}</span>
    <Select disabled={busy} data-ui="검증 코드를 둘 프로젝트" value={pair.rid ?? ''} onChange={(e) => void pick(e.target.value || null)}>
      <option value="">{t('고르지 않음', 'Not chosen')}</option>
      {list.filter((r) => r.available).map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
    </Select>
  </label>
}
