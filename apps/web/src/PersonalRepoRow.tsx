import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { githubRepos, req, setupApi, type GitHubRepoItem, type SetupView } from './api'
import { flash } from './flash'
import { Icon } from './icons'
import { t } from './i18n'
import { Button, IconButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { SetRow } from './parts/SetRow'
import { qk } from './queries'

/** 설정 › 백업의 「개인 저장소」 줄 (명세 161, 그 전에는 계정 › 연결). 설치판은 계정 저장소가 대신하므로 부르는 쪽이 그리지 않는다 */
export function PersonalRepoRow() {
  const client = useQueryClient()
  const s = useQuery({ queryKey: qk.setup, queryFn: setupApi.get }).data
  const github = useQuery({ queryKey: qk.githubRepos, queryFn: githubRepos }).data
  const [open, setOpen] = useState(false)
  const remote = s?.personal.remote
  return <>
    <SetRow ui="개인 저장소" name={t('개인 저장소', 'Personal repository')}
      desc={!s ? t('읽는 중…', 'Reading…')
        : remote ? <><code>{remote}</code>{s.personal.active ? '. ' : t('. 앱을 다시 시작하면 받아 둡니다. ', '. It is cloned the next time the app restarts. ')}{t('피드백과 설정 백업을 이 비공개 저장소에 올립니다.', 'Feedback and settings backups are pushed to this private repository.')}</>
          : t('없음. 피드백과 설정 백업이 이 컴퓨터에만 남습니다. 비공개 저장소를 정하면 거기에 올립니다.', 'None. Feedback and settings backups stay on this computer only. Choose a private repository to push them there.')}>
      {remote ? <IconButton data-tip={t('수정', 'Edit')} aria-label={t('개인 저장소 수정', 'Edit personal repository')} onClick={() => setOpen(true)}>{Icon.pencil}</IconButton>
        : <Button disabled={!s} onClick={() => setOpen(true)}>{t('정하기', 'Choose')}</Button>}
    </SetRow>
    {open && s && <PersonalDialog init={remote ?? ''} repos={github?.ok ? github.repos : []} onClose={() => setOpen(false)} onDone={(v) => {
      client.setQueryData(qk.setup, v); setOpen(false)
      if (v.personal.restarting) { flash(t('개인 저장소를 저장했습니다. 받아 오려고 앱을 다시 시작합니다', 'Personal repository saved. The app restarts to download it')); void reloadAfterRestart() }
      else flash(v.personal.remote ? t('개인 저장소를 저장했습니다', 'Personal repository saved') : t('개인 저장소를 뺐습니다', 'Personal repository removed'))
    }} />}
  </>
}

/** 서버가 꺼졌다가(최대 15초 기다림) 다시 답하면 화면을 새로 읽는다. 2분이 지나면 그만둔다 */
async function reloadAfterRestart(): Promise<void> {
  const up = async () => { try { return (await req('/api/app/status')).ok } catch { return false } }
  const wait = () => new Promise((r) => setTimeout(r, 1000))
  for (let i = 0; i < 15 && await up(); i++) await wait()
  for (let i = 0; i < 120; i++) { if (await up()) { location.reload(); return } await wait() }
}

/**
 * 개인 저장소 고르기 (10/22 피드백 "주소를 적기보다 마우스로 고르거나, 없으면 바로 만들 수 있게"):
 * GitHub 로그인으로 받은 내 비공개 저장소 중에서 누르거나, 새 비공개 저장소를 만든다. 주소를 직접 적는 칸은 아래에 남긴다
 */
function PersonalDialog({ init, repos, onClose, onDone }: { init: string; repos: GitHubRepoItem[]; onClose(): void; onDone(v: SetupView): void }) {
  const [remote, setRemote] = useState(init)
  const [name, setName] = useState('workbench-private')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const own = repos.filter((r) => r.private && !r.registeredId)
  const call = async (f: () => Promise<SetupView>) => {
    setBusy(true); setError('')
    try { onDone(await f()) } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  const save = (value: string) => call(() => setupApi.setPersonal({ remote: value }))
  return (
    <Dialog title={t('개인 저장소', 'Personal repository')} onClose={onClose} footer={<>
      {init && <Button disabled={busy} onClick={() => void save('')}>{t('제거', 'Remove')}</Button>}
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !remote.trim()} onClick={() => void save(remote)}>{t('저장', 'Save')}</Button>
    </>}>
      <p className="setup-desc">{t('피드백과 설정 백업을 올릴 비공개 저장소입니다. 공개 저장소는 받지 않습니다. 앱을 다시 시작하면 받아 둡니다.', 'A private repository for feedback and settings backups. Public repositories are refused. The app clones it on the next restart.')}</p>
      {own.length > 0 && <>
        <div className="setup-pick-h">{t('내 비공개 저장소에서 고르기', 'Pick one of your private repositories')}</div>
        <div className="setup-pick" data-ui="개인 저장소 고르기">
          {own.map((r) => <button key={r.url} type="button" className={`setup-pick-row${remote === r.url ? ' on' : ''}`} onClick={() => setRemote(r.url)}>
            <span><span className="muted">{r.owner} /</span> {r.name}</span>{r.description && <span className="muted setup-pick-desc">{r.description}</span>}
          </button>)}
        </div>
      </>}
      <div className="setup-pick-h">{t('새로 만들기', 'Create a new one')}</div>
      <div className="setup-create" data-ui="개인 저장소 만들기">
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('새 저장소 이름', 'New repository name')} />
        <Button disabled={busy || !name.trim()} onClick={() => void call(() => setupApi.createPersonal({ name }))}>{t('비공개로 만들기', 'Create as private')}</Button>
      </div>
      <label className="field"><span>{t('또는 주소 적기', 'Or enter an address')}</span>
        <input value={remote} placeholder="https://github.com/name/my-workbench-private" onChange={(e) => setRemote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && remote.trim()) void save(remote) }} /></label>
      {error && <p className="error-text">{error}</p>}
    </Dialog>
  )
}
