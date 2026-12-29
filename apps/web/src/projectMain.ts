import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { agentChatsApi, APP_RID, CENTRAL_RID, type Chat } from './api'
import { errorOf } from './AgentChatParts'
import { t } from './i18n'
import { flash } from './flash'
import { qk } from './queries'
import { go } from './router'

/** 지금 묻는 중인 프로젝트 (같은 프로젝트를 빠르게 다시 열어도 한 번만) */
const asking = new Set<string>()

/**
 * 프로젝트를 열면 그 프로젝트의 주 대화가 없을 때 만들어 둔다 (12/15 사용자 결정, 서버 ensureMain). 돌리지는 않는다: 기본 점검은 사용자가 처음 열 때(useOpenMain).
 * 열 때마다 묻는다(서버가 열린 주 대화가 있으면 아무것도 하지 않는다): 주 대화를 지우거나 보관한 뒤 다시 열면 창을 새로 고치지 않아도 새로 생긴다
 */
export function useProjectMain(rid: string | null, library = false) {
  const client = useQueryClient()
  useEffect(() => {
    if (!rid || rid === APP_RID || rid === CENTRAL_RID || (rid === LIBRARY_RID && !library) || asking.has(rid)) return
    asking.add(rid)
    void agentChatsApi.ensureMain(rid).then((r) => { if (r.chat) void client.invalidateQueries({ queryKey: qk.agentChats }) }, () => undefined).finally(() => asking.delete(rid))
  }, [rid, library, client])
}

/** 지식 · 논문 · 그림 화면 (지식 라이브러리에 속한 화면) */
const LIBRARY_PAGES = new Set(['library', 'kmap', 'study', 'shelf', 'figures'])
/**
 * 지식이나 논문 화면을 열면 지식 라이브러리의 주 대화가 없을 때 만들어 둔다 (12/25 사용자 결정 「지식 주 대화 하나가 문헌도 맡는다」).
 * 라이브러리 폴더를 정한 앱에서만 (없으면 대화가 일할 곳이 없다)
 */
export function useLibraryMain(page: string, ready: boolean) {
  useProjectMain(ready && LIBRARY_PAGES.has(page) ? LIBRARY_RID : null, true)
}

/**
 * 새 프로젝트 창에서 만든 뒤 (명세 171): 「에이전트와 만들기」는 주 대화를 열어 인터뷰를 시작하고, 「직접 만들기」는 첫 화면 위에 프로젝트 고치기 창을 연다(에이전트는 돌지 않는다).
 * 대화를 열지 못하면 프로젝트는 만들어졌으니 까닭을 알리고 첫 화면으로 간다
 */
export async function afterMade(rid: string, how?: 'agent' | 'self'): Promise<void> {
  if (how === 'agent') {
    try {
      const { chat } = await agentChatsApi.interviewMain(rid)
      if (chat) return go({ page: 'agent', id: chat.id })
    } catch (e) { flash(t(`프로젝트는 만들었지만 대화를 열지 못했습니다: ${errorOf(e)}`, `The project was created, but the conversation did not open: ${errorOf(e)}`)) }
  }
  if (how === 'self') editNext = rid
  go({ page: 'overview', rid })
}
/** 첫 화면이 뜰 때 고치기 창을 열 프로젝트 (한 번만) */
let editNext: string | null = null
export function takeEdit(rid: string): boolean {
  if (editNext !== rid) return false
  editNext = null
  return true
}

/** 아직 열어 보지 않은 주 대화를 처음 열면 인터뷰(빈 프로젝트)나 기본 점검을 시작한다 (12/15 사용자 결정 「주 대화를 처음 열 때」, 서버 openMain). 한 번만 부른다 */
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
