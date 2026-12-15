import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { agentChatsApi, APP_RID, CENTRAL_RID, type Chat } from './api'
import { errorOf } from './AgentChatParts'
import { askConfirm } from './askText'
import { t } from './i18n'
import { go } from './router'
import { qk } from './queries'

/** 지금 묻는 중인 프로젝트 (같은 프로젝트를 빠르게 다시 열어도 한 번만) */
const asking = new Set<string>()

/**
 * 프로젝트를 열면 그 프로젝트의 주 대화가 없을 때 만들어 둔다 (12/15 사용자 결정, 서버 ensureMain). 돌리지는 않는다: 기본 점검은 사용자가 처음 열 때(useOpenMain).
 * 열 때마다 묻는다(서버가 열린 주 대화가 있으면 아무것도 하지 않는다): 주 대화를 지우거나 보관한 뒤 다시 열면 창을 새로 고치지 않아도 새로 생긴다
 */
export function useProjectMain(rid: string | null) {
  const client = useQueryClient()
  useEffect(() => {
    if (!rid || rid === APP_RID || rid === CENTRAL_RID || rid === LIBRARY_RID || asking.has(rid)) return
    asking.add(rid)
    void agentChatsApi.ensureMain(rid).then((r) => { if (r.chat) void client.invalidateQueries({ queryKey: qk.agentChats }) }, () => undefined).finally(() => asking.delete(rid))
  }, [rid, client])
}

/** 대화 ⋯의 「주 대화로 정하기」: 이 컴퓨터의 프로젝트 대화(보관 · 앱 · 중앙 · 지식 빼고)만. 아니면 undefined (메뉴에 없음) */
export function useSetMain(chat: Chat, onSaved: (m: string) => void, onError: (m: string) => void): (() => void) | undefined {
  const client = useQueryClient()
  if (chat.machine || chat.archived || chat.rid === CENTRAL_RID || chat.rid === APP_RID || chat.rid === LIBRARY_RID) return undefined
  return () => void agentChatsApi.setMain(chat.id, true).then((c) => {
    client.setQueryData(qk.agentChat(chat.id), c)
    void client.invalidateQueries({ queryKey: qk.agentChats })
    onSaved(t('프로젝트의 주 대화로 정했습니다', 'Set as the project main conversation'))
  }, (e: unknown) => onError(errorOf(e)))
}

/** 아직 열어 보지 않은 주 대화를 처음 열면 기본 점검을 시작한다 (12/15 사용자 결정 「주 대화를 처음 열 때」, 서버 openMain). 한 번만 부른다 */
export function useOpenMain(chat: Chat | undefined) {
  const client = useQueryClient()
  const id = chat?.unopened && !chat.archived ? chat.id : undefined
  useEffect(() => {
    if (!id || opened.has(id)) return
    opened.add(id)
    void agentChatsApi.openMain(id).then((c) => { client.setQueryData(qk.agentChat(id), c); void client.invalidateQueries({ queryKey: qk.agentChats }) }, () => { opened.delete(id) })
  }, [id, client])
}
const opened = new Set<string>()

/**
 * 주 대화 새로 시작 (12/15 사용자 「컨텍스트가 차거나 맥락이 이상해지면 새로 시작」): 묻고, 이 주 대화는 보관함에 두고 새 주 대화로 간다.
 * 새 주 대화는 열리면서 기본 점검부터 다시 한다(useOpenMain). 열린 주 대화(이 컴퓨터 · 보관 안 함)만, 아니면 undefined
 */
export function useFreshMain(chat: Chat, onError: (m: string) => void): (() => void) | undefined {
  const client = useQueryClient()
  if (!chat.main || chat.machine || chat.archived) return undefined
  return () => void (async () => {
    const ok = await askConfirm({ title: t('주 대화를 새로 시작할까요?', 'Start the main conversation fresh?'), hint: t('이 대화는 보관함에 남고, 새 주 대화가 프로젝트 기본 점검부터 다시 합니다. 남길 것은 프로젝트 기록 · 할 일에 있는지 먼저 보세요.', 'This conversation stays in the archive, and a new main conversation starts again from the basic project check. Make sure what should last is in the project records and to-dos.'), ok: t('새로 시작', 'Start fresh') })
    if (!ok) return
    try {
      const made = await agentChatsApi.freshMain(chat.id)
      client.setQueryData(qk.agentChat(made.id), made)
      void client.invalidateQueries({ queryKey: qk.agentChats })
      go({ page: 'agent', id: made.id })
    } catch (e) { onError(errorOf(e)) }
  })()
}
