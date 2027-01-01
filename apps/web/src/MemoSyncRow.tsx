import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { accountApi, api } from './api'
import { syncedAt } from './format'
import { t } from './i18n'
import { Button } from './parts/Button'
import { SetRow } from './parts/SetRow'
import { qk } from './queries'
import { href } from './router'

/**
 * 계정 › 캘린더와 메모의 「메모」 줄 (2027-01-01 사용자 승인 시안): 메모가 내 컴퓨터 모두에서 보이는지.
 * 메모는 피드백 폴더의 memos/에 있어 개인 저장소를 따라간다 (서버 looseMemos.ts). 좋을 때는 한 줄, 문제가 있을 때만 할 일을 보인다.
 * 설치판은 개인 저장소가 없어 이 컴퓨터에만 있다: 할 일이 없으니 단추도 없다
 */
export function MemoSyncRow() {
  const client = useQueryClient()
  const got = useQuery({ queryKey: qk.personalRepo, queryFn: api.personalRepo, refetchOnMount: 'always' })
  const account = useQuery({ queryKey: qk.account, queryFn: accountApi.get })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const v = got.data
  const failed = err ?? v?.lastPull?.error ?? v?.pushError ?? got.error?.message ?? null
  const sync = () => {
    setBusy(true); setErr(null)
    api.syncPersonalRepo().then((r) => client.setQueryData(qk.personalRepo, r), (e: Error) => setErr(e.message)).finally(() => setBusy(false))
  }
  const name = t('메모', 'Memos')
  if (failed) return (
    <SetRow ui="메모 동기화" name={name} desc={<span className="g-err" role="alert">{syncFailed(v?.lastOk ?? null, failed)}</span>}>
      <Button data-ui="메모 동기화하기" disabled={busy} onClick={sync}>{busy ? t('맞추는 중…', 'Syncing…') : t('동기화하기', 'Sync now')}</Button>
    </SetRow>
  )
  if (!v || !account.isFetched) return <SetRow ui="메모 동기화" name={name} desc={t('읽는 중…', 'Reading…')} />
  if (v.repo) return <SetRow ui="메모 동기화" name={name} desc={everywhere(v.lastOk)} />
  if (account.data?.sync) return <SetRow ui="메모 동기화" name={name} desc={t('이 컴퓨터에만 있습니다.', 'Only on this computer.')} />
  return (
    <SetRow ui="메모 동기화" name={name} desc={t('이 컴퓨터에만 있습니다. 개인 저장소를 정하면 내 컴퓨터 모두에서 보입니다.', 'Only on this computer. Choose a personal repository to see them on all your computers.')}>
      <Button data-ui="개인 저장소 정하기" href={href({ page: 'settings', part: 'backup' })}>{t('개인 저장소 정하기', 'Choose a repository')}</Button>
    </SetRow>
  )
}

/** 「내 컴퓨터 모두에서 보입니다 · 12:20에 맞춤」. 앱을 켠 뒤 아직 맞추지 않았으면 때는 없다 */
export const everywhere = (at: number | null) => at === null ? t('내 컴퓨터 모두에서 보입니다', 'Shown on all your computers')
  : t(`내 컴퓨터 모두에서 보입니다 · ${syncedAt(at)}에 맞춤`, `Shown on all your computers · synced ${syncedAt(at)}`)

/** 「12/31 21:40 뒤로 맞추지 못했습니다. (까닭)」 */
export const syncFailed = (since: number | null, why: string) => since === null ? t(`맞추지 못했습니다. ${why}`, `Could not sync. ${why}`)
  : t(`${syncedAt(since)} 뒤로 맞추지 못했습니다. ${why}`, `Not synced since ${syncedAt(since)}. ${why}`)
