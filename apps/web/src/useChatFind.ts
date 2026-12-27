// 대화 찾기 (12/26): 이름과 글을 함께, 보관함과 다른 컴퓨터의 대화까지. 「대화 목록」 쪽과 오른쪽 에이전트 칸이 함께 쓴다
import { useDeferredValue, useMemo } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { agentChatsApi, type ChatRow } from './api'
import { qk } from './queries'

/** 글자를 치는 동안은 묻지 않는다: 0.25초 멈추면 찾고, 그 앞에 다음 글자가 오면 그만둔다 */
const typed = (signal: AbortSignal) => new Promise<void>((ok, no) => {
  const timer = setTimeout(ok, 250)
  signal.addEventListener('abort', () => { clearTimeout(timer); no(new DOMException('Superseded', 'AbortError')) }, { once: true })
})

export function useChatFind(find: string) {
  const term = useDeferredValue(find.trim()), finding = term !== ''
  const said = useQuery({ queryKey: qk.agentChatFind(term), queryFn: async ({ signal }) => { await typed(signal); return agentChatsApi.find(term.slice(0, 200), signal) }, enabled: finding, retry: false, staleTime: 30_000, placeholderData: keepPreviousData })
  const hits = useMemo(() => new Map(said.data?.map((h) => [h.id, h.text])), [said.data])
  const named = (c: ChatRow) => c.title.toLowerCase().includes(term.toLowerCase())
  const textOf = (c: ChatRow) => (finding ? hits.get(c.id) : undefined)
  return {
    finding, busy: said.isFetching, error: said.error,
    /** 제목에 없고 글에만 있을 때 줄 아래에 보일 앞뒤 말 */
    hitOf: (c: ChatRow) => (named(c) ? undefined : textOf(c)),
    found: (c: ChatRow) => named(c) || !!textOf(c),
  }
}
