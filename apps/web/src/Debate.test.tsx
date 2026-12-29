// 사회자가 조율하는 토론의 화면 (12/29 명세 168): 단계 띠 · 같은 회사 알림 · 물음과 정리로 넘어간 까닭 · 전의 네 단계
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat, ChatItem } from './api'
import { DebateMember, DebateStrip, sameCompany, stoppedWhy } from './Debate'

type M = Extract<ChatItem, { kind: 'member' }>
const at = '2026-12-29T04:00:00Z'
const m = (stage: M['stage'], o: Partial<M> = {}): M => ({ kind: 'member', at, by: 'claude-code', stage, text: '글', ...o })
const chat = (debate: Partial<NonNullable<Chat['debate']>>, items: ChatItem[]) => ({ id: 'd', items, debate: { q: '맞아?', seats: [{ agent: 'codex' }, { agent: 'gemini' }], judge: { agent: 'claude-code', model: 'opus' }, step: 'done', round: 1, by: 'user', ...debate } }) as unknown as Chat
const text = (html: string) => html.replace(/<[^>]*>/g, '')
const strip = (c: Chat) => renderToStaticMarkup(<DebateStrip chat={c} />)
const SAME = '사회자와 같은 회사의 모델이 참가함'

describe('토론 단계 띠', () => {
  it('각자 답 · 사회자가 물음 1/2 · 정리, 참가와 사회', () => {
    const got = text(strip(chat({ asks: 2 }, [m('answer'), m('ask'), m('reply'), m('sum')])))
    expect(got).toMatch(/^각자 답사회자가 물음 1\/2정리참가Codex.*· 사회Claude$/)
  })
  it('묻지 않고 정리했으면 ✓ 대신 「묻지 않음」', () => {
    expect(text(strip(chat({ asks: 2, round: 0 }, [m('answer'), m('ask'), m('sum')])))).toContain('사회자가 물음 · 묻지 않음')
  })
  it('사회자와 같은 회사의 모델이 참가하면 알린다', () => {
    expect(text(strip(chat({ asks: 2, seats: [{ agent: 'codex' }, { agent: 'claude-code' }] }, [m('answer')])))).toContain(SAME)
    const judge = { agent: 'claude-code' as const }
    expect(sameCompany({ judge, seats: [{ agent: 'x-Antigravity', model: 'claude-sonnet-5' }] })).toBe(true)
    expect(sameCompany({ judge, seats: [{ agent: 'x-Antigravity' }, { agent: 'codex' }] })).toBe(false)
    expect(sameCompany({ judge: { agent: 'gemini' }, seats: [{ agent: 'x-Antigravity' }] })).toBe(true)
  })
  it('전에 끝낸 토론은 네 단계 모습 그대로다', () => {
    const got = text(strip(chat({ rounds: 1, skip: true, seats: [{ agent: 'codex' }, { agent: 'claude-code' }] }, [m('answer'), m('sum')])))
    expect(got).toMatch(/^각자 답2서로 비판 · 건너뜀3고친 답정리참가.*· 정리Claude$/)
  })
})

describe('토론의 답', () => {
  it('사회자의 물음은 카드로, 정리로 넘어간 까닭은 한 줄로 보인다', () => {
    const view = (it: M) => text(renderToStaticMarkup(<DebateMember it={it} />))
    const asked = view(m('ask', { round: 1, text: '까닭: 갈렸다\n답 A에게: 봐 주세요' }))
    for (const x of ['사회자의 물음 1', '까닭: 갈렸다', '답 A에게: 봐 주세요']) expect(asked).toContain(x)
    expect(view(m('ask', { round: 2, text: '까닭: 같은 판정이다\n정리' }))).toBe('사회자가 더 묻지 않고 정리함 · 같은 판정이다')
    expect(view(m('ask', { round: 1, text: '답 A가 맞습니다', bare: true }))).toContain('정해진 꼴이 아니어서 바로 정리함')
    expect(view(m('reply', { round: 1, by: 'codex', label: 'A' }))).toContain('물음 1의 답')
    expect(stoppedWhy('까닭: 갈렸다\n답 A에게: 봐 주세요')).toBeUndefined()
  })
})
