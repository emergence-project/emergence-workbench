import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { agentChatsApi, APP_RID, CENTRAL_RID, type Chat } from './api'
import { errorOf } from './AgentChatParts'
import { t } from './i18n'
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
