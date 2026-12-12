import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { texApi } from './api'
import { onWindows, t } from './i18n'
import { Button, TextButton } from './parts/Button'
import { SetRow } from './parts/SetRow'
import { qk } from './queries'
import { CopyButton } from './SetupChecklist'
import { DIST, texSummary, useTex } from './texStatus'

/**
 * 설정 › LaTeX 맨 위 「TeX」 절 (명세 84, 12/12 사용자 「추천대로 승인」): TeX 종류와 쓰는 곳마다 빠진 것을 보이고, 단추 하나로 빠진 것을 설치한다.
 * 앱은 관리자 권한을 쓰지 않는다: MacTeX처럼 관리자 소유면 터미널에 붙일 명령을 보인다. TeX가 없으면 TinyTeX를 내 폴더에 받는다.
 */
export function TexSection({ onSaved }: { onSaved(message: string): void }) {
  const qc = useQueryClient()
  const tex = useTex()
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState(false)
  const s = tex.data
  const job = s?.job ?? null
  const running = job?.state === 'running'

  const install = async () => {
    setBusy(true)
    setLog(false)
    try { qc.setQueryData(qk.tex, await texApi.install()) } catch (e) { onSaved((e as Error).message) } finally { setBusy(false) }
  }
  const check = () => { void tex.refetch(); void qc.invalidateQueries({ queryKey: qk.setup }) }

  const action = !s ? null
    : running ? <Button disabled>{t('설치하는 중…', 'Installing…')}</Button>
    : s.install === 'tinytex' ? <Button primary disabled={busy} onClick={() => void install()}>{t('TinyTeX 설치', 'Install TinyTeX')}</Button>
    : s.install === 'app' && s.packages.length ? <Button primary disabled={busy} onClick={() => void install()}>{t(`누락 ${s.packages.length}개 설치`, `Install ${s.packages.length} missing`)}</Button>
    : <Button disabled={tex.isFetching} onClick={check}>{t('다시 확인', 'Check again')}</Button>

  return (
    <section id="latex-tex" data-ui="TeX">
      <div className="sec-head">
        <h2>TeX</h2><span className="count">{s ? texSummary(s) : tex.error ? tex.error.message : '…'}</span><span className="sp" />
        {action}
      </div>
      {s && s.found && (
        <div className="set-rows">
          {s.uses.map((u) => (
            <SetRow key={u.key} ui="TeX 쓰는 곳" item={u.key} name={u.label}
              desc={u.missing.length ? <span className="tex-missing">{u.missing.map((m) => <code key={m}>{m.replace(/\.sty$/, '')}</code>)}</span> : t('다 있음', 'All present')} />
          ))}
        </div>
      )}
      {running && job && (
        <div className="tex-progress" data-ui="TeX 설치 진행">
          <progress value={job.total ? job.done : undefined} max={job.total || undefined} />
          <div className="tex-progress-line">
            {job.stage === 'tinytex' ? t('TinyTeX 받는 중', 'Downloading TinyTeX')
              : job.stage === 'self-update' ? t('tlmgr 업데이트 중', 'Updating tlmgr')
              : job.stage === 'check' ? t('다시 찾는 중', 'Checking again')
              : t('설치하는 중', 'Installing')}
            {job.total > 0 && <span className="muted"> {job.done} / {job.total}</span>}
          </div>
          {job.log.length > 0 && <pre className="tex-pre">{job.log.slice(-2).join('\n')}</pre>}
          <p className="muted tex-note">{t('다른 화면으로 가도 설치는 이어집니다.', 'Installing continues if you leave this screen.')}</p>
        </div>
      )}
      {!running && job?.state === 'done' && job.message && <p className="tex-result">{job.message}</p>}
      {!running && job?.state === 'failed' && (
        <div className="banner danger tex-result" data-ui="TeX 설치 실패">
          {job.message} <TextButton onClick={() => setLog((x) => !x)}>{log ? t('로그 닫기', 'Hide log') : t('로그 보기', 'Show log')}</TextButton>
        </div>
      )}
      {!running && log && job && <pre className="tex-pre tex-log">{job.log.join('\n')}</pre>}
      {s && !running && s.install === 'admin' && s.command && (
        <div className="tex-admin" data-ui="TeX 관리자 명령">
          <p className="tex-note">{t(`${s.dist ? DIST[s.dist] : 'TeX'}는 관리자 권한으로 설치합니다. 터미널에 아래 명령을 붙이고 Mac 비밀번호를 넣은 뒤 「다시 확인」을 누르세요.`, `${s.dist ? DIST[s.dist] : 'TeX'} installs with admin rights. Paste this command into Terminal, enter your Mac password, then press Check again.`)}</p>
          <div className="tex-command"><code>{s.command}</code><CopyButton text={s.command} onSaved={onSaved} /></div>
        </div>
      )}
      {s && !running && s.install === 'tinytex' && (
        <p className="tex-note">{t('원고 · 노트를 PDF로 만들 때 필요합니다. 앱이 TinyTeX를 받아 내 폴더(~/Library/TinyTeX)에 둡니다. 관리자 권한은 필요 없습니다. 이어서 서식에 누락된 패키지를 설치합니다.', 'Needed to make PDFs of manuscripts and notes. The app downloads TinyTeX into your folder (~/Library/TinyTeX). No admin rights needed. It then installs the packages the templates miss.')}</p>
      )}
      {s && !running && s.install === 'manual' && (s.packages.length > 0 || !s.found) && (
        <p className="tex-note">{onWindows
          ? t('MiKTeX나 TeX Live의 꾸러미 관리자로 누락된 것을 설치한 뒤 「다시 확인」을 누르세요.', 'Install the missing items with the MiKTeX or TeX Live package manager, then press Check again.')
          : t('이 TeX에는 tlmgr가 없어 앱이 설치하지 못합니다. TeX의 꾸러미 관리자로 누락된 것을 설치한 뒤 「다시 확인」을 누르세요.', 'This TeX has no tlmgr, so the app cannot install. Install the missing items with your TeX package manager, then press Check again.')}</p>
      )}
      {s && !running && s.install === 'app' && s.packages.length > 0 && !job && (
        <p className="muted tex-note">{t('설치한 꾸러미는 이 컴퓨터의 TeX 폴더에 남습니다. 인터넷에서 받습니다.', 'Installed packages stay in this computer\'s TeX folder. They are downloaded from the internet.')}</p>
      )}
    </section>
  )
}
