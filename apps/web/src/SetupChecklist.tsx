import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useState, type ReactNode } from 'react'
import { accountApi, githubRepos, googleApi, setupApi, type AccountSyncView, type AccountView, type AgentKind, type GitHubRepoItem, type GitHubRepoList, type PersonView, type SetupView } from './api'
import { Card, CardLabel, CardTurn } from './parts/Card'
import { Dialog } from './parts/Dialog'
import { ElsewhereHomeCard, ElsewhereSection } from './ElsewhereProjects'
import { GoogleSettings } from './GoogleSettings'
import { Icon } from './icons'
import { lang, plural, t } from './i18n'
import { PersonEditDialog } from './network/PersonEditDialog'
import { announce, usePeople, useMe } from './network/people'
import { useMultiDevice } from './multiDevice'
import { qk } from './queries'
import { go, href } from './router'
import type { UiSettings } from '@rw/core'
import { Button, IconButton, TextButton } from './parts/Button'
import { TexSettingsLink, texSummary, useTex, useTexPackages } from './texStatus'
import { AGENT_NAME, useAgentKinds } from './AgentPick'
import { useAgentAccounts } from './ClaudeAccountsSettings'
import { AgentLogo } from './agentLogos'

/**
 * 시작 준비 (10/20 15:35 피드백 "공개한 앱을 누가 받아도 바로 쓸 수 있게", 10/21 시안대로):
 * 계정을 꼭 할 것(커밋 이름 · 내 이름과 소속 · 첫 프로젝트)과 연결(GitHub · 개인 저장소 · TeX · 에이전트 · 구글. 12/1에 이름을 「선택」에서 바꿈) 목록으로 보인다.
 * GitHub 로그인은 10/30 "누구나 쓰는 공개 앱"부터 선택: 「새로 만들기」로 GitHub 없이 시작할 수 있다.
 * 「AI 연결」(12/12, 명세 85)은 꼭 할 것: 에이전트 하나라도 깔리고 로그인했으면(앱에 넣은 Gemini 키 포함, Claude는 로그인한 계정이 있어야) 끝. Claude 구독이 없어도 ChatGPT · Gemini 키 · Claude API 키로 시작한다.
 * 점 색은 상태 색 그대로: 청록 됨, 주황 할 차례, 회색 고리 선택(안 해도 됨). 홈은 꼭 할 것이 남았을 때만 카드 하나.
 * GitHub는 앱 안에서 로그인한다(기기 코드, 11/8). 이 컴퓨터의 gh · 키체인 로그인이 있으면 그것도 쓴다.
 */
export function useSetup() {
  const setup = useQuery({ queryKey: qk.setup, queryFn: setupApi.get, refetchOnMount: 'always' })
  const github = useQuery({ queryKey: qk.githubRepos, queryFn: githubRepos })
  const people = usePeople()
  const me = useMe(people.data)
  const kinds = useAgentKinds()
  // Claude는 서버가 로그인을 알려 주지 않아(늘 깔림), 계정 목록(이 컴퓨터 · 더한 계정)에 로그인한 것이 있어야 센다
  const claude = useAgentAccounts('claude')
  const s = setup.data
  const ai = aiReady(kinds, claude.data?.accounts.some((a) => a.login))
  // 내려받은 앱은 git 설정이 비어 있어도 앱이 대신 적으므로(gitAuto) 할 일로 세지 않는다
  const gitOk = !!(s?.git.name && s.git.email) || !!s?.gitAuto
  const meOk = !!(me?.name && me.affiliations.length)
  const must = [
    { key: 'git', ok: gitOk, label: t('커밋에 적힐 이름', 'Name on commits') },
    { key: 'me', ok: meOk, label: t('내 이름·소속', 'Your name and affiliation') },
    { key: 'ai', ok: ai.length > 0, label: t('AI 연결', 'AI connection') },
    { key: 'project', ok: (s?.projects ?? 0) > 0, label: t('첫 프로젝트', 'First project') },
  ]
  const loaded = !!s && !!github.data && !!people.data && !!kinds && claude.isFetched
  return { setup, github, people: people.data, me, must, done: must.filter((m) => m.ok).length, loaded, ai }
}

/**
 * 대화에 쓸 수 있는 에이전트: 깔리고 로그인한 것. Claude는 늘 깔린 것으로 잡히고 서버가 로그인을 알려 주지 않으므로
 * 계정 목록에 로그인한 계정이 있을 때(claudeSignedIn)만 센다. Codex · Gemini는 로그인을 모르면 깔린 것도 센다. 목록을 아직 못 받았으면 빈 목록
 */
export function aiReady(kinds: { id: AgentKind; installed: boolean; login?: boolean }[] | undefined, claudeSignedIn?: boolean): AgentKind[] {
  return (kinds ?? []).filter((k) => k.installed && (k.id === 'claude-code' ? claudeSignedIn === true : k.login !== false)).map((k) => k.id)
}
const COUNT = ['하나', '둘', '셋', '넷']
const LEFT = ['하나가', '둘이', '셋이', '넷이']

/** 설정 › 에이전트의 MCP 연결 줄 수: Claude 앱 · Claude Code · Codex (AgentSettings.tsx, 11/8 Claude 앱을 더함) */
export const AGENT_ROWS = 3

const Dot = ({ ok, optional }: { ok: boolean; optional?: boolean }) =>
  <span className={`g ${ok ? 'solved' : optional ? 'stopped' : 'blocked'}`} role="img" aria-label={ok ? t('됨', 'Done') : optional ? t('선택', 'Optional') : t('할 차례', 'To do')} title={ok ? t('됨', 'Done') : optional ? t('선택: 쓰고 싶을 때만', 'Optional: only if you want it') : t('할 차례', 'To do')} />

export function Row({ ok, optional, name, sub, children, action, ui }: { ok: boolean; optional?: boolean; name: string; sub?: ReactNode; children: ReactNode; action?: ReactNode; ui: string }) {
  return (
    <div className="setup-row" data-ui={ui}>
      <Dot ok={ok} optional={optional && !ok} />
      <div className="setup-main">
        <div className="set-name">{name}{sub && <small className="setup-sub">{sub}</small>}</div>
        <div className="setup-desc">{children}</div>
      </div>
      {action && <div className="setup-act">{action}</div>}
    </div>
  )
}

const Edit = ({ label, onClick }: { label: string; onClick(): void }) =>
  <IconButton data-tip={label} aria-label={label} onClick={onClick}>{Icon.pencil}</IconButton>

export function SetupAccounts({ onSaved, onUiRestored, last }: { onSaved(message: string): void; onUiRestored(ui: UiSettings): void; /** 연결 절 줄 카드의 맨 아래 줄 (계정 화면의 「에이전트 계정」, 12/1) */ last?: ReactNode }) {
  const { setup, github, people, me, must, done, ai } = useSetup()
  const multi = useMultiDevice()
  const sync = useQuery({ queryKey: qk.account, queryFn: accountApi.get }).data?.sync ?? null
  const client = useQueryClient()
  const tex = useTex()
  const texList = useTexPackages(!!tex.data?.found)
  const [editing, setEditing] = useState<'git' | 'me' | 'personal' | 'library' | null>(null)
  const s = setup.data
  const put = (v: SetupView) => client.setQueryData(qk.setup, v)
  const left = must.filter((m) => !m.ok)
  const connected = s?.agents.filter((a) => a.registered || a.at).length ?? 0
  // 커밋 이름이 비어 있고 구글 계정 이름 · 이메일을 알면 한 번에 채운다 (사용자가 적은 이름을 저절로 바꾸지 않는다)
  const google = useQuery({ queryKey: qk.googleStatus, queryFn: googleApi.status })
  const fromGoogle = google.data?.name && google.data.email && !(s?.git.name && s.git.email) ? { name: s?.git.name || google.data.name, email: s?.git.email || google.data.email } : null
  return (
    <div className="setup" data-ui="시작 준비">
      <div className="setup-ready" data-ui="시작 준비 요약">
        <span className="set-name" data-toc="2">{t('시작 준비', 'Getting started')} {left.length ? <b className="setup-left" data-toc-skip>{done} / {must.length}</b> : <b className="setup-all" data-toc-skip><span className="g solved" role="img" aria-label={t('됨', 'Done')} />{done} / {must.length}</b>}</span>
        <span className="setup-desc">{left.length
          ? t(`꼭 할 것 ${COUNT[must.length - 1]} 중 ${LEFT[left.length - 1]} 남았습니다. 연결은 쓰고 싶을 때만.`, `${left.length} of ${must.length} required steps left. Connections only if you want them.`)
          : t('꼭 할 것을 모두 마쳤습니다. 연결은 쓰고 싶을 때만.', 'All required steps are done. Connections only if you want them.')}</span>
      </div>

      {/* 목차는 시작 준비 · 다른 컴퓨터의 프로젝트 · 연결 세 줄 (12/1): 그 안의 소제목(꼭 할 것 · 구글)은 목차에 넣지 않는다 */}
      <h3 className="set-h3" data-toc-off>{t('꼭 할 것', 'Required')}</h3>
      <div className="set-rows">
        <Row ok={!!(s?.git.name && s.git.email) || !!s?.gitAuto} name={t('커밋에 적힐 이름·이메일', 'Name and email on commits')} ui="커밋 이름"
          action={<>
            {s?.gitFromGitHub && <Button data-ui="GitHub 계정으로 채우기" onClick={() => void setupApi.setGit(s.gitFromGitHub!).then((v) => { put(v); onSaved(t('GitHub 계정의 이름과 noreply 이메일로 채웠습니다', 'Filled in with your GitHub name and noreply email')) }).catch((e: Error) => onSaved(e.message))}>{t('GitHub 계정으로 채우기', 'Fill from GitHub')}</Button>}
            {fromGoogle && <Button data-ui="구글 계정으로 채우기" onClick={() => void setupApi.setGit(fromGoogle).then((v) => { put(v); onSaved(t('구글 계정의 이름 · 이메일로 채웠습니다', 'Filled in from your Google account')) }).catch((e: Error) => onSaved(e.message))}>{t('구글 계정으로 채우기', 'Fill from Google')}</Button>}
            <Edit label={t('수정', 'Edit')} onClick={() => setEditing('git')} />
          </>}>
          {s?.git.name && s.git.email ? <><b>{s.git.name}</b> &lt;{s.git.email}&gt;. </> : s?.gitAuto ? <><b>{s.gitAuto.name}</b> &lt;{s.gitAuto.email}&gt; {t('(이 컴퓨터의 사용자 이름). ', "(this computer's user name). ")}</> : <>{t('설정 안 됨. ', 'Not set. ')}</>}
          {s?.gitAuto && !(s.git.name && s.git.email)
            ? t('노트와 기록의 변경 내역에 이 이름이 적힙니다. GitHub에 올려 다른 사람과 나눌 때만 바꾸면 됩니다.', 'This name is written in the change history of notes and records. Change it only when you share on GitHub.')
            : t('앱이 기록·노트를 연구 저장소에 올릴 때 이 이름으로 적힙니다. 비어 있으면 git이 커밋을 거절해 올리기가 멈춥니다.', 'Records and notes the app pushes to research repositories are signed with this name. If empty, git refuses to commit and pushing stops.')}
        </Row>
        <Row ok={!!(me?.name && me.affiliations.length)} name={t('내 이름·소속', 'Your name and affiliation')} ui="내 이름 소속"
          action={people && <Edit label={t('수정', 'Edit')} onClick={() => setEditing('me')} />}>
          {me?.name ? <><b>{me.name}</b>{me.affiliations.length ? ` · ${me.affiliations[0]}` : t(' · 소속 없음', ' · no affiliation')}. </> : t('비어 있음. ', 'Empty. ')}
          {t('원고 저자, 코멘트 작성자, ', 'Used as manuscript author, comment author, and on ')}<TextButton className="in-text" onClick={() => go({ page: 'network' })}>{t('네트워킹', 'Networking')}</TextButton>{t(' 내 페이지가 함께 씁니다.', ' (your page).')}
        </Row>
        <Row ok={ai.length > 0} name={t('AI 연결', 'AI connection')} sub={t('에이전트 대화 · 질문 답변', 'agent conversations, answers to questions')} ui="AI 연결"
          action={ai.length > 0 && <TextButton className="solo nowrap" data-ui="AI 계정 관리" href={href({ page: 'settings', part: 'agents', sub: 'accounts' })}>{t('에이전트 계정에서 관리 ›', 'Manage in Agent accounts ›')}</TextButton>}>
          {ai.length > 0
            ? <>{ai.map((a, i) => <Fragment key={a}>{i > 0 && t(' · ', ', ')}<span className="ag-name"><AgentLogo agent={a} />{AGENT_NAME[a]}</span></Fragment>)}{t(' 쓸 수 있음. ', ' ready. ')}{t('하나만 있어도 됩니다.', 'One is enough.')}</>
            : <>{t('AI 계정 하나를 연결하면 에이전트 대화를 시작합니다. Claude 구독이 없어도 됩니다.', 'Connect one AI account to start agent conversations. No Claude subscription needed.')}
              <span className="setup-ai-picks">
                <TextButton className="in-text" data-ui="ChatGPT로 연결" href={href({ page: 'settings', part: 'agents', sub: 'accounts' })}><span className="ag-name"><AgentLogo agent="codex" />{t('ChatGPT로 연결', 'Connect ChatGPT')}</span></TextButton>
                {' · '}<TextButton className="in-text" data-ui="Gemini API 키 넣기" href={href({ page: 'settings', part: 'agents', sub: 'accounts' })}><span className="ag-name"><AgentLogo agent="gemini" />{t('Gemini API 키 넣기', 'Add a Gemini API key')}</span></TextButton>
                {' · '}<TextButton className="in-text" data-ui="Claude API 키 넣기" href={href({ page: 'settings', part: 'agents', sub: 'accounts' })}><span className="ag-name"><AgentLogo agent="claude-code" />{t('Claude API 키나 콘솔 계정', 'Claude API key or Console account')}</span></TextButton>
              </span></>}
        </Row>
        <Row ok={(s?.projects ?? 0) > 0} name={t('첫 프로젝트', 'First project')} ui="첫 프로젝트">
          {s && s.projects > 0 ? t(`${s.projects}개 등록됨. `, `${plural(s.projects, 'project', 'projects')} registered. `) : t('아직 없음. ', 'None yet. ')}
          {multi && s?.elsewhere.length ? t('아래 "다른 컴퓨터의 프로젝트"에서 받거나, ', 'Download one from "Projects on your other computers" below, or ') : ''}{t('홈의 "＋ 프로젝트 등록"에서 새로 만들거나 GitHub 저장소 · 이 컴퓨터 폴더를 더합니다.', 'Start a new one, or add a GitHub repository or a folder on this computer, with "＋ Register project" on Home.')}
        </Row>
      </div>

      <ElsewhereSection setup={s} />

      {/* 연결 (12/1 사용자 결정, 그 전 이름 「선택」): 줄 앞의 회색 고리는 그대로 「선택: 쓰고 싶을 때만」 */}
      <h3 className="set-h3" data-toc="2">{t('연결', 'Connections')}</h3>
      <div className="set-rows">
        <GitHubRow list={github.data} error={github.error?.message} onCheck={() => void github.refetch()} checking={github.isFetching} onSaved={onSaved} />
        {sync && <AccountSyncRow sync={sync} onSaved={onSaved} />}
        {s?.install !== null && <InstallRow install={s?.install} onSaved={onSaved} />}
        {/* 설치판은 계정 저장소가 개인 저장소를 대신한다 (계정 동기화 줄). 피드백은 관리자에게 간다 */}
        {!sync && <Row ok={!!s?.personal.remote} optional name={t('개인 저장소', 'Personal repository')} sub={t('피드백·백업을 올릴 곳', 'where feedback and backups go')} ui="개인 저장소"
          action={<Edit label={t('수정', 'Edit')} onClick={() => setEditing('personal')} />}>
          {s?.personal.remote
            ? <><code>{s.personal.remote}</code>{s.personal.active ? '. ' : t('. 앱을 다시 시작하면 받아 둡니다. ', '. It is cloned the next time the app restarts. ')}{t('피드백과 설정 백업을 이 비공개 저장소에 올립니다.', 'Feedback and settings backups are pushed to this private repository.')}</>
            : t('없음: 피드백과 설정 백업이 이 컴퓨터에만 남습니다. 비공개 저장소 주소를 넣으면 앱이 비공개인지 확인하고 받아 둡니다.', 'None: feedback and settings backups stay on this computer only. Enter a private repository address; the app checks that it is private and clones it.')}
        </Row>}
        <Row ok={!!s?.library.path} optional name={t('공용 라이브러리', 'Shared library')} sub={t('개념노트 · 논문 · 그림', 'concept notes, papers, figures')} ui="공용 라이브러리"
          action={s?.library.suggest
            ? <Button onClick={() => void setupApi.setLibrary({ path: s.library.suggest! }).then((v) => { put(v); onSaved(t('공용 라이브러리를 연결했습니다', 'Shared library connected')) }).catch((e: Error) => onSaved(e.message))}>{t('연결', 'Connect')}</Button>
            // 「만들기」 (12/12 STATUS 85 ①, 시안 「첫 라이브러리 단추 시안」): 처음 켠 앱과 같은 자리에 만들고 바로 연결한다
            : <>{s?.library.create && <Button primary onClick={() => void setupApi.createLibrary().then((v) => { put(v); void client.invalidateQueries(); onSaved(t('공용 라이브러리를 만들었습니다', 'Shared library created')) }).catch((e: Error) => onSaved(e.message))}>{t('만들기', 'Create')}</Button>}
              <Edit label={t('수정', 'Edit')} onClick={() => setEditing('library')} /></>}>
          {s?.library.path ? <><code>{s.library.path}</code>. </>
            : s?.library.suggest ? <>{t('다른 컴퓨터가 쓰는 라이브러리를 이 컴퓨터에서 찾았습니다: ', 'Found the library your other computer uses on this computer: ')}<code>{s.library.suggest}</code>. </>
            : s?.library.create ? <>{t('없음. 「만들기」는 ', 'None. Create makes a new folder at ')}<code>{s.library.create}</code>{t('에 새 폴더를 만들고 바로 연결합니다. 있는 폴더를 쓰려면 「수정」. ', ' and connects it. To use a folder you have, choose Edit. ')}</>
            : t('없음. ', 'None. ')}
          {t('지식 · 논문 · 그림 화면과 원고의 공용 서식이 이 폴더를 씁니다.', 'The Knowledge, Papers and Figures screens and shared manuscript styles use this folder.')}
        </Row>
        {/* 설치된 패키지는 설정 › LaTeX 「TeX」 절, 누락은 쓸 때 묻는다 (명세 84, 12/12 고친 시안): 여기는 요약과 그리로 가는 링크만 */}
        <Row ok={!!s?.tex && !!tex.data?.found} optional name="TeX" sub={t('PDF 컴파일', 'PDF compile')} ui="TeX"
          action={<TexSettingsLink install={!!tex.data && !tex.data.found} />}>
          {tex.data ? `${texSummary(tex.data, texList.data?.available ? texList.data.packages.length : null)}. ` : s?.tex ? t('latexmk 있음. ', 'latexmk found. ') : t('latexmk 없음. ', 'latexmk not found. ')}
          {t('원고·노트를 PDF로 만들 때만 필요합니다.', 'Needed only to make PDFs of manuscripts and notes.')}
        </Row>
        {/* 줄마다 자세한 것(등록 명령 · 부른 때)은 설정 › 에이전트 › 연결 (10/21 사용자 "설정에서 에이전트 탭으로 빼자"). 여기는 몇 개 연결됐는지와 그리로 가는 링크만 (12/1: 같은 일을 두 곳에 두지 않는다) */}
        <Row ok={connected > 0} optional name={t('에이전트 연결', 'Agent connection')} sub={`${connected} / ${AGENT_ROWS}`} ui="에이전트 연결"
          action={<TextButton className="solo nowrap" href={href({ page: 'settings', part: 'agents', sub: 'tools' })}>{t('설정 › 에이전트에서 연결 ›', 'Connect in Settings › Agents ›')}</TextButton>}>
          {connected ? t(`${s!.agents.filter((a) => a.registered || a.at).map((a) => a.name).join(' · ')} 연결됨.`, `${s!.agents.filter((a) => a.registered || a.at).map((a) => a.name).join(', ')} connected.`) : t('아직 연결 안 됨.', 'Not connected yet.')}
        </Row>
        {last}
      </div>
      <h3 className="set-h3" data-toc-off>{t('구글 (선택)', 'Google (optional)')}</h3>
      <GoogleSettings onUiRestored={onUiRestored} />

      {editing === 'git' && s && <GitDialog init={s.git} me={me} onClose={() => setEditing(null)} onDone={(v) => { put(v); setEditing(null); onSaved(t('커밋 이름을 저장했습니다', 'Commit name saved')) }} />}
      {editing === 'personal' && s && <PersonalDialog init={s.personal.remote ?? ''} repos={github.data?.ok ? github.data.repos : []} onClose={() => setEditing(null)} onDone={(v) => {
        put(v); setEditing(null)
        if (v.personal.restarting) { onSaved(t('개인 저장소를 저장했습니다. 받아 오려고 앱을 다시 시작합니다', 'Personal repository saved. The app restarts to download it')); void reloadAfterRestart() }
        else onSaved(v.personal.remote ? t('개인 저장소를 저장했습니다', 'Personal repository saved') : t('개인 저장소를 뺐습니다', 'Personal repository removed'))
      }} />}
      {editing === 'library' && s && <LibraryDialog init={s.library.path ?? ''} onClose={() => setEditing(null)} onDone={(v) => { put(v); setEditing(null); onSaved(t('공용 라이브러리를 저장했습니다', 'Shared library saved')) }} />}
      {editing === 'me' && people && <PersonEditDialog person={me ?? blankAuthor} people={people} location={`${t('설정', 'Settings')} › ${t('계정', 'Accounts')}`} onSaved={onSaved} onDone={() => { setEditing(null); announce() }} />}
    </div>
  )
}

/** 서버가 꺼졌다가(최대 15초 기다림) 다시 답하면 화면을 새로 읽는다. 2분이 지나면 그만둔다 */
async function reloadAfterRestart(): Promise<void> {
  const up = async () => { try { return (await fetch('/api/app/status')).ok } catch { return false } }
  const wait = () => new Promise((r) => setTimeout(r, 1000))
  for (let i = 0; i < 15 && await up(); i++) await wait()
  for (let i = 0; i < 120; i++) { if (await up()) { location.reload(); return } await wait() }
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

/** 저자가 아직 없을 때 고치기 창에 넘기는 빈 사람 (저장하면 첫 저자로 더한다: PersonEditDialog) */
const blankAuthor: PersonView = { id: '', name: '', aliases: [], author: true, affiliations: [], orgs: [], tags: [], emails: [], added: false, star: false }

export const when = (iso: string) => new Date(iso).toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/**
 * GitHub 로그인 (11/8 "GitHub를 모르는 친구"): 터미널 없이 「GitHub로 로그인」 → 코드를 GitHub 쪽에 넣고 승인하면 끝.
 * 열쇠는 이 컴퓨터의 보안 저장소에만 둔다(서버 githubAccount.ts). gh · 키체인 로그인이 이미 있으면 그것도 그대로 쓴다
 */
function GitHubRow({ list, error, onCheck, checking, onSaved }: { list?: GitHubRepoList; error?: string; onCheck(): void; checking: boolean; onSaved(m: string): void }) {
  const client = useQueryClient()
  const account = useQuery({ queryKey: qk.account, queryFn: accountApi.get })
  const [busy, setBusy] = useState(false)
  const a = account.data
  const act = (call: () => Promise<AccountView>, done?: string) => {
    setBusy(true)
    void call().then((v) => { client.setQueryData(qk.account, v); if (done) onSaved(done) }, (e: Error) => onSaved(e.message)).finally(() => setBusy(false))
  }
  const owner = a?.github?.login ?? (list?.ok ? mostCommon(list.repos.map((r) => r.owner)) : '')
  const via = a?.github ? t('앱에서 로그인', 'signed in in the app') : list?.ok ? ({ gh: t('gh 로그인', 'gh login'), git: t('키체인의 git 로그인', 'git login in the keychain'), account: t('앱에서 로그인', 'signed in in the app'), sample: t('예제 목록', 'Sample list') })[list.source] : ''
  const ok = !!a?.github || !!list?.ok
  const pending = a?.pending
  return (
    <Row ok={ok} optional name={t('GitHub 로그인', 'GitHub sign-in')} ui="GitHub 계정"
      action={pending
        ? <>
          <Button onClick={() => navigator.clipboard.writeText(pending.userCode).then(() => onSaved(t('코드를 복사했습니다', 'Code copied')), () => onSaved(pending.userCode))}>{t('코드 복사', 'Copy code')}</Button>
          <Button disabled={busy} onClick={() => act(accountApi.cancel)}>{t('취소', 'Cancel')}</Button>
        </>
        : a?.github
          ? <Button disabled={busy} data-ui="GitHub 로그아웃" onClick={() => act(accountApi.logout, t('GitHub에서 로그아웃했습니다', 'Signed out of GitHub'))}>{t('로그아웃', 'Sign out')}</Button>
          : <>
            {list?.ok && <Button disabled={checking} onClick={onCheck}>{t('다시 확인', 'Check again')}</Button>}
            <Button primary={!list?.ok} disabled={busy || !a} data-ui="GitHub로 로그인" onClick={() => act(accountApi.login)}>{t('GitHub로 로그인', 'Sign in with GitHub')}</Button>
          </>}>
      {pending
        ? <span data-ui="GitHub 로그인 코드">
          {t('이 코드를 ', 'Enter this code on ')}<TextButton href={pending.uri} target="_blank" rel="noreferrer">{t('GitHub 로그인 쪽', 'the GitHub sign-in page')}</TextButton>{t('에 넣고 승인하세요: ', ' and approve: ')}
          <code className="setup-code">{pending.userCode}</code>
          {t('. 승인하면 이 줄이 자동으로 바뀝니다. ', '. This row updates by itself once you approve. ')}
        </span>
        : ok ? <>{t('연결됨', 'Connected')}{owner && <>: <b>{owner}</b></>} · {via}{list?.ok ? <> · {t(`저장소 ${list.repos.length}개. `, `${plural(list.repos.length, 'repository', 'repositories')}. `)}</> : '. '}</>
          : a?.error ? `${a.error}. `
            : list ? <>{list.reason} {t('「GitHub로 로그인」을 누르면 코드가 나옵니다. ', 'Press "Sign in with GitHub" to get a code. ')}</>
              : error ? `${error} ` : t('확인하는 중… ', 'Checking… ')}
      {t('GitHub 저장소를 받아 오거나 다른 컴퓨터와 맞출 때만 필요합니다. 「새로 만들기」로 시작한 프로젝트는 없어도 됩니다. 앱에서 로그인하면 열쇠는 이 컴퓨터의 보안 저장소(맥 키체인, 윈도우는 사용자 계정으로 잠근 파일)에만 둡니다.', 'Needed only to bring in GitHub repositories or to keep several computers in step. Projects started with "Start new" work without it. When you sign in in the app, the key stays only in this computer\'s secure store (the Mac keychain; on Windows, a file locked to your user account).')}
    </Row>
  )
}

/**
 * 계정 동기화 (설치판, 11/8 "로그인하는 계정이 같으면 어디서든지 동일한 상태"): 로그인하면 프로젝트 · 공용 라이브러리 · 논문 PDF를
 * 계정의 비공개 저장소에 올리고, 같은 계정의 다른 컴퓨터는 그것을 받는다(서버 accountSync.ts). 2분마다 저절로 한다
 */
function AccountSyncRow({ sync, onSaved }: { sync: AccountSyncView; onSaved(m: string): void }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const run = () => {
    setBusy(true)
    void accountApi.sync().then((v) => { client.setQueryData(qk.account, v); onSaved(v.sync?.error ? v.sync.error : t('계정과 동기화했습니다', 'Synced with your account')) }, (e: Error) => onSaved(e.message)).finally(() => setBusy(false))
  }
  const repo = (url: string) => url.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '')
  return (
    <Row ok={sync.on && !!sync.at && !sync.error} optional name={t('계정 동기화', 'Account sync')} sub={t('프로젝트 · 라이브러리 · 논문', 'projects, library, papers')} ui="계정 동기화"
      action={sync.on && <Button disabled={busy || sync.running} data-ui="계정 동기화하기" onClick={run}>{t('동기화하기', 'Sync')}</Button>}>
      {!sync.on ? t('GitHub로 로그인하면 시작합니다. ', 'Starts when you sign in with GitHub. ')
        : sync.running ? t('동기화하는 중… ', 'Syncing… ')
          : sync.at ? <>{t('마지막 동기화: ', 'Last sync: ')}{when(sync.at)}{sync.note ? ` · ${sync.note}` : ''}. </>
            : t('곧 시작합니다. ', 'Starting soon. ')}
      {sync.error && <span className="error-text">{sync.error}. </span>}
      {sync.skipped.length > 0 && t(`95MB가 넘어 이 컴퓨터에만 둔 파일: ${sync.skipped.join(', ')}. `, `Over 95 MB, kept on this computer only: ${sync.skipped.join(', ')}. `)}
      {t('내 GitHub 계정의 비공개 저장소(프로젝트마다 하나, 라이브러리 · 논문 · 설정에 하나씩)에 2분마다 올리고, 같은 계정으로 로그인한 다른 컴퓨터가 받습니다.', 'Every 2 minutes, pushes to private repositories in your GitHub account (one per project, plus one each for the library, papers and settings); other computers signed in to the same account download them.')}
      {sync.home && <> {t('설정: ', 'Settings: ')}<code>{repo(sync.home)}</code>.</>}
    </Row>
  )
}

function mostCommon(xs: string[]): string {
  const n = new Map<string, number>()
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

/** `tip`: 가리키면 복사할 명령을 보인다 (설정 › 에이전트의 연결 줄은 명령을 화면에 늘어놓지 않는다, 11/29) */
/** `label`: 같은 「명령 복사」가 여럿인 화면에서 무엇의 명령인지 (화면 읽기 프로그램용 이름). 클립보드가 없는 곳(사설 주소의 http 등)에서도 명령을 알림에 보인다 */
export function CopyCommandButton({ text, onSaved, tip, label }: { text: string; onSaved(m: string): void; tip?: boolean; label?: string }) {
  const failed = () => onSaved(t(`복사하지 못했습니다: ${text}`, `Could not copy: ${text}`))
  const copy = () => {
    try { void navigator.clipboard.writeText(text).then(() => onSaved(t('복사했습니다. 터미널에 붙여 넣으세요', 'Copied. Paste it in the terminal')), failed) } catch { failed() }
  }
  return <Button className={tip ? 'tip-wrap tip-end' : undefined} data-tip={tip ? text : undefined} aria-label={label} onClick={copy}>{t('명령 복사', 'Copy command')}</Button>
}

function GitDialog({ init, me, onClose, onDone }: { init: SetupView['git']; me?: PersonView; onClose(): void; onDone(v: SetupView): void }) {
  const [name, setName] = useState(init.name || me?.name || '')
  const [email, setEmail] = useState(init.email || me?.email || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setBusy(true); setError('')
    try { onDone(await setupApi.setGit({ name, email })) } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  return (
    <Dialog title={t('커밋에 적힐 이름·이메일', 'Name and email on commits')} ui="커밋 이름" onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !name.trim() || !email.trim()} onClick={() => void save()}>{t('저장', 'Save')}</Button>
    </>}>
      <label className="field"><span>{t('이름', 'Name')}</span><input value={name} autoFocus onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>{t('이메일', 'Email')}</span><input value={email} type="email" onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void save() }} /></label>
      <p className="setup-desc">{t('이 앱이 하는 커밋(기록 · 피드백 올리기, 앱 안 에이전트 대화)에만 씁니다. 이 컴퓨터의 git 전체 설정은 바꾸지 않습니다.', 'Used only for commits this app makes (records, feedback, in-app agent conversations). Your computer\'s global git settings stay as they are.')}</p>
      {error && <p className="error-text">{error}</p>}
    </Dialog>
  )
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

function LibraryDialog({ init, onClose, onDone }: { init: string; onClose(): void; onDone(v: SetupView): void }) {
  const [dir, setDir] = useState(init)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setBusy(true); setError('')
    try { onDone(await setupApi.setLibrary({ path: dir })) } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  return (
    <Dialog title={t('공용 라이브러리', 'Shared library')} onClose={onClose} footer={<>
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !dir.trim()} onClick={() => void save()}>{t('저장', 'Save')}</Button>
    </>}>
      <label className="field"><span>{t('이 컴퓨터의 라이브러리 폴더 (절대 경로)', 'Library folder on this computer (absolute path)')}</span>
        <input value={dir} autoFocus placeholder="/Users/name/GitHub/research-library" onChange={(e) => setDir(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && dir.trim()) void save() }} /></label>
      <p className="setup-desc">{t('개념노트(concepts/) · 논문 · 서식(preamble/)이 든 저장소 폴더입니다. 아직 없으면 홈의 "＋ 프로젝트 등록"과 같은 GitHub 목록에서 받아 둔 뒤 그 경로를 적습니다.', 'The repository folder that holds concept notes (concepts/), papers and styles (preamble/). If it is not on this computer yet, clone it first, then enter its path.')}</p>
      {error && <p className="error-text">{error}</p>}
    </Dialog>
  )
}

/** 한국어 주격 조사: 마지막 글자에 받침이 있으면 이, 없으면 가 */
const subjectParticle = (word: string) => {
  const c = word.charCodeAt(word.length - 1) - 0xac00
  return c >= 0 && c < 11172 && c % 28 !== 0 ? '이' : '가'
}

/** 문장 가운데 쓰는 이름: 첫 글자만 소문자로, AI 같은 약어는 그대로 */
export const lowerFirst = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1))

/** 홈의 시작 준비 카드: 꼭 할 것이 남았을 때만 (10/21 시안 "후 · 홈 첫 화면") */
export function SetupHomeCard() {
  const { must, done, loaded, setup } = useSetup()
  const left = must.filter((m) => !m.ok)
  if (!loaded) return null
  if (!left.length) return <ElsewhereHomeCard setup={setup.data} />
  return (<>
    {/* 카드 틀 (12/1 「카드 통일」 라 알림 카드): 상단줄 이름과 남은 수, 본문줄 남은 것, 하단줄 링크. 열지 않으니 가리켜도 그림자 없음 */}
    <Card className="setup-home" data-ui="시작 준비 카드"
      top={<><CardTurn /><CardLabel>{t('시작 준비', 'Getting started')}</CardLabel><span className="kcard-m">{done} / {must.length}</span></>}
      bottom={<TextButton onClick={() => go({ page: 'account' })}>{t('계정 열기', 'Open Account')}</TextButton>}>
      <p className="setup-desc">{t(`${left.map((m) => m.label).join(', ')}${subjectParticle(left[left.length - 1]!.label)} 남았습니다.`, `Left: ${left.map((m) => lowerFirst(m.label)).join(', ')}.`)}</p>
    </Card>
    <ElsewhereHomeCard setup={setup.data} />
  </>)
}
