import { useQuery } from '@tanstack/react-query'
import { setupApi } from './api'
import { AgentHooks } from './AgentHooks'
import { AgentMcpTable } from './AgentMcpTable'
import { t } from './i18n'
import { OutsideAgents } from './OutsideAgents'
import { qk } from './queries'
import type { AgentSub } from './router'
import { AgentAccountsPage } from './AgentAccountTable'
import { AgentConversationPage } from './AgentConversationSettings'
import { AgentPermissionsPage } from './AgentAutoSettings'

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
    <p className="set-desc">{t('이 앱이 MCP 서버가 되어, 앱 밖에서 연 에이전트가 이 앱의 도구를 씁니다.', 'This app acts as an MCP server, so agents opened outside the app use its tools.')}</p>
    {setup.data ? <OutsideAgents setup={setup.data} onSaved={onSaved} /> : <p className="muted">{setup.error?.message ?? t('읽는 중…', 'Reading…')}</p>}
    <AgentMcpTable onSaved={onSaved} />
    <AgentHooks onSaved={onSaved} />
  </>)
}
