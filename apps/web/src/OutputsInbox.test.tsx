// 에이전트 › 작업물 (12/8): 대화 목록 「작업물」 줄의 기다림 수, 대화 안 작업물 카드가 고르는 차례
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ChatItem, OutputInbox, OutputRow } from './api'
import { groupInbox, OutputsInbox, OutputsLine } from './OutputsInbox'
import { turnSpan } from './OutputChatCards'
import { handedIn } from './outputsView'
import { qk } from './queries'

const row = (id: string, state: OutputRow['state'], versions: { by: string; at: string }[]): OutputRow => ({
  id, folder: `workbench/outputs/${id}/`, name: `${id}.md`, kind: 'report', group: 'file', ext: 'md', state, stored: state === 'used' ? 'checked' : state,
  size: 1, total: 1, outsideGit: false, versions: versions.map((v, i) => ({ n: i + 1, ...v, size: 1, kept: true })), uses: [],
  created: versions[0]!.at, updated: versions[versions.length - 1]!.at, preview: 'text', hash: 'h',
})

const withInbox = (inbox: OutputInbox | undefined, x: ReactNode) => {
  const client = new QueryClient()
  if (inbox) client.setQueryData(qk.outputsInbox, inbox)
  return renderToStaticMarkup(<QueryClientProvider client={client}>{x}</QueryClientProvider>)
}

describe('대화 목록의 「작업물」 줄', () => {
  it('모든 프로젝트의 기다림 수를 주황 「기다림 n」으로', () => {
    const inbox: OutputInbox = {
      waiting: [{ rid: 'a', output: row('2026-12-01-x', 'waiting', [{ by: 'c1', at: '2026-12-01T10:00' }]) }, { rid: 'b', output: row('2026-12-02-y', 'waiting', [{ by: 'c2', at: '2026-12-02T10:00' }]) }],
      places: [{ rid: 'a', title: 'A', waiting: 1, count: 3, size: 10 }, { rid: 'b', title: 'B', waiting: 1, count: 1, size: 1 }],
    }
    const html = withInbox(inbox, <OutputsLine on={false} />)
    expect(html).toContain('data-ui="작업물 받은편지함 줄"')
    expect(html).toMatch(/data-ui="작업물 기다림 수"[^>]*>기다림 2</)
    expect(html).toContain('대화가 건넨 파일 · 관리는 프로젝트마다')
  })

  it('기다리는 것이 없거나 아직 받지 못했으면 수를 숨기고 줄만', () => {
    for (const inbox of [{ waiting: [], places: [] }, undefined]) {
      const html = withInbox(inbox, <OutputsLine on />)
      expect(html).toContain('data-ui="작업물 받은편지함 줄"')
      expect(html).not.toContain('작업물 기다림 수')
      expect(html).toContain('aria-current="page"')
    }
  })
})

describe('받은편지함 묶기: 프로젝트 → 건넨 대화 (12/20 시안 A2)', () => {
  const titled = (id: string, by: string, at: string, title?: string): OutputRow => {
    const o = row(id, 'waiting', [{ by, at }])
    return { ...o, versions: o.versions.map((v) => ({ ...v, ...(title && { title }) })) }
  }
  // 서버는 최근 판부터 보낸다
  const inbox: OutputInbox = {
    waiting: [
      { rid: 'b', output: titled('b1', '2026-12-16-aaaaaaaa', '2026-12-16T22:00', '문제 1') },
      { rid: 'a', output: titled('a1', '2026-12-16-bbbbbbbb', '2026-12-16T21:00', '문제 2') },
      { rid: 'b', output: titled('b2', '2026-12-16-cccccccc', '2026-12-16T20:00', '문제 3') },
      { rid: 'b', output: titled('b3', '2026-12-16-aaaaaaaa', '2026-12-16T19:00', '문제 1') },
      { rid: 'a', output: titled('a2', 'codex', '2026-12-16T18:00') },
    ],
    places: [{ rid: 'z', title: 'Z', waiting: 0, count: 2, size: 5 }, { rid: 'a', title: 'A', waiting: 2, count: 4, size: 10 }, { rid: 'b', title: 'B', waiting: 3, count: 3, size: 3 }],
  }

  it('기다림이 있는 곳이 최근 판의 곳부터, 기다림이 없는 곳은 빈 묶음으로 뒤에', () => {
    const g = groupInbox(inbox)
    expect(g.map((p) => [p.rid, p.chats.length])).toEqual([['b', 2], ['a', 2], ['z', 0]])
  })

  it('대화는 지금 판의 건넨 이로 가르고 최근 판부터, 대화 id면 링크, 대화 밖 에이전트는 그 이름', () => {
    const [b, a] = groupInbox(inbox)
    expect(b!.chats.map((c) => [c.title, c.chat, c.outputs.map((o) => o.id)])).toEqual([['문제 1', '2026-12-16-aaaaaaaa', ['b1', 'b3']], ['문제 3', '2026-12-16-cccccccc', ['b2']]])
    expect(a!.chats[1]).toMatchObject({ title: 'codex', chat: null })
  })

  it('화면: 프로젝트 묶음 안에 대화 묶음, 처음은 맨 위 프로젝트와 맨 위 대화만 펼침', () => {
    const html = withInbox(inbox, <OutputsInbox rightOpen={false} onSaved={() => undefined} />)
    expect(html.split('data-ui="작업물 프로젝트 묶음"').length - 1).toBe(3)
    // 맨 위 프로젝트 B만 펴져 대화 묶음 둘, 그중 맨 위 「문제 1」만 카드 둘
    expect(html.split('data-ui="작업물 대화 묶음"').length - 1).toBe(2)
    expect(html.split('data-ui="작업물 카드"').length - 1).toBe(2)
    expect(html).toContain('data-ui="작업물 대화 모두 확인함"')
    expect(html).not.toContain('곳마다 관리')
  })
})

describe('대화 안 작업물 카드: 그 차례에 이 대화가 건넨 것', () => {
  // 차례 시각은 ISO, 판 시각은 이 컴퓨터의 분까지 (같은 시간대로 견준다)
  const iso = (local: string) => new Date(local).toISOString()
  const items: ChatItem[] = [
    { kind: 'user', at: iso('2026-12-01T15:00:10'), text: '돌려 줘' },
    { kind: 'text', at: iso('2026-12-01T15:49:00'), text: '건넸습니다' },
    { kind: 'user', at: iso('2026-12-01T16:00:00'), text: '다음' },
    { kind: 'text', at: iso('2026-12-01T16:05:00'), text: '또' },
  ]

  it('차례 범위는 앞의 내 지시부터 다음 내 지시 전까지', () => {
    expect(turnSpan(items, items[1]!)).toEqual({ from: items[0]!.at, to: items[2]!.at })
    expect(turnSpan(items, items[3]!)).toEqual({ from: items[2]!.at })
  })

  it('판의 건넨 이가 이 대화이고 시각이 그 차례 안인 것만, 최근 판부터', () => {
    const list = [
      row('a', 'waiting', [{ by: 'chat-1', at: '2026-12-01T15:20' }]),
      row('b', 'waiting', [{ by: 'chat-1', at: '2026-12-01T15:00' }, { by: 'chat-1', at: '2026-12-01T15:48' }]),
      row('c', 'waiting', [{ by: 'chat-2', at: '2026-12-01T15:30' }]),
      row('d', 'checked', [{ by: 'chat-1', at: '2026-12-01T16:01' }]),
      row('e', 'checked', [{ by: 'chat-1', at: '2026-11-30T15:30' }, { by: 'me', at: '2026-12-01T15:40' }]),
    ]
    const first = turnSpan(items, items[1]!)
    expect(handedIn(list, 'chat-1', first.from, first.to).map((o) => o.id)).toEqual(['b', 'a'])
    const second = turnSpan(items, items[3]!)
    expect(handedIn(list, 'chat-1', second.from, second.to).map((o) => o.id)).toEqual(['d'])
  })
})
