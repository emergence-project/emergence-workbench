// 기본정보의 「종류」와 「연 곳」 (12/28 사용자 결정 시안 C)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import { APP_RID, CENTRAL_RID, DEBATE_RID, type Chat } from './api'
import { chatKindName, ChatOpenedFrom } from './ChatOrigin'
import { qk } from './queries'

const key = '2026-12-28 22:27 에이전트 › 대화'
const chat = (more: Partial<Chat>) => ({ id: 'me', rid: 'p', items: [], scope: { kind: 'project' }, ...more }) as unknown as Chat
const draw = (more: Partial<Chat>, client = new QueryClient()) => renderToStaticMarkup(<QueryClientProvider client={client}><ChatOpenedFrom chat={chat(more)} /></QueryClientProvider>)
/** 보이는 글 (기호와 줄 이름은 뺀다) */
const words = (more: Partial<Chat>, client?: QueryClient) => draw(more, client).replace(/<dt>.*?<\/dt>/, '').replace(/<span class="ac-origin-mark">.*?<\/span>(?=<span class="ac-origin-name")/, '').replace(/<[^>]+>/g, '')

describe('종류', () => {
  it('무슨 대화인지만 적는다. 연 쪽이 달라도 같다', () => {
    expect([{}, { main: true }, { rid: LIBRARY_RID }, { rid: APP_RID }, { rid: APP_RID, parent: 'c' }, { rid: APP_RID, feedback: key, parent: 'c' }, { rid: APP_RID, screen: true }, { rid: CENTRAL_RID }, { rid: DEBATE_RID }].map((c) => chatKindName(chat(c))))
      .toEqual(['프로젝트 대화', '프로젝트의 주 대화', '지식 대화', '앱 수정 대화', '앱 수정 대화', '피드백 처리', '피드백 검수', '중앙', '토론'])
    expect(chatKindName(chat({ asked: { kind: 'run-check', task: 't', run: 'R1' } }))).toBe('독립 검산')
  })
})

describe('연 곳', () => {
  it('피드백은 제목이 이름이고 때는 툴팁에. 목록에 없으면 때가 이름이다. 중앙이 맡겼어도 하나만', () => {
    const client = new QueryClient()
    client.setQueryData(qk.feedbackAll, { entries: [{ key, text: '- 원문', status: { clean: '출처를 보이면 좋겠다' } }] })
    expect(words({ rid: APP_RID, feedback: key, parent: 'c' }, client)).toBe('출처를 보이면 좋겠다 ›')
    expect(draw({ rid: APP_RID, feedback: key }, client)).toContain('data-tip="피드백 · 12/28 22:27"')
    expect(words({ rid: APP_RID, feedback: key })).toBe('피드백 · 12/28 22:27 ›')
  })
  it('기록은 그 글이 이름이고, 지운 기록이면 링크가 없다', () => {
    const client = new QueryClient(), record = { target: 'note-a', id: 'c-1' }
    client.setQueryData(qk.records('p'), { files: [{ target: 'note-a', title: '노트 예제', hash: 'h', comments: [{ id: 'c-1', kind: '질문', body: '부호가 맞나요?', where: '전체', rects: [], state: '대기', answers: [] }] }] })
    expect(words({ record }, client)).toBe('부호가 맞나요? ›')
    expect(draw({ record }, client)).toContain('data-tip="기록의 질문 · 예제"')
    expect(draw({ record })).not.toContain('<button')
  })
  it('토론은 부른 대화의 이름. 중앙에서 연 토론에는 줄이 없다 (명세 168)', () => {
    const debate = { q: '맞나', seats: [], judge: { agent: 'claude-code' as const }, rounds: 1, skip: true, step: 'done' as const, round: 0, by: 'user' as const }
    expect(words({ rid: DEBATE_RID, debate: { ...debate, from: { id: 'k', title: '보조정리 고치기', rid: 'p' } } })).toBe('보조정리 고치기 ›')
    expect(words({ rid: DEBATE_RID, debate })).toBe('')
  })
  it('중앙 · 주 대화 · 앱이 열었으면 그곳의 이름', () => {
    expect(words({ rid: APP_RID, parent: 'c' })).toBe('중앙 대화 ›')
    expect(words({ openedBy: { kind: 'chat', id: 'm', title: '예제 프로젝트' } })).toBe('예제 프로젝트 ›')
    expect(words({ rid: APP_RID, openedBy: { kind: 'app', spec: '.agents/specs/12-split-list.md' } })).toBe('명세 12 ›')
    expect(words({ rid: APP_RID, screen: true, openedBy: { kind: 'app' } })).toBe('에이전트 제안 ›')
    expect(words({ main: true, openedBy: { kind: 'app' } })).toBe('앱이 엶')
    expect(words({ openedBy: { kind: 'user' } })).toBe('직접 엶')
  })
  it('옛 대화는 적혀 있는 것만 보이고, 모르면 줄이 없다', () => {
    const said = (what: 'open' | 'tell') => ({ items: [{ kind: 'user', at: '', text: '', from: { id: 'm', title: '예제', what } }] }) as Partial<Chat>
    expect(words(said('open'))).toBe('예제 ›')
    expect(draw(said('tell'))).toBe('')
    expect([{}, { rid: APP_RID }, { rid: CENTRAL_RID }].map((c) => draw(c))).toEqual(['', '', ''])
  })
})
