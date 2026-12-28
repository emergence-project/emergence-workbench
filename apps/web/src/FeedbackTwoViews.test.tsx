// 피드백 화면의 대화와 크게 보기의 대화가 같은 글을 보이는가 (12/23 10:50 피드백 「여기 대화와 크게보기 대화와 싱크가 안맞아서」, 사용자가 자동 검사를 승인).
// 같은 자료(맡은 대화 하나)로 두 화면을 그려 보이는 글의 차례를 견준다. 피드백 화면은 마지막 두 글만 보이고 앞은 「이전 n개 ›」로 접으므로(#1620) 접힌 수를 더해 견준다.
// 「보고서에 남은 처리와 답」(피드백 화면에서 주고받은 옛 기록)은 대화가 아니라 보고서 쪽 기록이라 견주지 않는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatItem, FeedbackItem } from './api'
import { OwnTalk, type ChatLine } from './FeedbackChat'
import { FeedbackTalk } from './FeedbackConversation'
import { FeedbackEntry } from './FeedbackReport'
import { Viewer } from './FeedbackViewer'
import { qk } from './queries'

// 정적 그리기에는 서버 스냅숏이 따로 없다: 화면의 값을 그대로 쓴다
vi.mock('react', async (orig) => {
  const R = await orig<typeof import('react')>()
  const useSyncExternalStore: typeof R.useSyncExternalStore = (s, g, gs) => R.useSyncExternalStore(s, g, gs ?? g)
  return { ...R, default: { ...R, useSyncExternalStore }, useSyncExternalStore }
})

const KEY = '2026-12-23 10:50 피드백 › 피드백 표'
const at = (m: number) => `2026-12-23T11:${String(m).padStart(2, '0')}:00`
const say = (n: number): ChatItem[] => Array.from({ length: n }, (_, i) => (i % 3 === 2
  ? { kind: 'error', at: at(i), text: `오류 ${i}` }
  : i % 3 ? { kind: 'text', at: at(i), text: `에이전트 글 ${i}` } : { kind: 'user', at: at(i), text: `내 말 ${i}` })) as ChatItem[]
const chatOf = (items: ChatItem[]) => ({
  id: 'c1', rid: '_app', title: '피드백 대화', state: 'idle', scope: { kind: 'app' }, write: 'notes', mode: 'default', model: 'opus', effort: 'high', agent: 'claude',
  feedback: KEY, updated: at(59), items, always: [], todos: [],
}) as unknown as Chat
const e = { key: KEY, date: '2026-12-23', time: '10:50', kind: '수정', target: '피드백', text: '두 화면', n: 1 } as FeedbackItem
const after = { kind: 'after' as const, src: '/after.png', path: 'after.png', label: '후', tab: '후', alt: '고친 뒤 화면' }

/** 자동 처리를 켠 앱의 자료: 맡은 대화 하나 */
function wrap(chat: Chat, node: React.ReactNode) {
  const client = new QueryClient()
  client.setQueryData(qk.agentChat(chat.id), chat)
  client.setQueryData(qk.agentChatList(), { app: true, chats: [chat] })
  client.setQueryData(qk.agentSettings, { feedback: 'instant' })
  return renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

/** 대화 줄들(ol.ac-items) 안의 글: [종류, 글] */
function lines(html: string): string[] {
  const list = /<ol class="ac-items"[^>]*>([\s\S]*?)<\/ol><div class="ac-compose"/.exec(html)?.[1]
  if (list === undefined) return ['(대화 줄 없음)']
  return [...list.matchAll(/<li class="ac-[^"]*"[^>]*data-ui="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g)]
    .map(([, ui, body]) => `${ui}: ${body!.replace(/<button[\s\S]*?<\/button>/g, '').replace(/<[^>]+>/g, '').trim()}`)
}
const folded = (html: string) => Number(/이전 (\d+)개 ›/.exec(html)?.[1] ?? 0)

describe('피드백 화면의 대화와 크게 보기의 대화', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  for (const n of [1, 2, 7]) {
    it(`글 ${n}개: 크게 보기는 피드백 화면이 보이는 글과 접은 글을 같은 차례로 모두 보인다`, () => {
      vi.stubGlobal('document', { activeElement: null })
      const chat = chatOf(say(n))
      const report = wrap(chat, <OwnTalk e={e} chat={chat as never} />)
      const big = wrap(chat, <Viewer e={e} shown={[after]} start={0} live onClose={() => undefined} />)
      const shown = lines(report), all = lines(big)
      expect(all).toHaveLength(n)
      expect(shown.length + folded(report)).toBe(all.length)
      expect(all.slice(all.length - shown.length)).toEqual(shown)
    })
  }
  // 12/26 피드백 21:49: 보고서를 적고도 이어서 일하는 동안에는 두 화면의 「이대로 진행」만 막고, 대화 입력란은 그대로 둔다
  for (const [state, off, hint] of [['running', true, '에이전트가 일하는 중입니다'], ['queued', true, '에이전트가 일하는 중입니다'], ['waiting', true, '먼저 대화에서 답해 주세요'], ['idle', false, '아래 대화에 말하면']] as const) {
    it(`맡은 대화가 ${state}이면 「이대로 진행」을 ${off ? '누를 수 없다' : '누를 수 있다'}`, () => {
      vi.stubGlobal('document', { activeElement: null })
      const chat = { ...chatOf(say(2)), state } as Chat
      const asked = { ...e, status: { state: '확인 필요', note: '확인 필요', ask: '만들까요?', handled_at: '2026-12-23T11:30' } } as FeedbackItem
      const row = { state: '진행 승인', mine: true } as const
      const report = wrap(chat, <FeedbackEntry e={asked} row={row} onFold={() => undefined} />)
      const big = wrap(chat, <Viewer e={asked} shown={[after]} start={0} live judge={{ row, n: 1, stale: false, onNew: () => undefined }} onClose={() => undefined} />)
      for (const html of [report, big]) {
        const go = /<button[^>]*data-ui="이대로 진행"[^>]*>/.exec(html)?.[0]
        expect(go).toBeDefined()
        expect(/ disabled=""/.test(go!)).toBe(off)
        const field = /<textarea[^>]*>/.exec(html)?.[0]
        expect(field).toBeDefined()
        expect(field).not.toContain(' disabled=""')
      }
      expect(/class="muted fbp-foot-hint">([^<]*)</.exec(report)?.[1]).toContain(hint)
    })
  }
  it('합침 알림 뒤에 질문하면 앞의 답과 그 질문이 보인다. 자동 처리를 켠 대화와 끈 대화가 같다 (12/26)', () => {
    vi.stubGlobal('document', { activeElement: null })
    const talk = [['user', '첫 말'], ['text', '첫 답'], ['text', 'Merged PR #9. The app picks up the new version and restarts when idle.'], ['user', '질문']] as const
    const own = wrap(chatOf(talk.map(([kind, text], i) => ({ kind, at: at(i), text })) as ChatItem[]), <OwnTalk e={e} chat={chatOf([]) as never} />)
    const off = wrap(chatOf([]), <FeedbackTalk e={e} chatLines={talk.map(([kind, text], i) => ({ kind: kind === 'user' ? 'me' : 'text', at: at(i), text })) as ChatLine[]} />)
    for (const html of [own, off]) {
      expect(folded(html)).toBe(1)
      expect(html).not.toContain('첫 말')
      for (const s of ['첫 답', 'Merged PR #9', '질문']) expect(html).toContain(s)
    }
  })
  it('「변경사항」은 바뀐 칸과 PR만 세고, 기다린다는 글은 대화 줄기에 두지 않는다 (12/28)', () => {
    const redone = { ...e, status: {
      state: '반영', note: '수정 완료 (#2)', cause: '새 이유', commit: '#2', handled_at: '2026-12-23T12:00',
      revised: [{ at: '2026-12-23T11:30', note: '수정 완료 (#1)', commit: '#1', handled_at: '2026-12-23T11:00' }],
    } } as unknown as FeedbackItem
    const html = wrap(chatOf([]), <FeedbackTalk e={redone} />)
    expect(html).toMatch(/변경사항 \d+ ›/)
    expect(html).not.toContain('기다리는 중')
    expect(html).not.toContain('도구')
  })
})
