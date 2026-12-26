import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { setupApi, type SetupView } from './api'
import { AgentHooks } from './AgentHooks'
import { AgentMcpTable } from './AgentMcpTable'
import { t, HERE } from './i18n'
import { qk } from './queries'
import { SetupRow as Row } from './parts/SetupRow'
import { when } from './SetupChecklist'
import { CopyCommandButton } from './CopyCommandButton'
import type { AgentSub } from './router'
import { AgentAccountsPage } from './AgentAccountTable'
import { AgentConversationPage } from './AgentConversationSettings'
import { AgentPermissionsPage } from './AgentAutoSettings'
import { Button } from './parts/Button'

/** 설정 › 에이전트의 하위 쪽 이름 (왼쪽 목록의 하위 줄과 그 쪽의 제목이 함께 쓴다) */
/** 하위 쪽 이름. multi = 여러 기기로 쓰기가 켜져 있음 (12/2: 꺼져 있으면 기기 이야기가 없어 「에이전트 계정」) */
export const AGENT_SUB_NAME: Record<AgentSub, (multi?: boolean) => string> = {
  accounts: (multi) => multi ? t('에이전트 계정과 기기관리', 'Agent accounts and devices') : t('에이전트 계정', 'Agent accounts'),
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
 * 계정과 기기관리(기기별 계정 표 · API 키) · 대화 기본 설정(정하는 차례 · 계정 · 모델 · 노력 · 중앙) · 권한과 자동화 범위(맡는 일 · 허락 · 자동으로 하는 일 · 알림)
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
    <p className="set-desc">{t('이 앱이 MCP 서버가 되어, 앱 밖에서 연 에이전트가 이 앱의 도구를 씁니다.', 'This app acts as an MCP server, so agents opened outside the app use its tools.')}</p>
    <div className="setup set-rows" data-ui="에이전트 연결 묶음">
      {setup.data ? setup.data.agents.map((a) => <McpRow key={a.key} a={a} onSaved={onSaved} />)
        : <p className="muted setup-row">{setup.error?.message ?? t('읽는 중…', 'Reading…')}</p>}
    </div>
    <AgentMcpTable onSaved={onSaved} />
    <AgentHooks onSaved={onSaved} />
  </>)
}

const MCP_UI: Record<SetupView['agents'][number]['key'], string> = { 'claude-desktop': 'Claude 앱 연결', 'claude-code': 'Claude Code 연결', codex: 'Codex 연결' }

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
  const install = desktop ? '' : a.key === 'codex' ? 'npm install -g @openai/codex' : 'npm install -g @anthropic-ai/claude-code'
  // 설명은 한 줄, 터미널 명령은 「명령 복사」의 툴팁으로 (11/29 결정 안 A: 명령 줄 같은 긴 글은 소개 › 설정으로)
  const copy = desktop ? null : absent ? install : !a.registered && a.installed ? a.command : null
  return (
    <Row ok={a.registered || !!a.at} optional name={a.name} sub="MCP" ui={MCP_UI[a.key]}
      action={(copy || (!a.registered && a.installed)) && <>
        {copy && <CopyCommandButton text={copy} tip label={t(`${a.name} 명령 복사`, `Copy the ${a.name} command`)} onSaved={onSaved} />}
        {!a.registered && a.installed && <Button disabled={connect.isPending} onClick={() => connect.mutate()}>{connect.isPending ? t('연결하는 중…', 'Connecting…') : t('연결', 'Connect')}</Button>}
      </>}>
      {connect.error && <span className="error-text">{connect.error.message} </span>}
      {a.at ? t(`${a.registered ? '등록됨. ' : ''}${when(a.at)}에 불렀습니다.`, `${a.registered ? 'Registered. ' : ''}Last called ${when(a.at)}.`)
        : a.registered ? (desktop ? t('등록됨. Claude 앱을 껐다 켜면 도구가 보입니다.', 'Registered. Quit and reopen the Claude app to see the tools.') : t('등록됨. 아직 부른 적 없습니다.', 'Registered. Not called yet.'))
        : desktop ? (a.installed ? t('「연결」을 누르면 Claude 앱 설정에 더합니다.', 'Connect adds this app to the Claude app settings.') : t(`${HERE.ko}에 Claude 앱이 없습니다.`, `The Claude app is not on ${HERE.en}.`))
        : absent ? t(`${HERE.ko}에 ${a.name}가 없습니다. 먼저 깔아 주세요.`, `${a.name} is not on ${HERE.en}. Install it first.`)
        : t('「연결」을 누르거나 명령을 터미널에 붙이세요.', 'Press Connect, or paste the command in a terminal.')}
    </Row>
  )
}
