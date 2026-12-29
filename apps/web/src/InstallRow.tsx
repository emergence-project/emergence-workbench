import { useQuery } from '@tanstack/react-query'
import { setupApi, type SetupView } from './api'
import { CopyCommandButton } from './CopyCommandButton'
import { t } from './i18n'
import { SecHead } from './parts/PageHead'
import { SetupRow as Row } from './parts/SetupRow'
import { qk } from './queries'

/** 설정 › 앱 기본정보의 「설치」 절 (명세 161, 그 전에는 계정 › 연결). 설치 파일로 깐 앱처럼 설치 스크립트가 없는 곳(install이 null)에는 두지 않는다 */
export function InstallSection({ onSaved }: { onSaved(message: string): void }) {
  const s = useQuery({ queryKey: qk.setup, queryFn: setupApi.get }).data
  if (!s || s.install === null) return null
  return <>
    <SecHead><h2>{t('설치', 'Installation')}</h2></SecHead>
    <div className="set-rows"><InstallRow install={s.install} onSaved={onSaved} /></div>
  </>
}

/** 이 컴퓨터에 설치 (scripts/install.sh): 앱 아이콘 · Dock · 서비스. 빠진 것이 있으면 설치 명령을 보인다. 에이전트 등록도 그 명령이 한다 */
function InstallRow({ install, onSaved }: { install?: SetupView['install']; onSaved(m: string): void }) {
  const parts = install ? [
    { ok: install.app, name: t('앱 아이콘', 'App icon') },
    { ok: install.dock, name: 'Dock' },
    { ok: install.service, name: t('백그라운드 서비스', 'Background service') },
  ] : []
  const missing = parts.filter((p) => !p.ok)
  return (
    <Row ok={!!install && !missing.length} optional name={t('이 컴퓨터에 설치', 'Installed on this computer')} sub={t('앱 아이콘 · Dock · 서비스', 'app icon, Dock, service')} ui="이 컴퓨터에 설치"
      action={install && missing.length > 0 && <CopyCommandButton text={install.command} onSaved={onSaved} />}>
      {!install ? t('확인하는 중… ', 'Checking… ')
        : missing.length ? <>{t(`누락: ${missing.map((p) => p.name).join(' · ')}. `, `Missing: ${missing.map((p) => p.name).join(', ')}. `)}{t('터미널에서 ', 'Run ')}<code>{install.command}</code>{t('을 한 번 실행하면 마저 합니다. ', ' once in the terminal to finish. ')}</>
          : t('앱 아이콘(응용 프로그램 · Spotlight · 바탕화면), Dock, 백그라운드 서비스가 있습니다. ', 'App icon (Applications, Spotlight, Desktop), Dock and background service are in place. ')}
      {t('설치 명령은 이 컴퓨터에 깔린 Claude Code · Codex에 이 앱을 등록하는 일도 하고, 이미 된 것은 건너뜁니다.', 'The installer also registers this app with Claude Code and Codex where they are installed, and skips what is already done.')}
    </Row>
  )
}
