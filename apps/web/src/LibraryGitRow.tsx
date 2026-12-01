import { useState } from 'react'
import { conceptsApi, type LibraryGitPlan, type RepoInfo } from './api'
import { plural, t } from './i18n'
import { SetRow } from './SetRow'

/** 펼친 계획에 경로를 하나씩 보이는 큰 파일 수 (나머지는 「외 n개」) */
const SHOW_BIG = 5

/**
 * 설정 › 라이브러리 관리의 Git 줄 (12/1, #908 후속): git 저장소가 아니면 「git 저장소로 시작」.
 * 누르면 먼저 무엇이 커밋되고 무엇이 빠지는지(pdfs/ · 1MB 넘는 파일) 줄 아래에 펼쳐 보이고, 「시작」을 눌러야 만든다.
 * 되돌릴 수 없는 지우기가 아니라 확인 창을 쓰지 않는다 (docs/design-system.md 4절 「확인」). 원격 · 올리기는 하지 않는다
 */
export function LibraryGitRow({ loaded, repo, gitMissing, onStarted }: { loaded: boolean; repo: RepoInfo | null; gitMissing: boolean; onStarted(message: string): void }) {
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState<LibraryGitPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canStart = repo?.state === 'none' && !gitMissing
  const check = () => {
    setOpen(true); setPlan(null); setError(null); setBusy(true)
    conceptsApi.libraryGitPlan().then(setPlan, (e: Error) => setError(e.message)).finally(() => setBusy(false))
  }
  const start = () => {
    setBusy(true); setError(null)
    conceptsApi.startLibraryGit().then((done) => {
      setOpen(false); setPlan(null)
      onStarted(t(`git 저장소로 시작했습니다 · 파일 ${done.files}개 커밋`, `Started the Git repository · ${plural(done.files, 'file')} committed`))
    }, (e: Error) => setError(e.message)).finally(() => setBusy(false))
  }
  const close = () => { setOpen(false); setPlan(null); setError(null) }
  const panel = open && (
    <div className="library-git-plan" data-ui="git 저장소로 시작 미리보기">
      {busy && !plan && <div className="set-desc">{t('커밋할 파일을 세는 중…', 'Counting the files to commit…')}</div>}
      {plan && <>
        <div className="set-desc">{t(`파일 ${plan.files}개를 커밋합니다 · 빼는 것: pdfs/${plan.pdfs ? ` (파일 ${plan.pdfs}개)` : ''}와 1MB 넘는 파일 ${plan.big.length}개`,
          `Commits ${plural(plan.files, 'file')} · Left out: pdfs/${plan.pdfs ? ` (${plural(plan.pdfs, 'file')})` : ''} and ${plural(plan.big.length, 'file')} over 1 MB`)}</div>
        {plan.big.length > 0 && <ul className="library-git-big mono">
          {plan.big.slice(0, SHOW_BIG).map((f) => <li key={f} title={f}>{f}</li>)}
          {plan.big.length > SHOW_BIG && <li className="muted">{t(`외 ${plan.big.length - SHOW_BIG}개`, `and ${plan.big.length - SHOW_BIG} more`)}</li>}
        </ul>}
        <div className="set-desc">{t('빼는 것은 .gitignore에 적습니다. 원격에 올리지는 않습니다.', 'Left-out files are listed in .gitignore. Nothing is pushed to a remote.')}</div>
      </>}
      {error && <div className="banner danger">{error}</div>}
      <div className="library-git-actions">
        <button className="btn" onClick={close} disabled={busy && !!plan}>{t('취소', 'Cancel')}</button>
        <button className="btn primary" onClick={start} disabled={!plan || busy}>{t('시작', 'Start')}</button>
      </div>
    </div>
  )
  return (
    <SetRow ui="라이브러리 Git 상태" name="Git" desc={!loaded ? t('Git 상태를 확인하는 중…', 'Checking Git status…') : <GitState repo={repo} />} note={panel || undefined}>
      {loaded && gitMissing && <span className="muted nowrap">{t('이 컴퓨터에 git이 없음', 'No Git on this computer')}</span>}
      {loaded && canStart && !open && <button className="btn nowrap" data-ui="git 저장소로 시작" onClick={check}>{t('git 저장소로 시작', 'Start Git repository')}</button>}
    </SetRow>
  )
}

function GitState({ repo }: { repo: RepoInfo | null }) {
  if (!repo) return <>{t('Git 상태를 확인할 수 없습니다.', 'Couldn\'t check Git status.')}</>
  // git 밖이면 누가 쓴 문단인지 알 수 없어 에이전트의 고침이 제안으로 온다 (12/1 #904). 다른 저장소 안(inside)이면 그 저장소의 이력으로 가른다
  if (repo.state === 'none') return <>{t('Git 저장소가 아님 · 에이전트가 있던 문단을 고치면 제안으로 옵니다', 'Not a Git repository · Agent edits to existing paragraphs come as suggestions')}</>
  if (repo.state !== 'ok') return <>{t('Git 저장소가 아님', 'Not a Git repository')}</>
  const changed = (repo.dirty ?? 0) + (repo.untracked ?? 0)
  return <>Git · {repo.branch ?? t('브랜치 없음', 'No branch')} · {changed ? t(`커밋하지 않은 파일 ${changed}개`, `${plural(changed, 'uncommitted file')}`) : t('커밋하지 않은 파일 없음', 'No uncommitted files')}
    {repo.upstream ? t(` · 올릴 커밋 ${repo.ahead ?? '?'}개 · 받을 커밋 ${repo.behind ?? '?'}개`, ` · ${repo.ahead ?? '?'} to push · ${repo.behind ?? '?'} to pull`) : t(' · 원격 추적 브랜치 없음', ' · No remote tracking branch')}</>
}
