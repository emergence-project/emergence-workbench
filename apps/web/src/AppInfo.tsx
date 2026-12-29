import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { appFoldersApi, req, type AppFolders, type AppInfo as Info, type BundledBuild } from './api'
import { useAbout, type AboutText } from './aboutLazy'
import { Dialog } from './parts/Dialog'
import { t } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { go, href } from './router'
import { replayTutorial } from './tutorialGuide'
import { Button, IconButton, TextButton } from './parts/Button'


/**
 * 설정 › 앱 기본정보 (10/4 18:17 피드백 "앱 기본정보로 바꾸고, 앱에 대한 버젼관리와 함께 기본정보를 기술해줘"):
 * 이 앱이 무엇이고 어디에 있는지, 지금 버전, 업데이트(받기 · 다시 시작), 업데이트 이력(PR · 버전 · 내용 · 일시, 10/8).
 * 업데이트는 이력 위에 둔다 (10/12 14:31 피드백: 이력이 길어 업데이트 단추가 맨 아래로 밀렸다).
 * 이력의 "소개" 칸은 그 업데이트가 고친 소개 절이다. 소개 버전 기록의 업데이트 번호는 여기 그 줄(pr)로 온다 (10/15 "소개와 업데이트 1대1").
 */
export function AppInfo({ update, pr: focus }: { update?: ReactNode; pr?: number }) {
  const row = useRef<HTMLTableRowElement>(null)
  const [info, setInfo] = useState<Info | null | undefined>(undefined)
  // 소개 글은 이력이 있을 때만 받는다 (설치 파일로 깐 앱에는 이력이 없다)
  const about = useAbout(!!info?.history.length)
  const [bundled, setBundled] = useState<BundledBuild | null>(null)
  /** 펼친 줄 (커밋) */
  const [open, setOpen] = useState<Set<string>>(new Set())
  useEffect(() => {
    req(`/api/app/info${focus ? `?pr=${focus}` : ''}`).then((r) => r.json()).then((b) => { setInfo(b.enabled ? b.info : null); setBundled(b.bundled ?? null) }).catch(() => setInfo(null))
  }, [focus])
  useEffect(() => { if (info && focus) row.current?.scrollIntoView({ block: 'center' }) }, [info, focus])
  // 앱 폴더와 작업 폴더 (12/1 이슈 #880): 설치 파일로 깐 앱은 둘 다 없다
  const client = useQueryClient()
  const folders = useQuery({ queryKey: qk.appFolders, queryFn: appFoldersApi.get, staleTime: 0 }).data
  const [editWork, setEditWork] = useState(false)
  const pr = (n: number) => (info?.remote ? <TextButton className="solo" href={`${info.remote}/pull/${n}`} target="_blank" rel="noreferrer">#{n}</TextButton> : `#${n}`)
  return (
    <div className="app-info" data-ui="앱 기본정보">
      <dl className="props">
        <dt>{t('이름', 'Name')}</dt><dd>{t('Emergence Workbench (연구 작업대, 저장소 emergence-workbench)', 'Emergence Workbench (repository emergence-workbench)')}</dd>
        <dt>{t('하는 일', 'What it does')}</dt><dd>{t('여러 연구의 노트·유도·논문 읽기·할 일을 한 창에서 다루는 이 컴퓨터의 로컬 앱. 연구 파일과 git 저장소가 정본이고, 각자 자기 컴퓨터에서 씁니다', 'A local app on this computer that keeps notes, derivations, paper reading and to-dos for several projects in one window. Research files and git repositories are the source of truth, and everyone runs it on their own computer')}</dd>
        <dt>{t('지금 버전', 'Current version')}</dt><dd>{info ? <><span data-tip={t(`커밋 ${info.version.commit}`, `Commit ${info.version.commit}`)}>{info.version.pr ? <b>{t('업데이트', 'Update')} {pr(info.version.pr)}</b> : <code>{info.version.commit}</code>}</span> · {info.version.date}{info.branch && <span className="muted"> · {info.branch}</span>}</> : info === null && bundled ? <BundledVersion b={bundled} /> : info === null ? <span className="muted">{t('개발용 예제 모드에서는 버전을 따로 보이지 않습니다', 'The version is not shown in sample mode')}</span> : '…'}</dd>
        {!bundled && <><dt>{t('버전 관리', 'Version control')}</dt><dd><span>{t('', 'The main branch of ')}{info?.remote ? <TextButton href={info.remote} target="_blank" rel="noreferrer">{info.remote.replace(/^https:\/\//, '')}</TextButton> : 'GitHub emergence-workbench'}{t('의 main이 정본입니다. ', ' is the source of truth. ')}<span className="muted">{t('새 버전이 main에 합쳐지면 이 컴퓨터는 아래 업데이트로 받습니다.', 'When a new version is merged into main, this computer gets it with the update below.')}</span></span></dd></>}
        <dt>{t('시작하기', 'First steps')}</dt><dd className="tut-replay"><span className="muted">{t('처음 켰을 때의 세 단계 안내 (로그인 · 폴더 · 첫 질문)', 'The three-step guide shown at first launch (sign-in, folder, first question)')}</span><Button data-ui="시작하기 다시 보기" onClick={() => void replayTutorial()}>{t('다시 보기', 'See again')}</Button></dd>
        {/* 폰에는 레일이 없어 앱 문서로 들어가는 길이 여기다 (명세 133) */}
        <dt>{t('앱 문서', 'App docs')}</dt><dd className="tut-replay"><span className="muted">{t('목표 · 명세 · 지침 · 앱 소개', 'Goals, specs, About and guides')}</span><Button data-ui="앱 문서 열기" onClick={() => go({ page: 'docs' })}>{t('열기', 'Open')}</Button></dd>
        {(folders?.app ?? info?.root) && <><dt>{t('앱 폴더', 'App folder')}</dt><dd data-tip={t('이 앱이 도는 폴더입니다. 자동 업데이트가 이 폴더를 바꾸므로 여기서는 고치지 않습니다', 'The folder this app runs from. Automatic updates land here, so nothing is edited in it')}><code>{folders?.app ?? info?.root}</code></dd></>}
        {folders?.app && <WorkFolderRow folders={folders} onEdit={() => setEditWork(true)} />}
        <dt>{t('앱 설정', 'App settings')}</dt><dd><code>~/.config/research-workspace/config.yaml</code></dd>
        {!bundled && <><dt>{t('피드백', 'Feedback')}</dt><dd><code>~/.config/research-workspace/personal/feedback/</code><span className="muted">{t('(개인 저장소를 정했으면 그 사본 안에 두고 올림, 아니면 ', ' (inside the personal repository copy and pushed, if you set one; otherwise ')}<code>~/.config/research-workspace/feedback/</code>{t('에만 남음. 개인 저장소는 설정 › 백업에서 정함)', ' only. Set the personal repository in Settings › Backup)')}</span></dd></>}
      </dl>
      {editWork && folders && <WorkFolderDialog folders={folders} onClose={() => setEditWork(false)} onDone={(v) => { client.setQueryData(qk.appFolders, v); setEditWork(false) }} />}
      {update}
      {info && info.history.length > 0 && (
        <>
          <h3 className="app-info-h" data-toc="3">{t('업데이트 이력', 'Update history')}</h3>
          {about.failed && <p className="muted">{t('소개를 불러오지 못해 「소개」 칸이 비어 있습니다. 새로 고쳐 주세요.', 'Could not load the About text, so the About column is empty. Reload to try again.')}</p>}
          {/* 줄마다 한 줄 높이, 넘치면 "…". 줄을 누르면 그 아래에 전문 (11/9 09:15 진행) */}
          <table className="app-history" data-ui="버전 이력">
            <colgroup><col className="app-history-pr" /><col /><col className="app-history-about" /><col className="app-history-time" /></colgroup>
            <thead><tr><th>{t('업데이트', 'Update')}</th><th>{t('내용', 'Change')}</th><th>{t('소개', 'About')}</th><th>{t('일시', 'Date')}</th></tr></thead>
            <tbody>
              {info.history.map((h) => {
                const on = !!h.pr && h.pr === focus
                const shown = open.has(h.commit) || on
                const toggle = () => setOpen((o) => { const n = new Set(o); if (n.has(h.commit)) n.delete(h.commit); else n.add(h.commit); return n })
                return (
                  <Fragment key={h.commit}>
                    <tr ref={on ? row : undefined} className={`app-history-row${on ? ' on' : ''}${shown ? ' open' : ''}`} tabIndex={0} aria-expanded={shown}
                      title={shown ? undefined : t('눌러 자세히 보기', 'Click for details')}
                      onClick={(e) => { if (!(e.target instanceof Element && e.target.closest('a'))) toggle() }}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() } }}>
                      <td className="muted" data-tip={h.pr ? t(`커밋 ${h.commit}`, `Commit ${h.commit}`) : undefined}>{h.pr ? pr(h.pr) : <code>{h.commit}</code>}</td>
                      <td>{h.title}</td>
                      <td><AboutCell about={about} pr={h.pr} same={h.aboutSame} /></td>
                      <td className="muted app-history-num">{h.time}</td>
                    </tr>
                    {shown && (
                      <tr className="app-history-more" data-ui="업데이트 자세히">
                        <td colSpan={4}>
                          <div>{h.title}</div>
                          <div className="muted">{t('소개', 'About')}: <AboutCell about={about} pr={h.pr} same={h.aboutSame} /></div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

/** 이력 한 줄이 고친 소개 절 (링크), 화면을 바꾸지 않아 그대로 둔 것은 "그대로"와 이유 */
/**
 * 「지금 버전」 of an app installed from an installer (build.json, scripts/bundle-app.mjs).
 * A release build leads with its number in bold and dims the date and commit (12/16 mockup); a test build has no version and stays as before
 */
export function BundledVersion({ b }: { b: BundledBuild }) {
  const date = b.builtAt.slice(0, 10)
  const commit = <code>{b.commit.slice(0, 7)}</code>
  if (!b.version) return <>{t('설치 파일로 깐 앱', 'Installed from an installer')} · {date} · {commit}</>
  return <><b>{b.version}</b> · {t('설치 파일로 깐 앱', 'Installed from an installer')} · <span className="muted">{date} · {commit}</span></>
}

function AboutCell({ about, pr, same }: { about: { text?: AboutText; failed: boolean }; pr?: number; same?: string }) {
  if (pr && !about.text && !about.failed) return <span className="muted">{t('읽는 중…', 'Loading…')}</span>
  const refs = pr && about.text ? about.text.aboutChangesOf(pr) : []
  if (refs.length) return <>{refs.map((x, i) => <span key={i}>{i > 0 && ' · '}<TextButton href={href({ page: 'about', part: x.part, ...(x.anchor && { anchor: x.anchor }) })}>{x.label}</TextButton></span>)}</>
  if (same !== undefined) return <span className="muted" title={same || undefined}>{t('그대로', 'Unchanged')}{same && ` — ${same}`}</span>
  return null
}

/**
 * 작업 폴더 줄 (12/1 이슈 #880): 이 컴퓨터에서 앱 코드를 고치는 개발용 checkout. 중앙 대화 · 앱 터미널이 여기서 시작한다.
 * 적지 않았으면 「없음」, 적었지만 쓸 수 없으면 까닭과 함께 앱 폴더에서 시작한다고 알린다 (내가 볼 것이라 주황 점)
 */
function WorkFolderRow({ folders, onEdit }: { folders: AppFolders; onEdit(): void }) {
  const w = folders.work
  const label = t('작업 폴더 수정', 'Edit work folder')
  return (
    <>
      <dt>{t('작업 폴더', 'Work folder')}</dt>
      <dd data-ui="작업 폴더">
        {w ? <code>{w.path}</code> : <span className="muted">{t('없음', 'None')}</span>}
        {w && !w.ok
          ? <span data-ui="작업 폴더 까닭"><span className="turn-dot" role="img" aria-label={t('확인할 것', 'To check')} />{' '}{t(`${w.reason ?? ''} · 앱 폴더에서 시작합니다`, `${w.reason ?? ''} · starting in the app folder`)}</span>
          : <span className="muted">{w ? t('중앙 대화와 앱 터미널이 여기서 시작합니다', 'The central conversation and the app terminal start here') : t('중앙 대화와 앱 터미널은 앱 폴더에서 시작합니다', 'The central conversation and the app terminal start in the app folder')}</span>}
        {folders.editable && <IconButton sm data-ui="작업 폴더 수정" data-tip={label} aria-label={label} onClick={onEdit}>{Icon.pencil}</IconButton>}
      </dd>
    </>
  )
}

/** 작업 폴더 고치기 창: 절대 경로 하나. 비우고 저장하면 지운다(앱 폴더에서 시작). 폴더를 만들거나 옮기지 않는다 */
function WorkFolderDialog({ folders, onClose, onDone }: { folders: AppFolders; onClose(): void; onDone(v: AppFolders): void }) {
  const [dir, setDir] = useState(folders.work?.path ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setBusy(true); setError('')
    try { onDone(await appFoldersApi.setWork(dir)) } catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false) }
  }
  return (
    <Dialog title={t('작업 폴더', 'Work folder')} onClose={onClose} footer={<>
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || dir.trim() === (folders.work?.path ?? '')} onClick={() => void save()}>{t('저장', 'Save')}</Button>
    </>}>
      <label className="field"><span>{t('이 컴퓨터에서 앱 코드를 고치는 폴더 (절대 경로)', 'The folder on this computer where the app code is edited (absolute path)')}</span>
        <input value={dir} autoFocus placeholder="~/Github/emergence-workbench" onChange={(e) => setDir(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save() }} /></label>
      <p className="set-desc">{t('앱 폴더와 따로 받아 둔 git 저장소여야 합니다. 중앙 대화와 앱 터미널이 여기서 시작합니다(앱을 다시 켠 뒤). 비우고 저장하면 앱 폴더에서 시작합니다. 앱은 이 폴더를 만들거나 옮기거나 지우지 않습니다.', 'It must be a git repository cloned apart from the app folder. The central conversation and the app terminal start here (after the app restarts). Save it empty to start in the app folder. The app never creates, moves or deletes this folder.')}</p>
      {error && <p className="error-text">{error}</p>}
    </Dialog>
  )
}
