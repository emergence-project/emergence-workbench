import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { OutsideKey } from '@rw/core/contract/setup'
import { setupApi, type SetupView } from './api'
import { AgentHooks } from './AgentHooks'
import { AgentMcpTable } from './AgentMcpTable'
import { t, HERE, onWindows } from './i18n'
import { qk } from './queries'
import { SetupRow as Row } from './parts/SetupRow'
import { SetRow, Switch } from './parts/SetRow'
import { when } from './SetupChecklist'
import { CopyCommandButton } from './CopyCommandButton'
import type { AgentSub } from './router'
import { AgentAccountsPage } from './AgentAccountTable'
import { AgentConversationPage } from './AgentConversationSettings'
import { AgentPermissionsPage } from './AgentAutoSettings'
import { Button } from './parts/Button'

/** 설정 › 에이전트의 하위 쪽 이름 (왼쪽 목록의 하위 줄과 그 쪽의 제목이 함께 쓴다) */
export const AGENT_SUB_NAME: Record<AgentSub, () => string> = {
  accounts: () => t('에이전트 계정', 'Agent accounts'),
  conversation: () => t('대화 기본 설정', 'Conversation defaults'),
  // 환경마다의 폴더 (명세 138). 화면은 SettingsPage가 그린다 (EnvFolders.tsx)
  environments: () => t('환경', 'Environments'),
  permissions: () => t('권한과 자동화 범위', 'Permissions and automation'),
  tools: () => t('에이전트 도구와 연결', 'Agent tools and connections'),
  // 사용자 원칙을 고치는 쪽 (12/5 사용자 결정 「추천대로 B」: 설정의 따로 된 부분에서 여기로). 화면은 SettingsPage가 그린다
  rules: () => t('공통 규칙', 'Common rules'),
}

/**
 * 설정 › 에이전트 (12/1 사용자 결정 「에이전트 계정은 설정에서 에이전트 탭을 두고, 에이전트 탭의 하위 탭/목차에서 관리」, 같은 날 시안 「에이전트 설정 탭 넷」으로 다시 나눔):
 * 에이전트 계정(기기별 계정 표 · API 키) · 대화 기본 설정(정하는 차례 · 계정 · 모델 · 노력 · 중앙이 쓸 계정 · 이어서 할 계정 · 중앙) · 권한과 자동화 범위(맡는 일 · 허락 · 자동으로 하는 일 · 알림)
 * · 도구와 연결(이 앱을 부르는 에이전트 · 터미널 세션). 값 모양 · API는 그대로이고 자리와 이름만 옮겼다.
 * 받는 지침(12/4 D1)은 앱 문서의 「에이전트 지침」으로 옮기고, 왼쪽 목록에 그리로 가는 줄 하나를 두었다 (명세 133).
 */
export function AgentSettings({ sub, onSaved }: { sub: AgentSub; onSaved(message: string): void }) {
  if (sub === 'accounts') return <AgentAccountsPage onSaved={onSaved} />
  if (sub === 'conversation') return <AgentConversationPage onSaved={onSaved} />
  if (sub === 'permissions') return <AgentPermissionsPage onSaved={onSaved} />
  return <AgentTools onSaved={onSaved} />
}

/**
 * 에이전트 도구와 연결: 이 앱을 부르는 에이전트(MCP, 10/21 사용자 "Codex 연결이랑 Claude 연결이랑 … 구분해서": 에이전트마다 한 줄) · 터미널 세션(상태 알리기).
 * 질문에 답할 AI 고르기는 계정과 기기관리 › API 키로 옮겼다 (12/1 시안).
 */
function AgentTools({ onSaved }: { onSaved(message: string): void }) {
  const setup = useQuery({ queryKey: qk.setup, queryFn: setupApi.get, refetchOnMount: 'always' })
  return (<>
    <h3 className="set-h3">{t('이 앱을 부르는 에이전트', 'Agents that call this app')}</h3>
    <p className="set-desc">{t('이 앱이 MCP 서버가 되어, 앱 밖에서 연 에이전트가 이 앱의 도구를 씁니다. 스위치를 끄면 그 에이전트의 접속을 막습니다.', 'This app acts as an MCP server, so agents opened outside the app use its tools. Turn a switch off to block that agent.')}</p>
    <div className="setup set-rows" data-ui="에이전트 연결 묶음">
      {setup.data ? <>{setup.data.agents.map((a) => <McpRow key={a.key} a={a} onSaved={onSaved} />)}<OtherRow o={setup.data.otherAgents} onSaved={onSaved} /></>
        : <p className="muted setup-row">{setup.error?.message ?? t('읽는 중…', 'Reading…')}</p>}
    </div>
    {setup.data && <OutsideChats on={setup.data.outsideChats} onSaved={onSaved} />}
    <AgentMcpTable onSaved={onSaved} />
    <AgentHooks onSaved={onSaved} />
  </>)
}

const MCP_UI: Record<SetupView['agents'][number]['key'], string> = { 'claude-desktop': 'Claude 앱 연결', 'claude-code': 'Claude Code 연결', codex: 'Codex 연결', antigravity: 'Antigravity 연결', grok: 'Grok 연결' }
const INSTALL: Partial<Record<SetupView['agents'][number]['key'], string>> = {
  codex: 'npm install -g @openai/codex', 'claude-code': 'npm install -g @anthropic-ai/claude-code',
  antigravity: onWindows ? 'irm https://antigravity.google/cli/install.ps1 | iex' : 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
  grok: onWindows ? 'irm https://x.ai/cli/install.ps1 | iex' : 'curl -fsSL https://x.ai/cli/install.sh | bash',
}
const BLOCKED = () => t('막음. 이 앱의 도구를 쓰지 못합니다.', 'Blocked. It cannot use this app\'s tools.')

/** 접속 받기 스위치 (명세 195): 누르면 바로 적용된다. 등록은 그대로 둔다 */
function AccessSwitch({ id, name, blocked, onSaved }: { id: OutsideKey; name: string; blocked: boolean; onSaved(message: string): void }) {
  const client = useQueryClient()
  const set = useMutation({
    mutationFn: (allowed: boolean) => setupApi.setAgentAccess(id, allowed),
    onSuccess: (v, allowed) => { client.setQueryData(qk.setup, v); onSaved(allowed ? t(`접속을 받습니다: ${name}`, `Connections allowed: ${name}`) : t(`접속을 막았습니다: ${name}`, `Connections blocked: ${name}`)) },
    onError: (e) => onSaved(e.message),
  })
  return <Switch on={!blocked} disabled={set.isPending} label={t(`${name} 접속 받기`, `Allow ${name} to connect`)} ui="접속 받기" onChange={(on) => set.mutate(on)} />
}

/** 앱 밖 에이전트의 대화 읽기 (명세 195 PR 2): 처음에는 꺼져 있다 */
function OutsideChats({ on, onSaved }: { on: boolean; onSaved(message: string): void }) {
  const client = useQueryClient()
  const set = useMutation({
    mutationFn: setupApi.setOutsideChats,
    onSuccess: (v, now) => { client.setQueryData(qk.setup, v); onSaved(now ? t('앱 밖 에이전트가 대화를 읽습니다', 'Outside agents can read conversations') : t('앱 밖 에이전트가 대화를 읽지 못합니다', 'Outside agents cannot read conversations')) },
    onError: (e) => onSaved(e.message),
  })
  const name = t('대화 읽기', 'Read conversations')
  return (
    <div className="set-rows outside-chats" data-ui="앱 밖 대화 읽기 묶음">
      <SetRow ui="앱 밖 대화 읽기" name={name} desc={t('접속을 받는 에이전트가 모든 대화를 읽습니다. 읽은 내용은 그 에이전트의 회사로 갑니다.', 'Agents that may connect can read every conversation. What they read goes to the company behind that agent.')}>
        <Switch on={on} disabled={set.isPending} label={name} ui="앱 밖 대화 읽기 스위치" onChange={(v) => set.mutate(v)} />
      </SetRow>
    </div>
  )
}

/** 목록에 없는 이름으로 접속하는 에이전트를 한 줄로 */
function OtherRow({ o, onSaved }: { o: SetupView['otherAgents']; onSaved(message: string): void }) {
  const name = t('그 밖의 에이전트', 'Other agents')
  return (
    <Row ok={!o.blocked && !!o.at} optional name={name} ui="그 밖의 에이전트" action={<AccessSwitch id="other" name={name} blocked={o.blocked} onSaved={onSaved} />}>
      {o.blocked ? BLOCKED() : <>{t('위에 없는 이름으로 접속하는 에이전트입니다.', 'Agents that connect under a name not listed above.')}{o.at && t(` ${when(o.at)}에 불렀습니다.`, ` Last called ${when(o.at)}.`)}</>}
    </Row>
  )
}

/**
 * 등록과 부름은 다르다 (10/21): 등록했으면 "등록됨", 부른 때는 MCP 도구가 앱을 부를 때 적힌다.
 * 등록은 「연결」 하나로 (11/8 "MCP 연결은 기본 기능"): 앱이 Claude 앱 설정 파일에 적거나 `mcp add`를 대신 부른다. 터미널 명령은 아래 접은 줄에
 */
function McpRow({ a, onSaved }: { a: SetupView['agents'][number]; onSaved(message: string): void }) {
  const client = useQueryClient()
  const connect = useMutation({
    mutationFn: () => setupApi.registerAgent(a.key),
    onSuccess: (v) => { client.setQueryData(qk.setup, v); onSaved(a.key === 'claude-desktop' ? t('Claude 앱에 연결했습니다. Claude 앱을 껐다 켜면 이 앱의 도구가 보입니다', 'Connected to the Claude app. Quit and reopen it to see this app\'s tools') : t(`${a.name}에 연결했습니다`, `Connected to ${a.name}`)) },
  })
  const desktop = a.key === 'claude-desktop'
  // 명령이 없으면 등록도 실패한다 (10/21 맥미니): 먼저 깔 것을 보인다
  const absent = !a.installed && !a.registered && !a.at
  const install = INSTALL[a.key] ?? null
  // 등록했거나 접속한 적 있거나 막은 줄에는 스위치, 아니면 「연결」. Grok은 Claude Code의 등록을 읽어 연결하지 않고도 접속한다
  const known = a.registered || !!a.at || a.blocked
  // 설명은 한 줄, 터미널 명령은 「명령 복사」의 툴팁으로 (11/29 결정 안 A: 명령 줄 같은 긴 글은 소개 › 설정으로)
  const copy = desktop ? null : absent ? install : !a.registered && a.installed ? a.command : null
  return (
    <Row ok={!a.blocked && (a.registered || !!a.at)} optional name={a.name} sub="MCP" ui={MCP_UI[a.key]}
      action={(copy || (!a.registered && a.installed) || known) && <>
        {copy && <CopyCommandButton text={copy} tip label={t(`${a.name} 명령 복사`, `Copy the ${a.name} command`)} onSaved={onSaved} />}
        {!a.registered && a.installed && <Button disabled={connect.isPending} onClick={() => connect.mutate()}>{connect.isPending ? t('연결하는 중…', 'Connecting…') : t('연결', 'Connect')}</Button>}
        {known && <AccessSwitch id={a.key} name={a.name} blocked={a.blocked} onSaved={onSaved} />}
      </>}>
      {connect.error && <span className="error-text">{connect.error.message} </span>}
      {a.blocked ? BLOCKED() : a.at ? t(`${a.registered ? '등록됨. ' : ''}${when(a.at)}에 불렀습니다.`, `${a.registered ? 'Registered. ' : ''}Last called ${when(a.at)}.`)
        : a.registered ? (desktop ? t('등록됨. Claude 앱을 껐다 켜면 도구가 보입니다.', 'Registered. Quit and reopen the Claude app to see the tools.') : t('등록됨. 아직 부른 적 없습니다.', 'Registered. Not called yet.'))
        : desktop ? (a.installed ? t('「연결」을 누르면 Claude 앱 설정에 더합니다.', 'Connect adds this app to the Claude app settings.') : t(`${HERE.ko}에 Claude 앱이 없습니다.`, `The Claude app is not on ${HERE.en}.`))
        : absent ? t(`${HERE.ko}에 ${a.name}${/k$/.test(a.name) ? '이' : '가'} 없습니다. 먼저 깔아 주세요.`, `${a.name} is not on ${HERE.en}. Install it first.`)
        : a.key === 'antigravity' ? t('「연결」을 누르면 등록합니다. Gemini가 씁니다.', 'Press Connect to register it. Gemini runs in it.')
        : t('「연결」을 누르거나 명령을 터미널에 붙이세요.', 'Press Connect, or paste the command in a terminal.')}
    </Row>
  )
}
