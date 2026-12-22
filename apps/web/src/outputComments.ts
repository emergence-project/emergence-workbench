// 작업물에 단 댓글이 가는 곳 (명세 122): 그 작업물을 건넨 대화. 없으면(지웠거나 대화가 아닌 곳에서 왔으면) 이 프로젝트의 새 대화
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { askNotify } from './AgentChatParts'
import { agentChatsApi, type Chat, type ChatRow, type OutputRow } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { qk } from './queries'
import { go } from './router'
import type { CommentTo } from './ViewComments'

/** 작업물을 건넨 대화: 마지막 판을 건넨 대화, 그것이 없으면 처음 건넨 대화. 보관한 대화에는 보내지 않는다 */
export function handedBy<C extends Pick<ChatRow, 'id' | 'archived'>>(o: Pick<OutputRow, 'chat' | 'versions'>, chats: readonly C[]): C | undefined {
  const ids = [...o.versions.map((v) => v.by).reverse(), ...(o.chat ? [o.chat] : [])]
  return ids.flatMap((id) => chats.filter((c) => c.id === id && !c.archived))[0]
}

export function useOutputCommentTo(rid: string, o: OutputRow): CommentTo {
  const client = useQueryClient()
  const list = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  const chat = handedBy(o, list.data?.chats ?? [])
  const said = (c: Chat) => {
    client.setQueryData(qk.agentChat(c.id), c)
    void client.invalidateQueries({ queryKey: qk.agentChatLists })
    flash(t(`「${c.title}」에 댓글을 보냈습니다`, `Sent to "${c.title}"`), { label: t('대화 열기', 'Open'), run: () => go({ page: 'agent', id: c.id }) })
  }
  return {
    name: chat ? t(`「${chat.title}」`, `"${chat.title}"`) : t('새 대화', 'a new conversation'),
    send: async (m) => {
      // 목록을 아직 못 읽었으면 읽은 뒤에 정한다: 건넨 대화가 있는데 새 대화를 만들지 않게
      const to = chat ?? handedBy(o, list.data?.chats ?? (await agentChatsApi.list()).chats)
      askNotify()
      said(await (to ? agentChatsApi.send(to.id, m) : agentChatsApi.create({ rid, ...m, scope: { kind: 'project' } })))
    },
  }
}
