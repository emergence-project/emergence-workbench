import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { accountApi, githubProject, githubRepos, inspectFolder, pickFolder, type GitHubRepoItem } from './api'
import { askPassword } from './appPassword'
import { homeShort } from './EnvNetwork'
import { relativeTime } from './format'
import { locale, pickFolderLabel, t } from './i18n'
import { repoAddress, type Source } from './newProject'
import { Button, TextButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { usePhone } from './phoneLayout'
import { qk } from './queries'

/** 저장소를 고친 때: 올해면 "어제", "9/21", 해가 다르면 "2025. 12. 1." */
function updatedLabel(iso: string): string {
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return ''
  const d = new Date(ms)
  return d.getFullYear() === new Date().getFullYear() ? relativeTime(ms) : t(`${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`, d.toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }))
}
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** GitHub 저장소 한 줄: 주인/이름, 비공개, 고친 때, 설명. 등록한 것은 「등록됨」으로 고를 수 없다 */
function RepoRow({ r, picked, project, onPick }: { r: GitHubRepoItem; picked: boolean; /** 이미 프로젝트가 있다 (고른 뒤에 안다) */ project: boolean; onPick(): void }) {
  const done = !!r.registeredId
  const mark = done ? t('등록됨', 'Added') : r.localPath ? t('이 컴퓨터에 있음', 'On this computer') : picked && project ? t('프로젝트 있음', 'Has a project') : ''
  return (
    <button type="button" className={`repo-row${picked ? ' on' : ''}`} disabled={done} onClick={onPick} data-ui="저장소 줄" data-ui-item={`${r.owner}/${r.name}`} aria-pressed={picked}>
      <span className="repo-main">
        <span className="repo-name"><span className="repo-owner">{r.owner}/</span>{r.name}</span>
        {r.private && <span className="soon">{t('비공개', 'Private')}</span>}
        <span className="repo-when">{updatedLabel(r.updatedAt)}</span>
      </span>
      {r.description && <span className="repo-desc">{r.description}</span>}
      {mark && <span className="repo-mark">{mark}</span>}
    </button>
  )
}

/** 로그인하지 않았을 때: 앱 안에서 바로 로그인한다. 코드를 GitHub 쪽에 넣고 승인하면 목록이 저절로 온다 (account 알림이 githubRepos를 다시 읽는다) */
function SignIn({ reason }: { reason: string }) {
  const client = useQueryClient()
  const account = useQuery({ queryKey: qk.account, queryFn: accountApi.get }).data
  const [error, setError] = useState('')
  const pending = account?.pending
  const login = () => askPassword({
    title: t('GitHub로 로그인할까요?', 'Sign in with GitHub?'), ok: t('로그인', 'Sign in'), kept: t('로그인하지 않았습니다.', 'You were not signed in.'),
    hint: t('다음 화면에 코드가 나옵니다. 그 코드를 GitHub에 넣고 승인합니다.', 'A code shows next. Enter it on GitHub and approve.'),
    run: async (password) => { client.setQueryData(qk.account, await accountApi.login(password)) },
  }).catch((e: unknown) => setError(messageOf(e)))
  if (pending) return (
    <div className="np-msg" data-ui="GitHub 로그인 코드">
      <b>{t('이 코드를 GitHub에 넣고 승인하세요', 'Enter this code on GitHub and approve')}</b>
      <code className="setup-code">{pending.userCode}</code>
      <TextButton href={pending.uri} target="_blank" rel="noreferrer">{t('GitHub 로그인 쪽 열기', 'Open the GitHub sign-in page')}</TextButton>
      <Button sm onClick={() => void accountApi.cancel().then((v) => client.setQueryData(qk.account, v), (e: unknown) => setError(messageOf(e)))}>{t('취소', 'Cancel')}</Button>
    </div>
  )
  // 로그인했는데도 목록을 읽지 못했으면(연결) 그 까닭
  const signed = !!account?.github
  return (
    <div className="np-msg" data-ui="목록 안내">
      <b>{signed ? t('저장소 목록을 읽지 못했습니다', 'Could not read the repository list') : t('GitHub에 로그인하면 내 저장소가 여기에 보입니다', 'Sign in with GitHub to see your repositories here')}</b>
      <span className="muted">{signed ? reason : t('공개 저장소는 로그인하지 않아도 주소로 받을 수 있습니다', 'Public repositories can be cloned by address without signing in')}</span>
      {signed
        ? <Button onClick={() => void client.invalidateQueries({ queryKey: qk.githubRepos })}>{t('다시 읽기', 'Reload')}</Button>
        : <Button data-ui="GitHub로 로그인" disabled={!account} onClick={() => void login()}>{t('GitHub로 로그인', 'Sign in with GitHub')}</Button>}
      {(error || account?.error) && <span className="error-text" role="alert">{error || account?.error}</span>}
    </div>
  )
}

/**
 * 저장소 고르기 (명세 171): 새 프로젝트 창 위에 뜨는 작은 창. 이름으로 찾기와 주소 붙여 넣기가 한 칸이다.
 * 여기서는 고르기만 한다. 받는 것은 마지막에 프로젝트를 만들 때다. 이미 받아 둔 저장소는 그 폴더를 쓴다
 */
export function RepoPick({ pc, parent: start, home, onClose, onPick }: { pc: string; parent?: string; home?: string; onClose(): void; onPick(source: Source): void }) {
  const repos = useQuery({ queryKey: qk.githubRepos, queryFn: githubRepos }).data
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<string>()
  const [moved, setMoved] = useState<string>()
  const [typing, setTyping] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const phone = usePhone()
  const parent = moved ?? start ?? repos?.parent ?? ''
  const short = (p: string) => (home ? homeShort(home, p) : p)

  const all = repos?.ok ? repos.repos : []
  const at = repoAddress(q), word = (at ? `${at.owner}/${at.name}` : q.trim()).toLowerCase()
  const found = all.filter((r) => `${r.owner}/${r.name} ${r.description}`.toLowerCase().includes(word))
  const listed = at && all.some((r) => `${r.owner}/${r.name}`.toLowerCase() === word)
  // 목록에 없는 주소: 다른 사람의 저장소
  const outside: GitHubRepoItem[] = at && !listed && (!found.length || q.includes('github.com')) ? [{ owner: at.owner, name: at.name, url: `https://github.com/${at.owner}/${at.name}`, private: false, updatedAt: '', description: t('목록에 없는 저장소입니다. 이 주소에서 받습니다.', 'Not in the list. It is cloned from this address.') }] : []
  const rows = [...outside, ...found]
  const now = rows.find((r) => r.url === picked)
  // 고른 저장소에 프로젝트가 이미 있는지 받기 전에 묻는다
  const asked = useQuery({ queryKey: [...qk.githubRepos, 'project', now?.url], queryFn: () => githubProject(now!.url).catch(() => ({ asked: false as const })), enabled: !!now && !now.localPath, staleTime: 60_000 })
  const project = asked.data?.asked ? asked.data.project : null

  const write = (v: string) => {
    setQ(v); setError('')
    // 주소를 붙여 넣으면 그 저장소를 바로 고른다
    const a = v.includes('github.com') ? repoAddress(v) : null
    setPicked(a ? all.find((r) => `${r.owner}/${r.name}`.toLowerCase() === `${a.owner}/${a.name}`.toLowerCase())?.url ?? `https://github.com/${a.owner}/${a.name}` : undefined)
  }
  const finder = async () => {
    if (phone) return setTyping(true)
    try { const r = await pickFolder(parent || undefined); if (r.path) setMoved(r.path) } catch (e) { setError(messageOf(e)); setTyping(true) }
  }
  const choose = async () => {
    if (!now) return
    const repo = `${now.owner}/${now.name}`
    setBusy(true); setError('')
    try {
      if (now.localPath) return onPick({ kind: 'folder', ins: await inspectFolder(now.localPath), repo })
      const a = asked.data ?? (await asked.refetch()).data
      onPick({ kind: 'repo', url: now.url, repo, parent: parent.trim(), ...(a?.asked && a.project && { found: a.project }) })
    } catch (e) { setError(messageOf(e)) } finally { setBusy(false) }
  }
  const signedOut = repos && !repos.ok
  return (
    <Dialog title={t('저장소 고르기', 'Choose a repository')} ui="저장소 고르기" className="topic-dialog np-dialog np-repo" band={{ pc, sub: t('새 프로젝트 · 폴더', 'New project · Folder') }} onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary data-ui="저장소 고르기 버튼" disabled={!now || !!now.registeredId || busy || (!now.localPath && !parent.trim())} onClick={() => void choose()}>{busy ? t('확인하는 중…', 'Checking…') : t('고르기', 'Choose')}</Button>
    </>}>
      <label className="reg-search" data-ui="저장소 찾기">
        <input autoFocus value={q} onChange={(e) => write(e.target.value)} placeholder={signedOut ? t('GitHub 주소', 'GitHub address') : t('저장소 이름 또는 GitHub 주소', 'Repository name or GitHub address')} aria-label={t('저장소 이름 또는 GitHub 주소', 'Repository name or GitHub address')} />
        {repos?.ok && <span className="muted">{outside.length && rows.length === 1 ? t('주소', 'Address') : t(`${rows.length}개`, `${rows.length}`)}</span>}
      </label>
      <div className="repo-list" data-ui="GitHub 저장소 목록">
        {!repos ? <p className="np-msg muted" role="status">{t('GitHub 저장소 목록을 읽는 중…', 'Loading GitHub repositories…')}</p>
          : signedOut && !rows.length ? <SignIn reason={repos.reason} />
          : rows.length ? rows.map((r) => <RepoRow key={r.url} r={r} picked={r.url === picked} project={!!project} onPick={() => { setError(''); setPicked(r.url === picked ? undefined : r.url) }} />)
          : <p className="np-msg muted">{t('찾는 이름의 저장소가 없습니다. 다른 사람의 저장소는 GitHub 주소를 붙여 넣으세요.', 'No repository with that name. For someone else\'s repository, paste its GitHub address.')}</p>}
      </div>
      {now?.localPath ? <p className="muted reg-hint">{t(`이미 받아 둔 ${short(now.localPath)} 폴더를 그대로 씁니다. 다시 받지 않습니다.`, `Uses the ${short(now.localPath)} folder already on this computer. It is not cloned again.`)}</p>
        : now && <label className="td-f" data-ui="받을 폴더">
          <span className="td-lab"><span>{t('받을 폴더', 'Clone into')}</span></span>
          <span className="reg-pathrow">
            <input className="td-in mono" readOnly={!typing} value={typing ? parent : `${short(parent)}/${now.name}`} title={`${parent}/${now.name}`} onChange={(e) => setMoved(e.target.value)} />
            {!typing && <Button type="button" data-ui="Finder에서 고르기" onClick={() => void finder()}>{phone ? t('바꾸기', 'Change') : pickFolderLabel()}</Button>}
          </span>
        </label>}
      {error && <p className="error-text reg-hint" role="alert">{error}</p>}
    </Dialog>
  )
}
