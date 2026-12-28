// 「수정 검토」 댓글의 처음 받을 대화와 고르는 목록 (12/28 사용자 결정)
import { describe, expect, it } from 'vitest'
import { APP_RID, CENTRAL_RID, type ChatRow, type EditTarget } from './api'
import { answerOnly, firstReceiver, menuOf, restedLine, restedMs } from './commentTo'

const tg: EditTarget = { kind: 'note', rid: 'r', file: 'workbench/notes/a/note.md' }
const row = (id: string, more: Partial<ChatRow> = {}): ChatRow => ({
  id, rid: 'r', title: id, agent: 'claude-code', scope: { kind: 'project' }, write: 'review', state: 'idle', mode: 'ask', model: 'default', effort: 'medium',
  claims: [], changed: [], added: 0, removed: 0, archived: false, created: '2026-12-28T00:00:00.000Z', updated: '2026-12-28T00:00:00.000Z', ...more,
} as ChatRow)
const main = (more: Partial<ChatRow> = {}) => row('main', { main: true, ...more })

describe('처음 받을 대화', () => {
  it('노트를 만든 대화가 있으면 일하는 중이어도 그 대화다', () => {
    expect(firstReceiver([main(), row('made', { state: 'running' })], tg, { made: 'made', talk: 'x' })).toEqual({ chat: expect.objectContaining({ id: 'made' }) })
  })
  it('다른 대화에 일을 넘겼으면 넘겨받은 대화다', () => {
    expect(firstReceiver([main(), row('made', { handedTo: 'next' }), row('next')], tg, { made: 'made' }).chat?.id).toBe('next')
  })
  it('만든 대화가 없거나 지워졌으면 그 노트의 댓글로 연 대화, 없으면 주 대화다', () => {
    expect(firstReceiver([main(), row('talk')], tg, { made: 'gone', talk: 'talk' }).chat?.id).toBe('talk')
    const r = firstReceiver([main(), row('other')], tg, { made: 'gone' })
    expect([r.chat?.id, r.why]).toEqual(['main', '이 노트를 만든 대화가 없어 주 대화가 받습니다.'])
  })
  it('만든 대화가 보관돼 있으면 주 대화다', () => {
    const r = firstReceiver([main(), row('made', { archived: true })], tg, { made: 'made' })
    expect([r.chat?.id, r.why]).toEqual(['main', '이 노트를 만든 대화는 보관돼 있어 주 대화가 받습니다.'])
  })
  it('주 대화가 바쁘거나 열지 않았거나 없으면 새 대화다', () => {
    expect(firstReceiver([main({ state: 'running' })], tg, {})).toEqual({ why: '주 대화가 일하는 중이라 새 대화가 받습니다.' })
    expect(firstReceiver([main({ unopened: true })], tg, {})).toEqual({ why: '주 대화를 아직 열지 않아 새 대화가 받습니다.' })
    expect(firstReceiver([row('m2', { main: true, rid: 'other' })], tg, {})).toEqual({ why: '주 대화가 없어 새 대화가 받습니다.' })
  })
  it('대화를 서버에 두는 설정이면 이 컴퓨터의 대화만 받는다', () => {
    expect(firstReceiver([main(), row('made', { local: true })], tg, { made: 'made' }, true).chat?.id).toBe('made')
    expect(firstReceiver([main(), row('made')], tg, { made: 'made' }, true).chat).toBeUndefined()
  })
})

describe('고르는 목록', () => {
  const rows = [main(), row('made'), row('old', { updated: '2026-12-01T00:00:00.000Z' }), row('new'), row('app', { rid: APP_RID, scope: { kind: 'app' } }), row('else', { rid: 'q', updated: '2026-12-28T02:00:00.000Z' }),
    row('central', { rid: CENTRAL_RID }), row('kept', { archived: true })]
  it('만든 대화 · 주 대화 · 이 프로젝트 · 다른 대화로 나누고 보관한 대화와 중앙은 뺀다', () => {
    const m = menuOf(rows, tg, { made: 'made' })
    expect([m.made?.id, m.main?.id, m.here.map((c) => c.id), m.others.map((c) => c.id)]).toEqual(['made', 'main', ['new', 'old'], ['else', 'app']])
  })
  it('제목과 곳 이름으로 찾는다', () => {
    const m = menuOf(rows, tg, { made: 'made' }, { q: '앱 개발' })
    expect([m.made, m.main, m.here, m.others.map((c) => c.id)]).toEqual([undefined, undefined, [], ['app']])
  })
  it('다른 곳의 대화는 답만 한다', () => {
    expect(answerOnly(rows[4]!, tg, undefined)).toBe('앱 개발 대화입니다. 답만 하고 이 노트는 고치지 않습니다.')
    expect(answerOnly(rows[1]!, tg, undefined)).toBeUndefined()
  })
})

describe('오래 쉰 대화', () => {
  it('1시간이 넘게 쉬었을 때만 알린다', () => {
    const c = row('a'), at = Date.parse(c.updated)
    expect(restedMs(c, at + 3_500_000)).toBe(0)
    expect(restedMs({ ...c, state: 'running' }, at + 9e7)).toBe(0)
    expect(restedLine(restedMs(c, at + 6.5 * 3_600_000), 189_000)).toBe('6시간 쉰 대화라 앞 내용(18.9만 토큰)을 다시 읽습니다.')
    expect(restedLine(49 * 3_600_000)).toBe('2일 쉰 대화라 앞 내용을 다시 읽습니다.')
  })
})
