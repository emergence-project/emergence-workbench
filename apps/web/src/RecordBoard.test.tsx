import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CommentEntry, RecordFile } from './api/comments'
import { INSTRUCTION_KIND, matchView, RecordBoard, useBoardState, type RecordView } from './RecordBoard'
import { asking, askKey } from './commentStore'
import { lineParts, RecordLine } from './RecordLine'
import { answerConclusion, isUserTurnRecord, SIDE_KINDS } from './recordsPanelHelpers'
import { pickOrder } from './RecordPlacePick'
import { OtherTurnsLine } from './RecordsPanelTurns'

// 넓은 화면은 작은 카드의 격자 하나이고, 펼친 것만 기록 카드다 (12/28)
// 기록 카드 속(답 · 입력란)은 RecordList가 맡는다: 여기서는 어느 기록이 어느 차례로 놓이는지만 본다
vi.mock('./RecordList', async (load) => ({ ...await load<object>(), RecordList: ({ items }: { items: CommentEntry[] }) => items.map((c) => <p key={c.id}>{c.body}</p>) }))
vi.mock('./Comments', async (load) => ({ ...await load<object>(), useAskTick: () => undefined }))

const entry = (id: string, more: Partial<CommentEntry> = {}): CommentEntry => ({ id, kind: '메모', body: `글 ${id}`, where: '전체', rects: [], state: null, answers: [], ...more })
const ask = (id: string, more: Partial<CommentEntry> = {}) => entry(id, { kind: '질문', state: '대기', ...more })
const file = (target: string, title: string, comments: CommentEntry[]): RecordFile => ({ target, title, hash: target, comments })
const files = [
  file('note-a', '노트 가', [entry('c-20261012-0900'), ask('c-20261011-0900', { by: 'claude' })]),
  file('project', '연구', [entry('c-20261013-0900')]),
]
function Board({ view, place, list = files, wide = true }: { view?: RecordView; place?: string; list?: RecordFile[]; wide?: boolean }) {
  const state = useBoardState(view && (() => view), () => place ?? null)
  return <RecordBoard rid="sample" state={state} files={list} allKinds={[...SIDE_KINDS, ...(wide ? [INSTRUCTION_KIND] as const : [])]} showSource={wide} wide={wide} onOpen={() => undefined} listUi="작업 기록 목록" ready emptyText="아직 기록이 없습니다." />
}
const html = (p: Parameters<typeof Board>[0] = {}) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><Board {...p} /></QueryClientProvider>)

/** 작은 카드가 놓인 차례 */
const cards = (h: string) => [...h.matchAll(/data-ui="작은 기록 카드" data-ui-item="([^"]*)"/g)].map((m) => m[1])

describe('기록 화면 (명세 108 C4)', () => {
  it('머릿줄은 모두 · 내 차례 탭과 필터 · 선택 아이콘', () => {
    const h = html()
    for (const x of [['all', '모두', 3], ['turn', '내 차례', 1]] as const) expect(h).toMatch(new RegExp(`data-ui-item="${x[0]}">${x[1]} <span class="n[^"]*">${x[2]}</span>`))
    for (const ui of ['기록 필터', '기록 선택 켜기']) expect(h).toContain(`data-ui="${ui}"`)
  })
  it('답했는데 그 대화가 답 없이 끝난 질문은 완료에 접지 않고 내 차례로 센다. 수는 서버(홈)가 쓰는 규칙과 같다 (12/28)', () => {
    const at = '2026-10-11 09:10', mine = { by: '사용자', at, body: '맞아요' }, ended = { by: '앱', at, body: '그 대화가 멈췄습니다' }, said = { by: 'claude', at, body: '답' }
    const list = [file('note-a', '노트 가', [
      ask('c-20261011-0901', { by: 'claude', state: '답함', answers: [mine, ended] }), ask('c-20261011-0902', { by: 'claude', state: '답함', answers: [mine] }),
      ask('c-20261011-0903', { by: 'claude' }), ask('c-20261011-0904', { state: '답함', answers: [said] }),
      entry('c-20261011-0905', { by: 'claude', answers: [mine, ended] }), entry('c-20261011-0906', { by: 'claude', answers: [mine] }),
      entry('c-20261011-0907', { kind: '할 일', state: '대기' }), ask('c-20261011-0908', { by: 'claude', state: '답함', todo: 'c-20261011-0907', answers: [mine, ended] }),
    ])]
    const n = list[0]!.comments.filter(isUserTurnRecord).length, h = html({ list })
    expect(n).toBe(5)
    expect(h).toMatch(new RegExp(`data-ui-item="turn">내 차례 <span class="n[^"]*">${n}</span>`))
    const turn = html({ list, view: 'turn' })
    for (const id of ['0901', '0908']) expect(turn).toContain(`data-ui-item="c-20261011-${id}"`)
    expect(turn).toContain('답을 받지 못함')
  })
  it('종류를 가리지 않은 카드 격자 하나: 내 차례 → 고정 → 최근 것, 종류는 카드 앞 아이콘으로 (12/28)', () => {
    const list = [...files, file('note-b', '노트 나', [entry('c-20261001-0900', { kind: '할 일', state: '대기', pinned: true })])]
    const h = html({ list })
    expect(h.match(/data-ui="기록 카드 격자"/g)).toHaveLength(1)
    expect(cards(h)).toEqual(['c-20261011-0900', 'c-20261001-0900', 'c-20261013-0900', 'c-20261012-0900'])
    expect([...h.matchAll(/record-item-kind" title="([^"]*)"/g)].map((m) => m[1])).toEqual(['질문', '할 일', '메모', '메모'])
  })
  it('종류 하나로 거르면 그 종류만 보인다', () => {
    expect(cards(html({ view: 'kind:질문' }))).toEqual(['c-20261011-0900'])
    expect(cards(html({ view: 'kind:메모' }))).toEqual(['c-20261013-0900', 'c-20261012-0900'])
  })
  it('노트에 달린 카드는 그 노트로 가는 링크 칩이 있고, 프로젝트의 카드는 없다', () => {
    const h = html()
    expect(h.match(/data-ui="기록이 달린 곳 열기"/g)).toHaveLength(2)
    expect(h).toContain('title="가 열기"')
  })
  it('달린 답은 말풍선과 수만 보이고, 말풍선의 설명이 에이전트의 마지막 결론이다', () => {
    const answers = [{ by: 'claude', at: '2026-10-11 09:00', body: '**결론부터 적은 첫 문장입니다.** 풀어 쓴 과정입니다.' }, { by: '사용자', at: '2026-10-11 10:00', body: '이어서 묻는 글' }]
    const h = html({ list: [file('project', '연구', [ask('c-20261011-0900', { answers })])] })
    expect(h).toMatch(/data-ui="답 펼치기" data-tip="결론부터 적은 첫 문장입니다."/)
    expect(h).not.toContain('풀어 쓴 과정')
    expect(h).not.toContain('이어서 묻는 글')
    expect(h).toContain('aria-label="답변 2 펼치기"')
  })
  it('할 일은 그 할 일에 대해 물은 질문의 답을 보인다', () => {
    const list = [file('project', '연구', [entry('c-20261001-0900', { kind: '할 일', state: '대기' }), ask('c-20261002-0900', { todo: 'c-20261001-0900', state: '답함', answers: [{ by: 'claude', at: '2026-10-02 09:00', body: '그림 두 장이면 충분합니다.' }] })])]
    expect(html({ list })).toContain('data-tip="그림 두 장이면 충분합니다."')
  })
  it('할 일에 대해 물은 것에 새 답이 오면 그 할 일 카드가 내 차례이고, 따로 카드를 두지 않는다. 에이전트가 먼저 물은 것은 따로 둔다', () => {
    const todo = entry('c-20261001-0900', { kind: '할 일', state: '대기' }), mine = ask('c-20261002-0900', { todo: todo.id, state: '답함', answers: [{ by: 'claude', at: '2026-10-02 09:00', body: '두 장이면 충분합니다.' }] })
    const h = html({ view: 'turn', list: [file('project', '연구', [todo, mine])] })
    expect(h.match(/data-ui="작은 기록 카드"/g)).toHaveLength(1)
    expect(h).toContain('글 c-20261001-0900')
    expect(h).toMatch(/내 차례 <span class="n turn">1</)
    const asked = html({ list: [file('project', '연구', [todo, ask('c-20261003-0900', { todo: todo.id, by: 'claude' })])] })
    expect(asked.match(/data-ui="작은 기록 카드"/g)).toHaveLength(2)
    // 카드의 말 (12/27): 내가 물은 것에 온 답은 「답이 왔습니다」, 에이전트가 먼저 물은 것은 「내 차례」
    expect(h).toContain('<span class="turn">답이 왔습니다</span>')
    expect(asked).toContain('<span class="turn">내 차례</span>')
    expect(asked).not.toContain('답이 왔습니다')
  })
  it('오른쪽 기록 칸의 「기록 밖의 내 차례」: 수가 있는 것만 링크로, 모두 0이면 줄이 없다 (12/27)', () => {
    const line = (tasks: number, docs: number) => renderToStaticMarkup(<OtherTurnsLine tasks={tasks} docs={docs} onTasks={() => undefined} onDocs={() => undefined} />)
    expect(line(12, 5)).toMatch(/작업 12 ›.*문서 5 ›/)
    expect(line(0, 5)).not.toContain('작업')
    expect(line(12, 0)).not.toContain('문서')
    expect(line(0, 0)).toBe('')
  })
  it('오른쪽 사이드바도 같은 작은 카드다: 종류 아이콘 · 말풍선과 답 수 · 문서 안의 자리', () => {
    const h = html({ wide: false, list: [file('note-a', '노트 가', [ask('c-20261002-0900', { line: 12, quote: '고른 글', state: '답함', answers: [{ by: 'claude', at: '2026-10-02 09:00', body: '두 장이면 충분합니다. 과정은 길다.' }] })])] })
    expect(h.match(/data-ui="작은 기록 카드"/g)).toHaveLength(1)
    expect(h).not.toContain('data-ui="기록 줄"')
    expect(h).toContain('두 장이면 충분합니다.')
    expect(h).not.toContain('과정은 길다')
    expect(h).toContain('고른 글')
    expect(h).toMatch(/data-ui="그 자리로 가기"[^>]*>12줄</)
    expect(h).toMatch(/record-item-kind" title="질문"/)
  })
  it('노트 고르기 차례: 내 차례가 있는 곳, 열린 기록이 있는 곳, 최근 것', () => {
    const p = (target: string, count: number, turn: number, latest: string) => ({ target, title: target, kind: 'note' as const, count, turn, latest })
    expect(pickOrder([p('a', 1, 0, '1'), p('b', 0, 0, '9'), p('c', 1, 0, '2'), p('d', 1, 1, '0')]).map((x) => x.target)).toEqual(['d', 'c', 'a', 'b'])
  })
  it('내 차례 탭은 내 차례만', () => {
    expect(cards(html({ view: 'turn' }))).toEqual(['c-20261011-0900'])
  })
  it('할 일만 고르면 마감이 이른 것부터', () => {
    const todo = (id: string, body: string) => entry(id, { kind: '할 일', state: '대기', body })
    const list = [file('project', '연구', [todo('c-20261001-0900', '마감 없는 일'), todo('c-20261002-0900', '12/20까지 — 뒤의 일'), todo('c-20261003-0900', '12/10까지 — 앞의 일')])]
    expect(cards(html({ list, view: 'kind:할 일' }))).toEqual(['c-20261003-0900', 'c-20261002-0900', 'c-20261001-0900'])
  })
  it('스물네 개를 넘으면 나머지를 접는다', () => {
    const many = (n: number) => [file('project', '연구', Array.from({ length: n }, (_, i) => entry(`c-20261001-09${String(i).padStart(2, '0')}`)))]
    const h = html({ list: many(26) })
    expect(h).toContain('나머지 2개')
    expect(h.match(/data-ui="기록 카드 격자" hidden=""/g)).toHaveLength(1)
    expect(html({ list: many(24) })).not.toContain('data-ui="기록 나머지"')
  })
  it('고른 노트에 완료한 기록만 있으면 남은 기록이 없다고 말한다', () => {
    const list = [...files, file('note-c', '노트 다', [entry('c-20261002-0900', { kind: '할 일', state: '끝냄' })])]
    expect(html({ list, place: 'note-c' })).toContain('남은 기록이 없습니다.')
  })
  it('노트를 고르면 그 노트의 기록과 수만 보이고, 노트 이름은 머릿줄에 있다', () => {
    const h = html({ place: 'note-a' })
    expect(h).not.toContain('글 c-20261013-0900')
    expect(h).toContain('모두 <span class="n">2</span>')
    // 이름이 머릿줄에 있어 카드에는 칩이 없다
    expect(h).not.toContain('data-ui="기록이 달린 곳 열기"')
    expect(h).toContain('data-ui="고른 노트 열기"')
  })
  it('받은 목록에 없는 노트면 모든 노트', () => {
    expect(html({ place: 'note-없음' })).toContain('모두 <span class="n">3</span>')
  })
  it('고른 것이 없으면 그렇게 말한다', () => {
    expect(html({ view: 'kind:할 일' })).toContain('고른 기록이 없습니다.')
    expect(html({ list: [] })).toContain('아직 기록이 없습니다.')
  })
  it('오른쪽 기록 칸은 한 목록이고, 머리줄의 자리가 없으면 수 · 필터 줄을 목록 위에 그린다', () => {
    const h = html({ wide: false })
    expect(h).toContain('class="records-second"')
    expect(h).not.toContain('data-ui="기록 카드 격자"')
  })
})

describe('한 줄 기록', () => {
  it('답변 수는 작은 카드와 같다: 앱의 안내 줄은 빼고, 할 일은 그 할 일에 대해 물은 질문의 답을 센다 (12/28)', () => {
    const say = (by: string) => ({ by, at: '2026-10-02 09:00', body: '글' })
    const line = (c: CommentEntry, rest: CommentEntry[] = []) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><RecordLine rid="sample" file={file('project', '연구', [c, ...rest])} c={c} source={false} working={false} busy={false} onOpen={() => undefined} onDone={() => undefined} /></QueryClientProvider>)
    expect(line(ask('c-20261002-0900', { state: '답함', answers: [say('앱')] }))).not.toContain('답변')
    expect(line(ask('c-20261002-0900', { state: '답함', answers: [say('claude'), say('앱')] }))).toContain('답변 1<')
    const todo = entry('c-20261001-0900', { kind: '할 일', state: '끝냄' })
    expect(line(todo, [ask('c-20261002-0900', { todo: todo.id, answers: [say('앱')] })])).not.toContain('답변')
    expect(line(todo, [ask('c-20261002-0900', { todo: todo.id, answers: [say('claude'), say('사용자')] })])).toContain('답변 2<')
  })
  it('할 일은 첫 줄이 제목, 마감 글은 빼고 나머지는 이어서', () => {
    expect(lineParts(entry('c-20261012-0900', { kind: '할 일', body: '10/20까지 — 그림 다시 그리기\n번호를\n맞춘다' }))).toEqual({ title: '그림 다시 그리기', rest: '번호를 맞춘다' })
    expect(lineParts(entry('c-20261012-0900', { body: '', quote: '고른 글' }))).toEqual({ title: '고른 글', rest: '' })
  })
  it('접힌 카드는 링크의 원문 대신 이름만 보이고, 링크가 아닌 대괄호와 괄호는 그대로 둔다', () => {
    expect(lineParts(entry('c-20261012-0900', { body: '차수 6도 확인\n\n[대화 · 확인 계산](#/agent/2026-12-27-a1) · [논문](https://example.org/a)' }))).toEqual({ title: '차수 6도 확인', rest: '대화 · 확인 계산 · 논문' })
    expect(lineParts(entry('c-20261012-0900', { body: '$[A](x)$ [@doe2004]' })).title).toBe('$[A](x)$ [@doe2004]')
  })
})

describe('기록 화면의 보기', () => {
  const now = new Date(2026, 9, 20, 12)
  const is = (c: CommentEntry, view: RecordView, working = false) => matchView({ file: files[0]!, c }, view, () => working, now)
  it('7일 넘게 열린 질문: 닫지 않은 질문만, 7일이 지난 것만', () => {
    expect(is(ask('c-20261012-0900'), 'old')).toBe(true)
    expect(is(ask('c-20261013-0900'), 'old')).toBe(false)
    expect(is(ask('c-20261001-0900', { state: '끝냄' }), 'old')).toBe(false)
    expect(is(entry('c-20261001-0900'), 'old')).toBe(false)
  })
  it('일하는 중은 받은 판정을 쓰고, 질문을 고르면 옛 지시도 함께', () => {
    expect(is(ask('c-20261012-0900'), 'working', true)).toBe(true)
    expect(is(ask('c-20261012-0900'), 'working')).toBe(false)
    expect(is(ask('c-20261012-0900', { kind: '지시' }), 'kind:질문')).toBe(true)
    expect(is(entry('c-20261012-0900'), 'kind:질문')).toBe(false)
  })
  it('할 일 카드 안의 질문에 에이전트가 답하는 동안 그 할 일이 「일하는 중」에 나오고 센다 (12/28)', () => {
    const todo = entry('c-20261001-0900', { kind: '할 일', state: '대기' }), other = entry('c-20261001-1000', { kind: '할 일', state: '대기' })
    const mine = ask('c-20261002-0900', { todo: todo.id }), key = askKey('sample', 'project', mine.id)
    const list = [file('project', '연구', [todo, other, mine])]
    expect(html({ view: 'working', list })).not.toContain('data-ui="작은 기록 카드"')
    asking.add(key)
    try {
      const h = html({ view: 'working', list })
      expect([...h.matchAll(/data-ui="작은 기록 카드" data-ui-item="([^"]*)"/g)].map((m) => m[1])).toEqual([todo.id])
    } finally { asking.delete(key) }
  })
  it('에이전트가 먼저 물어 따로 카드가 있는 질문은 할 일로 한 번 더 세지 않는다', () => {
    const todo = entry('c-20261001-0900', { kind: '할 일', state: '대기' }), asked = ask('c-20261002-0900', { todo: todo.id, by: 'claude' })
    const f = file('project', '연구', [todo, asked]), working = (r: { c: CommentEntry }) => r.c.id === asked.id
    expect(matchView({ file: f, c: asked }, 'working', working, now)).toBe(true)
    expect(matchView({ file: f, c: todo }, 'working', working, now)).toBe(false)
  })
})

describe('답의 결론', () => {
  it('첫 문장만, 표시를 떼고. 너무 짧은 곳에서는 끊지 않는다', () => {
    expect(answerConclusion('## 결론\n\n본문')).toBe('결론')
    expect(answerConclusion('- **네, 맞습니다.** 그림 3에서 확인했습니다. 과정은 길다.')).toBe('네, 맞습니다. 그림 3에서 확인했습니다.')
    expect(answerConclusion('점이 없는 한 줄\n다음 줄')).toBe('점이 없는 한 줄')
  })
})
