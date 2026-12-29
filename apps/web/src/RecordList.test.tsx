import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import type { CommentEntry, RecordFile } from './api/comments'
import { RecordList } from './RecordList'
import { qk } from './queries'

// 고른 기록과 묻는 중 표시는 브라우저의 저장 칸을 읽는다: 여기서는 카드가 열리는 모양인지만 본다
vi.mock('./Comments', async (load) => ({ ...await load<object>(), useAskTick: () => undefined, useSlot: () => ({ active: null }) }))
vi.mock('./recordFold', async (load) => ({ ...await load<object>(), useRecordOpen: () => [false, () => undefined] }))

const record = (kind: CommentEntry['kind']): CommentEntry => ({ id: 'c-20260930-0910', kind, body: '10/20까지 — 표 정리', where: '전체', rects: [], state: '대기', answers: [] })
const html = (kind: CommentEntry['kind'], o: { rid?: string; work?: boolean; picking?: boolean } = {}) => {
  const c = record(kind), file: RecordFile = { target: 'project', title: '연구', hash: 'h', comments: [c] }
  return renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>
    <RecordList rid={o.rid ?? 'sample'} file={file} filter="전체" work={o.work} onGo={() => undefined} pick={o.picking ? { has: () => false, toggle: () => undefined } : undefined} />
  </QueryClientProvider>)
}

describe('오른쪽 기록 칸의 할 일 카드 (12/25 피드백 13:39)', () => {
  it('할 일은 누르면 열리는 카드이고, 다른 기록은 아니다', () => {
    expect(html('할 일')).toContain('is-link')
    expect(html('메모')).not.toContain('is-link')
    expect(html('질문')).not.toContain('is-link')
  })
  it('이미 기록 화면이거나, 여럿 선택 중이거나, 지식 라이브러리이면 열리는 카드가 아니다', () => {
    expect(html('할 일', { work: true })).not.toContain('is-link')
    expect(html('할 일', { picking: true })).not.toContain('is-link')
    expect(html('할 일', { rid: LIBRARY_RID })).not.toContain('is-link')
  })
})

describe('에이전트가 남긴 메모 (12/28)', () => {
  const said = (by: string) => ({ by, at: '2026-10-01 09:00', body: '글' })
  const memo = (more: Partial<CommentEntry>, chats: object[] = []) => {
    const c = { ...record('메모'), state: null, ...more }, file: RecordFile = { target: 'project', title: '연구', hash: 'h', comments: [c] }
    const client = new QueryClient()
    client.setQueryData(qk.agentChatList(), { chats })
    return renderToStaticMarkup(<QueryClientProvider client={client}><RecordList rid="sample" file={file} filter="전체" onGo={() => undefined} onFold={() => undefined} /></QueryClientProvider>)
  }
  const chat = (state: string, ask?: object) => ({ id: 'x1', rid: 'sample', agent: 'claude', state, changed: [], ...(ask && { originAsks: [{ rid: 'sample', target: 'project', id: 'c-20260930-0910', ...ask }] }) })
  it('에이전트의 메모에는 답하기 입력란이 있고, 내 메모에는 없다', () => {
    expect(memo({ by: 'claude' })).toContain('에이전트에게 답하기')
    expect(memo({})).not.toContain('에이전트에게 답하기')
  })
  it('쓴 대화가 이 컴퓨터에 있을 때만 「대화 보기」', () => {
    expect(memo({ by: 'claude', chat: 'x1' }, [chat('idle')])).toContain('data-ui="대화 보기"')
    expect(memo({ by: 'claude', chat: 'gone' }, [chat('idle')])).not.toContain('data-ui="대화 보기"')
    expect(memo({ by: 'claude' }, [chat('idle')])).not.toContain('data-ui="대화 보기"')
  })
  it('내가 단 글에 답하는 동안만 「답변 중…」, 답이 오면 새 답 점과 완료', () => {
    expect(memo({ by: 'claude', chat: 'x1' }, [chat('running')])).not.toContain('답변 중…')
    expect(memo({ by: 'claude', chat: 'x1', answers: [said('사용자')] }, [chat('running', {})])).toContain('답변 중…')
    expect(memo({ by: 'claude', answers: [said('사용자')] })).not.toContain('data-ui="기록 완료"')
    const h = memo({ by: 'claude', answers: [said('사용자'), said('claude')] })
    expect(h).toContain('data-ui="새 답 점"')
    expect(h).toContain('data-ui="기록 완료"')
  })
  it('쓴 대화가 다른 일을 하는 것은 「답변 중…」이 아니다: 서버가 그 기록의 답을 기다린다고 알 때만', () => {
    const mine = { by: 'claude', chat: 'x1', answers: [said('사용자')] }
    expect(memo(mine, [chat('running')])).not.toContain('답변 중…')
    for (const other of [{ id: 'c-20260930-0911' }, { target: 'note-a' }, { rid: 'other' }]) expect(memo(mine, [chat('running', other)])).not.toContain('답변 중…')
    expect(memo(mine, [chat('idle', {})])).not.toContain('답변 중…')
  })
  it('아직 읽지 않은 글은 무엇을 기다리는지 적는다', () => {
    const mine = { by: 'claude', chat: 'x1', answers: [said('사용자')] }
    const h = memo(mine, [chat('running', { waiting: true })])
    expect(h).toContain('기다리는 중 · 그 대화의 차례가 끝나면 답합니다.')
    expect(h).not.toContain('답변 중…')
    expect(memo(mine, [chat('stopped', { waiting: true })])).toContain('그 대화가 멈춰 있어 아직 읽지 않았습니다')
  })
  it('답 없이 끝나면 까닭이 보이고 완료할 수 있다', () => {
    const h = memo({ by: 'claude', chat: 'x1', answers: [said('사용자'), { ...said('앱'), body: '그 대화가 멈췄습니다' }] }, [chat('running')])
    expect(h).toContain('그 대화가 멈췄습니다')
    expect(h).toContain('data-ui="기록 완료"')
    expect(h).not.toContain('답변 중…')
  })
})

describe('기록 화면의 칸에서 펼친 카드 (12/26)', () => {
  const long = Array.from({ length: 20 }, (_, i) => `줄 ${i}`).join('\n')
  const opened = (more: Partial<CommentEntry>, byPlace = false, fold = true) => {
    const c = { ...record('질문'), body: '묻는 글', ...more }, file: RecordFile = { target: 'note-a', title: '노트 가', source: 'workbench/notes/a/note.md', hash: 'h', comments: [c] }
    return renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>
      <RecordList rid="sample" file={file} filter="전체" work showSource onGo={() => undefined} onFold={fold ? () => undefined : undefined} byPlace={byPlace} />
    </QueryClientProvider>)
  }
  const answer = { by: 'claude', at: '2026-10-01 09:00', body: long }
  it('노트는 링크 칩으로, 노트별 칸에서는 칸 머리가 이름이라 적지 않는다', () => {
    expect(opened({})).toContain('data-ui="기록이 달린 곳 열기"')
    expect(opened({}, true)).not.toContain('data-ui="기록이 달린 곳 열기"')
  })
  it('할 일의 글과 하나뿐인 답은 「더 보기」 없이 끝까지', () => {
    expect(opened({ kind: '할 일', body: `제목\n${long}` })).not.toContain('할 일 더 보기')
    const h = opened({ state: '답함', answers: [answer] })
    expect(h).toContain('줄 19')
    expect(h).not.toContain('답 더 보기')
    expect(h).not.toContain('답변 1')
  })
  it('접는 카드가 아니면 답은 예전처럼 접혀 있다', () => {
    expect(opened({ state: '답함', answers: [answer] }, false, false)).not.toContain('줄 19')
  })
  it('첫 줄 제목의 링크 · 수식 · 굵은 글씨를 본문처럼 그린다 (12/27 피드백 09:15)', () => {
    const first = 'See [Note A](https://example.org/a) and $x^2$ **now**'
    for (const [kind, body] of [['메모', `${first}\n둘째 줄`], ['질문', `@codex ${first}\n둘째 줄`], ['할 일', `${first}\n둘째 줄`], ['할 일', first]] as const) {
      const h = opened({ kind, body }), title = h.slice(h.indexOf('record-todo-title'), h.includes('record-todo-rest') ? h.indexOf('record-todo-rest') : undefined)
      expect(title).toContain('href="https://example.org/a"')
      expect(title).toContain('class="katex"')
      expect(title).toContain('<strong>')
      expect(title).not.toMatch(/\]\(|\$x|\*\*/)
    }
  })
  it('할 일에 붙은 전환 기록은 답으로 그리지 않는다', () => {
    expect(opened({ kind: '할 일', answers: [{ by: '앱', at: '2026-10-01 09:00', body: '작업으로 전환했습니다: workbench/tasks/x.md' }] })).not.toContain('전환했습니다')
  })
})
