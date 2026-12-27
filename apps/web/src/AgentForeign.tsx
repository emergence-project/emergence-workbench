import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, CENTRAL_RID, type Chat } from './api'
import { useChatList } from './AgentChatParts'
import { t } from './i18n'
import { qk } from './queries'
import { go } from './router'
import { Button } from './parts/Button'
import { useContinueBlock } from './foreignContinue'

/**
 * 다른 컴퓨터에서 돌린 대화의 입력란 자리 (11/20 「읽기만 보이게」 + 요약으로 이어 하기, 서버 agentShare.ts):
 * 이 컴퓨터에서는 읽기만 하고, 「이 컴퓨터에서 이어 하기」가 같은 프로젝트의 새 대화를 열어 앞 대화를 첫 지시에 붙여 넘긴다.
 * 중앙은 컴퓨터에 하나라(11/26) 이 컴퓨터에 중앙이 있으면 다른 컴퓨터의 중앙은 이어 오지 않는다: 누른 뒤 거절하지 않고 처음부터 까닭과 「지금 중앙으로」를 보인다 (12/27 피드백).
 */
export function ForeignBar({ chat }: { chat: Chat }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const block = useContinueBlock(chat)
  const go_ = async () => {
    setBusy(true); setFail(null)
    try {
      const c = await agentChatsApi.continueHere(chat.id)
      client.setQueryData(qk.agentChat(c.id), c)
      void client.invalidateQueries({ queryKey: qk.agentChats })
      go({ page: 'agent', id: c.id })
    } catch (e) { setFail(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const chats = useChatList().data?.chats
  const central = chat.rid === CENTRAL_RID ? chats?.find((c) => c.rid === CENTRAL_RID && !c.archived && !c.machine && !c.local) : undefined
  if (central) return (
    <div className="ac-compose ac-foreign" data-ui="다른 컴퓨터 대화">
      <div className="ac-foreign-text">
        <b>{t(`${chat.machine}에서 돌린 중앙 대화`, `Central conversation that ran on ${chat.machine}`)}</b>
        <span className="muted">{t('중앙은 컴퓨터에 하나라 여기서는 읽기만 합니다. 이어 갈 내용은 이 컴퓨터의 중앙에 말하세요.', 'Read-only here: each computer has one Central. Tell this computer\'s Central what to carry on.')}</span>
      </div>
      <div className="ac-foreign-act"><Button sm data-ui="지금 중앙으로" onClick={() => go({ page: 'agent', id: central.id })}>{t('지금 중앙으로', 'Go to Central')}</Button></div>
    </div>
  )
  return (
    <div className="ac-compose ac-foreign" data-ui="다른 컴퓨터 대화">
      <div className="ac-foreign-text">
        <b>{t(`${chat.machine}에서 돌린 대화`, `Ran on ${chat.machine}`)}</b>
        <span className="muted">{block ?? t('이 컴퓨터에서는 읽기만 합니다. 이어 하면 이 컴퓨터에 새 대화를 열고, 앞 대화를 첫 지시에 붙여 넘깁니다.', 'Read-only on this computer. Continuing opens a new conversation here and passes the earlier conversation with your first message.')}</span>
      </div>
      {!block && <div className="ac-foreign-act"><Button primary sm data-ui="이 컴퓨터에서 이어 하기" disabled={busy} onClick={() => void go_()}>{t('이 컴퓨터에서 이어 하기', 'Continue on this computer')}</Button></div>}
      {fail && <div className="error-text">{fail}</div>}
    </div>
  )
}
