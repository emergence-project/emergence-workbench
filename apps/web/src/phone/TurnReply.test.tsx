// 「내 차례」 카드의 「ㄴ」 (2027-01-01 사용자 결정): 답을 받을 대화가 있는 카드에만 있고, 대화 카드의 답에는 물음이 첨부된다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatRow } from '../api'
import { askedText } from '@rw/core'
import { AttachChip } from '../appFiles'
import { ASKED_FROM } from '../askedFrom'
import { noticesOf, type Notice } from '../NoticeBell'
import type { ComposeBox as Box } from '../parts/Conversation'
import { qk } from '../queries'
import { unsentReplies } from '../RecordThread'
import type { FlatRecord } from '../workRecords'

const seen = vi.hoisted(() => ({ box: undefined as unknown, send: vi.fn(), reply: vi.fn(), error: null as string | null }))
vi.mock('../api', async (orig) => {
  const real = await orig<typeof import('../api')>()
  return { ...real, agentChatsApi: { ...real.agentChatsApi, send: seen.send }, commentsApi: (rid: string) => ({ ...real.commentsApi(rid), reply: seen.reply }) }
})
// 정적으로 그려 상태가 바뀐 모습은 보이지 않으므로, 오류가 난 모습만 넣어 준다. 보내기는 실제 훅이 한다
vi.mock('../useRecordActions', async (orig) => {
  const real = await orig<typeof import('../useRecordActions')>()
  return { ...real, useRecordActions: (rid: string) => { const r = real.useRecordActions(rid); return seen.error ? { ...r, error: seen.error } : r } }
})
vi.mock('../parts/Conversation', async (orig) => {
  const real = await orig<typeof import('../parts/Conversation')>()
  return { ...real, ComposeBox: (p: ComponentProps<typeof Box>) => { seen.box = p; return <real.ComposeBox {...p} /> } }
})
const { NoticeCard } = await import('./PhoneTurns')
const { askedLabel, askedOf, RecordTurnReply } =await import('./TurnReply')
const box = () => seen.box as ComponentProps<typeof Box>

const at = '2027-01-01T09:00:00Z'
const LONG = '2절은 **한 증명에** 둘 수도 있고, 보조정리 둘로 나눌 수도 있습니다. 어느 쪽으로 쓸까요?'
const row = (o: Partial<ChatRow>): ChatRow => ({ id: 'c1', rid: 'p1', title: '중앙 이야기', state: 'idle', archived: false, updated: at, asks: true, ...o }) as ChatRow
const notice = (o: Partial<ChatRow>): Notice => noticesOf({ chats: [row(o)] }, Date.parse(at))[0]!
const asking = { byText: true, waiting: { kind: 'question', text: '2절은 **한 증명에** 둘 수도…' } } as const
const draw = (node: ReactNode, client = new QueryClient()) => renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
const full = { chat: undefined, items: [{ kind: 'user', at, text: '봐 줘' }, { kind: 'text', at, text: `읽었습니다.\n\n${LONG}` }] } as unknown as Chat

beforeEach(() => { unsentReplies.clear(); seen.send.mockReset(); seen.box = undefined })

describe('「ㄴ」은 답을 받을 대화가 있는 카드에만', () => {
  it('글로 묻는 대화는 「ㄴ 답하기」. 상단줄에 대화 이름이 있고 별표는 굵은 글이 된다', () => {
    const html = draw(<NoticeCard notice={notice(asking)} />)
    expect(html).toContain('data-ui="내 차례 답하기"')
    expect(html).toContain('중앙 이야기')
    expect(html).not.toContain('**')
    expect(html).not.toContain('내 차례 대화로')
  })
  it('허락 · 계획 · 시안 · 앱의 확인 카드는 입력란 대신 대화로 가는 줄', () => {
    for (const [o, label] of [
      [{ state: 'waiting', wait: 'ask', waiting: { kind: 'ask', text: 'git push' } }, '대화에서 허락하기'],
      [{ state: 'waiting', wait: 'plan', waiting: { kind: 'plan', text: '계획' } }, '대화에서 계획 보기'],
      [{ wait: 'mockup', waiting: { kind: 'mockup', text: '안 셋' } }, '대화에서 시안 고르기'],
      [{ waiting: { kind: 'question', text: '피드백을 올릴까요?' } }, '대화에서 답하기'],
    ] as [Partial<ChatRow>, string][]) {
      const html = draw(<NoticeCard notice={notice(o)} />)
      expect(html).toContain(label)
      expect(html).toContain('data-ui="내 차례 대화로"')
      expect(html).not.toContain('내 차례 답하기')
    }
  })
  it('대화가 없는 카드에는 「ㄴ」이 없고 처리하는 화면의 이름이 있다', () => {
    for (const [kind, label] of [['doc', '앱 문서에서 보기'], ['repo', '설정에서 보기']] as const) {
      const html = draw(<NoticeCard notice={{ key: kind, kind, need: true, at, text: '볼 것' } as Notice} />)
      expect(html).toContain(label)
      expect(html).toContain('data-ui="내 차례 처리할 곳"')
      expect(html).not.toContain('kcard-thread')
    }
  })
})

describe('대화 카드의 답 보내기', () => {
  const opened = () => {
    unsentReplies.set('chat:c1', '나눠 줘')
    const client = new QueryClient()
    client.setQueryData(qk.agentChat('c1'), full)
    return draw(<NoticeCard notice={notice(asking)} />, client)
  }
  it('입력란을 열면 잘린 물음이 끝까지 보이고, 적던 글이 남아 있다', () => {
    const html = opened()
    expect(html).toContain('보조정리 둘로 나눌 수도 있습니다. 어느 쪽으로 쓸까요?')
    expect(box().value).toBe('나눠 줘')
    expect(html).toContain('data-ui="첨부 칩"')
  })
  it('답과 함께 물음 전체를 첨부하고, 보내면 적던 글을 지운다', async () => {
    seen.send.mockResolvedValue(full)
    opened()
    box().send!.onSend()
    await vi.waitFor(() => expect(unsentReplies.has('chat:c1')).toBe(false))
    expect(seen.send.mock.calls).toEqual([['c1', { text: '나눠 줘', attach: [{ kind: 'selection', ref: ASKED_FROM(), label: askedLabel(LONG), text: LONG }] }]])
  })
  it('보내지 못하면 적던 글이 남는다', async () => {
    seen.send.mockRejectedValue(new Error('끊김'))
    opened()
    box().send!.onSend()
    await vi.waitFor(() => expect(seen.send).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r))
    expect(unsentReplies.get('chat:c1')).toBe('나눠 줘')
  })
  it('대화에서는 그 첨부가 「질문 · …」으로 보인다', () => {
    const html = draw(<AttachChip a={{ kind: 'selection', ref: ASKED_FROM(), label: askedLabel(LONG), text: LONG }} />)
    expect(html).toContain('질문 · 2절은 한 증명에 둘 수도 있고')
  })
  it('어느 언어로 보냈든 그 첨부를 알아보고, 다른 고른 글은 종류를 앞에 적는다', () => {
    const chip = (ref: string) => draw(<AttachChip a={{ kind: 'selection', ref, label: '2절', text: LONG }} />)
    expect(ASKED_FROM()).toBe('이 대화의 질문')
    const other = chip('notes/a.md')
    expect(other).toContain(' · 2절')
    for (const ref of ['이 대화의 질문', 'the question in this conversation']) expect(chip(ref)).not.toContain(' · 2절')
  })
})

describe('에이전트의 질문 기록에 답하기', () => {
  const rec = { file: { target: 'project', title: 'P' }, entry: { id: 'c-1', kind: '질문', by: 'claude', body: '이 부호가 맞나요?', answers: [] } } as unknown as FlatRecord
  const saved = vi.fn()
  const opened = () => { unsentReplies.set('p1:c-1', '맞아요'); return draw(<RecordTurnReply rid="p1" rec={rec} onSaved={saved} />) }
  beforeEach(() => { saved.mockReset(); seen.reply.mockReset(); seen.error = null })

  it('접힌 줄은 「ㄴ 답하기」이고, 적던 글이 있으면 편 채로 그 글이 있다', () => {
    expect(draw(<RecordTurnReply rid="p1" rec={rec} onSaved={saved} />)).toContain('data-ui="내 차례 답하기"')
    expect(opened()).not.toContain('data-ui="내 차례 답하기"')
    expect(box().value).toBe('맞아요')
  })
  it('보내면 그 기록에 답을 달고, 적던 글을 지우고, 보냈다고 알린다', async () => {
    seen.reply.mockResolvedValue({ target: 'project', comments: [] })
    opened()
    box().send!.onSend()
    await vi.waitFor(() => expect(saved).toHaveBeenCalledWith('답을 보냈습니다'))
    expect(seen.reply.mock.calls).toEqual([['project', 'c-1', '맞아요']])
    await vi.waitFor(() => expect(unsentReplies.has('p1:c-1')).toBe(false))
  })
  it('보내지 못하면 적던 글이 남고 보냈다고 하지 않는다', async () => {
    seen.reply.mockRejectedValue(new Error('끊김'))
    opened()
    box().send!.onSend()
    await vi.waitFor(() => expect(seen.reply).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r))
    expect(unsentReplies.get('p1:c-1')).toBe('맞아요')
    expect(saved).not.toHaveBeenCalled()
  })
  it('오류는 입력란 아래에 보인다', () => {
    seen.error = '끊김'
    expect(opened()).toContain('<span class="error-text">끊김</span>')
  })
})

describe('묻는 문단 고르기', () => {
  it('마지막 내 말 뒤의 마지막 글에서 고르고, 내가 이미 답했으면 없다', () => {
    expect(askedOf(full.items)).toBe(askedText(`읽었습니다.\n\n${LONG}`) ?? LONG)
    expect(askedOf([...full.items, { kind: 'user', at, text: '나눠' }])).toBeUndefined()
  })
})
