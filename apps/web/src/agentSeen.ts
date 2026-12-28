/*
 * 확인하지 않은 대화 (11/16 피드백 「내가 확인하지 않은 대화를 알림을 뜨게해줘」).
 * 끝난 대화를 열어 본 마지막 시각을 이 브라우저에 남기고, 그 뒤에 바뀐 끝난 대화를 「확인 안 함」으로 센다.
 * 처음 쓰는 날(since) 전의 대화는 이미 본 것으로 친다.
 */
import { useEffect, useSyncExternalStore } from 'react'
import type { ChatRow, ChatState } from './api/agentChats'
import { appInView } from './bannerQueue'
import { obj, store } from './store'

/** 차례는 끝났지만 백그라운드 명령이 돌아 끝나면 저절로 이어 갈 대화: 「종료」가 아니라 「작업 중」으로 보인다 (11/20 피드백). 넓은 대화 머리는 「작업 중」만 보이고 명령 수는 제목 아래 줄에 둔다(긴 상태 글이 제목을 누르지 않게) */
export const inBackground = (c: Pick<ChatRow, 'state' | 'tasks'>) => c.state === 'idle' && !!c.tasks
/** 클라우드에서 도는 대화 (명세 154): 이 컴퓨터의 상태는 쉬는 중이지만 결과를 기다린다. 「작업 중」으로 보인다 */
export const inCloud = (c: Partial<Pick<ChatRow, 'cloud'>>) => !!c.cloud && ['sending', 'unsure', 'working'].includes(c.cloud.state)
/** 표시 상태 (백그라운드 명령이 돌면 작업 중) */
/** 보이는 상태: 뒤에서 명령이 도는 대화 · 클라우드에서 도는 대화는 작업 중, 다시 켠 뒤 남은 허락 · 계획 카드가 있는 멈춘 대화는 내 차례(11/28) */
export const shownState = (c: Pick<ChatRow, 'state' | 'tasks'> & Partial<Pick<ChatRow, 'wait' | 'cloud'>>): ChatState => (inBackground(c) || inCloud(c) ? 'running' : c.wait ? 'waiting' : c.state)

/** 지금의 할 일: 멈추거나 끝난 대화에는 하는 중인 일이 없다. 에이전트가 「하는 중」으로 두고 끝낸 단계는 남은 일로 보인다 (12/26) */
export const todosNow = <T extends { state: 'pending' | 'in_progress' | 'completed' }>(c: Pick<ChatRow, 'state' | 'tasks'> & Partial<Pick<ChatRow, 'wait'>> & { todos: T[] }): T[] =>
  ['idle', 'stopped', 'error'].includes(shownState(c)) ? c.todos.map((x) => (x.state === 'in_progress' ? { ...x, state: 'pending' } : x)) : c.todos

const KEY = 'rw-agent-seen'
const MAX = 400
export type Seen = { since: string; ids: Record<string, string> }

/**
 * 순수 판단: 보관하지 않은 끝난 대화(오류로 멈춘 것도, 할 일 104)가 마지막으로 본 뒤에 바뀌었는가 (백그라운드 명령이 도는 대화는 아직 끝나지 않은 것).
 * 열어 보지 않은 주 대화는 끝난 일이 아니라 시작 전이다: 둘러본 프로젝트마다 주황 점이 늘지 않게 뺀다 (12/15)
 */
export const isUnseenIn = (seen: Seen, c: Pick<ChatRow, 'id' | 'state' | 'archived' | 'updated' | 'tasks'> & Partial<Pick<ChatRow, 'unopened' | 'cloud'>>) =>
  !c.archived && !c.unopened && !inCloud(c) && (c.state === 'idle' || c.state === 'error') && !c.tasks && c.updated > (seen.ids[c.id] ?? seen.since)

/** 순수 기록: 이 대화를 updated 시각까지 봤다 (오래된 것부터 MAX개를 넘으면 버린다) */
export function seenWith(seen: Seen, id: string, updated: string): Seen {
  if ((seen.ids[id] ?? '') >= updated) return seen
  const ids = Object.fromEntries([...Object.entries(seen.ids).filter(([k]) => k !== id), [id, updated] as const].slice(-MAX))
  return { ...seen, ids }
}

/** 저장한 본 기록: since가 글이 아니면 없는 것으로, ids는 글 값만 */
export const seenOf = (v: unknown): Seen | undefined => {
  const o = obj(v)
  if (typeof o?.since !== 'string') return undefined
  return { since: o.since, ids: Object.fromEntries(Object.entries(obj(o.ids) ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string')) }
}

let current: Seen | null = null
const listeners = new Set<() => void>()
const read = (): Seen => {
  if (current) return current
  const got = store.get<Seen | null>(KEY, null, seenOf)
  current = got ?? { since: new Date().toISOString(), ids: {} }
  if (!got) store.set(KEY, current)
  return current
}
// 다른 창(탭)에서 본 것도 따라간다
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { current = null; listeners.forEach((f) => f()) } })

export const isUnseen = (c: ChatRow) => isUnseenIn(read(), c)
/** 에이전트가 묻고 끝낸 대화: 읽기만 해서는 풀리지 않고 답해야 풀린다 (11/24, 서버의 asks) */
export const asksMe = (c: Partial<Pick<ChatRow, 'asks' | 'archived'>>) => !!c.asks && !c.archived
/** 사용자가 직접 풀어야 하는 오류(로그인)로 멈춘 대화: 풀 때까지 내 차례다. 그 밖의 오류는 끝난 대화처럼 열어 보면 내 차례에서 빠진다 (할 일 104) */
export const fixesMe = (c: Partial<Pick<ChatRow, 'fix' | 'archived'>>) => !!c.fix && !c.archived
/** 답할 대화: 허락 · 계획을 기다림, 에이전트가 묻고 끝냄, 사용자가 풀어야 하는 오류. 레일 · 알림 종의 주황 수 (11/27 결정) */
export const toAnswer = (c: Pick<ChatRow, 'state'> & Partial<Pick<ChatRow, 'wait' | 'asks' | 'fix' | 'archived'>>) => c.state === 'waiting' || !!c.wait || asksMe(c) || fixesMe(c)
/** 사용자 차례: 답할 대화와, 끝났거나 오류로 멈췄는데 아직 열어 보지 않은 대화 */
export const myTurn = (c: ChatRow) => toAnswer(c) || isUnseen(c)
export function markSeen(id: string, updated: string) {
  const next = seenWith(read(), id, updated)
  if (next === current) return
  current = next
  store.set(KEY, next)
  listeners.forEach((f) => f())
}
/** 본 기록이 바뀌면 다시 그린다 */
export const useSeen = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, read, read)

/** 지금 화면에 떠 있는 대화 → 뜬 곳 수 (가운데와 오른쪽 칸에 함께 뜰 수 있다) */
const onScreen = new Map<string, number>()
/** 화면에 띄운다. 치우는 함수를 돌려준다 */
export function putOnScreen(id: string): () => void {
  onScreen.set(id, (onScreen.get(id) ?? 0) + 1)
  return () => { const n = onScreen.get(id)! - 1; if (n) onScreen.set(id, n); else onScreen.delete(id) }
}
/** 이 대화가 지금 화면에 떠 있는가: 그 대화의 카드가 보이므로 새 알림 배너를 띄우지 않는다 */
export const isOnScreen = (id: string) => onScreen.has(id)
/** 사용자가 지금 보고 있는 대화인가: 앱 창을 보고 있고 그 대화가 화면에 떠 있음. 새로 기다려도 소리를 내지 않는다 */
export const isWatching = (id: string) => isOnScreen(id) && appInView()

/**
 * 대화 화면이 떠 있고 창을 보고 있을 때 본 것으로 남긴다 (창을 보지 않으면 다시 볼 때).
 * shown = 화면에 보이는가: 작업 화면은 뒤에 있는 탭도 그려 두므로(Workspace.tsx), 그런 대화는 떠 있는 것도 본 것도 아니다 (12/27)
 */
export function useMarkSeen(id: string, updated: string | undefined, shown = true) {
  useEffect(() => (shown ? putOnScreen(id) : undefined), [id, shown])
  useEffect(() => {
    if (!updated || !shown) return
    const mark = () => markSeen(id, updated)
    if (document.hasFocus()) { mark(); return }
    window.addEventListener('focus', mark, { once: true })
    return () => window.removeEventListener('focus', mark)
  }, [id, updated, shown])
}
