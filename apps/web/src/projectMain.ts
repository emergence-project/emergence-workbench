import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { agentChatsApi, APP_RID, CENTRAL_RID, type Chat } from './api'
import { errorOf } from './AgentChatParts'
import { t } from './i18n'
import { qk } from './queries'

/** 이번 창에서 이미 물은 프로젝트 (프로젝트를 열 때마다 서버를 부르지 않게) */
const asked = new Set<string>()

/**
 * 프로젝트를 처음 열면 그 프로젝트의 주 대화를 만든다 (12/15 사용자 결정 「앱이 프로젝트마다 미리 만듦」, 서버 ensureMain).
 * 주 대화는 그 프로젝트 관리 책임자다(중앙이 앱 관리자인 것처럼): 첫 지시로 프로젝트 기본 점검을 한다. 이미 있으면(보관한 것도) 서버가 아무것도 하지 않는다
 */
export function useProjectMain(rid: string | null) {
  const client = useQueryClient()
  useEffect(() => {
    if (!rid || rid === APP_RID || rid === CENTRAL_RID || rid === LIBRARY_RID || asked.has(rid)) return
    asked.add(rid)
    void agentChatsApi.ensureMain(rid).then((r) => { if (r.chat) void client.invalidateQueries({ queryKey: qk.agentChats }) }, () => { asked.delete(rid) })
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
