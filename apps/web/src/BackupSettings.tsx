import type { UiSettings } from '@rw/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { accountApi, backupApi, type BackupStatus } from './api'
import { locale, t } from './i18n'
import { GoogleDrive } from './GoogleSettings'
import { PersonalRepoRow } from './PersonalRepoRow'
import { qk } from './queries'
import { href } from './router'
import { Button, TextButton } from './parts/Button'
import { SetRow } from './parts/SetRow'

/**
 * 설정 화면의 "백업" 묶음 (10/4 사용자 결정): 연구 저장소에 올라가지 않는 workbench/와 앱 설정을
 * 비공개 저장소에 두고 그것을 정본으로 한 시간마다 양쪽 맞춘다. 개인 저장소를 정하고, 마지막 결과를 보고 바로 맞추고, 구글 드라이브에 둔 설정을 올리고 불러온다 (명세 161).
 */
export function BackupSettings({ onUi }: { onUi(ui: UiSettings): void }) {
  const [st, setSt] = useState<BackupStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const load = () => backupApi.status().then(setSt).catch((e: Error) => setErr(e.message))
  useEffect(() => { void load() }, [])
  // 설치판은 계정 동기화가 계정 저장소를 정한다 (계정의 GitHub 로그인)
  const account = useQuery({ queryKey: qk.account, queryFn: accountApi.get })
  const bundled = !!account.data?.sync
  const last = st?.last
  const every = st?.minutes && st.minutes < 60 ? { ko: `${st.minutes}분마다`, en: `every ${st.minutes} minutes` } : { ko: '한 시간마다', en: 'every hour' }
  return <GoogleDrive onUiRestored={onUi} before={<>
      {/* 설치판은 계정 저장소가 개인 저장소를 대신한다 (설정 › 동기화의 계정 동기화) */}
      {account.isFetched && !bundled && <PersonalRepoRow />}
      {!st && <SetRow name={t('마지막 백업', 'Last backup')} desc={err ? <span className="error-text">{err}</span> : t('백업 상태를 읽는 중…', 'Reading backup status…')} />}
      {st && !st.enabled && bundled && <SetRow name={t('계정 저장소', 'Account repository')} desc={<>{t('아직 백업하지 않습니다. ', 'Not backing up yet. It starts when you sign in with GitHub on the ')}<TextButton href={href({ page: 'account' })}>{t('계정', 'Account')}</TextButton>{t('에서 GitHub로 로그인하면 시작합니다.', ' page.')}</>} />}
      {st?.enabled && <div className="set-row">{/* 부품 예외: 이름 대신 마지막 백업 상태 한 줄을 보이는 줄 */}
        <div>
          <div>{last ? last.message : t('아직 이번 실행에서 백업하지 않았습니다', 'No backup yet since the app started')}</div>
          <div className="set-desc" style={{ maxWidth: 'none' }}>
            {last && `${new Date(last.at).toLocaleString(locale())}${last.commit ? ` · ${last.commit}` : ''} · `}
            {/* 무엇을 맞추고 양쪽에서 고친 파일을 어떻게 두는지는 소개 › 설정 › 백업에 (11/29 결정 안 A) */}
            {t(`${st.remote}와 ${every.ko} 맞춥니다.`, `Syncs with ${st.remote} ${every.en}.`)}
            {last && last.conflicts.length > 0 && <div>{t('양쪽에서 고친 파일: ', 'Changed on both sides: ')}{last.conflicts.join(', ')}</div>}
          </div>
          {err && <div className="error-text">{err}</div>}
        </div>
        <Button data-ui="지금 백업" disabled={busy || st.running} onClick={() => {
          setBusy(true); setErr(null)
          backupApi.run().then(() => load()).catch((e: Error) => setErr(e.message)).finally(() => setBusy(false))
        }}>{busy || st.running ? t('맞추는 중…', 'Syncing…') : t('지금 맞추기', 'Sync now')}</Button>
      </div>}
    </>} />
}
