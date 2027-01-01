// 작업 목록의 상태는 맡은 대화의 지금 상태다 (12/27 사용자 승인 시안, 명세 127): 다섯 상태 · 여럿 묶음 · 반영 전 · 틀리기 쉬운 경우 · 역할별
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { BoardKid, ChatBoard, WorkRow } from './api'
import { RelatedSection } from './WorkBoard'
import { ChatsBox, WorkSection } from './WorkNote'
import { chatsLabel, relatedLines, workLines, type Who } from './workLines'
import { movedOrder, steppedOrder, workAttach } from './workNoteRows'

const NOW = Date.parse('2026-12-27T12:00:00')
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString()
const kid = (id: string, o: Partial<BoardKid> = {}): BoardKid => ({ id, rid: '_app', title: `대화 ${id}`, state: 'running', archived: false, updated: ago(1), ...o })
const pr = { number: 12, url: 'https://example.org/12' }
const item = (id: string, chats: string[] = [], o: Partial<WorkRow> = {}): WorkRow => ({ id, title: `작업 ${id}`, stage: 'doing', said: [], ...(chats.length && { chats: chats.map((c) => ({ id: c, title: `대화 ${c}` })) }), ...o })
const board = (rows: WorkRow[], kids: BoardKid[] = [], o: Partial<ChatBoard> = {}): ChatBoard => ({ kids, work: { rows, loose: [], turns: 0, stale: 0 }, ...o })
const at = (b: ChatBoard, who: Who = 'central', turn = false) => workLines(b, { who, turn, now: NOW })
const one = (b: ChatBoard, who?: Who, turn?: boolean) => at(b, who, turn)[0]!
const late = (why = '맡은 대화가 모두 끝났는데 작업이 열려 있습니다'): Partial<WorkRow> => ({ stale: [{ kind: 'chat', why }] })
const html = (x: React.ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{x}</QueryClientProvider>)

describe('맡긴 작업의 상태', () => {
  it('적힌 단계가 아니라 맡은 대화의 상태를 보인다', () => {
    const stage = (o: Partial<BoardKid>) => { const l = one(board([item('w1', ['a'])], [kid('a', o)])); return [l.stage, l.mark, l.group] }
    expect(stage({})).toEqual(['진행 중', 'run', 'on'])
    expect(stage({ state: 'idle', pr, ci: 'pending' })).toEqual(['진행 중', 'ci', 'on'])
    expect(stage({ state: 'waiting', wait: 'mockup', turn: true })).toEqual(['내 차례', 'user', 'on'])
    expect(stage({ state: 'error', limited: true })).toEqual(['멈춤', 'error', 'on'])
    expect(stage({ state: 'stopped' })).toEqual(['멈춤', 'error', 'on'])
    expect(stage({ state: 'queued' })).toEqual(['시작 전', 'held', 'todo'])
    // 차례만 끝난 대화는 완료가 아니다: 처음 보고된 문제 (진행 중이라 적혀 있는데 아무도 일하지 않음)
    expect(stage({ state: 'idle' })).toEqual(['멈춤', 'error', 'on'])
  })

  it('다섯 상태로 알 수 없는 까닭은 「지금」 앞에 적는다', () => {
    const now = (o: Partial<BoardKid>) => one(board([item('w1', ['a'])], [kid('a', { now: '표를 재는 중', ...o })])).now
    expect(now({})).toBe('표를 재는 중')
    expect(now({ state: 'idle' })).toBe('차례 끝남 · 표를 재는 중')
    expect(now({ updated: ago(25) })).toBe('25분 동안 움직임이 없습니다 · 표를 재는 중')
    expect(now({ state: 'error', crashes: 2 })).toBe('비정상 종료 2번째 · 표를 재는 중')
  })

  it('대화가 여럿이면 가장 급한 상태를 보이고, 급한 대화가 위 · 끝난 대화가 아래다', () => {
    const kids = [kid('m', { state: 'idle', merged: 'abc' }), kid('q', { state: 'queued' }), kid('r', { now: '설정 화면을 고치는 중' })]
    const l = one(board([item('w1', ['m', 'q', 'r'])], kids))
    expect(l).toMatchObject({ stage: '진행 중', now: '설정 화면을 고치는 중' })
    expect(l.chats.map((c) => [c.id, c.stage])).toEqual([['r', '진행 중'], ['q', '시작 전'], ['m', '합쳐짐']])
    expect(chatsLabel(l.chats)).toBe('대화 3개 · 1개 완료')
    expect(one(board([item('w1', ['m', 'r', 's'])], [...kids, kid('s', { state: 'error' })])).stage).toBe('멈춤')
  })

  it('맡은 대화가 모두 끝났는데 열려 있으면 「반영 전」이고 시작한 일에 남는다', () => {
    const l = one(board([item('w1', ['a'], late())], [kid('a', { state: 'idle', merged: 'abc', pr })]))
    expect(l).toMatchObject({ stage: '반영 전', mark: 'merged', group: 'on', now: '맡은 대화가 모두 끝났습니다. 중앙이 다음 차례에 확인합니다' })
    expect(one(board([item('w1', ['a'], late())], [kid('a', { state: 'idle', archived: true })]), 'main').now).toContain('주 대화가 다음 차례에')
  })

  it('끝난 것을 알고 열어 둔 작업은 「반영 전」이 아니라 적힌 단계와 기다리는 까닭을 보인다', () => {
    const now = '다른 PR이 합쳐지면 시작', kids = [kid('a', { state: 'idle', merged: 'abc', pr })]
    expect(one(board([item('w1', ['a'], { stage: 'todo', now })], kids))).toMatchObject({ stage: '시작 전', group: 'todo', now })
    expect(one(board([item('w1', ['a'], { now })], kids))).toMatchObject({ stage: '멈춤', group: 'on', now })
    expect(one(board([item('w1', [], { now, chats: [{ id: 'z', title: '지운 대화', gone: true }] })]))).toMatchObject({ stage: '멈춤', now })
  })
})

describe('상태를 잘못 보이기 쉬운 경우', () => {
  it('다시 깨어날 것이 정해진 쉬는 대화는 진행 중이다 (확인 예약 · 부탁의 답 · 다시 맡긴 대화)', () => {
    const now = '계산이 도는 중 · 14:20에 결과를 확인합니다'
    // 오래 걸려도 정체로 치지 않는다
    expect(one(board([item('w1', ['a'])], [kid('a', { state: 'idle', goes: true, now, updated: ago(300) })]))).toMatchObject({ stage: '진행 중', now })
  })

  it('완료한 작업의 대화가 다시 일하면 접힌 곳에서 꺼내 「진행 중 · 반영 전」으로 보인다', () => {
    const l = one(board([item('w1', ['a'], { stage: 'done', ...late('다시 일합니다') })], [kid('a', { merged: 'abc' })]))
    expect(l).toMatchObject({ stage: '진행 중', group: 'on', late: '다시 일합니다', now: '완료한 작업인데 대화가 다시 일합니다' })
    // 그저 쉬는 대화가 남은 완료한 작업은 완료 그대로다
    expect(one(board([item('w1', ['a'], { stage: 'done' })], [kid('a', { state: 'idle' })])).group).toBe('done')
  })

  it('완료한 작업의 대화가 답을 기다리면 걸린 것이 없어도 꺼내 맨 위에 둔다: 답할 것이 접힌 곳에 숨지 않는다', () => {
    expect(one(board([item('w0'), item('w1', ['a'], { stage: 'done' })], [kid('a', { turn: true, wait: 'plan' })]))).toMatchObject({ key: 'w1', seat: 'turn', now: '완료한 작업인데 대화가 답을 기다립니다' })
  })

  it('이 대화 자신의 답할 카드: 직접 하는 작업이 하나면 그 줄의 것이고, 여럿이면 작업은 「답 기다림」으로 일하던 자리에 있다', () => {
    const self = kid('c1', { state: 'waiting' })
    expect(one(board([item('w1')], [], { self }), 'chat', true)).toMatchObject({ seat: 'turn', own: true })
    for (const l of at(board([item('w1'), item('w2')], [], { self }), 'chat', true)) expect(l).toMatchObject({ seat: 'run', stage: '답 기다림', mark: 'ci' })
  })

  it('PR을 합치지 않고 닫았으면 완료가 아니라 「멈춤 · 반영 전」이다', () => {
    const b = board([item('w1', ['a'], late('PR을 합치지 않고 맡은 대화를 닫았습니다'))], [kid('a', { state: 'idle', archived: true, pr })])
    expect(one(b)).toMatchObject({ stage: '멈춤', now: 'PR을 합치지 않고 대화를 닫았습니다' })
    expect(html(<WorkSection chat="c1" board={b} who="central" now={NOW} />)).toContain('멈춤 · 반영 전')
  })

  it('대화를 지웠으면 멈춤이고 링크가 없다', () => {
    const b = board([item('w1', [], { chats: [{ id: 'a', title: '지운 대화', gone: true }] })])
    expect(one(b)).toMatchObject({ stage: '멈춤', now: '맡은 대화를 지웠습니다. 다시 맡겨야 합니다', chats: [] })
    expect(html(<WorkSection chat="c1" board={b} now={NOW} />)).not.toContain('대화 열기')
  })
})

describe('직접 하는 일', () => {
  const self = (o: Partial<BoardKid>) => ({ self: kid('c1', o) })
  it('그 대화가 쉬면 진행 중이 아니라 멈춤이다', () => {
    const rows = [item('w1', [], { now: '알림을 모으는 중' })]
    expect(one(board(rows, [], self({})))).toMatchObject({ stage: '진행 중', now: '중앙이 직접 하는 일 · 알림을 모으는 중' })
    expect(one(board(rows, [], self({ state: 'idle' })))).toMatchObject({ stage: '멈춤', now: '중앙이 직접 하는 일 · 중앙이 지금 쉬고 있습니다' })
    expect(one(board(rows, [], self({ state: 'idle' })), 'chat').now).toBe('이 대화가 직접 하는 일 · 이 대화가 지금 쉬고 있습니다')
    expect(one(board(rows, [], self({ state: 'error', limited: true, now: '사용량 한도로 멈춤' })), 'main').now).toBe('주 대화가 직접 하는 일 · 사용량 한도로 멈춤')
  })
  it('카드나 물음이 있으면 내 차례, 예약이나 PR 검사가 있으면 진행 중이다', () => {
    const rows = [item('w1')]
    expect(one(board(rows, [], self({ state: 'idle' })), 'central', true).stage).toBe('내 차례')
    expect(one(board(rows, [], self({ state: 'idle', asks: true, turn: true }))).stage).toBe('내 차례')
    expect(one(board(rows, [], self({ state: 'idle', goes: true, now: '14:20에 확인합니다' }))).now).toBe('중앙이 직접 하는 일 · 14:20에 확인합니다')
    expect(one(board(rows, [], self({ state: 'idle', pr, ci: 'pending', now: '검사 결과를 기다립니다' })))).toMatchObject({ stage: '진행 중', now: '중앙이 직접 하는 일 · 검사 결과를 기다립니다' })
  })
  it('다른 컴퓨터의 대화는 지금 상태를 모르므로 적힌 단계 그대로다', () => {
    expect(one(board([item('w1', [], { now: '재는 중' })]))).toMatchObject({ stage: '진행 중', now: '재는 중' })
  })
})

describe('앱이 만드는 줄', () => {
  it('작업에 잇지 않은 맡긴 대화도 한 줄이고, 앱이 연 피드백 대화는 한 줄로 모은다', () => {
    const b = board([item('w1', ['a'])], [kid('a'), kid('b', { now: '고치는 중' }), kid('f1', { loose: true, now: '표 폭을 재는 중' }), kid('f2', { loose: true, state: 'idle' }), kid('old', { loose: true, state: 'idle', updated: ago(3000) })])
    const ls = at(b)
    expect(ls.map((l) => l.title)).toEqual(['작업 w1', '대화 b', '앱 피드백 처리'])
    expect(ls[2]).toMatchObject({ stage: '진행 중', now: '앱이 맡김 · 표 폭을 재는 중' })
    expect(ls[2]!.chats.map((c) => c.id)).toEqual(['f1', 'f2'])
    // 저장하지 않는 줄은 차례를 바꾸지 못한다
    expect(ls.map((l) => l.move)).toEqual(['w1', undefined, undefined])
  })

  it('작업 목록을 쓰기 전인 대화도 맡긴 대화가 보인다', () => {
    expect(html(<WorkSection chat="c1" board={{ kids: [kid('a')] }} now={NOW} />)).toContain('대화 a')
  })

  it('자리를 기다리는 일은 시작 전이고 여는 순서를 적는다. 이어 둔 작업이 있으면 그 줄에', () => {
    const b = board([item('w1', [], { stage: 'todo' }), item('w2', [], { stage: 'todo' }), item('w3', [], { stage: 'todo' })], [], { held: [{ title: '맡긴 일', work: 'w1' }, { title: '이어지지 않은 일' }] })
    const ls = at(b)
    expect(ls.map((l) => [l.title, l.now, l.move])).toEqual([
      ['작업 w1', '맡김 · 자리가 나면 시작합니다 (순서 1)', undefined], ['작업 w2', undefined, 'w2'], ['작업 w3', undefined, 'w3'], ['이어지지 않은 일', '맡김 · 자리가 나면 시작합니다 (순서 2)', undefined],
    ])
    // 차례를 바꿔도 옮기지 못하는 줄의 자리가 사라지지 않는다
    expect(steppedOrder(ls, ['w1', 'w2', 'w3'], 'w2', -1)).toBeUndefined()
    expect(steppedOrder(ls, ['w1', 'w2', 'w3'], 'w3', -1)).toEqual(['w1', 'w3', 'w2'])
    expect(movedOrder(['w1', 'w2', 'w3'], 'w2', 'w3')).toEqual(['w1', 'w3', 'w2'])
  })

})

describe('줄의 자리 (2027-01-01 사용자 결정): 내 차례 → 멈춤 → 진행 중 → 시작 전, 그 안은 순위대로', () => {
  const keys = (b: ChatBoard, who?: Who, turn?: boolean) => at(b, who, turn).map((l) => l.key)
  const turn = { state: 'waiting', wait: 'plan', turn: true } as const
  /** 늘 일하는 급한 작업: 다른 작업이 「멈춤」의 자리로 올라왔는지 이것과 견준다 */
  const busy = item('w2', ['z'], { rank: 'urgent' })

  it('에이전트가 일하는 중인 작업은 급해도 사용자가 볼 것보다 아래이고, 시작 전 작업보다는 위다', () => {
    const b = board([item('w1', ['a'], { rank: 'urgent' }), item('w2', ['b']), item('w3', [], { stage: 'todo', rank: 'later' }), item('w4', ['c']), item('w5', [], { stage: 'done' })], [kid('a'), kid('b', { ...turn }), kid('c', { state: 'error' })])
    expect(keys(b)).toEqual(['w2', 'w4', 'w1', 'w3', 'w5'])
  })

  it('각 자리 안은 급함 → 보통 → 나중, 같은 순위면 사용자가 정한 차례다', () => {
    const b = board([item('w1', ['a'], { rank: 'later' }), item('w2', ['b']), item('w3', ['c'], { rank: 'urgent' }), item('w4', ['d']), item('w5', [], { stage: 'todo' }), item('w6', [], { stage: 'todo', rank: 'urgent' })], [kid('a', { ...turn }), kid('b', { ...turn }), kid('c', { ...turn }), kid('d', { ...turn })])
    expect(keys(b)).toEqual(['w3', 'w2', 'w4', 'w1', 'w6', 'w5'])
  })

  it('카드가 열리거나 오류로 멈추면 바로 올라오고, 다시 일하면 내려간다. 순위는 그대로다', () => {
    const b = (o: Partial<BoardKid>) => board([item('w1', ['a'], { rank: 'later' }), busy], [kid('a', o), kid('z')])
    const first = (o: Partial<BoardKid>) => { const l = one(b(o)); return [l.key, l.rank] }
    expect(first({})).toEqual(['w2', 'urgent'])
    for (const o of [turn, { state: 'error' }, { state: 'stopped' }, { limited: true }] as const) expect(first(o)).toEqual(['w1', 'later'])
    // 일하지만 오래 그대로면(정체) 사용자가 볼 것이다. 검사 실패도 에이전트가 이어 고치지 않고 10분이 지나면 올라온다
    expect(first({ updated: ago(25) })[0]).toBe('w1')
    expect(first({ state: 'idle', pr, ci: 'failed', updated: ago(3) })[0]).toBe('w2')
    expect(first({ state: 'idle', pr, ci: 'failed', updated: ago(11) })[0]).toBe('w1')
    expect(first({ state: 'idle', pr, ci: 'pending' })[0]).toBe('w2')
  })

  it('차례가 잠깐 끝난 것으로는 오르내리지 않는다: 10분 넘게 쉬어야 올라온다', () => {
    const b = (min: number) => board([item('w1', ['a']), busy], [kid('a', { state: 'idle', updated: ago(min) }), kid('z')])
    expect(keys(b(1))).toEqual(['w2', 'w1'])
    expect(keys(b(9))).toEqual(['w2', 'w1'])
    expect(keys(b(10))).toEqual(['w1', 'w2'])
    // 글자는 늘 지금 상태 그대로다
    expect(at(b(1)).find((l) => l.key === 'w1')!.stage).toBe('멈춤')
    // 직접 하는 일도 같다. 답할 카드가 있으면 바로 맨 위다
    const own = (min: number) => board([item('w1'), busy], [kid('z')], { self: kid('me', { state: 'idle', updated: ago(min) }) })
    expect(keys(own(1))).toEqual(['w2', 'w1'])
    expect(keys(own(30))).toEqual(['w1', 'w2'])
    expect(keys(own(1), 'chat', true)).toEqual(['w1', 'w2'])
  })

  it('대화가 여럿이면 하나라도 답을 기다리거나 정말 멈췄을 때 올라온다', () => {
    const b = (...kids: BoardKid[]) => board([item('w1', kids.map((k) => k.id)), busy], [...kids, kid('z')])
    expect(keys(b(kid('a'), kid('b', { state: 'idle' })))).toEqual(['w2', 'w1'])
    expect(keys(b(kid('a'), kid('b', { state: 'idle' }), kid('c', { state: 'error' })))).toEqual(['w1', 'w2'])
    expect(keys(b(kid('a'), kid('b', { ...turn })))).toEqual(['w1', 'w2'])
  })
})

describe('역할별', () => {
  it('주 대화: 직접 연 대화는 할 일이 있으면 작업 목록에, 묻기만 했으면 관련 대화에', () => {
    const b = board([], [kid('mine', { area: 'work', opened: 'me', now: '둘째 줄을 다시 계산하는 중' }), kid('c', { area: 'work', opened: 'central' }), kid('ask', { area: 'ask', opened: 'me' })])
    expect(at(b, 'main').map((l) => [l.key, l.now])).toEqual([['mine', '내가 연 대화 · 둘째 줄을 다시 계산하는 중'], ['c', '중앙이 연 대화']])
    expect(relatedLines(b, NOW)).toMatchObject([{ id: 'ask', stage: '진행 중', now: '내가 연 대화 · 아직 맡은 작업이 없습니다' }])
  })

  it('하위 대화: 답이 오가지 않은 부탁만 관련 대화에 보이고, 없으면 절을 숨긴다', () => {
    const b: ChatBoard = { kids: [], asks: [{ id: 'a', rid: 'p', title: '작은 크기 계산', what: 'sent', text: '씨앗을 알려 줘', at: ago(4) }, { id: 'b', rid: 'p', title: '그림', what: 'got', text: '열 이름을 알려 줘', at: ago(0) }] }
    const out = html(<RelatedSection board={b} now={NOW} />)
    for (const x of ['관련 대화 <span class="muted">2</span>', '답 기다림 · 4분 전', '부탁함: 씨앗을 알려 줘', '답할 것 · 방금', '부탁받음: 열 이름을 알려 줘']) expect(out).toContain(x)
    expect(html(<RelatedSection board={{ kids: [] }} now={NOW} />)).toBe('')
  })
})

describe('줄의 모양', () => {
  it('대화가 하나면 「대화 열기 ›」, 여럿이면 접힌 상자다', () => {
    const single = html(<WorkSection chat="c1" board={board([item('w1', ['a'])], [kid('a')])} now={NOW} />)
    expect(single).toContain('대화 열기 ›')
    expect(single).not.toContain('작업 목록 맡은 대화')
    const many = html(<WorkSection chat="c1" board={board([item('w1', ['a', 'b'])], [kid('a'), kid('b', { state: 'idle', merged: 'x' })])} now={NOW} />)
    expect(many).toContain('대화 2개 · 1개 완료')
    expect(many).toContain('aria-expanded="false"')
    expect(many).not.toContain('대화 열기 ›')
    expect(many).not.toContain('>대화 b<')
  })

  it('상자를 펴면 머리줄은 남고 점이 사라지며, 대화마다 줄이 하나다', () => {
    const l = one(board([item('w1', ['a', 'b'])], [kid('a'), kid('b', { state: 'idle', merged: 'x' })]))
    const shut = html(<ChatsBox title="작업" chats={l.chats} onOpen={() => {}} />), open = html(<ChatsBox title="작업" chats={l.chats} onOpen={() => {}} opened />)
    expect(shut).toContain('cb-dots')
    expect(open).not.toContain('cb-dots')
    expect(open).toContain('대화 2개 · 1개 완료')
    expect(open.match(/data-ui="작업 현황 대화 열기"/g)).toHaveLength(2)
    expect(open).toContain('cb-chat end')
  })

  it('물어보기는 상태와 맡은 대화를 함께 붙인다', () => {
    const text = workAttach(one(board([item('w1', ['a'], { brief: '여백' })], [kid('a', { state: 'idle', now: '올렸습니다' })]))).text
    expect(text).toBe('작업 w1\n요청: 여백\n단계: 멈춤\n지금: 차례 끝남 · 올렸습니다\n맡은 대화: 대화 a (a) · 차례 끝남')
  })
})
