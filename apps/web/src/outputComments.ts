// 댓글이 가는 곳 (명세 122). 작업물은 그 작업물을 건넨 대화, 문헌 · 자료 · 노트의 PDF는 오른쪽 사이드바에 열린 대화. 없으면 새 대화
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID, studyOfPlace } from '@rw/core'
import { askNotify } from './AgentChatParts'
import { agentChatsApi, type Chat, type ChatRow, type OutputRow } from './api'
import { uploadFiles } from './chatFiles'
import { flash } from './flash'
import { t } from './i18n'
import { agentPanelKey, openChatInSidebar } from './agentPanelOpen'
import { qk } from './queries'
import { go } from './router'
import { store, str } from './store'
import type { CommentTo } from './ViewComments'

/** 작업물을 건넨 대화: 마지막 판을 건넨 대화, 그것이 없으면 처음 건넨 대화. 보관한 대화에는 보내지 않는다 */
export function handedBy<C extends Pick<ChatRow, 'id' | 'archived'>>(o: Pick<OutputRow, 'chat' | 'versions'>, chats: readonly C[]): C | undefined {
  const ids = [...o.versions.map((v) => v.by).reverse(), ...(o.chat ? [o.chat] : [])]
  return ids.flatMap((id) => chats.filter((c) => c.id === id && !c.archived))[0]
}

/** 오른쪽 사이드바에 열어 둔 대화 가운데 말을 받을 수 있는 것. 보관한 대화 · 다른 컴퓨터의 대화 · 끝낸 주 대화에는 입력란이 없다 */
export function openedBy<C extends Pick<ChatRow, 'id' | 'archived' | 'machine' | 'oldMain'>>(id: string | null, chats: readonly C[]): C | undefined {
  return chats.find((c) => c.id === id && !c.archived && !c.machine && !c.oldMain)
}

/** pick: 대화 목록에서 받을 대화를 고른다. 없으면 rid에 새 대화를 만든다. show: 보낸 뒤 「대화 열기」 */
function useCommentTo(rid: string, pick: (chats: readonly ChatRow[]) => ChatRow | undefined, show: (c: Chat) => void, made?: (c: Chat) => void): CommentTo {
  const client = useQueryClient()
  const list = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  const chat = pick(list.data?.chats ?? [])
  return {
    name: chat ? t(`「${chat.title}」`, `"${chat.title}"`) : t('새 대화', 'a new conversation'),
    send: async (m, done) => {
      // 목록을 아직 못 읽었으면 읽은 뒤에 정한다: 받을 대화가 있는데 새 대화를 만들지 않게
      const to = chat ?? (list.data ? undefined : pick((await agentChatsApi.list()).chats))
      askNotify()
      const said = { ...m, attach: await uploadFiles(m.attach ?? [], to && { chat: to.id }) }
      // 공부 주제가 가진 작업물의 새 대화는 라이브러리의 대화다 (공부 화면의 에이전트 칸과 같다)
      const c = await (to ? agentChatsApi.send(to.id, said) : agentChatsApi.create({ rid: studyOfPlace(rid) ? LIBRARY_RID : rid,...said, scope: { kind: 'project' } }))
      if (!to) made?.(c)
      client.setQueryData(qk.agentChat(c.id), c)
      void client.invalidateQueries({ queryKey: qk.agentChatLists })
      flash(done?.(c.title) ?? t(`「${c.title}」에 댓글을 보냈습니다`, `Sent to "${c.title}"`), { label: t('대화 열기', 'Open'), run: () => show(c) })
    },
  }
}

export const useOutputCommentTo = (rid: string, o: OutputRow): CommentTo => useCommentTo(rid, (chats) => handedBy(o, chats), (c) => go({ page: 'agent', id: c.id }))

/** panel = 그 화면의 에이전트 칸 (프로젝트 id, 프로젝트 밖 화면이면 ANYWHERE). 새로 만든 대화는 그 칸에 열린 대화가 되어 다음 댓글도 받는다 */
export const useSideCommentTo = (rid: string, panel = rid): CommentTo =>
  useCommentTo(rid, (chats) => openedBy(store.get<string | null>(agentPanelKey(panel), null, str), chats), (c) => openChatInSidebar(panel, c.id), (c) => store.set(agentPanelKey(panel), c.id))
