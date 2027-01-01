import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { askPassword, type AskPassword } from './appPassword'
import { accountApi, githubRepos, googleApi, setupApi, type AccountView, type AgentKind, type GitHubRepoList, type PersonView, type SetupView } from './api'
import { Card, CardLabel, CardTurn } from './parts/Card'
import { CalendarFeedSettings } from './CalendarFeedSettings'
import { Dialog } from './parts/Dialog'
import { GoogleLogin } from './GoogleSettings'
import { Icon } from './icons'
import { MemoSyncRow } from './MemoSyncRow'
import { lang, plural, t } from './i18n'
import { PersonEditDialog } from './network/PersonEditDialog'
import { announce, usePeople, useMe } from './network/people'
import { qk } from './queries'
import { go } from './router'
import { SetupRow as Row } from './parts/SetupRow'
import { SecHead } from './parts/PageHead'
import { Button, IconButton, TextButton } from './parts/Button'
import { useAgentKinds } from './AgentPick'
import { useAgentAccounts } from './ClaudeAccountsSettings'

/**
 * 시작 준비 (10/20 15:35 피드백 "공개한 앱을 누가 받아도 바로 쓸 수 있게", 10/21 시안대로):
 * 꼭 할 것은 커밋 이름 · 내 이름과 소속 · AI 연결 · 첫 프로젝트 넷이다. 남은 것이 있을 때만 계정의 맨 위와 홈의 카드에 보인다 (명세 161).
 * GitHub 로그인은 10/30 "누구나 쓰는 공개 앱"부터 선택: 「새로 만들기」로 GitHub 없이 시작할 수 있다.
 * 「AI 연결」(12/12, 명세 85)은 꼭 할 것: 에이전트 하나라도 깔리고 로그인했으면(앱에 넣은 Gemini 키 포함, Claude는 로그인한 계정이 있어야) 끝. Claude 구독이 없어도 ChatGPT · Gemini 키 · Claude API 키로 시작한다.
 * 점 색은 상태 색 그대로: 청록 됨, 주황 할 차례, 회색 고리 선택(안 해도 됨).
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

const Edit = ({ label, onClick }: { label: string; onClick(): void }) =>
  <IconButton data-tip={label} aria-label={label} onClick={onClick}>{Icon.pencil}</IconButton>

/**
 * 계정의 절 (명세 161): 「나」에 관한 것만 둔다. 시작 준비(꼭 할 것이 남았을 때만) · 내 정보 · 로그인 · 캘린더와 메모.
 * 전에 여기 있던 개인 저장소와 구글 드라이브는 설정 › 백업, 공용 라이브러리는 라이브러리, 이 컴퓨터에 설치는 앱 기본정보, 계정 동기화는 동기화, 다른 컴퓨터의 프로젝트는 여러 기기로 쓰기에 있다
 */
export function SetupAccounts({ onSaved, last }: { onSaved(message: string): void; /** 로그인 절의 맨 아래 줄 (계정 화면의 「에이전트 계정」, 12/1) */ last?: ReactNode }) {
  const { setup, github, people, me, must, done, loaded } = useSetup()
  const client = useQueryClient()
  const [editing, setEditing] = useState<'git' | 'me' | null>(null)
  const s = setup.data
  const put = (v: SetupView) => client.setQueryData(qk.setup, v)
  const left = must.filter((m) => !m.ok)
  const needs = (key: string) => left.some((m) => m.key === key)
  const mine = left.filter((m) => m.key === 'git' || m.key === 'me')
  // 커밋 이름이 비어 있고 구글 계정 이름 · 이메일을 알면 한 번에 채운다 (사용자가 적은 이름을 저절로 바꾸지 않는다)
  const google = useQuery({ queryKey: qk.googleStatus, queryFn: googleApi.status })
  const fromGoogle = google.data?.name && google.data.email && !(s?.git.name && s.git.email) ? { name: s?.git.name || google.data.name, email: s?.git.email || google.data.email } : null
  return (
    <>
      {/* 다 마치면 절이 사라진다: 끝난 일을 계정의 맨 위에 두지 않는다 (명세 161) */}
      {loaded && left.length > 0 && <section data-ui="시작 준비">
        <SecHead><h2>{t('시작 준비', 'Getting started')} <b className="setup-left" data-toc-skip>{done} / {must.length}</b></h2></SecHead>
        {mine.length > 0 && <p className="set-desc">{t(`아래 「내 정보」에서 채웁니다: ${mine.map((m) => m.label).join(' · ')}`, `Fill in under "About you" below: ${mine.map((m) => lowerFirst(m.label)).join(', ')}`)}</p>}
        {(needs('ai') || needs('project')) && <div className="set-rows">
          {needs('ai') && <Row ok={false} name={t('AI 연결', 'AI connection')} sub={t('에이전트 대화 · 질문 답변', 'agent conversations, answers to questions')} ui="AI 연결"
            action={<Button primary data-ui="AI 계정 연결" onClick={() => go({ page: 'settings', part: 'agents', sub: 'accounts' })}>{t('연결', 'Connect')}</Button>}>
            {t('AI 계정 하나를 연결하면 에이전트 대화를 시작합니다. ChatGPT 계정, Gemini API 키, Claude 계정 가운데 하나면 됩니다.', 'Connect one AI account to start agent conversations: a ChatGPT account, a Gemini API key or a Claude account.')}
          </Row>}
          {needs('project') && <Row ok={false} name={t('첫 프로젝트', 'First project')} ui="첫 프로젝트"
            action={<Button data-ui="첫 프로젝트 등록" onClick={() => go({ page: 'home', register: {} })}>{t('프로젝트 등록', 'Register project')}</Button>}>
            {t('새로 만들거나, GitHub 저장소나 이 컴퓨터의 폴더를 더합니다.', 'Start a new one, or add a GitHub repository or a folder on this computer.')}
          </Row>}
        </div>}
      </section>}

      <section data-ui="내 정보">
        <SecHead><h2>{t('내 정보', 'About you')}</h2></SecHead>
        <div className="set-rows">
          <Row ok={!!(me?.name && me.affiliations.length)} name={t('내 이름·소속', 'Your name and affiliation')} ui="내 이름 소속"
            action={people && <Edit label={t('수정', 'Edit')} onClick={() => setEditing('me')} />}>
            {me?.name ? <><b>{me.name}</b>{me.affiliations.length ? ` · ${me.affiliations[0]}` : t(' · 소속 없음', ' · no affiliation')}</>
              : <>{t('비어 있음. 원고 저자, 코멘트 작성자, ', 'Empty. Used as manuscript author, comment author, and on ')}<TextButton className="in-text" onClick={() => go({ page: 'network' })}>{t('네트워킹', 'Networking')}</TextButton>{t(' 내 페이지가 함께 씁니다.', ' (your page).')}</>}
          </Row>
          <Row ok={!!(s?.git.name && s.git.email) || !!s?.gitAuto} name={t('커밋에 적힐 이름·이메일', 'Name and email on commits')} ui="커밋 이름"
            action={<>
              {s?.gitFromGitHub && <Button data-ui="GitHub 계정으로 채우기" onClick={() => void setupApi.setGit(s.gitFromGitHub!).then((v) => { put(v); onSaved(t('GitHub 계정의 이름과 noreply 이메일로 채웠습니다', 'Filled in with your GitHub name and noreply email')) }).catch((e: Error) => onSaved(e.message))}>{t('GitHub 계정으로 채우기', 'Fill from GitHub')}</Button>}
              {fromGoogle && <Button data-ui="구글 계정으로 채우기" onClick={() => void setupApi.setGit(fromGoogle).then((v) => { put(v); onSaved(t('구글 계정의 이름 · 이메일로 채웠습니다', 'Filled in from your Google account')) }).catch((e: Error) => onSaved(e.message))}>{t('구글 계정으로 채우기', 'Fill from Google')}</Button>}
              <Edit label={t('수정', 'Edit')} onClick={() => setEditing('git')} />
            </>}>
            {s?.git.name && s.git.email ? <><b>{s.git.name}</b> &lt;{s.git.email}&gt;</>
              : s?.gitAuto ? <><b>{s.gitAuto.name}</b> &lt;{s.gitAuto.email}&gt; {t('(이 컴퓨터의 사용자 이름). GitHub에 올려 다른 사람과 나눌 때만 바꾸면 됩니다.', "(this computer's user name). Change it only when you share on GitHub.")}</>
                : t('설정 안 됨. 비어 있으면 git이 커밋을 거절해 기록과 노트를 올리지 못합니다.', 'Not set. If empty, git refuses to commit, so records and notes cannot be pushed.')}
          </Row>
        </div>
      </section>

      <section data-ui="로그인">
        <SecHead><h2>{t('로그인', 'Sign-ins')}</h2></SecHead>
        <GoogleLogin before={<GitHubRow list={github.data} error={github.error?.message} onCheck={() => void github.refetch()} checking={github.isFetching} onSaved={onSaved} />} after={last} />
      </section>

      <section data-ui="캘린더와 메모">
        <SecHead><h2>{t('캘린더와 메모', 'Calendar and memos')}</h2></SecHead>
        <div className="set-rows"><CalendarFeedSettings googleConnected={!!google.data?.connected && !google.data.mock} canConnect={!!google.data?.configured} /><MemoSyncRow /></div>
      </section>

      {editing === 'git' && s && <GitDialog init={s.git} me={me} onClose={() => setEditing(null)} onDone={(v) => { put(v); setEditing(null); onSaved(t('커밋 이름을 저장했습니다', 'Commit name saved')) }} />}
      {editing === 'me' && people && <PersonEditDialog person={me ?? blankAuthor} people={people} location={t('계정', 'Account')} onSaved={onSaved} onDone={() => { setEditing(null); announce() }} />}
    </>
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
  /** 로그인 · 로그아웃은 앱 비밀번호를 넣고 (명세 140) */
  const secure = (o: Pick<AskPassword, 'title' | 'hint' | 'ok' | 'danger' | 'kept'>, call: (password: string) => Promise<AccountView>, done?: string) => {
    askPassword({ ...o, run: async (password) => { client.setQueryData(qk.account, await call(password)) } }).then((ok) => { if (ok && done) onSaved(done) }, (e: Error) => onSaved(e.message))
  }
  const owner = a?.github?.login ?? (list?.ok ? mostCommon(list.repos.map((r) => r.owner)) : '')
  const via = a?.github ? t('앱에서 로그인', 'signed in in the app') : list?.ok ? ({ gh: t('gh 로그인', 'gh login'), git: t('키체인의 git 로그인', 'git login in the keychain'), account: t('앱에서 로그인', 'signed in in the app'), sample: t('예제 목록', 'Sample list') })[list.source] : ''
  const ok = !!a?.github || !!list?.ok
  const pending = a?.pending
  return (
    <Row ok={ok} optional name="GitHub" ui="GitHub 계정"
      action={pending
        ? <>
          <Button onClick={() => navigator.clipboard.writeText(pending.userCode).then(() => onSaved(t('코드를 복사했습니다', 'Code copied')), () => onSaved(pending.userCode))}>{t('코드 복사', 'Copy code')}</Button>
          <Button disabled={busy} onClick={() => act(accountApi.cancel)}>{t('취소', 'Cancel')}</Button>
        </>
        : a?.github
          ? <Button disabled={busy} data-ui="GitHub 로그아웃" onClick={() => secure({
            title: t('GitHub에서 로그아웃할까요?', 'Sign out of GitHub?'), ok: t('로그아웃', 'Sign out'), danger: true, kept: t('로그인은 그대로입니다.', 'You are still signed in.'),
            hint: t('이 컴퓨터에 저장한 GitHub 로그인을 지웁니다. 저장소와 파일은 그대로입니다.', 'This removes the GitHub sign-in saved on this computer. Repositories and files stay.'),
          }, accountApi.logout, t('GitHub에서 로그아웃했습니다', 'Signed out of GitHub'))}>{t('로그아웃', 'Sign out')}</Button>
          : <>
            {list?.ok && <Button disabled={checking} onClick={onCheck}>{t('다시 확인', 'Check again')}</Button>}
            <Button primary={!list?.ok} disabled={busy || !a} data-ui="GitHub로 로그인" onClick={() => secure({
              title: t('GitHub로 로그인할까요?', 'Sign in with GitHub?'), ok: t('로그인', 'Sign in'), kept: t('로그인하지 않았습니다.', 'You were not signed in.'),
              hint: t('이 줄에 코드가 나옵니다. 그 코드를 GitHub 쪽에 넣고 승인합니다.', 'A code shows in this row. Enter it on GitHub and approve.'),
            }, accountApi.login)}>{t('GitHub로 로그인', 'Sign in with GitHub')}</Button>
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
      {!ok && t('GitHub 저장소를 받아 오거나 다른 컴퓨터와 맞출 때만 필요합니다. 「새로 만들기」로 시작한 프로젝트는 없어도 됩니다. 앱에서 로그인하면 열쇠는 이 컴퓨터의 보안 저장소(맥 키체인, 윈도우는 사용자 계정으로 잠근 파일)에만 둡니다.', 'Needed only to bring in GitHub repositories or to keep several computers in step. Projects started with "Start new" work without it. When you sign in in the app, the key stays only in this computer\'s secure store (the Mac keychain; on Windows, a file locked to your user account).')}
    </Row>
  )
}

function mostCommon(xs: string[]): string {
  const n = new Map<string, number>()
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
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

/** 한국어 주격 조사: 마지막 글자에 받침이 있으면 이, 없으면 가 */
const subjectParticle = (word: string) => {
  const c = word.charCodeAt(word.length - 1) - 0xac00
  return c >= 0 && c < 11172 && c % 28 !== 0 ? '이' : '가'
}

/** 문장 가운데 쓰는 이름: 첫 글자만 소문자로, AI 같은 약어는 그대로 */
export const lowerFirst = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1))

/** 홈의 시작 준비 카드: 꼭 할 것이 남았을 때만 (10/21 시안 "후 · 홈 첫 화면") */
export function SetupHomeCard() {
  const { must, done, loaded } = useSetup()
  const left = must.filter((m) => !m.ok)
  if (!loaded || !left.length) return null
  // 카드 틀 (12/1 「카드 통일」 라 알림 카드): 상단줄 이름과 남은 수, 본문줄 남은 것, 하단줄 링크. 열지 않으니 가리켜도 그림자 없음
  return (
    <Card className="setup-home" data-ui="시작 준비 카드"
      top={<><CardTurn /><CardLabel>{t('시작 준비', 'Getting started')}</CardLabel><span className="kcard-m">{done} / {must.length}</span></>}
      bottom={<TextButton onClick={() => go({ page: 'account' })}>{t('계정 열기', 'Open Account')}</TextButton>}>
      <p className="setup-desc">{t(`${left.map((m) => m.label).join(', ')}${subjectParticle(left[left.length - 1]!.label)} 남았습니다.`, `Left: ${left.map((m) => lowerFirst(m.label)).join(', ')}.`)}</p>
    </Card>
  )
}
