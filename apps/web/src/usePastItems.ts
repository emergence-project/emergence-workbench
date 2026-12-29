// 긴 대화에서 잘려 따로 저장한 앞줄 (12/26): 「이전 n개 ›」를 누를 때 받아 지금 줄 앞에 붙인다. 다른 대화를 열면 다시 접힌다
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { agentChatsApi, type Chat } from './api'
import { qk } from './queries'

export function usePastItems(id: string, chat: Chat | undefined) {
  const [of, setOf] = useState<string | null>(null), past = of === id
  const older = useQuery({
    queryKey: qk.agentChatOlder(id, chat?.trimmed ?? 0), queryFn: () => agentChatsApi.older(id), enabled: past && !!chat?.older, retry: false,
    // 보는 동안 앞줄이 더 잘리면 새로 받을 때까지 받아 둔 것을 보인다. 다른 대화의 줄은 보이지 않는다
    placeholderData: (prev, q) => (q?.queryKey[1] === id ? prev : undefined),
  })
  const now = chat?.items
  const items = useMemo(() => (now && past && older.data ? [...older.data, ...now] : now), [now, past, older.data])
  return { items, past, togglePast: () => setOf(past ? null : id), pastError: past ? older.error?.message : undefined }
}
