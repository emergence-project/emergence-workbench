import { useState, type ReactNode } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { COMPANY_OF, type OutsideArea, type OutsideCompany, type OutsideKey, type OutsideLogRow, type OutsidePermsBody, type OutsideView } from '@rw/core/contract/outside'
import { api, setupApi, type SetupView } from './api'
import { CopyCommandButton } from './CopyCommandButton'
import { t, HERE, onWindows } from './i18n'
import { Button } from './parts/Button'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { SetRow, Switch } from './parts/SetRow'
import { SetupRow } from './parts/SetupRow'
import { qk } from './queries'
import { when } from './SetupChecklist'

type Agent = SetupView['agents'][number]
type Company = OutsideView['companies'][number]
type Saved = (message: string) => void

const AGENT_UI: Record<Agent['key'], string> = { 'claude-desktop': 'Claude 앱 연결', 'claude-code': 'Claude Code 연결', codex: 'Codex 연결', antigravity: 'Antigravity 연결', grok: 'Grok 연결' }
const INSTALL: Partial<Record<Agent['key'], string>> = {
  codex: 'npm install -g @openai/codex', 'claude-code': 'npm install -g @anthropic-ai/claude-code',
  antigravity: onWindows ? 'irm https://antigravity.google/cli/install.ps1 | iex' : 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
  grok: onWindows ? 'irm https://x.ai/cli/install.ps1 | iex' : 'curl -fsSL https://x.ai/cli/install.sh | bash',
}
const OTHER = () => t('그 밖의 에이전트', 'Other agents')
const COMPANY: Record<OutsideCompany, () => string> = { anthropic: () => 'Anthropic', openai: () => 'OpenAI', google: () => 'Google', xai: () => 'xAI', other: OTHER }

/**
 * 이 앱을 부르는 에이전트 (명세 195 PR 2, 승인 시안 2027-01-02): 맨 위의 전체 스위치, 켜면 회사마다 한 줄. 줄을 누르면 권한 · 연결 · 이력이 펼쳐진다.
 * 회사의 줄은 한 카드에 둔다: 접힌 줄끼리 견주고, 폰에서 길어지지 않게
 */
export function OutsideAgents({ setup, onSaved }: { setup: SetupView; onSaved: Saved }) {
  const client = useQueryClient()
  const { on, companies } = setup.outside
  const set = useMutation({
    mutationFn: setupApi.setOutside,
    onSuccess: (v, now) => { client.setQueryData(qk.setup, v); void client.invalidateQueries({ queryKey: qk.outsideLog }); onSaved(now ? t('앱 밖 에이전트의 접속을 받습니다', 'Outside agents may connect') : t('앱 밖 에이전트의 접속을 모두 막았습니다', 'All outside agents are blocked')) },
    onError: (e) => onSaved(e.message),
  })
  const name = t('앱 밖 에이전트의 접속', 'Connections from outside agents')
  return (<>
    <div className="set-rows" data-ui="앱 밖 접속 묶음">
      <SetRow ui="앱 밖 접속" name={name} desc={on ? t('끄면 모든 회사의 접속을 막습니다. 읽은 내용은 그 회사로 갑니다.', 'Turn this off to block every company. What an agent reads goes to its company.')
        : t('꺼져 있어 앱 밖의 어떤 에이전트도 이 앱을 쓰지 못합니다. 회사별 권한은 그대로 두었다가 켜면 다시 씁니다.', 'Off: no agent outside the app can use it. Each company\'s permissions are kept for when you turn it on.')}>
        <Switch on={on} disabled={set.isPending} label={name} ui="앱 밖 접속 스위치" onChange={(v) => set.mutate(v)} />
      </SetRow>
    </div>
    {on && <>
      <p className="oa-label">{t('회사별 권한', 'Permissions by company')}</p>
      <div className="setup set-rows" data-ui="에이전트 연결 묶음">
        {companies.map((c) => <CompanyRow key={c.key} c={c} agents={setup.agents.filter((a) => COMPANY_OF[a.key] === c.key)} onSaved={onSaved} />)}
      </div>
    </>}
  </>)
}

function summary(c: Company): string {
  if (!c.allowed) return t('막음. 이 앱을 쓰지 못합니다.', 'Blocked. It cannot use this app.')
  const reads = [c.projects && (c.scope ? t(`프로젝트 ${c.scope.length}개`, `${c.scope.length} projects`) : t('프로젝트', 'projects')), c.library && t('라이브러리', 'library'), c.chats && t('대화', 'conversations')].filter(Boolean)
  return t(`읽기: ${reads.join(', ') || '꺼짐'} · 쓰기: ${c.write ? '켜짐' : '꺼짐'}`, `Read: ${reads.join(', ') || 'off'} · Write: ${c.write ? 'on' : 'off'}`) + (c.say && c.chats && !c.scope ? t(' · 중앙에 말하기: 켜짐', ' · Speak to Central: on') : '')
}

function CompanyRow({ c, agents, onSaved }: { c: Company; agents: Agent[]; onSaved: Saved }) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const name = COMPANY[c.key]()
  const set = useMutation({
    mutationFn: (change: OutsidePermsBody) => setupApi.setOutsidePerms(c.key, change),
    onSuccess: (v) => { client.setQueryData(qk.setup, v); void client.invalidateQueries({ queryKey: qk.outsideLog }); onSaved(t(`권한을 바꿨습니다: ${name}`, `Permissions changed: ${name}`)) },
    onError: (e) => onSaved(e.message),
  })
  // 등록했거나 접속한 적 있거나 막은 회사에는 스위치. Grok은 Claude Code의 등록을 읽어 연결하지 않고도 접속한다
  const known = c.key === 'other' || !!c.at || !c.allowed || agents.some((a) => a.registered || a.at)
  const only = agents.length === 1 ? agents[0] : undefined
  return (<>
    <SetupRow ok={c.allowed && (!!c.at || agents.some((a) => a.registered || !!a.at))} optional name={name} sub={agents.map((a) => a.name).join(' · ')} ui="회사 권한 줄" open={open} onToggle={() => setOpen(!open)}
      action={known ? <Switch on={c.allowed} disabled={set.isPending} label={t(`${name} 접속 받기`, `Allow ${name} to connect`)} ui="접속 받기" onChange={(allowed) => set.mutate({ allowed })} /> : only && <ConnectButtons a={only} onSaved={onSaved} />}>
      {!known && only ? <AgentState a={only} /> : <>{summary(c)}{c.key === 'other' && t(' 위에 없는 이름으로 접속하는 에이전트입니다.', ' Agents that connect under a name not listed above.')}</>}
    </SetupRow>
    {open && <div className="oa-in" data-ui="회사 권한">
      {c.allowed && <Perms c={c} name={name} busy={set.isPending} change={(x) => set.mutate(x)} />}
      {agents.length > 0 && <Group title={t('연결', 'Connection')}>
        {agents.map((a) => <Line key={a.key} ui={AGENT_UI[a.key]} name={a.name} desc={<AgentState a={a} />}><ConnectButtons a={a} onSaved={onSaved} /></Line>)}
      </Group>}
      <History company={c.key} />
    </div>}
  </>)
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => <div className="oa-group"><div className="oa-label">{title}</div>{children}</div>
const Line = ({ name, desc, ui, children }: { name: string; desc: ReactNode; ui: string; children?: ReactNode }) =>
  <div className="oa-line" data-ui={ui}><div><div>{name}</div><div className="set-desc">{desc}</div></div><div className="setup-act">{children}</div></div>

function Perms({ c, name, busy, change }: { c: Company; name: string; busy: boolean; change(x: OutsidePermsBody): void }) {
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  const { scope } = c, can = c.chats && !scope
  const sw = (perm: 'projects' | 'library' | 'chats' | 'write', label: string) => <Switch on={c[perm]} disabled={busy} label={`${name}: ${label}`} ui="회사 권한 스위치" onChange={(v) => change({ [perm]: v })} />
  return (<>
    <Group title={t('읽기', 'Read')}>
      <Line ui="프로젝트 읽기" name={t('프로젝트', 'Projects')} desc={t('노트, 기록, 작업, 결과물', 'Notes, records, tasks and outputs')}>{sw('projects', t('프로젝트 읽기', 'read projects'))}</Line>
      <Line ui="라이브러리 읽기" name={t('라이브러리', 'Library')} desc={t('개념노트, 논문, 공부', 'Concept notes, papers and study plans')}>{sw('library', t('라이브러리 읽기', 'read the library'))}</Line>
      <Line ui="대화 읽기" name={t('대화', 'Conversations')} desc={t('에이전트와 나눈 대화. 키, 토큰, 이메일은 가립니다.', 'Your conversations with agents. Keys, tokens and emails are hidden.')}>{sw('chats', t('대화 읽기', 'read conversations'))}</Line>
      <Line ui="읽는 범위" name={t('읽는 범위', 'Which projects')} desc={scope ? t('프로젝트와 대화에 함께 적용합니다. 중앙의 대화는 읽지 못합니다.', 'Applies to projects and conversations. Central is not included.') : t('프로젝트와 대화에 함께 적용합니다.', 'Applies to projects and conversations.')}>
        <Select mini aria-label={t(`${name}: 읽는 범위`, `${name}: which projects`)} disabled={busy} value={scope ? 'some' : 'all'} onChange={(e) => change({ scope: e.target.value === 'all' ? null : [] })}>
          <option value="all">{t('모든 프로젝트', 'All projects')}</option>
          <option value="some">{t('고른 프로젝트', 'Chosen projects')}</option>
        </Select>
      </Line>
      {scope && <div className="oa-pick" data-ui="읽을 프로젝트">
        {projects?.map((p) => <label key={p.id}><input type="checkbox" disabled={busy} checked={scope.includes(p.id)} onChange={(e) => change({ scope: e.target.checked ? [...scope, p.id] : scope.filter((x) => x !== p.id) })} />{p.title}</label>)}
      </div>}
    </Group>
    <Group title={t('쓰기', 'Write')}>
      <Line ui="쓰기 권한" name={t('프로젝트와 라이브러리', 'Projects and library')} desc={t('읽기를 켠 곳의 노트와 기록을 더하고 고칩니다.', 'Add and change notes and records where reading is on.')}>{sw('write', t('쓰기', 'write'))}</Line>
      <Line ui="중앙에 말하기" name={t('중앙에 말하기', 'Speak to Central')} desc={can ? t('중앙은 질문에 바로 답합니다. 그 말로 대화를 열거나 다른 대화에 전하려면 허락 카드가 뜹니다.', 'Central answers questions. Opening or sending to a conversation because of it shows you a permission card.')
        : t('대화 읽기를 켜고 모든 프로젝트를 읽을 때만 켤 수 있습니다.', 'Needs reading conversations on, for all projects.')}>
        <Switch on={c.say && can} disabled={busy || !can} label={t(`${name}: 중앙에 말하기`, `${name}: speak to Central`)} ui="회사 권한 스위치" onChange={(say) => change({ say })} />
      </Line>
    </Group>
  </>)
}

/**
 * 등록과 부름은 다르다 (10/21): 등록했으면 "등록됨", 부른 때는 MCP 도구가 앱을 부를 때 적힌다.
 * 등록은 「연결」 하나로 (11/8 "MCP 연결은 기본 기능"): 앱이 Claude 앱 설정 파일에 적거나 `mcp add`를 대신 부른다
 */
function AgentState({ a }: { a: Agent }) {
  const desktop = a.key === 'claude-desktop'
  if (a.at) return t(`${a.registered ? '등록됨. ' : ''}${when(a.at)}에 불렀습니다.`, `${a.registered ? 'Registered. ' : ''}Last called ${when(a.at)}.`)
  if (a.registered) return desktop ? t('등록됨. Claude 앱을 껐다 켜면 도구가 보입니다.', 'Registered. Quit and reopen the Claude app to see the tools.') : t('등록됨. 아직 부른 적 없습니다.', 'Registered. Not called yet.')
  if (desktop) return a.installed ? t('「연결」을 누르면 Claude 앱 설정에 더합니다.', 'Connect adds this app to the Claude app settings.') : t(`${HERE.ko}에 Claude 앱이 없습니다.`, `The Claude app is not on ${HERE.en}.`)
  // 명령이 없으면 등록도 실패한다 (10/21 맥미니): 먼저 깔 것을 보인다
  if (!a.installed) return t(`${HERE.ko}에 ${a.name}${/k$/.test(a.name) ? '이' : '가'} 없습니다. 먼저 깔아 주세요.`, `${a.name} is not on ${HERE.en}. Install it first.`)
  return a.key === 'antigravity' ? t('「연결」을 누르면 등록합니다. Gemini가 씁니다.', 'Press Connect to register it. Gemini runs in it.') : t('「연결」을 누르거나 명령을 터미널에 붙이세요.', 'Press Connect, or paste the command in a terminal.')
}

/** 등록하지 않은 에이전트의 「명령 복사」와 「연결」. 터미널 명령은 「명령 복사」의 툴팁으로 (11/29 결정 안 A) */
function ConnectButtons({ a, onSaved }: { a: Agent; onSaved: Saved }) {
  const client = useQueryClient()
  const connect = useMutation({
    mutationFn: () => setupApi.registerAgent(a.key),
    onSuccess: (v) => { client.setQueryData(qk.setup, v); onSaved(a.key === 'claude-desktop' ? t('Claude 앱에 연결했습니다. Claude 앱을 껐다 켜면 이 앱의 도구가 보입니다', 'Connected to the Claude app. Quit and reopen it to see this app\'s tools') : t(`${a.name}에 연결했습니다`, `Connected to ${a.name}`)) },
    onError: (e) => onSaved(e.message),
  })
  if (a.registered) return null
  const copy = a.key === 'claude-desktop' ? null : a.installed ? a.command : a.at ? null : INSTALL[a.key]
  return (<>
    {copy && <CopyCommandButton text={copy} tip label={t(`${a.name} 명령 복사`, `Copy the ${a.name} command`)} onSaved={onSaved} />}
    {a.installed && <Button disabled={connect.isPending} onClick={() => connect.mutate()}>{connect.isPending ? t('연결하는 중…', 'Connecting…') : t('연결', 'Connect')}</Button>}
  </>)
}

const AGENT: Record<Exclude<OutsideKey, 'other'>, () => string> = { 'claude-desktop': () => t('Claude 앱', 'Claude app'), 'claude-code': () => 'Claude Code', codex: () => 'Codex', antigravity: () => 'Antigravity', grok: () => 'Grok' }
const AREA: Record<OutsideArea, () => string> = { app: () => t('앱 사용법과 피드백', 'App guide and feedback'), projects: () => t('프로젝트', 'Projects'), library: () => t('라이브러리', 'Library'), chats: () => t('대화', 'Conversations') }
const PERM: Record<NonNullable<OutsideLogRow['set']>['perm'], () => string> = {
  on: () => t('전체 접속', 'All connections'), allowed: () => t('접속', 'Connections'), projects: () => t('프로젝트 읽기', 'Read projects'), library: () => t('라이브러리 읽기', 'Read library'),
  chats: () => t('대화 읽기', 'Read conversations'), write: () => t('쓰기', 'Write'), say: () => t('중앙에 말하기', 'Speak to Central'), scope: () => t('읽는 범위', 'Which projects'),
}

/** 이력 한 줄의 글 */
export function logText(r: OutsideLogRow, title: (id: string) => string): string {
  if (r.set) return `${PERM[r.set.perm]()}: ${r.set.perm === 'scope' ? (r.set.count == null ? t('모든 프로젝트', 'all projects') : t(`프로젝트 ${r.set.count}개`, `${r.set.count} projects`)) : r.set.to ? t('켬', 'on') : t('끔', 'off')}`
  const did = r.result === 'refused' ? t('막힘', 'Refused') : r.result === 'failed' ? t('되지 않음', 'Failed') : r.write ? t('수정', 'Changed') : t('읽음', 'Read')
  return [did, r.project ? title(r.project) : r.area && AREA[r.area](), r.what, r.tool].filter(Boolean).join(' · ')
}

function History({ company }: { company: OutsideCompany }) {
  const [kind, setKind] = useState<'all' | 'changed'>('all')
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  const log = useInfiniteQuery({
    queryKey: [...qk.outsideLog, company, kind], initialPageParam: 0, refetchOnMount: 'always',
    queryFn: ({ pageParam }) => setupApi.outsideLog(company, kind, pageParam),
    getNextPageParam: (last, pages) => (last.more ? pages.reduce((n, p) => n + p.rows.length, 0) : undefined),
  })
  // 읽는 사이 새 줄이 앞에 들어오면 다음 쪽에 같은 줄이 또 온다
  const rows = [...new Map((log.data?.pages.flatMap((p) => p.rows) ?? []).map((r) => [r.id, r])).values()]
  return (
    <div className="oa-group" data-ui="앱 밖 이력">
      <div className="oa-log-head"><span className="oa-label">{t('이력', 'History')}</span>
        <Segmented small role="group" aria-label={t('보일 이력', 'History to show')}>
          <button type="button" className={kind === 'all' ? 'on' : ''} aria-pressed={kind === 'all'} onClick={() => setKind('all')}>{t('모두', 'All')}</button>
          <button type="button" className={kind === 'changed' ? 'on' : ''} aria-pressed={kind === 'changed'} onClick={() => setKind('changed')}>{t('수정과 막힘', 'Changes and refusals')}</button>
        </Segmented>
      </div>
      {log.error ? <p className="set-desc error-text">{log.error.message}</p> : !log.data ? <p className="set-desc">{t('읽는 중…', 'Reading…')}</p> : !rows.length ? <p className="set-desc">{t('아직 없습니다.', 'Nothing yet.')}</p>
        : <ul className="oa-log">{rows.map((r) => (
          <li key={r.id} data-ui="이력 줄"><span className="muted">{when(r.at)}</span><span>{r.set ? t('나', 'You') : r.agent && r.agent !== 'other' ? AGENT[r.agent]() : r.name || OTHER()}</span>
            <span className={r.result === 'refused' ? 'error-text' : undefined}>{logText(r, (id) => projects?.find((p) => p.id === id)?.title ?? id)}</span></li>))}</ul>}
      {log.hasNextPage && <Button disabled={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()}>{t('더 보기', 'Show more')}</Button>}
    </div>
  )
}
