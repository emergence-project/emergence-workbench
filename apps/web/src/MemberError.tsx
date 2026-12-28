// 방 사람 · 토론 참가자가 답하지 못한 줄: 까닭, 그리고 설정이 덜 된 탓이면 고치는 설정 화면으로 가는 링크 (12/28 피드백 「이건 어떻게 고치지?」)
import { agentTrouble, answerTrouble, TROUBLE_NAME, troubleRoute } from './agentTrouble'
import { useAgentKinds } from './AgentPick'
import type { AgentKind } from './api'
import { t } from './i18n'
import { TextButton } from './parts/Button'
import { href } from './router'

export function MemberError({ agent, error }: { agent: AgentKind; error: string }) {
  const kind = useAgentKinds()?.find((k) => k.id === agent)
  const why = agentTrouble(kind) ?? answerTrouble(agent, error)
  return (
    <span>
      <span className="error-text">! {error}</span>
      {why && <>{' '}<TextButton data-ui="답 못 한 까닭 고치기" href={href(troubleRoute(agent, why))}>
        {why !== 'key' ? t(`${TROUBLE_NAME[why]} · 설정에서 고치기 ›`, `${TROUBLE_NAME[why]} · Fix in Settings ›`)
          : kind?.key ? t('API 키에서 관리 ›', 'Manage in API keys ›') : t('API 키에서 키 넣기 ›', 'Add a key in API keys ›')}
      </TextButton></>}
    </span>
  )
}
