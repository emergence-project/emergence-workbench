import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { accountApi, type AccountSyncView } from './api'
import { t } from './i18n'
import { Button } from './parts/Button'
import { SetupRow as Row } from './parts/SetupRow'
import { qk } from './queries'
import { when } from './SetupChecklist'

/** 설정 › 동기화 맨 위의 계정 동기화 (명세 161, 그 전에는 계정 › 연결). 설치판에만 있다 */
export function AccountSync({ onSaved }: { onSaved(message: string): void }) {
  const sync = useQuery({ queryKey: qk.account, queryFn: accountApi.get }).data?.sync
  return sync ? <div className="set-rows"><AccountSyncRow sync={sync} onSaved={onSaved} /></div> : null
}

/**
 * 계정 동기화 (설치판, 11/8 "로그인하는 계정이 같으면 어디서든지 동일한 상태"): 로그인하면 프로젝트 · 공용 라이브러리 · 논문 PDF를
 * 계정의 비공개 저장소에 올리고, 같은 계정의 다른 컴퓨터는 그것을 받는다(서버 accountSync.ts). 2분마다 저절로 한다.
 * 대화의 글은 이 맞추기가 아니라 10분마다 도는 백업이 설정 저장소에 올린다 (서버 server.ts backup, 명세 186)
 */
function AccountSyncRow({ sync, onSaved }: { sync: AccountSyncView; onSaved(m: string): void }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const run = () => {
    setBusy(true)
    void accountApi.sync().then((v) => { client.setQueryData(qk.account, v); onSaved(v.sync?.error ? v.sync.error : t('계정과 동기화했습니다', 'Synced with your account')) }, (e: Error) => onSaved(e.message)).finally(() => setBusy(false))
  }
  const repo = (url: string) => url.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '')
  return (
    <Row ok={sync.on && !!sync.at && !sync.error} optional name={t('계정 동기화', 'Account sync')} sub={t('프로젝트 · 라이브러리 · 논문 · 대화', 'projects, library, papers, conversations')} ui="계정 동기화"
      action={sync.on && <Button disabled={busy || sync.running} data-ui="계정 동기화하기" onClick={run}>{t('동기화하기', 'Sync')}</Button>}>
      {!sync.on ? t('GitHub로 로그인하면 시작합니다. ', 'Starts when you sign in with GitHub. ')
        : sync.running ? t('동기화하는 중… ', 'Syncing… ')
          : sync.at ? <>{t('마지막 동기화: ', 'Last sync: ')}{when(sync.at)}{sync.note ? ` · ${sync.note}` : ''}. </>
            : t('곧 시작합니다. ', 'Starting soon. ')}
      {sync.error && <span className="error-text">{sync.error}. </span>}
      {sync.skipped.length > 0 && t(`95MB가 넘어 이 컴퓨터에만 둔 파일: ${sync.skipped.join(', ')}. `, `Over 95 MB, kept on this computer only: ${sync.skipped.join(', ')}. `)}
      {t('내 GitHub 계정의 비공개 저장소(프로젝트마다 하나, 라이브러리 · 논문 · 설정에 하나씩)에 2분마다 올리고, 같은 계정으로 로그인한 다른 컴퓨터가 받습니다.', 'Every 2 minutes, pushes to private repositories in your GitHub account (one per project, plus one each for the library, papers and settings); other computers signed in to the same account download them.')}
      {t(' 에이전트 대화의 글과 붙인 그림 · 파일(10MB 이하)은 10분마다 설정 저장소에 올리고, 다른 컴퓨터의 보관함에서 읽습니다.', ' The text of agent conversations and their attached pictures and files (10 MB or less) go to the settings repository every 10 minutes, and you can read them in the archive on your other computers.')}
      {sync.home && <> {t('설정: ', 'Settings: ')}<code>{repo(sync.home)}</code>.</>}
    </Row>
  )
}
