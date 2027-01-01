import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { prNumbers } from '@rw/core'
import type { ChatPr } from '@rw/core/contract/chatPrs'
import { agentChatsApi } from './api/agentChats'
import type { Chat } from './api'
import { qk } from './queries'

/**
 * 대화가 만들었거나 말한 PR (서버 chatPrs.ts). 링크 칸의 「PR」과 글 속 PR 번호의 툴팁이 같은 답을 쓴다.
 * 무엇이 드는지는 서버가 정한다(잘린 앞줄까지 본다). 여기서 센 번호는 새 번호가 나왔을 때 다시 받는 표시일 뿐이다
 */
export function useChatPrs(chat: Pick<Chat, 'id' | 'pr' | 'items'> | undefined, on: boolean): ChatPr[] | undefined {
  const items = on ? chat?.items : undefined
  const seen = useMemo(() => [...new Set((items ?? []).flatMap((i) => (i.kind === 'user' || i.kind === 'text' ? prNumbers(i.text) : [])))].sort((a, b) => a - b).join(), [items])
  const id = chat?.id ?? ''
  return useQuery({
    queryKey: qk.agentChatPrs(id, `${chat?.pr?.number ?? ''}/${seen}`), queryFn: () => agentChatsApi.prs(id), enabled: on && !!chat, staleTime: 60_000,
    // 같은 대화에 새 번호가 나온 동안은 앞의 답을 그대로 보인다
    placeholderData: (was, q) => (q?.queryKey[1] === id ? was : undefined),
  }).data?.prs
}
