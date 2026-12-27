import { LIBRARY_RID } from '@rw/core'
import { APP_RID, CENTRAL_RID, DEBATE_RID, type Chat } from './api'
import { useChatList, useProjects } from './AgentChatParts'
import { t } from './i18n'

/**
 * 다른 컴퓨터의 대화를 이 컴퓨터에서 이어 할 수 없는 까닭 (AgentForeign.tsx). 이어 할 수 있거나 아직 모르면 undefined.
 * 서버(agentShare.ts continueHere)가 거절하는 경우를 미리 보인다: 누른 뒤에야 거절해 되지 않는 단추로 보였다 (12/27 피드백).
 * 중앙이 이미 있는 경우는 「지금 중앙으로」가 따로 있어 AgentForeign.tsx가 본다.
 */
export function useContinueBlock(chat: Pick<Chat, 'rid'>): string | undefined {
  const list = useChatList().data, projects = useProjects()
  if (chat.rid === APP_RID) return list && !list.app ? t('이 컴퓨터에 앱 저장소가 없어 읽기만 합니다.', 'Read-only: the app repository is not on this computer.') : undefined
  if ([CENTRAL_RID, DEBATE_RID, LIBRARY_RID].includes(chat.rid) || !projects || projects.some((p) => p.id === chat.rid)) return undefined
  return t('이 컴퓨터에 그 프로젝트가 없어 읽기만 합니다. 프로젝트를 받으면 이어 할 수 있습니다.', 'Read-only: that project is not on this computer. Get the project to continue here.')
}
