import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { githubRepos, newProject, pickFolder, req, type GitHubRepoItem, type GitHubRepoList } from './api'
import { homeShort } from './EnvNetwork'
import { FolderIcon } from './fileIcons'
import { AddRow } from './parts/AddRow'
import { Dialog } from './parts/Dialog'
import { MoreMenu } from './parts/MoreMenu'
import { LowSetRow } from './parts/SetRow'
import { PreamblePicker, type Inspection, type LibraryPreamble } from './dialogs'
import { relativeTime } from './format'
import { usePhone } from './phoneLayout'
import { RecentlyRemoved } from './projectRemove'
import { locale, pickFolderLabel, t } from './i18n'
import { go, type RegisterDraft } from './router'
import { Empty } from './parts/Empty'
import { Button, TextButton } from './parts/Button'

/** 만든 뒤에 할 일 (명세 171): agent = 주 대화를 열어 인터뷰, self = 프로젝트 고치기 창. 없으면 그 프로젝트만 연다 (시작하기 · 제안 카드 · 되돌리기) */
export type MadeWith = 'agent' | 'self'

/** 저장소를 고친 때: 올해면 "어제", "9/21", 해가 다르면 "2025. 12. 1." */
function updatedLabel(iso: string): string {
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return ''
  const d = new Date(ms)
  return d.getFullYear() === new Date().getFullYear() ? relativeTime(ms) : t(`${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`, d.toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }))
}

/** GitHub 저장소 한 줄: 이름, 주인, 비공개, 설명, 고친 때. 등록한 것은 "등록됨"으로 고를 수 없다 */
function RepoRow({ r, picked, onPick }: { r: GitHubRepoItem; picked: boolean; onPick(): void }) {
  const done = !!r.registeredId
  return (
    <button type="button" className={`repo-row${picked ? ' on' : ''}`} disabled={done} onClick={onPick}
      data-ui="저장소 줄" data-ui-item={`${r.owner}/${r.name}`} aria-pressed={picked}>
      <span className="repo-main">
        <span className="repo-name"><span className="repo-owner">{r.owner} /</span> {r.name}</span>
        {r.private && <span className="soon">{t('비공개', 'Private')}</span>}
        <span className="repo-when">{updatedLabel(r.updatedAt)}</span>
      </span>
      {r.description && <span className="repo-desc">{r.description}</span>}
      {done ? <span className="repo-mark">{t('등록됨', 'Added')}</span> : r.localPath ? <span className="repo-mark">{t('이 컴퓨터에 있음', 'On this computer')}</span> : null}
    </button>
  )
}

/** 폴더 이름 (경로의 끝) */
const nameOf = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p
/** 한글 조합을 끝내는 Enter는 보내지 않는다 (조합 중 Enter가 두 번 들어오는 브라우저가 있다) */
const enter = (e: KeyboardEvent, ok: boolean, run: () => void) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && ok) run() }
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))
const post = async <T,>(url: string, body: unknown): Promise<T> => {
  const res = await req(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const got = await res.json()
  if (!res.ok) throw new Error(got.error)
  return got
}

/** GitHub에서 받기: 등록 창 안의 한 화면. 저장소를 고르면 이 컴퓨터로 받아 온 뒤 그 폴더로 돌아간다. 이미 받아 둔 저장소는 받지 않고 그 폴더를 쓴다 */
function GitHubPick({ parent: start, onBack, onClose, onFolder }: { parent?: string; onBack(): void; onClose(): void; onFolder(path: string): void }) {
  const [repos, setRepos] = useState<GitHubRepoList | null>(null)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<GitHubRepoItem | null>(null)
  const [url, setUrl] = useState('')
  /** 목록을 읽는 사이 주소 칸에 들어갔다: 목록이 와도 커서를 찾기 칸으로 옮기지 않는다 */
  const [writing, setWriting] = useState(false)
  const [parent, setParent] = useState(start ?? '')
  const [cloning, setCloning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 내 저장소 목록 (gh 또는 맥의 git 로그인). 못 읽으면 주소 칸과 한 줄 안내
  useEffect(() => {
    githubRepos().then((l) => { setRepos(l); setParent((cur) => cur || l.parent) })
      .catch((e: Error) => setRepos({ ok: false, reason: e.message, parent: '' }))
  }, [])
  const shown = useMemo(() => {
    if (!repos?.ok) return []
    const q = query.trim().toLowerCase()
    return q ? repos.repos.filter((r) => `${r.owner}/${r.name} ${r.description}`.toLowerCase().includes(q)) : repos.repos
  }, [repos, query])
  const source = picked?.url ?? url.trim()
  const canClone = !cloning && !!source && !!parent.trim()
  const clone = async () => {
    setError(null); setCloning(true)
    try { onFolder((await post<{ path: string }>('/api/researches/clone', { url: source, parent: parent.trim() })).path) } catch (e) { setError(messageOf(e)); setCloning(false) }
  }
  const pick = (r: GitHubRepoItem) => {
    setUrl(''); setError(null)
    if (r.localPath) onFolder(r.localPath)
    else setPicked(picked?.url === r.url ? null : r)
  }
  return (
    <Dialog title={t('GitHub에서 받기', 'Get from GitHub')} ui="연구 등록" onClose={onClose} footer={<>
      <Button disabled={cloning} onClick={onBack}>{t('뒤로', 'Back')}</Button>
      <Button primary disabled={!canClone} onClick={() => void clone()}>{cloning ? t('받는 중…', 'Cloning…') : t('받아 오기', 'Clone')}</Button>
    </>}>
      {repos === null && <p className="muted reg-hint">{t('GitHub 저장소 목록을 읽는 중…', 'Loading GitHub repositories…')}</p>}
      {repos?.ok && <>
        <label className="reg-search" data-ui="저장소 찾기">
          <input autoFocus={!writing} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('저장소 이름으로 찾기', 'Search by repository name')} aria-label={t('저장소 찾기', 'Search repositories')} />
          <span className="muted">{t(`${shown.length}개`, `${shown.length}`)}</span>
        </label>
        <div className="repo-list" data-ui="GitHub 저장소 목록">
          {shown.length === 0
            ? <Empty className="reg-empty">{query ? t('찾는 이름의 저장소가 없습니다.', 'No repository with that name.') : t('GitHub 계정에 저장소가 없습니다.', 'The GitHub account has no repositories.')}</Empty>
            : shown.map((r) => <RepoRow key={r.url} r={r} picked={picked?.url === r.url} onPick={() => pick(r)} />)}
        </div>
      </>}
      {repos && !repos.ok && <p className="muted reg-hint" data-ui="목록 안내">{repos.reason} <TextButton onClick={() => go({ page: 'account' })}>{t('계정', 'Account')}</TextButton>{t('에서 「GitHub로 로그인」을 하면 내 저장소 목록이 보입니다. 지금은 아래에 주소를 붙여 넣으세요.', ': "Sign in with GitHub" shows your repositories here. For now, paste the address below.')}</p>}
      <label className="field" data-ui="GitHub 주소"><span>{repos?.ok ? t('목록에 없으면 GitHub 주소 붙여 넣기', 'Not in the list? Paste the GitHub address') : t('GitHub 주소', 'GitHub address')}</span>
        <input className="mono" value={url} placeholder={t('https://github.com/이름/저장소', 'https://github.com/name/repo')} autoFocus={!!repos && !repos.ok} onFocus={() => setWriting(true)}
          onChange={(e) => { setUrl(e.target.value); setPicked(null) }} onKeyDown={(e) => enter(e, canClone, () => void clone())} />
      </label>
      {source && <label className="field" data-ui="받을 폴더"><span>{t('받을 폴더: 이 안에 저장소 이름의 폴더가 생깁니다', 'Clone into: a folder named after the repository is created inside')}</span>
        <span className="reg-pathrow"><input className="mono" value={parent} onChange={(e) => setParent(e.target.value)} />
          <Button type="button" data-ui="Finder에서 고르기" onClick={() => void pickFolder(parent.trim() || undefined).then((r) => { if (r.path) setParent(r.path) }, (e) => setError(messageOf(e)))}>{pickFolderLabel()}</Button></span>
      </label>}
      {error && <p className="error-text">{error}</p>}
    </Dialog>
  )
}

/**
 * 새 프로젝트 (명세 171, 2026-12-29 사용자 결정): 폴더와 제목만 정하고, 나머지를 에이전트와 할지 직접 할지는 만드는 버튼으로 고른다.
 * 폴더는 하나다: 비워 두면 제목 이름의 새 폴더(서버가 폴더 · git · workbench/를 만든다), 고르면 그 폴더, GitHub는 ⋯에서 받아 온 폴더.
 */
export function RegisterDialog({ sandbox, onClose, onRegistered, tutorial, single = tutorial, draft }: {
  sandbox?: boolean; onClose(): void
  /** 만들었거나(with = 누른 버튼) 되돌렸다 */
  onRegistered(id: string, how?: MadeWith): void
  /** 시작하기 ②에서 연 창: 이미 등록한 폴더면 그 프로젝트로 이어 간다 */
  tutorial?: boolean
  /** 만드는 버튼을 「만들기」 하나로: 다음 일이 이미 정해진 곳(시작하기, 중앙의 프로젝트 제안 카드) */
  single?: boolean
  /** 에이전트 답의 링크가 채운 칸 (12/14 피드백 14:44). 만들기는 사용자가 누른다. 목표는 칸 없이 함께 저장한다 */
  draft?: RegisterDraft
}) {
  const [title, setTitle] = useState(draft?.title ?? '')
  const [ins, setIns] = useState<Inspection | null>(null)
  const [github, setGithub] = useState(false)
  const [busy, setBusy] = useState<'pick' | 'make' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 경로 적기: 폰이거나 폴더 고르기 창을 띄우지 못하는 컴퓨터에서만 연다
  const phone = usePhone()
  const [typed, setTyped] = useState<string | null>(null)
  const [library, setLibrary] = useState<LibraryPreamble[]>([])
  const [libPicked, setLibPicked] = useState<string[]>([])
  const [repoPicked, setRepoPicked] = useState<string[]>([])
  useEffect(() => {
    req('/api/library').then((r) => r.json()).then((l: { preambles: LibraryPreamble[] }) => { setLibrary(l.preambles); setLibPicked(l.preambles.map((p) => p.name)) }).catch(() => undefined)
  }, [])
  const toggle = (list: string[], set: (v: string[]) => void, item: string) => set(list.includes(item) ? list.filter((x) => x !== item) : [...list, item])

  /** 폴더를 정한다: 살펴보고, 앱이 폴더 이름으로 채운 제목만 새 폴더에 맞춘다 (사용자가 적은 제목은 둔다) */
  const choose = async (path: string) => {
    setError(null)
    try {
      const got = await post<Inspection>('/api/researches/inspect', { path })
      setTitle((cur) => got.title ?? (!cur.trim() || cur === ins?.suggestedTitle || cur === ins?.title ? got.suggestedTitle : cur))
      setIns(got); setRepoPicked(got.repoPreambles); setTyped(null)
    } catch (e) { setError(messageOf(e)) }
  }
  const finder = async () => {
    if (phone) return setTyped(ins?.path ?? '')
    setBusy('pick'); setError(null)
    try { const r = await pickFolder(ins?.path ?? draft?.parent); if (r.path) await choose(r.path) } catch (e) { setError(messageOf(e)); setTyped(ins?.path ?? '') } finally { setBusy(null) }
  }
  const clear = () => { if (title === ins?.suggestedTitle || title === ins?.title) setTitle(draft?.title ?? ''); setIns(null); setError(null) }

  // 시작하기 ②: 이미 등록한 폴더면 그 프로젝트로 (다시 보기에서 쓰던 폴더를 고를 때)
  const reuse = tutorial ? ins?.alreadyRegistered : null
  const can = !busy && !!title.trim() && !ins?.errors.length
  const make = async (how?: MadeWith) => {
    setBusy('make'); setError(null)
    try {
      const question = draft?.goal?.trim() || undefined, fresh = ins && !ins.hasWorkbench
      const item = ins
        ? await post<{ id: string }>('/api/researches', { path: ins.path, createWorkbench: !!fresh, title: title.trim(), question, libraryPreambles: fresh ? libPicked : [], repoPreambles: fresh ? repoPicked : [] })
        : await newProject({ title: title.trim(), ...(draft?.parent && { parent: draft.parent }), question })
      onRegistered(item.id, how)
    } catch (e) { setError(messageOf(e)); setBusy(null) }
  }
  const first: MadeWith | undefined = single ? undefined : 'agent'

  if (github) return <GitHubPick parent={draft?.parent} onBack={() => setGithub(false)} onClose={onClose} onFolder={(p) => { setGithub(false); void choose(p) }} />
  const fromGitHub = { label: t('GitHub에서 받기…', 'Get from GitHub…'), ui: 'GitHub에서 받기', onClick: () => { setError(null); setGithub(true) } }
  const more = (items: Parameters<typeof MoreMenu>[0]['items']) => <MoreMenu small tip={t('폴더 더 보기', 'More folder options')} ui="폴더 더 보기" disabled={!!busy} items={items} />
  const making = busy === 'make' ? t('만드는 중…', 'Creating…') : null
  return (
    <Dialog title={t('새 프로젝트', 'New project')} ui="연구 등록" onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      {reuse ? <Button primary onClick={() => onRegistered(reuse)}>{t('이 프로젝트로 하기', 'Use this project')}</Button>
        : single ? <Button primary data-ui="만들기" disabled={!can} onClick={() => void make()}>{making ?? t('만들기', 'Create')}</Button>
        : <>
          <Button data-ui="직접 만들기" disabled={!can} onClick={() => void make('self')}>{t('직접 만들기', 'Set up myself')}</Button>
          <Button primary data-ui="에이전트와 만들기" disabled={!can} onClick={() => void make('agent')}>{making ?? t('에이전트와 만들기', 'Set up with the agent')}</Button>
        </>}
    </>}>
      {sandbox && <div className="notes err">{t('지금은 ', 'This is ')}<b>{t('개발용 예제 모드', 'sample mode for development')}</b>{t('입니다. 여기서 등록하면 저장소에 workbench/는 실제로 생기지만, 등록 기록은 .sandbox/ 설정에만 남아 실사용 앱에는 나오지 않습니다. 실제 연구는 실사용 모드(주소 :5174)에서 등록하세요.', '. Adding here really creates workbench/ in the repository, but the record stays only in the .sandbox/ settings and does not appear in the real app. Add real projects in the real app (port :5174).')}</div>}
      <div className="field" data-ui="프로젝트 폴더">
        <span className="reg-fold">{t('폴더', 'Folder')}{!ins && more([fromGitHub])}</span>
        {typed !== null
          ? <AddRow ui="폴더 경로 적기" label="" error={error ?? undefined}>
            <input className="mono" autoFocus value={typed} aria-label={t('폴더 경로', 'Folder path')} placeholder="/Users/…/my-project" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => enter(e, !!typed.trim(), () => void choose(typed.trim()))} />
            <Button sm disabled={!typed.trim()} onClick={() => void choose(typed.trim())}>{t('확인', 'Check')}</Button>
            <Button sm onClick={() => { setTyped(null); setError(null) }}>{t('취소', 'Cancel')}</Button>
          </AddRow>
          : ins
          ? <div className="set-rows low"><LowSetRow ui="고른 폴더" item={nameOf(ins.path)} icon={<FolderIcon open={false} />} name={nameOf(ins.path)} desc={ins.home ? homeShort(ins.home, ins.path) : ins.path}>
            {more([
              { label: t('다른 폴더 고르기…', 'Choose another folder…'), ui: '다른 폴더 고르기', onClick: () => void finder() },
              { label: t('폴더 비우기', 'Clear the folder'), ui: '폴더 비우기', onClick: clear },
              fromGitHub,
            ])}
          </LowSetRow></div>
          : <AddRow ui="폴더 고르기" disabled={!!busy} label={busy === 'pick' ? t('고르는 중…', 'Choosing…') : t('폴더 고르기', 'Choose a folder')} hint={draft?.parent
            ? t(`비워 두면 ${draft.parent}에 제목과 같은 이름으로 새로 만듭니다`, `Leave empty to make a new folder named after the title in ${draft.parent}`)
            : t('비워 두면 제목과 같은 이름으로 새로 만듭니다', 'Leave empty to make a new one named after the title')} onClick={() => void finder()} />}
        {ins && !ins.errors.length && !ins.hasWorkbench && <p className="muted reg-hint">{t('이 폴더 안에 workbench/ 폴더를 만듭니다. 다른 파일은 건드리지 않습니다.', 'A workbench/ folder is created inside this folder. Other files are not touched.')}</p>}
      </div>
      {ins && !reuse && ins.errors.length > 0 && <div className="notes err"><ul>{ins.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>}
      {ins && !ins.errors.length && ins.warnings.length > 0 && <div className="notes warn"><ul>{ins.warnings.map((e) => <li key={e}>{e}</li>)}</ul></div>}
      {!reuse && <label className="field" data-ui="새 프로젝트 제목"><span>{t('제목', 'Title')}</span>
        <input autoFocus value={title} readOnly={!!ins?.hasWorkbench} placeholder={t('예: 조선 후기 대외 무역', 'For example: Trade in the late Joseon period')}
          title={ins?.hasWorkbench ? t('이 폴더의 workbench/에 적힌 제목입니다. 만든 뒤 프로젝트 정보에서 고칩니다', 'The title written in this folder\'s workbench/. Change it later in Project info') : undefined}
          onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => enter(e, can, () => void make(first))} />
      </label>}
      {ins && !ins.errors.length && !ins.hasWorkbench && library.length + ins.repoPreambles.length > 0 && <details className="reg-tex" data-ui="LaTeX 서식 고르기">
        <summary>{t('LaTeX 서식', 'LaTeX templates')} <span className="muted">{libPicked.length + repoPicked.length}</span></summary>
        <PreamblePicker library={library} repo={ins.repoPreambles.map((f) => ({ file: f, ...(ins.repoPreambleDetails[f] ?? { commands: [], environments: [] }) }))}
          libPicked={libPicked} repoPicked={repoPicked} onToggleLib={(n) => toggle(libPicked, setLibPicked, n)} onToggleRepo={(f) => toggle(repoPicked, setRepoPicked, f)} />
      </details>}
      {error && typed === null && <p className="error-text">{error}</p>}
      {/* 다시 등록하기 전에 뺀 것을 설정째 되돌릴 수 있게 (12/2) */}
      {!ins && <RecentlyRemoved onRestored={(id) => onRegistered(id)} />}
    </Dialog>
  )
}
