import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { api, type RepoInfo } from './api'
import { ALL, REPO_PAGE } from './agentChatGroups'
import { relativeTime } from './format'
import { plural, t } from './i18n'
import { repoBehindAhead, SyncButton, useRepoState } from './ProjectInfoPage'
import { useRepoInfo } from './projectQueries'
import { qk } from './queries'
import { go } from './router'
import { Icon } from './icons'
import { Empty } from './parts/Empty'
import { cx } from './parts/cx'
import { IconButton, TextButton } from './parts/Button'
import { SideRow } from './parts/SideRow'

/**
 * 저장소 (12/23, 12/12 22:53 질문 진행, 시안 A): 프로젝트의 저장소는 에이전트 화면의 「저장소」 줄에서(AgentRepoPage),
 * 모든 프로젝트의 표와 앱 저장소는 설정 › 저장소에서(RepoSettings) 본다. 그 전(10/31–12/22)에는 레일의 폴더 아이콘 한 곳이었다.
 * 동기화하기는 이 두 표의 줄에만 두고, 현황과 저장소 쪽은 이리로 오는 링크만 둔다. 이름을 누르면 그 프로젝트의 저장소 쪽(파일 탭)으로
 */
const useProjects = () => useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches

/** 설정 › 저장소로 */
const openAll =() => go({ page: 'settings', part: 'repos' })

/** 표의 틀: 머리줄과 줄들. 설정의 표와 프로젝트 하나의 쪽이 같은 칸을 쓴다 */
function RepoTable({ children }: { children: ReactNode }) {
  return (
    <div className="repos-box">
      <table className="repos-table">
        <thead><tr>
          <th>{t('저장소', 'Repository')}</th><th>{t('브랜치', 'Branch')}</th><th>{t('GitHub와', 'With GitHub')}</th>
          <th>{t('커밋 안 한 변경', 'Uncommitted')}</th><th className="repos-col-when">{t('확인', 'Checked')}</th><th aria-label={t('동기화하기', 'Sync')} />
        </tr></thead>
        {children}
      </table>
    </div>
  )
}

/** 설정 › 저장소: 모든 프로젝트의 표와 「앱」 묶음 (옛 주소 #/repos도 여기) */
export function RepoSettings() {
  const projects = useProjects()
  return (
    <>
      <p className="set-desc">{t('프로젝트마다 GitHub와 같은지 봅니다. 동기화하기는 새 커밋을 받고 이 컴퓨터에만 있는 커밋을 올립니다. 양쪽에 다 새 커밋이 있으면 합치기가 뜹니다.', 'Whether each project matches GitHub. Sync pulls new commits and pushes commits that exist only on this computer. When both sides have new commits, Merge appears.')}</p>
      {!projects ? <p className="muted">{t('읽는 중…', 'Loading…')}</p>
        : <RepoTable>
          <tbody>{projects.length ? projects.map((p) => <RepoRow key={p.id} rid={p.id} title={p.title} />)
            : <tr><td colSpan={6} className="muted">{t('등록한 프로젝트가 없습니다', 'No registered projects')}</td></tr>}</tbody>
          <AppRows />
        </RepoTable>}
    </>
  )
}

/** 에이전트 › 저장소 (#/agent/repo/<프로젝트>): 그 프로젝트의 저장소 하나와 설정의 표로 가는 길 */
export function AgentRepoPage({ project }: { project?: string }) {
  const projects = useProjects()
  const p = projects?.find((x) => x.id === project)
  return (
    <main className="stage full" data-ui="저장소 쪽">
      <section className="pane">
        <div className="scroll">
          <div className="page-body repos-page">
            <h1 className="sr-only">{t('저장소', 'Repository')}</h1>
            {!projects ? <p className="muted">{t('읽는 중…', 'Loading…')}</p>
              : !p ? <Empty>{t('프로젝트를 찾지 못했습니다', 'Project not found')}</Empty>
                : <RepoTable><tbody><RepoRow key={p.id} rid={p.id} title={p.title} /></tbody></RepoTable>}
            <p className="muted repos-more">{t('모든 프로젝트와 앱 저장소', 'All projects and the app repository')} · <TextButton onClick={openAll}>{t('설정 › 동기화 ›', 'Settings › Sync ›')}</TextButton></p>
          </div>
        </div>
      </section>
    </main>
  )
}

/** 받을 ↓ · 올릴 ↑ 커밋 수 */
const arrows = (ba: { behind: number; ahead: number }) => [ba.behind > 0 && `↓${ba.behind}`, ba.ahead > 0 && `↑${ba.ahead}`].filter(Boolean).join(' ')
const differs = (ba: ReturnType<typeof repoBehindAhead>) => !!ba && (ba.behind > 0 || ba.ahead > 0)
const changesOf = (repo: RepoInfo | null | undefined) => (repo?.state === 'ok' ? (repo.dirty ?? 0) + (repo.untracked ?? 0) : 0)

const Same = () => <span><span className="repo-ok">✓</span> {t('같음', 'Same')}</span>

/** 「GitHub와」 칸. turn이 거짓이면 다를 때도 주황 점을 붙이지 않는다 (앱 저장소: 업데이트가 저절로 받는다) */
function Compare({ repo, turn = true }: { repo: RepoInfo | null | undefined; turn?: boolean }) {
  if (repo === undefined) return <span className="muted">…</span>
  if (repo?.state !== 'ok') return <span className="muted">{repo === null ? t('읽지 못함', 'Unreadable') : t('git 저장소 아님', 'Not a git repository')}</span>
  if (!repo.remote) return <span className="muted">{t('원격 없음', 'No remote')}</span>
  const ba = repoBehindAhead(repo)
  if (!ba) return <span className="muted">{t('따라가는 브랜치 없음', 'Not tracking')}</span>
  if (!differs(ba)) return <Same />
  return <span>{turn && <><span className="turn-dot" aria-hidden /> </>}{arrows(ba)}</span>
}

/**
 * 개인 저장소의 「GitHub와」 칸 (2027-01-02): 커밋 수가 아니라 GitHub와 글이 다른 파일 수.
 * 앱은 GitHub 위에 커밋을 따로 만들어 올리므로 이 컴퓨터의 커밋 수(ahead)는 글이 다 올라간 뒤에도 남는다
 */
function CompareFiles({ repo, differs }: { repo: RepoInfo; differs: number | null }) {
  if (!repoBehindAhead(repo)) return <Compare repo={repo} />
  if (differs === null) return <span className="muted">{t('읽지 못함', 'Unreadable')}</span>
  if (!differs) return <Same />
  return <span><span className="turn-dot" aria-hidden /> {t(`다른 파일 ${differs}`, `${plural(differs, 'file')} differ`)}</span>
}

/** 브랜치 · GitHub와 · 커밋 안 한 변경 칸 셋 */
function StateCells({ repo, compare, tip }: { repo: RepoInfo | null | undefined; compare: ReactNode; tip?: string }) {
  const changes = changesOf(repo)
  return <>
    <td>{repo?.state === 'ok' && repo.branch ? <code className="repos-branch" title={repo.branch}>{repo.branch}</code> : <span className="muted">—</span>}</td>
    <td title={tip}>{compare}</td>
    <td>{repo?.state !== 'ok' ? <span className="muted">—</span> : changes > 0 ?t(`${changes}개`, plural(changes, 'change')) : <span className="muted">{t('없음', 'None')}</span>}</td>
  </>
}

const countsTip = (ba: ReturnType<typeof repoBehindAhead>) => ba ? t(`GitHub에 새 커밋 ${ba.behind} · 올리지 않은 커밋 ${ba.ahead}`, `${ba.behind} new on GitHub · ${ba.ahead} unpushed`) : undefined

function RepoRow({ rid, title }: { rid: string; title: string }) {
  const state = useRepoState(api.research(rid), 0)
  const { repo, updateError } = state
  const ok = repo?.state === 'ok'
  const ba = repoBehindAhead(repo)
  return (
    <tr data-ui="저장소 줄" data-ui-item={title}>
      <td className="repos-name"><TextButton strong title={t(`${title} — 저장소 쪽(파일)으로`, `${title}: open its repository (files)`)} onClick={() => go({ page: 'repo', rid })}>{title}</TextButton>
        {updateError && <div className="repo-err">! {updateError}</div>}
        {ok && repo.fetchError && <div className="repo-err" title={repo.fetchDetail}>! {repo.fetchError}</div>}</td>
      <StateCells repo={repo} compare={<Compare repo={repo} />} tip={ba && ba.behind && ba.ahead ? t('양쪽에 새 커밋이 있어 「합치기」로 합칩니다', 'Both sides have new commits; use "Merge"') : countsTip(ba)} />
      <td className="repos-col-when muted">{ok && repo.fetchedAt ? relativeTime(repo.fetchedAt) : '—'}</td>
      <td className="repos-sync">{ok && repo.remote ? <SyncButton state={state} /> : null}</td>
    </tr>
  )
}

/** GitHub와 다른(받거나 올릴 커밋이 있는) 프로젝트 수: 알림 종과 에이전트 사이드바의 「저장소」 줄이 쓴다 */
export function useReposDiffCount(): number {
  const projects = useProjects() ?? []
  const repos = useQueries({ queries: projects.map((p) => ({ queryKey: qk.repo(p.id), queryFn: () => api.research(p.id).repo().catch(() => null), refetchInterval: 60_000 })) })
  return repos.filter((r) => differs(repoBehindAhead(r.data))).length
}

/**
 * 에이전트 사이드바의 「저장소」 줄 (대화 목록 줄 아래). 프로젝트는 고른 대상, 대상이 전체면 지금 연 대화의 프로젝트다.
 * 둘 다 없으면 모든 프로젝트 가운데 다른 것의 수를 보이고 설정 › 저장소를 연다
 */
export function RepoLine({ on, shown, at, chatRid }: { on: boolean; shown?: string; at: string; chatRid?: string }) {
  const projects = useProjects() ?? []
  const p = [shown, at === ALL ? chatRid : at].map((id) => projects.find((x) => x.id === id)).find(Boolean)
  return p ? <ProjectRepoLine on={on} rid={p.id} title={p.title} /> : <AllReposLine on={on} />
}

function ProjectRepoLine({ on, rid, title }: { on: boolean; rid: string; title: string }) {
  const repo = useRepoInfo(api.research(rid)).data
  const ba = repoBehindAhead(repo)
  const state = repo?.state !== 'ok' ? null
    : <span className="ac-repo-state" title={[repo.branch, countsTip(ba)].filter(Boolean).join(' · ')}>
      {repo.branch && <span className="ac-repo-branch">{repo.branch}</span>}
      {ba && <span className={differs(ba) ? 'ac-central-need' : undefined}>{repo.branch && '· '}{differs(ba) ? arrows(ba) : t('같음', 'Same')}</span>}
    </span>
  return <LineButton on={on} state={state} meta={title} open={() => go({ page: 'agent', id: REPO_PAGE, project: rid })} />
}

function AllReposLine({ on }: { on: boolean }) {
  const n = useReposDiffCount()
  return <LineButton on={on} meta={t('모든 프로젝트 · 설정에서 보기', 'All projects, shown in Settings')} open={openAll}
    state={n > 0 ? <span className="ac-central-need" title={t(`GitHub와 다른 프로젝트 ${n}개`, `${plural(n, 'project')} out of sync with GitHub`)}>{t(`다름 ${n}`, `${n} differ`)}</span> : null} />
}

function LineButton({ on, state, meta, open }: { on: boolean; state: ReactNode; meta: string; open(): void }) {
  return (
    <SideRow on={on} data-ui="저장소" title={meta} label={t('저장소', 'Repository')} onClick={open}
      mark={<span className="ac-line-mark ac-outputs-mark" aria-hidden>{Icon.repo}</span>}>
      {state}
    </SideRow>

  )
}

/**
 * 표 아래 「앱」 묶음 (11/8 20:45 질문 진행, 시안 N7ik 4절): 앱 저장소(12/23)와 개인 저장소(피드백 · 공통 규칙) 줄.
 * 앱 저장소는 상태만 보이고, 받기는 설정 › 앱 기본정보의 업데이트가 한다.
 * 피드백 처리 기록은 개인 저장소에서 받는다. 받지 못하면 주황 점과 까닭을 보이고, 동기화하기로 남은 피드백을 올리고 바로 받는다.
 * 둘 다 없는 앱(설치 파일)에는 묶음이 없다
 */
function AppRows() {
  const client = useQueryClient()
  const got = useQuery({ queryKey: qk.personalRepo, queryFn: api.personalRepo, refetchInterval: 60_000 }).data
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!got?.repo && !got?.app) return null
  const { repo, app, lastPull } = got
  const failed = error ?? lastPull?.error ?? null
  const sync = () => {
    setBusy(true); setError(null)
    api.syncPersonalRepo().then((r) => client.setQueryData(qk.personalRepo, r), (e: Error) => setError(e.message)).finally(() => setBusy(false))
  }
  return (
    <tbody className="repos-group">
      <tr className="repos-group-h"><td colSpan={6}>{t('앱', 'App')}</td></tr>
      {app && <tr data-ui="저장소 줄" data-ui-item="앱 저장소">
        <td className="repos-name"><span title={t('이 앱의 코드가 든 저장소. 새 커밋은 앱 업데이트가 받습니다', 'The repository with this app\'s code. App updates pull its new commits')}>{t('앱 저장소', 'App repository')}</span></td>
        <StateCells repo={app} compare={<Compare repo={app} turn={false} />} tip={countsTip(repoBehindAhead(app))} />
        <td className="repos-col-when muted">{app.fetchedAt ? relativeTime(app.fetchedAt) : '—'}</td>
        <td className="repos-sync"><TextButton title={t('설정 › 앱 기본정보의 업데이트로', 'To Update in Settings › About this app')} onClick={() => go({ page: 'settings', part: 'update' })}>{t('업데이트 ›', 'Update ›')}</TextButton></td>
      </tr>}
      {repo && <tr data-ui="저장소 줄" data-ui-item="개인 저장소">
        <td className="repos-name"><span title={t('피드백과 처리 기록 · 공통 규칙이 든 비공개 저장소. 피드백 화면은 여기서 받은 기록을 보입니다', 'The private repository with feedback, handling records and common rules. The feedback screen shows what is pulled here')}>{t('개인 저장소 · 피드백 · 공통 규칙', 'Personal repository · feedback · common rules')}</span>
          {failed && <div className="repo-err">! {t(`받지 못했습니다: ${failed}`, `Could not pull: ${failed}`)}</div>}</td>
        <StateCells repo={repo} compare={failed ? <span><span className="turn-dot" aria-hidden /> {t('받지 못함', 'Could not pull')}</span> : <CompareFiles repo={repo} differs={got.differs} />}
          tip={failed ? t('그래서 피드백 화면의 처리 기록이 늦게 보일 수 있습니다', 'So handling records on the feedback screen can show up late')
            : got.differs ? t(`이 컴퓨터의 글이 GitHub와 다른 파일 ${got.differs}개`, `${plural(got.differs, 'file')} on this computer not the same as on GitHub`) : undefined} />
        <td className="repos-col-when muted">{lastPull ? relativeTime(lastPull.at) : '—'}</td>
        <td className="repos-sync"><IconButton className={cx('repo-sync', busy && 'busy')} disabled={busy} aria-label={busy ? t('동기화하는 중', 'Syncing') : t('동기화하기', 'Sync')}
          title={t('남은 피드백을 올리고 GitHub의 새 처리 기록을 받습니다', 'Push remaining feedback and pull new handling records from GitHub')} data-ui="동기화하기" onClick={sync}>{Icon.sync}</IconButton></td>
      </tr>}
    </tbody>
  )
}
