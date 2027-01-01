// 에이전트 대화를 묶고 거르는 규칙: 사이드바 목록(AgentChatList.tsx)과 가운데 「에이전트 대화」 쪽(AgentChatsPage.tsx)이 함께 쓴다
import { useEffect, useState } from 'react'
import { LIBRARY_RID } from '@rw/core'
import { APP_RID, type ChatRow } from './api'
import { inBackground, inCloud, toAnswer } from './agentSeen'
import { t } from './i18n'
import { chatPlaceName } from './PlaceMark'
import { store } from './store'

export type ListState = 'mine' | 'live' | 'queued' | 'merge' | 'done'
export const STATES: ListState[] = ['mine', 'live', 'queued', 'merge', 'done']
export const STATE_GROUP: Record<ListState, string> = { mine: t('내 차례', 'Your turn'), live: t('작업 중', 'Working'), queued: t('대기', 'Queued'), merge: t('합치기 전', 'Not merged yet'), done: t('종료', 'Done') }
/**
 * 답할 대화(허락 · 계획 · 물음 · 로그인이 필요한 오류) → 도는 것 → 줄 선 것 → 차례는 끝났지만 PR을 합치지 않은 것 → 나머지 (12/27 사용자 결정).
 * 열어 보지 않은 끝은 내 차례에 넣지 않는다: 답할 것이 없는데 쌓여 「작업 중」을 화면 밖으로 밀었다. 제 묶음에서 주황 점으로 보인다
 */
export const stateOf = (c: ChatRow): ListState => (toAnswer(c) ? 'mine' : c.state === 'running' || inBackground(c) || inCloud(c) ? 'live' : c.state === 'queued' ? 'queued' : c.pr && !c.merged && !c.handedTo ? 'merge' : 'done')

/** 에이전트 화면에서 대화 id 자리에 두는 쪽 주소: #/agent/chats (대화 목록 쪽, 12/16). 화면 파일을 부르지 않게 글자만 둔다 (알림 종 → 저장소 수 → 이 파일이 대화 화면까지 끌어와 고리가 됐다, 2027-01-01) */
export const CHATS_PAGE = 'chats'
/** 프로젝트 하나의 저장소 쪽: #/agent/repo/<프로젝트> (12/23, ReposPage.tsx) */
export const REPO_PAGE = 'repo'
/** 작업물 받은편지함: #/agent/outputs (OutputsInbox.tsx) */
export const OUTPUTS_PAGE = 'outputs'

export const ALL = 'all'
const TARGET_KEY = 'rw-agent-target'
const TARGET_EVENT = 'rw-agent-target'
/** 보관함을 보는지 (예전 사이드바 걸러 보기 값과 같은 열쇠: 'archived'면 보관함). 12/16부터 가운데 「에이전트 대화」 쪽의 보관함 버튼이 쓴다 */
export const ARCHIVE_KEY = 'rw-agent-filter'

/** 대상 이름: 앱 고치기 대화는 「앱 개발」, 개념노트 기록은 「지식」 (대화 줄 표지의 툴팁과 같은 이름, PlaceMark.tsx) */
export const targetName = (rid: string, projects?: { id: string; title: string }[]) => (rid === ALL ? t('전체', 'All') : chatPlaceName(rid, projects))

/**
 * 대상(거르기): 전체 · 앱 개발(앱 저장소가 있거나 대화가 있으면) · 등록한 프로젝트 · 등록에서 빠졌지만 대화가 있는 프로젝트 · 지식(대화가 있으면).
 * 다른 컴퓨터의 대화(machine)는 대상에 넣지 않는다. 고른 대상은 이 컴퓨터에 기억하고, 사이드바와 가운데 쪽이 같은 값을 쓴다
 */
export function useChatTarget(list: ChatRow[], app: boolean | undefined, projects?: { id: string; title: string }[]) {
  const [target, setTargetState] = useState<string>(() => store.get<string>(TARGET_KEY, ALL))
  // 사이드바와 가운데 쪽이 함께 열려 있으니, 한쪽에서 고르면 다른 쪽도 따라간다
  const setTarget = (v: string) => { setTargetState(v); store.set(TARGET_KEY, v); window.dispatchEvent(new CustomEvent(TARGET_EVENT, { detail: v })) }
  useEffect(() => {
    const on = (e: Event) => { if (e instanceof CustomEvent && typeof e.detail === 'string') setTargetState(e.detail) }
    window.addEventListener(TARGET_EVENT, on)
    return () => window.removeEventListener(TARGET_EVENT, on)
  }, [])
  const mine = list.filter((c) => !c.machine)
  const has = (rid: string) => mine.some((c) => c.rid === rid)
  const targets = [ALL, ...(app || has(APP_RID) ? [APP_RID] : []), ...(projects ?? []).map((p) => p.id),
    ...[...new Set(mine.map((c) => c.rid))].filter((r) => r !== APP_RID && r !== LIBRARY_RID && !projects?.some((p) => p.id === r)), ...(has(LIBRARY_RID) ? [LIBRARY_RID] : [])]
  const at = targets.includes(target) ? target : ALL
  return { targets, at, setTarget, inTarget: (c: ChatRow) => at === ALL || c.rid === at }
}
