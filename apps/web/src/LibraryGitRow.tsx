import { useState } from 'react'
import { agentChatsApi, conceptsApi, type LibraryGitPlan, type RepoInfo } from './api'
import { MergeRefused } from './api/concepts'
import { flash } from './flash'
import { plural, t } from './i18n'
import { SetRow } from './parts/SetRow'
import { Button, TextButton } from './parts/Button'
import { Banner } from './parts/Banner'
import { MERGE_TIP } from './mergeTip'
import { LIBRARY_RID } from '@rw/core'
import type { LibraryRepo } from '@rw/core/contract/library'
import { untangleText, type LibraryStopped } from './librarySync'
import { go } from './router'

/** 펼친 계획에서 종류마다 경로를 하나씩 보이는 수 (나머지는 「외 n개」) */
const SHOW_PATHS = 5

/**
 * 설정 › 라이브러리 관리의 Git 줄 (12/1, #908 후속): git 저장소가 아니면 「git 저장소로 시작」.
 * 누르면 먼저 무엇이 커밋되고 무엇이 빠지는지(PDF 폴더 · 1MB 넘는 파일 · 안의 다른 저장소 · 비밀값으로 보이는 파일 · 맥이 남긴 파일)를 줄 아래에 종류마다 한 줄씩 보이고,
 * 「시작」을 눌러야 만든다. 「시작」은 본 미리보기의 지문(hash: 담을 파일 이름과 빼는 것, 파일 내용은 아님)을 보내고, 그사이 그것이 바뀌었으면 서버가 만들지 않아 미리보기를 다시 받아 보인다.
 * 되돌릴 수 없는 지우기가 아니라 확인 창을 쓰지 않는다 (.agents/design/design-system.md 4절 「확인」). 시작은 원격 · 올리기를 하지 않는다.
 * 저절로 받기가 멈췄으면(stopped) 까닭을 알리고 단추를 둔다 (12/26): GitHub와 갈라졌으면 「합치기」, 합쳤지만 올리지 못했거나 올리지 않은 커밋만 있으면(12/28) 「올리기」.
 * 합치기가 실패하면 까닭 옆의 「에이전트에게 맡기기」가 새 라이브러리 대화에 그 까닭을 보내고 연다 (12/28).
 * 두 단추는 같은 요청을 보낸다: 받을 것이 없으면 서버가 올리기만 한다. 실패하면 줄의 수를 다시 읽는다(onMergeFailed)
 */
export function LibraryGitRow({ loaded, repo, gitMissing, stopped, onStarted, onMerged, onMergeFailed }: { loaded: boolean; repo: RepoInfo | null; gitMissing: boolean; stopped: LibraryStopped; onStarted(message: string): void; onMerged(repo: LibraryRepo): void; onMergeFailed(): void }) {
  const [merging, setMerging] = useState(false)
  const [mergeError, setMergeError] = useState<Error | null>(null)
  const merge = () => {
    setMerging(true); setMergeError(null)
    conceptsApi.mergeLibrary().then(onMerged, (e: Error) => { setMergeError(e); onMergeFailed() }).finally(() => setMerging(false))
  }
  const [handing, setHanding] = useState(false)
  const hand = () => {
    setHanding(true)
    agentChatsApi.create({ rid: LIBRARY_RID, text: untangleText(mergeError!.message), scope: { kind: 'project' } }).then((c) => go({ page: 'agent', id: c.id }), (e: Error) => flash(e.message, undefined, { error: true })).finally(() => setHanding(false))
  }
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState<LibraryGitPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canStart = repo?.state === 'none' && !gitMissing
  /** keep: 시작이 거절된 까닭을 둔 채 미리보기만 다시 받는다 */
  const check = (keep?: string) => {
    setOpen(true); setPlan(null); setError(keep ?? null); setBusy(true)
    conceptsApi.libraryGitPlan().then(setPlan, (e: Error) => setError(keep ? `${keep} ${e.message}` : e.message)).finally(() => setBusy(false))
  }
  const start = () => {
    if (!plan) return
    setBusy(true); setError(null)
    conceptsApi.startLibraryGit(plan.hash).then((done) => {
      setOpen(false); setPlan(null); setBusy(false)
      const note = done.ignoreWritten ? '' : t(' · 그사이 .gitignore가 바뀌어 고치지 않았습니다(빼는 줄은 .git/info/exclude에 있음)', ' · .gitignore changed meanwhile and was not edited (the left-out lines are in .git/info/exclude)')
      onStarted(t(`git 저장소로 시작했습니다 · 파일 ${done.files}개 커밋`, `Started the Git repository · ${plural(done.files, 'file')} committed`) + note)
    }, (e: Error) => check(e.message))
  }
  const close = () => { setOpen(false); setPlan(null); setError(null) }
  const count = (n: number) => t(`${n}개`, String(n))
  const panel = open && (
    <div className="library-git-plan" data-ui="git 저장소로 시작 미리보기">
      {error && <Banner danger>{error}</Banner>}
      {busy && !plan && <div className="set-desc">{t('커밋할 파일을 세는 중…', 'Counting the files to commit…')}</div>}
      {plan && <>
        <div className="library-git-count">{t(`파일 ${plan.files}개를 커밋합니다`, `Commits ${plural(plan.files, 'file')}`)}</div>
        <div className="set-desc">{t('빼는 것 (.gitignore에 적고, 파일은 그대로 둡니다)', 'Left out (listed in .gitignore; the files stay where they are)')}</div>
        <ul className="library-git-groups">
          <PlanGroup label={t(`PDF 폴더 · 파일 ${count(plan.pdfs)}`, `PDF folders · ${plural(plan.pdfs, 'file')}`)} paths={plan.pdfDirs} />
          {plan.big.length > 0 && <PlanGroup label={t(`1MB 넘는 파일 ${count(plan.big.length)}`, `${plural(plan.big.length, 'file')} over 1 MB`)} paths={plan.big} />}
          {plan.repos.length > 0 && <PlanGroup label={t(`안의 다른 저장소 ${count(plan.repos.length)}는 담지 않음`, `${plural(plan.repos.length, 'repository', 'repositories')} inside ${plan.repos.length === 1 ? 'is' : 'are'} not included`)} paths={plan.repos} />}
          {plan.secrets.length > 0 && <PlanGroup label={t(`비밀값으로 보이는 파일 ${count(plan.secrets.length)}`, `${plural(plan.secrets.length, 'file')} that ${plan.secrets.length === 1 ? 'looks' : 'look'} like secrets`)} paths={plan.secrets} />}
          {plan.junk > 0 && <PlanGroup label={t(`맥이 남긴 파일(.DS_Store · ._*) ${count(plan.junk)}`, `${plural(plan.junk, 'file')} left by macOS (.DS_Store, ._*)`)} paths={[]} />}
        </ul>
        {(plan.hidden.length > 0 || plan.review.length > 0) && <ul className="library-git-groups">
          {plan.review.length > 0 && <PlanGroup label={t(`커밋하지만 확인할 파일 ${count(plan.review.length)} (.key는 열쇠 파일일 수 있음)`, `${plural(plan.review.length, 'file')} committed but worth checking (.key may be a key file)`)} paths={plan.review} />}
          {plan.hidden.length > 0 && <PlanGroup label={t(`함께 커밋하는 맨 위 숨김 항목 ${count(plan.hidden.length)}`, `${plural(plan.hidden.length, 'hidden top-level item')} committed too`)} paths={plan.hidden.map((h) => (h.name.endsWith('/') ? t(`${h.name} (파일 ${h.files}개)`, `${h.name} (${plural(h.files, 'file')})`) : h.name))} />}
        </ul>}
        <div className="set-desc">{t('원격에 올리지는 않습니다.', 'Nothing is pushed to a remote.')}</div>
      </>}
      <div className="library-git-actions">
        <Button onClick={close} disabled={busy && !!plan}>{t('취소', 'Cancel')}</Button>
        <Button primary onClick={start} disabled={!plan || busy}>{t('시작', 'Start')}</Button>
      </div>
    </div>
  )
  const push = stopped === 'notPushed' || stopped === 'unpushed'
  // 실패한 뒤 다시 읽은 상태가 멈춤이 아니어도 까닭은 남긴다: 사라지면 된 것처럼 보인다
  const split = (stopped || mergeError) && (
    <div className="library-git-plan" data-ui="라이브러리 갈라짐">
      {stopped && <Banner>{stopped === 'unpushed' ? t('이 컴퓨터에만 있는 커밋이 있어 다른 컴퓨터와 클라우드가 받지 못합니다. 「올리기」를 누르면 GitHub에 올립니다.', 'Some commits are only on this computer, so other computers and the cloud cannot get them. Press "Push" to push them to GitHub.')
        : push ? t('합친 커밋을 아직 GitHub에 올리지 못해 자동 받기가 멈췄습니다. 「올리기」를 누르면 올리고 다시 받습니다.', 'The merged commits are not on GitHub yet, so automatic pulls stopped. Press "Push" to push them and resume.')
        : t('이 컴퓨터와 GitHub에 서로 다른 커밋이 있어 자동 받기가 멈췄습니다. 「합치기」를 누르면 다시 받습니다.', 'This computer and GitHub have different commits, so automatic pulls stopped. Press "Merge" to resume them.')}</Banner>}
      {mergeError && <Banner danger>{mergeError.message}{stopped === 'diverged' && mergeError instanceof MergeRefused && <> <TextButton data-ui="에이전트에게 맡기기" disabled={merging || handing} onClick={hand}>{t('에이전트에게 맡기기', 'Hand to agent')}</TextButton></>}</Banner>}
    </div>
  )
  return (
    <SetRow ui="라이브러리 Git 상태" name="Git" desc={!loaded ? t('Git 상태를 확인하는 중…', 'Checking Git status…') : <GitState repo={repo} />} note={panel || split || undefined}>
      {stopped === 'diverged' && <Button className="nowrap" data-ui="합치기" title={MERGE_TIP()} disabled={merging} onClick={merge}>{merging ? t('합치는 중…', 'Merging…') : t('합치기', 'Merge')}</Button>}
      {push && <Button className="nowrap" data-ui="올리기" title={t('올리기: 이 컴퓨터의 커밋을 GitHub에 올립니다. 그사이 GitHub에 새 커밋이 생겼으면 합쳐서 올립니다', 'Push: push this computer\'s commits to GitHub. If GitHub has new commits by then, they are merged first')} disabled={merging} onClick={merge}>{merging ? t('올리는 중…', 'Pushing…') : t('올리기', 'Push')}</Button>}
      {loaded && gitMissing && <span className="muted nowrap">{t('이 컴퓨터에 git이 없음', 'No Git on this computer')}</span>}
      {loaded && canStart && !open && <Button className="nowrap" data-ui="git 저장소로 시작" onClick={() => check()}>{t('git 저장소로 시작', 'Start Git repository')}</Button>}
    </SetRow>
  )
}

/** 빼는 것 한 종류: 이름과 수 한 줄, 그 아래 경로 5개까지 */
function PlanGroup({ label, paths }: { label: string; paths: string[] }) {
  return (
    <li>
      <span>{label}</span>
      {paths.length > 0 && <ul className="library-git-paths mono">
        {paths.slice(0, SHOW_PATHS).map((f) => <li key={f} title={f}>{f}</li>)}
        {paths.length > SHOW_PATHS && <li className="muted">{t(`외 ${paths.length - SHOW_PATHS}개`, `and ${paths.length - SHOW_PATHS} more`)}</li>}
      </ul>}
    </li>
  )
}

function GitState({ repo }: { repo: RepoInfo | null }) {
  if (!repo) return <>{t('Git 상태를 확인할 수 없습니다.', 'Could not check Git status.')}</>
  // git 밖이면 누가 쓴 문단인지 알 수 없어 에이전트의 고침이 제안으로 온다 (12/1 #904). 다른 저장소 안(inside)이면 그 저장소의 이력으로 가른다
  if (repo.state === 'none') return <>{t('Git 저장소가 아님 · 에이전트가 있던 문단을 고치면 제안으로 옵니다', 'Not a Git repository · Agent edits to existing paragraphs come as suggestions')}</>
  if (repo.state !== 'ok') return <>{t('Git 저장소가 아님', 'Not a Git repository')}</>
  const changed = (repo.dirty ?? 0) + (repo.untracked ?? 0)
  return <>Git · {repo.branch ?? t('브랜치 없음', 'No branch')} · {changed ? t(`커밋하지 않은 파일 ${changed}개`, `${plural(changed, 'uncommitted file')}`) : t('커밋하지 않은 파일 없음', 'No uncommitted files')}
    {repo.upstream ? t(` · 올릴 커밋 ${repo.ahead ?? '?'}개 · 받을 커밋 ${repo.behind ?? '?'}개`, ` · ${repo.ahead ?? '?'} to push · ${repo.behind ?? '?'} to pull`) : t(' · 원격 추적 브랜치 없음', ' · No remote tracking branch')}</>
}
