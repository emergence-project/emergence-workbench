// 라이브러리 대화의 입력란 위 띠 (12/28 사용자 결정): 라이브러리에 GitHub에 올리지 않은 커밋이 있거나 갈라졌으면 그 대화에서 바로 올리거나 합친다.
// 셸로 만든 커밋은 앱이 올리지 않아, 그 커밋을 만든 대화에서 보여야 사용자가 모르는 사이에 갈라지지 않는다. 상태 · 요청은 설정 › 라이브러리 관리의 Git 줄(LibraryGitRow.tsx)과 같다
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { LibraryRepo } from '@rw/core/contract/library'
import { agentChatsApi, conceptsApi, type Chat } from './api'
import { MergeRefused } from './api/concepts'
import { flash } from './flash'
import { plural, t } from './i18n'
import { LIBRARY_REPO_KEY, stoppedOf, untangleText } from './librarySync'
import { MERGE_TIP } from './mergeTip'
import { Icon } from './icons'
import { IconButton, TextButton } from './parts/Button'
import { qk } from './queries'

export function LibraryPushBar({ chat }: { chat: Chat }) {
  const client = useQueryClient()
  const { data } = useQuery({ queryKey: LIBRARY_REPO_KEY, queryFn: () => conceptsApi.libraryRepoState(), staleTime: 60_000, refetchInterval: 60_000, retry: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const stopped = data ? stoppedOf(data) : null
  if (!stopped && !error) return null
  const show = (r: LibraryRepo) => client.setQueryData(LIBRARY_REPO_KEY, r)
  const merge = async () => {
    setBusy(true); setError(null)
    try {
      show(await conceptsApi.mergeLibrary())
      flash(stopped === 'diverged' ? t('라이브러리를 GitHub와 합쳤습니다', 'Merged the library with GitHub') : t('라이브러리를 GitHub에 올렸습니다', 'Pushed the library to GitHub'))
    } catch (e) {
      setError(e as Error)
      await conceptsApi.libraryRepoState().then(show, () => undefined)
    } finally { setBusy(false) }
  }
  const hand = async () => {
    setBusy(true)
    try {
      client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.send(chat.id, { text: untangleText(error!.message)}))
      setError(null)
    } catch (e) { flash((e as Error).message, undefined, { error: true }) } finally { setBusy(false) }
  }
  const n = data?.repo?.state === 'ok' ? data.repo.ahead ?? 0 : 0
  return (
    <div className="ac-bar" data-ui="라이브러리 올리기 띠">
      {stopped && <div className="ac-bar-line ac-long">
        <i className="ac-long-dot" aria-hidden />
        <span className="ac-bar-text">{stopped === 'diverged' ? t('라이브러리가 GitHub와 갈라졌습니다', 'The library and GitHub have diverged')
          : t(`라이브러리 커밋 ${n}개가 아직 GitHub에 없습니다`, `${plural(n, 'library commit')} not on GitHub yet`)}</span>
        {stopped === 'diverged' ? <TextButton sm data-ui="합치기" title={MERGE_TIP()} disabled={busy} onClick={() => void merge()}>{t('합치기', 'Merge')}</TextButton>
          : <TextButton sm data-ui="올리기" disabled={busy} onClick={() => void merge()}>{t('올리기', 'Push')}</TextButton>}
      </div>}
      {error && <div className="ac-library-fail" role="alert">
        <span>{error.message}</span>
        {stopped === 'diverged' && error instanceof MergeRefused &&<TextButton sm data-ui="에이전트에게 맡기기" disabled={busy} onClick={() => void hand()}>{t('에이전트에게 맡기기', 'Hand to agent')}</TextButton>}
        <IconButton sm data-ui="까닭 닫기" data-tip={t('닫기', 'Close')} aria-label={t('닫기', 'Close')} onClick={() => setError(null)}>{Icon.x}</IconButton>
      </div>}
    </div>
  )
}
