// 작업 현황의 「작업 목록」 절 (명세 127 PR 2, 12/25 이름을 바꿈): 머리줄의 최신 표시, 정리 전인 말, 시작 전 작업 · 완료한 요청 접기, 사용자가 정하는 차례
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { WorkBoard, WorkRow } from './api'
import { Detail, Said, StaleWhy, WorkSection } from './WorkNote'
import { workLines } from './workLines'
import { dropAt, freshness, LOOSE_SHOWN, looseAttach, looseSteps, movedOrder, restLabel, staleFoot, staleLines, steppedOrder, workAttach, workFold, workSteps, workGroups, workShown } from './workNoteRows'

const at = '2026-12-24T00:00:00.000Z', now = Date.parse(at) + 3 * 60_000
const row = (id: string, more: Partial<WorkRow> = {}): WorkRow => ({ id, title: `작업 ${id}`, stage: 'todo', said: [], ...more })
const board = (more: Partial<WorkBoard> = {}): WorkBoard => ({ rows: [], loose: [], turns: 0, stale: 0, ...more })
const html = (work: WorkBoard | undefined) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><WorkSection chat="c1" board={{ kids: [], ...(work && { work }) }} /></QueryClientProvider>)
/** 이 대화의 지금 상태를 모르는 줄: 적힌 단계 그대로다 */
const lines = (rows: WorkRow[]) => workLines({ kids: [], work: board({ rows }) }, { who: 'chat' })
const line = (r: WorkRow) => lines([r])[0]!

describe('작업 목록 절', () => {
  it('보일 것이 없으면 절이 없다 (칸이 없는 옛 대화 · 빈 목록)', () => {
    expect(html(undefined)).toBe('')
    expect(html(board())).toBe('')
    expect(workShown(board({ checked: at }))).toBe(false)
  })

  it('하나라도 걸리면 「반영 전 n ›」, 없으면 「최신 · n분 전 확인」', () => {
    expect(freshness(board({ stale: 2 }), now)).toEqual({ stale: true, text: '반영 전 2' })
    expect(freshness(board({ checked: at }), now)).toEqual({ stale: false, text: '최신 · 3분 전 확인' })
    expect(freshness(board(), now)).toBeUndefined()
    const stale = html(board({ rows: [row('w1')], loose: [{ at, text: '이것도 해 줘' }], stale: 1 }))
    expect(stale).toContain('data-ui="작업 설명 반영 전"')
    expect(stale).toContain('반영 전 1 ›')
    expect(html(board({ rows: [row('w1')], checked: at }))).toContain('data-ui="작업 설명 최신"')
  })

  it('펼친 까닭은 걸린 것마다 한 줄이다', () => {
    const w = board({ rows: [row('w1', { title: '표', stale: [{ kind: 'source', why: '확인한 뒤에 명세가 바뀌었습니다' }] })], loose: [{ at, text: '응' }], turns: 2, stale: 4 })
    expect(staleLines(w)).toEqual(['어느 작업에도 들지 않은 사용자 말 1개 (아래 「정리 전」)', '표: 확인한 뒤에 명세가 바뀌었습니다', '에이전트가 설명을 확인하지 않고 끝낸 차례 2번'])
  })

  it('줄은 제목 · 단계 · 요청 요약 · 지금을 보이고, 정리 전인 말은 원문 그대로, 끝난 작업은 「완료한 요청 n ›」에 접는다', () => {
    const w = board({ rows: [row('w1', { title: '표 고치기', stage: 'doing', brief: '열을 맞춘다', now: '시험 중' }), row('w2', { title: '옛 일', stage: 'done' })], loose: [{ at, text: '이것도 <해> 줘' }], stale: 1 })
    const out = html(w)
    for (const x of ['작업 목록', '표 고치기', '진행 중', '열을 맞춘다', '시험 중', '이것도 &lt;해&gt; 줘', '정리 전', '완료한 요청 1 ›']) expect(out).toContain(x)
    expect(out).not.toContain('옛 일')
    expect(workGroups(lines(w.rows))).toMatchObject({ open: [{ key: 'w1' }], done: [{ key: 'w2' }] })
    // 줄이 하나뿐이면 끌 것이 없다
    expect(out).not.toContain('draggable')
  })

  it('진행 중인 작업은 모두, 시작 전 작업은 차례의 첫 하나만 보이고 나머지는 「나머지 n개 ›」에 접는다 (12/25 사용자 결정)', () => {
    const rows = [row('w1'), row('w2', { stage: 'doing' }), row('w3'), row('w4', { stage: 'doing' }), row('w5'), row('w6', { stage: 'done' })]
    const { open } = workGroups(lines(rows))
    const fold = workFold(open)
    expect(fold.shown.map((r) => r.key)).toEqual(['w1', 'w2', 'w4'])
    expect(fold.rest.map((r) => r.key)).toEqual(['w3', 'w5'])
    const out = html(board({ rows }))
    expect(out.match(/data-ui="작업 설명 줄"/g)).toHaveLength(3)
    for (const x of ['작업 w1', '작업 w2', '작업 w4', '나머지 2개 ›', 'data-ui="작업 목록 나머지"']) expect(out).toContain(x)
    for (const x of ['작업 w3', '작업 w5', '작업 w6']) expect(out).not.toContain(x)
    // 「나머지」는 시작 전 작업 바로 뒤, 일하는 작업 앞이다
    expect(['작업 w1', '나머지 2개 ›', '작업 w2'].map((x) => out.indexOf(x))).toEqual(['작업 w1', '나머지 2개 ›', '작업 w2'].map((x) => out.indexOf(x)).sort((a, b) => a - b))
    // 머리줄의 수는 끝나지 않은 작업 모두
    expect(out).toContain('작업 목록 <span class="muted">5</span>')
    // 접을 것이 없으면 「나머지」도 없다
    expect(html(board({ rows: [row('w1', { stage: 'doing' }), row('w2'), row('w3', { stage: 'done' })] }))).not.toContain('나머지')
  })

  it('「나머지 n개 ›」를 펼치면 끝나지 않은 작업이 모두 차례대로 보인다', () => {
    const open = lines([row('w1', { stage: 'doing' }), row('w2'), row('w3', { stage: 'doing' }), row('w4')])
    expect(workFold(open, true).shown.map((r) => r.key)).toEqual(['w2', 'w4', 'w1', 'w3'])
    expect(workFold(open, true).rest.map((r) => r.key)).toEqual(['w4'])
    // 펼친 뒤에는 숨은 것이 없으므로 단추가 수를 말하지 않는다 (12/26 피드백 「펼쳐도 나머지 2개야」)
    expect(restLabel(false, '나머지 2개')).toBe('나머지 2개 ›')
    expect(restLabel(true, '나머지 2개')).toBe('접기 ⌄')
    // 시작 전 작업이 없으면 진행 중인 것만, 접을 것도 없다
    expect(workFold(lines([row('w1', { stage: 'doing' })]))).toMatchObject({ shown: [{ key: 'w1' }], rest: [] })
  })

  it('점을 직선으로 잇고, 시작 전 작업은 들여 쓴다. 「ㄴ」자로 들어오는 것은 첫 시작 전 작업뿐이다', () => {
    const at = (...x: ('on' | 'todo')[]) => x.map((group) => ({ group }))
    expect(workSteps(at('on', 'on', 'todo'), true)).toEqual(['down', 'down', 'under turn down'])
    expect(workSteps(at('on', 'on'), false)).toEqual(['down', ''])
    expect(workSteps(at('on', 'todo', 'todo'), false)).toEqual(['down', 'under turn down', 'under'])
    // 진행 중인 작업이 없으면 들이지 않고 점만 잇는다
    expect(workSteps(at('todo', 'todo'), false)).toEqual(['down', ''])
    expect(workSteps(at('todo'), true)).toEqual(['down'])
    // 시작 전 작업 아래에 일하는 작업이 오면 선이 이어진다: 들여 쓴 줄은 그 왼쪽으로 지나가고, 들이지 않은 줄은 곧게 내려간다
    expect(workSteps(at('on', 'todo', 'on'), false)).toEqual(['down', 'under turn pass', ''])
    expect(workSteps(at('on', 'todo', 'on'), true)).toEqual(['down', 'under turn down pass', ''])
    expect(workSteps(at('todo', 'on', 'on'), false)).toEqual(['down', 'down', ''])
  })

  it('「정리 전」 줄은 작업 아래에 「ㄴ」자로 들이고, 정리 전끼리는 곧게 잇는다 (2027-01-01 피드백)', () => {
    const at2 = (...x: ('on' | 'todo')[]) => x.map((group) => ({ group }))
    // 마지막 작업의 선이 정리 전까지 내려오고, 첫 줄만 「ㄴ」자다
    expect(workSteps(at2('on', 'on'), false, true)).toEqual(['down', 'down'])
    expect(workSteps(at2('todo', 'on'), false, true)).toEqual(['down', 'down'])
    expect(workSteps(at2('todo'), false, true)).toEqual(['down'])
    expect(looseSteps(at2('on', 'on'), 3, false)).toEqual(['under turn down', 'under down', 'under'])
    expect(looseSteps(at2('todo'), 1, false)).toEqual(['under turn'])
    expect(looseSteps(at2('on'), 1, true)).toEqual(['under turn down'])
    // 이미 들여 쓴 시작 전 작업으로 끝나면 「ㄴ」을 또 그리지 않고 그 점에서 곧게 잇는다
    expect(workSteps(at2('on', 'todo'), false, true)).toEqual(['down', 'under turn down'])
    expect(looseSteps(at2('on', 'todo'), 2, false)).toEqual(['under down', 'under'])
    // 위에 작업이 없으면 들이지 않는다
    expect(looseSteps([], 2, false)).toEqual(['down', ''])
    const loose = [{ at, text: '이것도 해 줘' }]
    expect(html(board({ rows: [row('w1', { stage: 'doing' })], loose }))).toContain('class="cb-item under turn" data-ui="작업 설명 정리 전"')
    expect(html(board({ loose }))).toContain('class="cb-item" data-ui="작업 설명 정리 전"')
  })

  it('작업이 둘 이상이면 줄을 끌어 차례를 정한다. 다른 컴퓨터의 대화는 읽기만 한다', () => {
    const rows = [row('w1'), row('w2')]
    expect(html(board({ rows }))).toContain('draggable="true"')
    expect(html(board({ rows, readonly: true }))).not.toContain('draggable')
    // 시작 전 줄은 「시작 전」 글자 대신 ↑ · ↓ (12/26 사용자 결정). 하나뿐이거나 읽기만 하는 대화에는 없다
    expect(html(board({ rows }))).toMatch(/data-ui="작업 설명 위로"/)
    expect(html(board({ rows }))).not.toContain('시작 전</span>')
    expect(html(board({ rows: [row('w0', { stage: 'doing' }), row('w1')] }))).not.toContain('작업 설명 위로')
    expect(html(board({ rows, readonly: true }))).not.toContain('작업 설명 위로')
    expect(html(board({ rows, readonly: true }))).toContain('시작 전</span>')
    expect(html(board({ rows }))).toContain('aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"')
    // 놓을 자리: 아래로 끌면 그 줄 뒤, 위로 끌면 그 줄 앞. 다른 단계로는 놓지 못한다
    const all = lines([row('w0', { stage: 'doing' }), ...rows])
    expect(dropAt(all, 'w1', 'w2')).toEqual({ id: 'w2', side: 'after' })
    expect(dropAt(all, 'w2', 'w1')).toEqual({ id: 'w1', side: 'before' })
    expect(dropAt(all, 'w1', 'w0')).toBeUndefined()
    expect(dropAt(all, 'w1', 'w1')).toBeUndefined()
    // 물어보기는 펼친 줄에만 있다 (12/26). 입력란이 없는 다른 컴퓨터의 대화는 onAsk를 받지 않아 단추도 없다
    expect(html(board({ rows }))).not.toContain('작업 현황 물어보기')
    const pick = (to: () => void) => to
    expect(renderToStaticMarkup(<Detail l={line(row('w1'))} pick={pick} onAsk={() => {}} />)).toContain('data-ui="작업 현황 물어보기"')
    expect(renderToStaticMarkup(<Detail l={line(row('w1'))} pick={pick} />)).not.toContain('작업 현황 물어보기')
  })

  it('펼친 줄: 사용자 말(원문) · 변경 · 완료 조건 · 건드릴 영역 · 위치와 링크. 원본이 있는 줄에는 변경이 없다', () => {
    const pick = (to: () => void) => to
    const own = renderToStaticMarkup(<Detail pick={pick} l={line(row('w1', { said: [{ at, text: '표를 <고쳐> 줘' }, { at: '2026-12-24T00:01:00.000Z', text: '열도 맞춰 줘' }], change: '표의 열', done: '시험 통과', areas: 'a.ts', place: 'claude/table' }))} />)
    for (const x of ['<dt>사용자 말</dt>', '2개 보기 ›', '변경', '표의 열', '완료 조건', '시험 통과', '건드릴 영역', 'a.ts', '위치', 'claude/table']) expect(own).toContain(x)
    expect(own).not.toContain('열도 맞춰 줘')
    const linked = renderToStaticMarkup(<Detail pick={pick} l={line(row('w2', { sourced: true, spec: '.agents/specs/127.md', pr: { number: 7, url: 'https://github.com/o/r/pull/7' }, feedback: 'f1', task: { rid: 'chiral', id: 't1' } }))} />)
    for (const x of ['.agents/specs/127.md', 'PR #7 ›', 'href="https://github.com/o/r/pull/7"', '피드백 보고서 ›', '작업 노트 ›']) expect(linked).toContain(x)
    expect(linked).not.toContain('변경')
    // 주소를 모르는 PR은 글자만
    expect(renderToStaticMarkup(<Detail pick={pick} l={line(row('w3', { pr: { number: 9 } }))} />)).not.toContain('href')
  })

  it('사용자 말은 「n개 보기 ›」로 접고, 펼치면 원문을 모두 보인다. 글 없이 첨부만 보낸 말은 보이지도 세지도 않는다 (12/26 사용자 결정)', () => {
    const said = [{ at, text: '표를 <고쳐> 줘' }, { at: '2026-12-24T00:01:00.000Z', text: '열도 맞춰 줘' }, { at: '2026-12-24T00:02:00.000Z', text: ' ' }]
    const shut = renderToStaticMarkup(<Said said={said} />), open = renderToStaticMarkup(<Said said={said} opened />)
    expect(shut).toContain('aria-expanded="false"')
    expect(shut).toContain('2개 보기 ›')
    expect(shut).not.toContain('<q>')
    for (const x of ['aria-expanded="true"', '접기', '표를 &lt;고쳐&gt; 줘', '열도 맞춰 줘']) expect(open).toContain(x)
    expect(open.match(/data-ui="작업 설명 내 말"/g)).toHaveLength(2)
    expect(renderToStaticMarkup(<Said said={said.slice(2)} />)).toBe('')
    expect(workAttach(line(row('w1', { said }))).text?.match(/사용자 말: /g)).toHaveLength(2)
  })

  it('까닭 목록의 끝줄은 실제와 같다: 설명을 쓴 적이 없는 대화에는 앱이 알리지 않는다고 말한다', () => {
    const stale = board({ loose: [{ at, text: '말' }], stale: 1 })
    expect(staleFoot(stale)).toContain('아직 작업 목록을 쓰지 않았습니다')
    expect(staleFoot({ ...stale, checked: at })).toContain('다음 말을 받을 때 함께 읽고 고칩니다')
    expect(staleFoot({ ...stale, checked: at, readonly: true })).toContain('읽기만')
    const out = renderToStaticMarkup(<StaleWhy work={stale} />)
    expect(out).toContain('어느 작업에도 들지 않은 사용자 말 1개')
    expect(out).toContain('직접 말해 주세요')
  })

  it('정리 전인 말은 가장 새 것 셋만 보이고 나머지는 「정리 전 n개 더 ›」에 접는다', () => {
    const loose = [1, 2, 3, 4, 5].map((i) => ({ at: `2026-12-24T00:0${i}:00.000Z`, text: `말 ${i}` }))
    const out = html(board({ loose, stale: 5 }))
    expect(out.match(/data-ui="작업 설명 정리 전"/g)).toHaveLength(LOOSE_SHOWN)
    for (const x of ['말 3', '말 4', '말 5', '정리 전 2개 더 ›']) expect(out).toContain(x)
    expect(out).not.toContain('말 2')
    expect(html(board({ loose: loose.slice(0, 3), stale: 3 }))).not.toContain('개 더')
  })

  it('지금 도는 차례의 말은 「정리 전」으로 보이되 걸린 것으로 세지 않는다', () => {
    const w = board({ loose: [{ at, text: '옛 말' }, { at, text: '새 말' }], pending: 1, stale: 1 })
    expect(staleLines(w)).toEqual(['어느 작업에도 들지 않은 사용자 말 1개 (아래 「정리 전」)'])
    const running = board({ loose: [{ at, text: '새 말' }], pending: 1, stale: 0, checked: at })
    expect(staleLines(running)).toEqual([])
    expect(freshness(running, now)).toMatchObject({ stale: false })
    expect(html(running)).toContain('새 말')
  })

  it('차례: 아직 하는 작업 사이에서만 옮기고 끝난 작업은 뒤에 둔다', () => {
    const w = lines([row('w1'), row('w2', { stage: 'doing' }), row('w3'), row('w4', { stage: 'done' })])
    const order = ['w1', 'w2', 'w3', 'w4']
    // 저장된 차례에서 옮긴다: 일하는 작업이 아래에 보인다고 그 차례까지 바뀌지 않는다. 위 · 아래로는 같은 자리 안에서만 (12/26)
    expect(movedOrder(order, 'w3', 'w1')).toEqual(['w3', 'w1', 'w2', 'w4'])
    expect(movedOrder(order, 'w1', 'w3')).toEqual(['w2', 'w3', 'w1', 'w4'])
    expect(steppedOrder(w, order, 'w3', -1)).toEqual(['w3', 'w1', 'w2', 'w4'])
    expect(steppedOrder(w, order, 'w2', -1)).toBeUndefined()
    expect(steppedOrder(w, order, 'w2', 1)).toBeUndefined()
    expect(steppedOrder(w, order, 'w1', -1)).toBeUndefined()
    expect(steppedOrder(w, order, 'w3', 1)).toBeUndefined()
    expect(steppedOrder(w, order, 'w4', -1)).toBeUndefined()
  })

  it('순위대로 놓고, 급한 작업은 제목을 굵게 · 나중은 옅게 한다. 보통과 순위가 없는 옛 목록은 그대로다', () => {
    const rows = [row('w1', { stage: 'doing', rank: 'later' }), row('w2', { stage: 'doing' }), row('w3', { stage: 'doing', rank: 'urgent' }), row('w4'), row('w5', { rank: 'urgent' }), row('w6', { stage: 'done', rank: 'urgent' })]
    const all = lines(rows)
    expect(all.map((l) => l.key)).toEqual(['w5', 'w4', 'w3', 'w2', 'w1', 'w6'])
    // 시작 전 작업은 여전히 하나만 보인다: 순위가 가장 높은 것
    expect(workFold(workGroups(all).open).shown.map((l) => l.key)).toEqual(['w5', 'w3', 'w2', 'w1'])
    const out = html(board({ rows }))
    expect(out.match(/class="cb-title urgent"/g)).toHaveLength(2)
    expect(out.match(/class="cb-title later"/g)).toHaveLength(1)
    expect(out).toContain('aria-label="진행 중 · 급함"')
    expect(html(board({ rows: [row('w1', { stage: 'doing' }), row('w2')] }))).toMatch(/class="cb-title"/)
    expect(lines([row('w1'), row('w2')]).map((l) => l.key)).toEqual(['w1', 'w2'])
  })

  it('↑ · ↓와 끌기는 같은 순위 안에서만 옮긴다', () => {
    const all = lines([row('w1', { rank: 'urgent' }), row('w2'), row('w3')])
    expect(steppedOrder(all, ['w1', 'w2', 'w3'], 'w2', -1)).toBeUndefined()
    expect(steppedOrder(all, ['w1', 'w2', 'w3'], 'w3', -1)).toEqual(['w1', 'w3', 'w2'])
    expect(dropAt(all, 'w3', 'w1')).toBeUndefined()
  })

  it('펼친 줄에서 순위를 고른다. 바꿀 수 없는 줄에는 없다', () => {
    const pick = (to: () => void) => to
    const out = renderToStaticMarkup(<Detail l={line(row('w1', { rank: 'urgent' }))} pick={pick} onRank={() => {}} />)
    expect(out).toMatch(/class="on" aria-pressed="true">급함/)
    expect(out).toMatch(/aria-pressed="false">보통/)
    expect(renderToStaticMarkup(<Detail l={line(row('w1'))} pick={pick} />)).not.toContain('순위')
  })

  it('물어보기는 새 칩 종류 없이 「고른 글」 칩으로 그 작업 · 그 말을 붙인다', () => {
    const a = workAttach(line(row('w1', { title: '표 고치기', stage: 'doing', brief: '열을 맞춘다', now: '시험 중', pr: { number: 7 }, said: [{ at, text: '표를 고쳐 줘' }] })))
    expect(a).toMatchObject({ kind: 'selection', ref: '작업 현황', label: '작업 · 표 고치기' })
    expect(a.text).toBe('표 고치기\n요청: 열을 맞춘다\n단계: 진행 중\n지금: 시험 중\nPR #7\n사용자 말: 표를 고쳐 줘')
    expect(looseAttach({ at, text: '이것도 해 줘\n둘째 줄' })).toMatchObject({ kind: 'selection', label: '정리 전 · 이것도 해 줘' })
  })
})
