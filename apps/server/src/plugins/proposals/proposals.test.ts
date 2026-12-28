// 에이전트 제안 (12/2, docs/feedback/README.md 9절): 양식 거절 · 수 한도 없음 · 같은 보고 · 검수 판정 · 받기 → 원문 항목 · 거름 · 되살리기 · 검수 조건
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, mergeJournalText } from '@rw/core'
import { nextScreen, PROPOSAL_CRITERIA, resultsText, screenSlot, screenTimes } from '@rw/core/plugins/proposals'
import type { ReportBody } from '@rw/core/contract/proposals'
import { buildApp } from '../../app.js'
import { listAllFeedback, listFeedback } from '../../feedback.js'
import { feedbackMergeFor } from '../../feedbackMerge.js'
import { repo, tmp, useSampleApp } from '../../testkit.js'
import type { AgentRunner } from '../../agentChats.js'
import { addReport, answerReport, listReports, screenReports } from './store.js'
import { queueText, screenDue, screenPrompt, userWrote, type ScreenRun } from './screen.js'

useSampleApp()

it('다시 판정의 「사용자가 썼다」에 중앙이 전한 말은 들지 않는다 (12/26)', () => {
  const at = '2026-12-02T22:03:00.000Z', since = Date.parse('2026-12-02T22:00:00.000Z')
  expect(userWrote([{ kind: 'user', at, relayed: true }, { kind: 'text', at }], since)).toBe(false)
  expect(userWrote([{ kind: 'user', at }], since)).toBe(true)
  expect(userWrote([{ kind: 'user', at }], Date.parse(at))).toBe(false)
})

const body = (o: Partial<ReportBody> = {}): ReportBody => ({
  kind: '버그', type: '수정', what: '저장 실패 알림이 두 번 뜬다', evidence: [{ kind: '재현', text: '노트를 고치고 서버를 끈 뒤 저장한다' }],
  importance: '중간', urgency: '이번 주', chat: 'c-1', by: 'claude-code', ...o,
})
let n = 0
const fresh = () => { const d = path.join(tmp, `proposals-${++n}`); fs.mkdirSync(d, { recursive: true }); return d }
const at = (h: number, m = 0, s = 0) => new Date(2026, 11, 2, h, m, s)

describe('보고 쓰기', () => {
  it('보고는 reports/ 날짜 파일에 덧붙고, 피드백 목록에는 들지 않는다', () => {
    const dir = fresh()
    const r = addReport(dir, body({ impact: '사용자가 같은 글을 두 번 본다\n둘째 줄', files: ['apps/web/src/autosave.ts'], target: '노트 › 본문' }), at(10))
    expect(r).toEqual({ id: r.id })
    const md = fs.readFileSync(path.join(dir, 'reports', '2026-12-02.md'), 'utf8')
    expect(md).toContain(`## 2026-12-02 10:00:00 · 보고 · ${r.id}`)
    expect(md).toContain('- 영향: 사용자가 같은 글을 두 번 본다 둘째 줄') // 값은 한 줄
    expect(md).toContain('  1. [재현] 노트를 고치고 서버를 끈 뒤 저장한다')
    expect(md).toContain('- 분야: 버그\n- 유형: 수정')
    const [rep] = listReports(dir)
    expect(rep).toMatchObject({ id: r.id, state: '대기', kind: '버그', files: ['apps/web/src/autosave.ts'], target: '노트 › 본문', chat: 'c-1', by: 'claude-code' })
    expect(listAllFeedback(dir)).toEqual([])
  })

  it('그림 · 시안은 작업 폴더 mockups/에서 피드백 그림 폴더로 옮겨 붙는다 (작업 폴더가 없으면 거절)', () => {
    const dir = fresh()
    const work = fresh()
    fs.mkdirSync(path.join(work, 'mockups'))
    fs.writeFileSync(path.join(work, 'mockups', 'table-cut.png'), 'png')
    fs.writeFileSync(path.join(work, 'mockups', 'table-cut.html'), '<p>x</p>')
    expect(() => addReport(dir, body({ pictures: ['table-cut'] }), at(10))).toThrow(/작업 폴더/)
    addReport(dir, body({ chat: 'c-pic', pictures: ['table-cut'] }), at(10, 5), work)
    const [r] = listReports(dir)
    expect(r!.pictures).toHaveLength(2)
    for (const p of r!.pictures!) { expect(p).toMatch(/^pictures\/.*table-cut\.(png|html)$/); expect(fs.existsSync(path.join(dir, p))).toBe(true) }
  })

  // 12/25 사용자 결정 「한도만 풀고, 단 제안하는 기준만 명확하게 알려주자」
  it('보고 수에 한도가 없다 (대화도 중앙도)', () => {
    const dir = fresh()
    for (const chat of ['c-1', 'central']) for (let i = 0; i < 12; i++) addReport(dir, body({ chat, what: `문제 ${i}` }), at(10, i))
    expect(listReports(dir)).toHaveLength(24)
  })

  it('같은 대화가 글자까지 같은 보고를 되풀이하면 열려 있는 동안 한 번만 쓴다', () => {
    const dir = fresh()
    const same = body({ what: '저장 알림이\n두 번 뜬다', impact: '두 번 읽는다 ', files: ['a.ts', 'b.ts'], target: '노트' })
    const { id } = addReport(dir, same, at(10))
    for (let i = 1; i < 50; i++) expect(addReport(dir, same, at(10, i), undefined, 'm')).toEqual({ id, same: true })
    expect(listReports(dir)).toHaveLength(1)
    // 올림도 열린 것이다
    screenReports(dir, 's', [{ id, verdict: '올림', reasons: ['재현됨'] }], at(11))
    expect(addReport(dir, same, at(11, 1)).same).toBe(true)
    // 근거를 더한 것과 다른 대화의 것은 새 보고다
    expect(addReport(dir, { ...same, evidence: [...same.evidence, { kind: '측정', text: '2회' }] }, at(11, 2)).same).toBeUndefined()
    expect(addReport(dir, { ...same, chat: 'c-2' }, at(11, 3)).same).toBeUndefined()
    // 끝난 뒤 같은 문제가 다시 나면 새 보고다
    answerReport(dir, id, { answer: '받음' }, at(12))
    expect(addReport(dir, same, at(13)).same).toBeUndefined()
    expect(listReports(dir)).toHaveLength(4)
  })

  it('글이 같아도 그림이 다르거나 더해졌으면 새 보고다', () => {
    const dir = fresh(), work = fresh()
    fs.mkdirSync(path.join(work, 'mockups'))
    for (const f of ['a.png', 'a.html', 'b.png', '2026-12-01-c.PNG']) fs.writeFileSync(path.join(work, 'mockups', f), f)
    const send = (m: number, pictures?: string[]) => addReport(dir, body({ pictures }), at(10, m), work).same
    expect(send(0, ['a.png'])).toBeUndefined()
    expect(send(1, ['b.png'])).toBeUndefined()
    expect(send(2, ['a.png', 'b.png'])).toBeUndefined()
    expect(send(3)).toBeUndefined()
    expect(send(4, ['2026-12-01-c'])).toBeUndefined()
    // 같은 그림이면 차례 · 확장자를 다르게 적어도 같은 보고다
    expect(send(5, ['a'])).toBe(true)
    expect(send(6, ['b', 'a.png', 'a'])).toBe(true)
    expect(send(7, ['2026-12-01-c.PNG'])).toBe(true)
    expect(send(8)).toBe(true)
    expect(listReports(dir)).toHaveLength(5)
  })

  // 12/2 피드백 「에이전트 제안」 #1 · #2 · 「피드백 제출」: 기능 제안도 받는다(분야 「도구 · 기능 필요」), 모델은 앱이 붙인다
  it('분야 「도구 · 기능 필요」를 받고, 보고한 대화의 모델을 적는다', () => {
    const dir = fresh()
    addReport(dir, body({ kind: '도구 · 기능 필요', type: '제안', what: '하위 대화에 다른 대화를 읽는 도구가 없다', evidence: [{ kind: '도구 기록', text: 'curl 127.0.0.1 → 바깥으로 보냄으로 막힘' }] }), at(10), undefined, 'claude-opus-5-5')
    const md = fs.readFileSync(path.join(dir, 'reports', '2026-12-02.md'), 'utf8')
    expect(md).toContain('- 분야: 도구 · 기능 필요')
    expect(md).toContain('- 모델: claude-opus-5-5')
    expect(listReports(dir)[0]).toMatchObject({ kind: '도구 · 기능 필요', type: '제안', model: 'claude-opus-5-5' })
  })

  // 12/2 피드백 「에이전트 제안」 #3: 보고한 쪽(과 다음 대화)이 검수 결과를 본다
  it('검수 결과 글: 상태 · 판정과 까닭 · 사용자의 답, mine이면 그 대화 것만', () => {
    const dir = fresh()
    const a = addReport(dir, body({ chat: 'c-a', what: '허락 카드가 같은 읽기를 거듭 묻는다' }), at(10)).id
    const b = addReport(dir, body({ chat: 'c-b', kind: '도구 · 기능 필요', type: '제안', what: '설정을 하나 더 두자' }), at(10, 1)).id
    addReport(dir, body({ chat: 'c-a', what: '아직 검수 전' }), at(10, 2))
    screenReports(dir, 'screen-1', [{ id: a, verdict: '올림', reasons: ['재현됨'] }, { id: b, verdict: '거름', reasons: ['겪은 불편의 근거가 없음'], criterion: 2 }], at(22))
    answerReport(dir, a, { answer: '받음' }, at(22, 30))
    const all = resultsText(listReports(dir), { chat: 'c-a' })
    expect(all).toMatch(/^Reports from every conversation: 3/)
    // 목록은 짧다: 판정 · 기준 번호는 있고 까닭 · 근거는 없다 (12/27)
    expect(all).toMatch(/· 받음 · screening: 올림 → feedback 2026-12-02 22:30/)
    expect(all).toContain('· 거름 · screening: 거름 (criterion 2)\n  설정을 하나 더 두자')
    expect(all).toMatch(/· 대기\n {2}아직 검수 전/)
    expect(all).not.toContain('겪은 불편의 근거가 없음')
    expect(all).not.toContain('노트를 고치고 서버를 끈 뒤')
    expect(all).toMatch(/this conversation[\s\S]*this conversation/)
    // 하나를 고르면 근거 · 까닭 · 사용자의 답까지
    const one = resultsText(listReports(dir), { id: a })
    expect(one).toContain('state: 받음 (the user accepted it as feedback)')
    expect(one).toContain('1. [재현] 노트를 고치고 서버를 끈 뒤 저장한다')
    expect(one).toContain('screening: 올림\n  1. 재현됨')
    expect(one).toContain('user: 받음 → feedback 2026-12-02 22:30')
    expect(one).not.toContain('설정을 하나 더 두자')
    expect(resultsText(listReports(dir), { id: 'r-none' })).toBe('No report has the id r-none.')
    const mine = resultsText(listReports(dir), { chat: 'c-a', mine: true })
    expect(mine).toMatch(/^Reports from this conversation: 2/)
    expect(mine).not.toContain('설정을 하나 더 두자')
  })

  // 12/27 피드백 「feedback_report_results」: 오래된 보고와의 겹침을 놓쳤다
  it('찾는 말은 보고 전체에서 찾고, 많이 맞은 것부터 보인다', () => {
    const dir = fresh()
    const old = addReport(dir, body({ what: 'pnpm이 시작하지 못한다', evidence: [{ kind: '도구 기록', text: 'EPERM: opendir Corepack 폴더' }] }), at(8)).id
    for (let i = 0; i < 55; i++) addReport(dir, body({ what: `다른 문제 ${i}` }), at(9, i))
    const near = addReport(dir, body({ chat: 'c-b', what: 'pnpm 시험이 느리다' }), at(10)).id
    const list = listReports(dir)
    expect(resultsText(list, { max: 50 })).not.toContain(old)
    const found = resultsText(list, { query: 'corepack PNPM 없는말' })
    expect(found).toMatch(/^Reports from every conversation: 2 of 57 match\n/)
    expect(found.indexOf(old)).toBeGreaterThan(0)
    expect(found.indexOf(old)).toBeLessThan(found.indexOf(near)) // 두 말이 맞은 옛 보고가 한 말이 맞은 새 보고보다 앞
    expect(resultsText(list, { query: '다른', max: 5 })).toMatch(/: 55 of 57 match \(best 5 shown\)/)
    expect(resultsText(list, { query: 'pnpm', mine: true, chat: 'c-b' })).toMatch(/^Reports from this conversation: 1 of 1 match/)
    expect(resultsText(list, { query: '없는말' })).toContain('(no report matches')
    expect(resultsText(list, { query: '  ' })).toMatch(/: 57 \(newest 20 shown\)/)
  })

  it('API는 필수 칸이 빠지거나 분야가 정한 다섯이 아니면 거절한다', async () => {
    const dir = fresh()
    const app = buildApp({ configDir: path.join(tmp, 'config-prop-api'), feedbackDir: dir })
    const post = (p: object) => app.inject({ method: 'POST', url: '/api/proposals/reports', payload: p })
    const first = await post(body())
    expect(first.statusCode).toBe(200)
    // 갱신 전에 켜진 앱 밖 MCP 입구는 left(수)가 없으면 답을 읽지 못한다. 한도로 읽힐 작은 수는 싣지 않는다
    expect(first.json().left).toBe(Number.MAX_SAFE_INTEGER)
    expect((await post(body())).json()).toEqual({ id: first.json().id, same: true, left: Number.MAX_SAFE_INTEGER })
    const { evidence: _e, ...noEvidence } = body({ chat: 'c-x' })
    expect((await post(noEvidence)).statusCode).toBe(400)
    expect((await post({ ...body({ chat: 'c-x' }), evidence: [] })).statusCode).toBe(400)
    expect((await post({ ...body({ chat: 'c-x' }), kind: '기능' })).statusCode).toBe(400)
    const { type: _t, ...noType } = body({ chat: 'c-x' })
    expect((await post(noType)).statusCode).toBe(400)
    const { importance: _i, ...noImportance } = body({ chat: 'c-x' })
    expect((await post(noImportance)).statusCode).toBe(400)
    const list = (await app.inject({ method: 'GET', url: '/api/proposals/reports' })).json()
    expect(list).toMatchObject({ on: true, waiting: 1 })
    // 검수 대화가 아니면 판정 · 검수 목록을 쓰지 못한다
    expect((await app.inject({ method: 'POST', url: '/api/proposals/screen', payload: { chat: 'c-1', items: [{ id: list.reports[0].id, verdict: '올림', reasons: ['x'] }] } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: '/api/proposals/queue?chat=c-1' })).statusCode).toBe(403)
    // 에이전트는 사용자의 답을 적지 못한다
    expect((await app.inject({ method: 'POST', url: `/api/proposals/reports/${list.reports[0].id}/answer`, headers: { 'x-rw-agent': 'claude-code' }, payload: { answer: '받음' } })).statusCode).toBe(403)
    await app.close()
  })
})

describe('검수와 사용자의 답', () => {
  // 12/25에 기준의 번호가 바뀌었다: 옛 판정은 지금 번호로 읽고, 새 판정은 다른 칸에 적는다
  it('옛 기준 번호는 지금 번호로 읽는다', () => {
    const dir = fresh()
    const ids = [1, 2, 3, 4, 5].map((i) => addReport(dir, body({ chat: `c${i}` }), at(10, i)).id)
    fs.mkdirSync(path.join(dir, 'screening'))
    fs.writeFileSync(path.join(dir, 'screening', '2026-12-02.md'), ids.map((id, i) => `## 2026-12-02 22:00:00 · 거름 · ${id} · a${i}\n- 까닭:\n  1. x\n- 기준: ${i + 1}\n- 검수 대화: s`).join('\n\n'))
    expect(ids.map((id) => listReports(dir).find((r) => r.id === id)!.screen!.criterion)).toEqual([2, 3, 4, 2, 5])
    const now = addReport(dir, body({ chat: 'c-new' }), at(23)).id
    screenReports(dir, 's2', [{ id: now, verdict: '거름', reasons: ['x'], criterion: 4 }], at(23, 1))
    expect(listReports(dir).find((r) => r.id === now)!.screen!.criterion).toBe(4)
  })
  it('판정: 올림 · 합침 · 거름 · 보류, 다시 매긴 중요도 · 긴급', () => {
    const dir = fresh()
    const ids = ['a', 'b', 'c', 'd'].map((c, i) => addReport(dir, body({ chat: c }), at(10, i)).id)
    expect(screenReports(dir, 'screen-1', [
      { id: ids[0]!, verdict: '올림', reasons: ['재현됨'], importance: '높음' },
      { id: ids[1]!, verdict: '합침', reasons: ['같은 지적'], into: '2026-12-01 09:00 노트' },
      { id: ids[2]!, verdict: '거름', reasons: ['새 설정을 늘림'], criterion: 4 },
      { id: ids[3]!, verdict: '보류', reasons: ['재현하지 못함'] },
    ], at(22))).toEqual({ saved: 4, raised: 1 })
    const by = new Map(listReports(dir).map((r) => [r.id, r]))
    expect(by.get(ids[0]!)).toMatchObject({ state: '올림', screen: { verdict: '올림', importance: '높음', chat: 'screen-1' } })
    expect(by.get(ids[1]!)).toMatchObject({ state: '거름', screen: { verdict: '합침', into: '2026-12-01 09:00 노트' } })
    expect(by.get(ids[2]!)).toMatchObject({ state: '거름', screen: { criterion: 4 } })
    expect(by.get(ids[3]!)).toMatchObject({ state: '대기', held: true })
    // 검수 대기가 아닌 보고는 다시 판정하지 않는다 (보류만 다시 본다)
    expect(() => screenReports(dir, 'screen-2', [{ id: ids[0]!, verdict: '거름', reasons: ['x'], criterion: 5 }], at(23))).toThrow(/검수 대기가 아닙니다/)
    expect(screenReports(dir, 'screen-2', [{ id: ids[3]!, verdict: '올림', reasons: ['재현됨'] }], at(23)).raised).toBe(1)
  })

  it('검수 까닭은 번호 목록으로 적히고, 처음 판의 꼴(종류 · 까닭 한 줄)도 읽는다', () => {
    const dir = fresh()
    const { id } = addReport(dir, body(), at(10))
    screenReports(dir, 's', [{ id, verdict: '거름', reasons: ['재현되지 않음', '도구 기록 2개에서 수가 맞음'], criterion: 1 }], at(22))
    expect(fs.readFileSync(path.join(dir, 'screening', '2026-12-02.md'), 'utf8')).toContain('- 까닭:\n  1. 재현되지 않음\n  2. 도구 기록 2개에서 수가 맞음')
    expect(listReports(dir)[0]!.screen?.reasons).toEqual(['재현되지 않음', '도구 기록 2개에서 수가 맞음'])
    const old = fresh()
    fs.mkdirSync(path.join(old, 'reports')); fs.mkdirSync(path.join(old, 'screening'))
    fs.writeFileSync(path.join(old, 'reports', '2026-12-02.md'), '## 2026-12-02 10:00:00 · 보고 · r-20261202-100000-aa\n- 종류: 디자인\n- 무엇: x\n- 중요도: 낮음\n- 긴급: 언젠가\n- 대화: c\n- 근거:\n  1. [그림] shots/a.png\n')
    fs.writeFileSync(path.join(old, 'screening', '2026-12-02.md'), '## 2026-12-02 22:00:00 · 올림 · r-20261202-100000-aa · bb\n- 까닭: 재현됨\n- 검수 대화: s\n')
    expect(listReports(old)[0]).toMatchObject({ kind: '디자인', type: '제안', evidence: [{ kind: '그림', text: 'shots/a.png' }], state: '올림', screen: { reasons: ['재현됨'] } })
  })

  it('하나라도 틀리면 아무것도 쓰지 않는다', () => {
    const dir = fresh()
    const ids = [...'abcdefg'].map((c, i) => addReport(dir, body({ chat: c }), at(10, i)).id)
    expect(() => screenReports(dir, 's', [{ id: ids[0]!, verdict: '올림', reasons: ['x'] }, { id: ids[1]!, verdict: '거름', reasons: ['x'] }], at(22))).toThrow(/기준 번호/)
    expect(() => screenReports(dir, 's', [{ id: ids[0]!, verdict: '합침', reasons: ['x'] }], at(22))).toThrow(/합칠 곳/)
    expect(() => screenReports(dir, 's', [{ id: 'r-20260101-000000-zz', verdict: '올림', reasons: ['x'] }], at(22))).toThrow(/없습니다/)
    expect(fs.existsSync(path.join(dir, 'screening'))).toBe(false)
  })

  it('올림에는 수 한도가 없다: 한 검수에서 여섯 건 이상을 한 번에도, 나눠서도 올린다 (12/28)', () => {
    const dir = fresh()
    const ids = [...'abcdefghi'].map((c, i) => addReport(dir, body({ chat: c }), at(10, i)).id)
    const raise = (xs: string[]) => xs.map((id) => ({ id, verdict: '올림' as const, reasons: ['재현됨'] }))
    expect(screenReports(dir, 's', raise(ids.slice(0, 7)), at(22))).toEqual({ saved: 7, raised: 7 })
    expect(screenReports(dir, 's', raise(ids.slice(7)), at(22, 5)).raised).toBe(2)
    expect(listReports(dir).map((r) => r.state)).toEqual(ids.map(() => '올림'))
  })

  it('전에 수가 넘쳐 보류된 보고는 두 번 보류됐어도 다음 검수가 읽고 모두 올릴 수 있다 (12/28)', () => {
    const dir = fresh()
    const ids = [...'abcdef'].map((c, i) => addReport(dir, body({ chat: c }), at(10, i)).id)
    const judge = (verdict: '보류' | '올림') => ids.map((id) => ({ id, verdict, reasons: [verdict === '보류' ? '올림이 5건을 넘음' : '재현됨'] }))
    screenReports(dir, 's1', judge('보류'), at(20))
    screenReports(dir, 's2', judge('보류'), at(21))
    const text = queueText({ reports: listReports(dir), feedback: [], chat: 's3' })
    for (const id of ids) expect(text).toContain(`## ${id} `)
    expect(text).toContain('수 때문에 보류한 보고도 기준으로 다시 판정한다')
    expect(screenReports(dir, 's3', judge('올림'), at(22)).raised).toBe(6)
  })

  it('받기: 원문 날짜 파일에 항목 하나 (남긴 이 에이전트), 그 키를 적는다', () => {
    const dir = fresh()
    const { id } = addReport(dir, body({ kind: '디자인', type: '제안', target: '피드백 › 표', proposal: '열 이름을 줄인다' }), at(10))
    // 검수가 유형을 질문으로 다시 매기면 받은 피드백도 질문이다
    screenReports(dir, 's', [{ id, verdict: '올림', reasons: ['재현됨', '사용자 의도를 먼저 물어야 한다'], urgency: '지금', type: '질문' }], at(22))
    const r = answerReport(dir, id, { answer: '받음' }, at(22, 30), 'abc1234')
    expect(r.state).toBe('받음')
    const [e] = listFeedback(dir, '2026-12-02')
    expect(e).toMatchObject({ kind: '질문', target: '피드백 › 표', by: 'agent', report: id, version: 'abc1234' })
    expect(e!.text).toContain('[에이전트 제안 · 디자인 · 중요도 중간 · 긴급 지금] 저장 실패 알림이 두 번 뜬다')
    expect(e!.text).toContain('1. [재현] 노트를 고치고 서버를 끈 뒤 저장한다')
    expect(e!.text).toContain('검수 (올림):\n1. 재현됨\n2. 사용자 의도를 먼저 물어야 한다')
    expect(r.key).toBe(`2026-12-02 ${e!.time} 피드백 › 표`)
    expect(fs.readFileSync(path.join(dir, '2026-12-02.md'), 'utf8')).toContain(`- 남긴 이: 에이전트 제안 ${id}`)
    // 받은 항목은 새 항목처럼 에이전트 차례 (중앙 대화의 확인 물음을 쓰지 않는다)
    const item = listAllFeedback(dir).find((x) => x.key === r.key)!
    expect(item.by).toBe('agent')
    expect(item.status).toBeUndefined()
    expect(() => answerReport(dir, id, { answer: '받음' }, at(22, 31))).toThrow(/할 수 없습니다/)
  })

  it('다시 판정 (12/2 피드백 「검수 대화」): 사용자가 그 검수 대화에서 틀렸다고 한 뒤에만, 그 대화의 판정만, 사용자가 답하기 전까지', () => {
    const dir = fresh()
    const a = addReport(dir, body({ chat: 'a', what: '보고 A' }), at(10)).id
    const b = addReport(dir, body({ chat: 'b', what: '보고 B' }), at(10, 1)).id
    screenReports(dir, 's', [{ id: a, verdict: '합침', reasons: ['같은 지적'], into: '2026-12-01 12:07 설정 › 에이전트' }, { id: b, verdict: '거름', reasons: ['효과가 작다'], criterion: 5 }], at(22))
    const said = (after: string) => (x: string) => Date.parse(x) < Date.parse(after)
    // 사용자가 그 뒤로 이 대화에 쓰지 않았으면 거절한다 (검수자가 혼자 판정을 뒤집지 않게)
    expect(() => screenReports(dir, 's', [{ id: a, verdict: '올림', reasons: ['다시 봄'] }], at(22, 5), { told: () => false })).toThrow(/틀렸다고 한 뒤에만/)
    // 다른 검수 대화는 다시 판정하지 않는다
    expect(() => screenReports(dir, 's2', [{ id: a, verdict: '올림', reasons: ['다시 봄'] }], at(22, 5), { told: () => true })).toThrow(/다른 검수 대화/)
    expect(screenReports(dir, 's', [{ id: a, verdict: '올림', reasons: ['합칠 곳이 이미 반영이 끝난 피드백이었다'] }], at(22, 5), { told: said('2026-12-02T22:03:00') })).toEqual({ saved: 1, raised: 1 })
    expect(fs.readFileSync(path.join(dir, 'screening', '2026-12-02.md'), 'utf8')).toContain('- 다시 판정: 합침')
    expect(listReports(dir).find((r) => r.id === a)).toMatchObject({ state: '올림', screen: { verdict: '올림', before: '합침', chat: 's' } })
    // 사용자가 받기 · 거절 · 복원한 뒤에는 사용자의 결정이 앞선다
    answerReport(dir, b, { answer: '되살림' }, at(22, 6))
    expect(() => screenReports(dir, 's', [{ id: b, verdict: '거름', reasons: ['x'], criterion: 5 }], at(22, 7), { told: () => true })).toThrow(/이미 받기 · 거절 · 복원/)
  })

  it('반영이 끝난 피드백에는 합치지 않는다 (12/2 피드백 「검수 대화」)', () => {
    const dir = fresh()
    const { id } = addReport(dir, body(), at(10))
    const closed = (k: string) => k === '2026-12-01 12:07 설정 › 에이전트'
    expect(() => screenReports(dir, 's', [{ id, verdict: '합침', reasons: ['같은 지적'], into: '2026-12-01 12:07 설정 › 에이전트' }], at(22), { closed })).toThrow(/반영이 끝난 피드백/)
    expect(screenReports(dir, 's', [{ id, verdict: '합침', reasons: ['같은 지적'], into: '2026-12-02 09:00 노트' }], at(22), { closed }).saved).toBe(1)
  })

  it('검수 대화는 자기가 보낸 보고를 판정하지 않는다', () => {
    const dir = fresh()
    const { id } = addReport(dir, body({ chat: 'screen-1' }), at(10))
    expect(() => screenReports(dir, 'screen-1', [{ id, verdict: '올림', reasons: ['x'] }], at(22))).toThrow(/판정하지 않습니다/)
  })

  it('거절 · 되살리기 · 의견, 되살린 것은 다음 검수의 글에 남는다', () => {
    const dir = fresh()
    const a = addReport(dir, body({ chat: 'a', what: '보고 A' }), at(10)).id
    const b = addReport(dir, body({ chat: 'b', what: '보고 B' }), at(10, 1)).id
    screenReports(dir, 's', [{ id: a, verdict: '거름', reasons: ['효과가 작다'], criterion: 5 }, { id: b, verdict: '올림', reasons: ['재현됨'] }], at(22))
    expect(() => answerReport(dir, a, { answer: '받음' }, at(22, 10))).toThrow()
    expect(answerReport(dir, a, { answer: '되살림' }, at(22, 10))).toMatchObject({ state: '올림', restored: true })
    expect(answerReport(dir, b, { answer: '거절', note: '이미 알고 있다' }, at(22, 11))).toMatchObject({ state: '거름', rejected: true })
    // 사용자가 거절한 것은 되살리지 않는다 (검수의 거름만 되살린다)
    expect(() => answerReport(dir, b, { answer: '되살림' }, at(22, 11, 30))).toThrow(/거절한/)
    expect(() => answerReport(dir, b, { answer: '의견' }, at(22, 12))).toThrow(/의견 글/)
    expect(answerReport(dir, b, { answer: '의견', note: '다음엔 그림을 붙여 주세요' }, at(22, 12)).answers?.map((x) => x.answer)).toEqual(['거절', '의견'])
    const q = queueText({ reports: listReports(dir), feedback: [] })
    expect(q).toContain('- 보고 A · 거른 까닭: 효과가 작다')
    expect(q).toContain('- 보고 B · 이미 알고 있다')
    expect(q).toContain('다음엔 그림을 붙여 주세요')
    // 열린 PR (제안 기준 ③ 겹침): 목록 · 읽지 못함 · 묻지 않음
    expect(queueText({ reports: [], feedback: [], prs: [{ number: 12, title: '허락 카드 폰 폭' }] })).toContain('- #12 허락 카드 폰 폭')
    expect(queueText({ reports: [], feedback: [], prs: null })).toContain('읽지 못함')
  })

  it('검수 글은 오래된 것부터 30건만 싣고, 남은 수와 다시 읽으라는 말을 적는다', () => {
    const dir = fresh()
    const ids = Array.from({ length: 65 }, (_, i) => addReport(dir, body({ what: `문제 ${i}`, evidence: [{ kind: '도구 기록', text: `시도 ${i}` }] }), at(10, Math.floor(i / 60), i % 60)).id)
    const read = (chat = 's') => queueText({ reports: listReports(dir), feedback: [], chat })
    const shown = (q: string) => [...q.matchAll(/^## (r-\S+)/gm)].map((m) => m[1]!)
    const judge = (list: string[], verdict: '거름' | '보류', m: number) => screenReports(dir, 's', list.map((id) => ({ id, verdict, reasons: ['x'], ...(verdict === '거름' && { criterion: 2 }) })), at(22, m))
    const one = read()
    expect(shown(one)).toEqual(ids.slice(0, 30))
    expect(one).toMatch(/^# 검수할 보고 65건 가운데 오래된 것부터 30건/)
    expect(one).toMatch(/35건이 더 기다린다.*feedback_reports를 다시 읽는다/)
    // 보류한 것이 앞을 막지 않는다: 이 검수가 보류한 것은 다음 검수에 싣는다
    judge(shown(one), '보류', 0)
    const two = read()
    expect(shown(two)).toEqual(ids.slice(30, 60))
    expect(two).toContain('이 검수에서 보류한 30건은 다음 검수가 본다')
    judge(shown(two), '거름', 5)
    const three = read()
    expect(shown(three)).toEqual(ids.slice(60))
    expect(three).toMatch(/^# 검수할 보고 5건\n/)
    expect(three).not.toContain('더 기다린다')
    judge(shown(three), '거름', 10)
    expect(shown(read())).toEqual([])
    // 다음 검수는 보류한 것을 다시 본다. 그 사이 온 것보다 앞이다
    addReport(dir, body({ what: '새 문제' }), at(23))
    expect(shown(read('s2'))).toEqual(ids.slice(0, 30))
  })

  it('두 컴퓨터가 같은 날 덧붙인 보고 · 판정은 항목 단위로 합쳐진다 (합치기 코드는 그대로)', () => {
    const one = fresh(), two = fresh()
    addReport(one, body({ chat: 'x' }), at(10))
    const base = fs.readFileSync(path.join(one, 'reports', '2026-12-02.md'), 'utf8')
    fs.mkdirSync(path.join(two, 'reports'), { recursive: true })
    fs.writeFileSync(path.join(two, 'reports', '2026-12-02.md'), base)
    addReport(one, body({ chat: 'y' }), at(11))
    addReport(two, body({ chat: 'z' }), at(11))
    expect(feedbackMergeFor('feedback/reports/2026-12-02.md')).toBe(mergeJournalText)
    const merged = mergeJournalText(base, fs.readFileSync(path.join(one, 'reports', '2026-12-02.md'), 'utf8'), fs.readFileSync(path.join(two, 'reports', '2026-12-02.md'), 'utf8'))
    expect(merged).not.toBeNull()
    fs.writeFileSync(path.join(one, 'reports', '2026-12-02.md'), merged!)
    expect(listReports(one).map((r) => r.chat).sort()).toEqual(['x', 'y', 'z'])
  })
})

describe('검수를 여는 조건', () => {
  const plan = DEFAULT_AGENT_SETTINGS, off = { ...plan, screenEvery: 0 }
  const reportsOf = (dir: string) => listReports(dir)
  const many = (k: number) => { const dir = fresh(); for (let i = 0; i < k; i++) addReport(dir, body({ chat: `c${i}` }), at(9, i)); return reportsOf(dir) }
  const run = (o: Partial<ScreenRun> = {}): ScreenRun => ({ id: 'r', state: 'idle', created: at(8).toISOString(), live: false, ...o })

  it('기다리는 보고가 없으면 열지 않는다 (검수 시각에도, 지금 검수도)', () => {
    expect(screenDue({ reports: [], runs: [], now: at(17, 5), plan })).toEqual({ open: false, why: 'empty' })
    expect(screenDue({ reports: [], runs: [], now: at(17, 5), plan, manual: true }).open).toBe(false)
  })
  it('처음 값이면 11:00 · 17:00 · 23:00에 한 번씩 열고, 수면시간에는 열지 않는다 (12/28)', () => {
    const one = many(1)
    const why = (now: Date, runs: ScreenRun[] = []) => screenDue({ reports: one, runs, now, plan }).why
    expect([why(at(10, 59)), why(at(11)), why(at(17)), why(at(23)), why(at(23, 59)), why(at(24)), why(at(26))]).toEqual(['asleep', 'slot', 'slot', 'slot', 'slot', 'asleep', 'asleep'])
    // 그 시각에 이미 검수했으면(손으로 연 것도) 다음 시각까지 기다린다
    for (const byUser of [false, true]) {
      const runs = [run({ byUser, created: at(11, 20).toISOString() })]
      expect([why(at(16, 59), runs), why(at(17), runs)]).toEqual(['not-due', 'slot'])
    }
    // 시각 전에 한 검수는 그 시각의 검수가 아니다
    expect(why(at(11), [run({ created: at(10, 30).toISOString() })])).toBe('slot')
  })
  it('검수 시각 뒤에 온 보고는 여덟 건이어도 다음 시각까지 기다린다', () => {
    const eight = many(8)
    expect(screenDue({ reports: eight.map((r) => ({ ...r, at: r.at.replace('T09', 'T12') })), runs: [], now: at(16, 59), plan }).why).toBe('not-due')
    expect(screenDue({ reports: eight.map((r) => ({ ...r, at: r.at.replace('T09', 'T12') })), runs: [], now: at(17), plan }).why).toBe('slot')
  })
  it('반복주기를 끄면 저절로 열지 않고, 「지금 검수」는 끔 · 수면시간과 상관없이 연다', () => {
    const one = many(1)
    expect(screenDue({ reports: many(8), runs: [], now: at(17), plan: off }).why).toBe('off')
    expect(screenDue({ reports: one, runs: [], now: at(17), plan: off, manual: true })).toEqual({ open: true, why: 'manual' })
    expect(screenDue({ reports: one, runs: [], now: at(10), plan, manual: true }).open).toBe(true)
  })
  it('검수 시각은 수면시간이 끝나는 때부터 반복주기마다, 다음 수면시간 전까지다', () => {
    const p = (screenEvery: number, sleepFrom: string, sleepTo: string) => ({ screenEvery, sleepFrom, sleepTo })
    expect(screenTimes(plan)).toEqual(['11:00', '17:00', '23:00'])
    expect(screenTimes(p(4, '23:00', '07:00'))).toEqual(['07:00', '11:00', '15:00', '19:00'])
    expect(screenTimes(p(6, '03:00', '12:00'))).toEqual(['12:00', '18:00', '00:00'])
    expect(screenTimes(p(12, '09:00', '09:00'))).toEqual(['09:00', '21:00'])
    expect(screenTimes(p(24, '00:00', '11:00'))).toEqual(['11:00'])
    expect(screenTimes(off)).toEqual([])
    expect([at(10), at(11), at(16, 59), at(23)].map((now) => nextScreen(plan, now))).toEqual(['11:00', '17:00', '17:00', '11:00'])
    expect(nextScreen(off, at(12))).toBeNull()
    // 자정을 넘겨 깨어 있으면 자정 뒤에는 자정의 차례를 맡는다
    const late = p(6, '03:00', '12:00')
    expect(screenSlot(late, at(26))).toEqual(at(24))
    expect(screenSlot(late, at(27))).toBeNull()
    expect(nextScreen(late, at(23))).toBe('00:00')
  })
  it('「지금 검수」는 하루에 네 번 눌러도 열리고, 손으로 연 표시가 대화 기록에 남는다', async () => {
    const dir = fresh(), configDir = path.join(tmp, 'config-prop-now')
    addReport(dir, body(), new Date())
    const fake: AgentRunner = async function* () { yield { type: 'session', id: 's-1' }; yield { type: 'text', text: '끝' } }
    const steps = { install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => false }
    const app = buildApp({ configDir, feedbackDir: dir, agentRunner: fake, appRepo: { root: repo, running: 'x', steps } })
    const ids = new Set<string>()
    for (let i = 0; i < 4; i++) {
      const r = (await app.inject({ method: 'POST', url: '/api/proposals/screen-now', payload: {} })).json() as { chat?: string; reason?: string }
      expect(r.chat, r.reason).toBeTruthy()
      ids.add(r.chat!)
      await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: '/api/proposals/reports' })).json().running).toBeUndefined(), 5000)
    }
    expect(ids.size).toBe(4)
    for (const id of ids) {
      const chat = (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json()
      expect(JSON.stringify(chat)).not.toContain('screenBy') // 화면과 다른 컴퓨터에는 보내지 않는다
      const file = fs.readdirSync(configDir, { recursive: true, encoding: 'utf8' }).find((f) => path.basename(f) === `${id}.json`)!
      expect(JSON.parse(fs.readFileSync(path.join(configDir, file), 'utf8'))).toMatchObject({ screen: true, screenBy: 'user' })
    }
    await app.close()
  })
  it('겹치지 않고, 오류 뒤 1시간 쉬고, 서버가 따로 있으면 저절로 열지 않는다', () => {
    const one = many(1)
    expect(screenDue({ reports: one, runs: [run({ live: true, state: 'running' })], now: at(17), plan, manual: true }).why).toBe('running')
    const failed = [run({ state: 'error', created: at(16, 30).toISOString() })]
    expect(screenDue({ reports: one, runs: failed, now: at(17), plan }).why).toBe('failed')
    expect(screenDue({ reports: one, runs: failed, now: at(17, 30), plan }).why).toBe('slot')
    expect(screenDue({ reports: one, runs: failed, now: at(17), plan, manual: true }).open).toBe(true)
    expect(screenDue({ reports: one, runs: [], now: at(17), plan, elsewhere: true }).why).toBe('elsewhere')
  })
  it('두 번 보류한 보고만 남으면 저절로 열지 않는다 (지금 검수는 연다)', () => {
    const dir = fresh()
    const { id } = addReport(dir, body(), at(9))
    screenReports(dir, 's1', [{ id, verdict: '보류', reasons: ['재현 못 함'] }], at(9, 30))
    expect(screenDue({ reports: reportsOf(dir), runs: [], now: at(17), plan }).open).toBe(true)
    screenReports(dir, 's2', [{ id, verdict: '보류', reasons: ['재현 못 함'] }], at(10))
    expect(listReports(dir)[0]).toMatchObject({ holds: 2, held: true })
    expect(screenDue({ reports: reportsOf(dir), runs: [], now: at(17), plan }).why).toBe('empty')
    expect(screenDue({ reports: reportsOf(dir), runs: [], now: at(17), plan, manual: true }).open).toBe(true)
  })
  it('검수 지시에 기준 다섯이 있고 올림의 수 한도는 없으며, 명령은 쓰지 않게 한다', () => {
    expect(screenPrompt(1)).not.toMatch(/gh pr/)
    const p = screenPrompt(3)
    expect(p).toContain('feedback_reports')
    expect(p).toContain('feedback_screen')
    expect(p).toContain('기준에 맞으면 모두 올린다. 올리는 수에는 한도가 없고, 수 때문에 보류하지 않는다')
    expect(p).not.toMatch(/5건까지/)
    for (const c of PROPOSAL_CRITERIA) expect(p).toContain(`${c.n}. ${c.ko}`)
    expect(p).toMatch(/30건까지 준다.*다시 읽는다/)
  })
})

describe('MCP 도구', () => {
  const connect = async (app: ReturnType<typeof buildApp>, o: { appChat?: string; screen?: boolean; outside?: boolean; central?: boolean }) => {
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
    const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js')
    const { createMcpServer } = await import('../../mcp.js')
    const f = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: init?.method === 'POST' ? 'POST' : 'GET', url: u.pathname + u.search, headers: { ...(init?.headers as Record<string, string>), 'content-type': 'application/json' }, ...(init?.body !== undefined && { payload: String(init.body) }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, account: '', ...o }).connect(a)
    const client = new Client({ name: 'claude-code', version: '0' })
    await client.connect(b)
    return client
  }
  const textOf = (r: Record<string, unknown>) => (r.content as { text: string }[])[0]!.text

  it('feedback_report는 모든 대화에, 검수 도구는 검수 대화에만. 대화 id와 에이전트는 앱이 적는다', async () => {
    const dir = fresh()
    const app = buildApp({ configDir: path.join(tmp, 'config-prop-mcp'), feedbackDir: dir })
    const chat = await connect(app, { appChat: 'chat-7' })
    const names = (await chat.listTools()).tools.map((t) => t.name)
    expect(names).toContain('feedback_report')
    expect(names).not.toContain('feedback_screen')
    expect(chat.getInstructions()).toContain('feedback_report')
    const args = { kind: '토큰 낭비', type: '수정', what: '같은 파일을 세 번 읽는다', evidence: [{ kind: '도구 기록', text: 'Read 3회, 같은 경로' }], importance: '낮음', urgency: '언젠가' }
    expect(textOf(await chat.callTool({ name: 'feedback_report', arguments: args }))).toMatch(/is kept(?![\s\S]*You can send)(?![\s\S]*\d{16})/)
    expect(listReports(dir)[0]).toMatchObject({ chat: 'chat-7', by: 'claude-code', kind: '토큰 낭비' })
    // 보내는 에이전트도 검수와 같은 기준 글을 읽는다. 수 한도의 말은 없다 (12/25)
    const tool = (await chat.listTools()).tools.find((x) => x.name === 'feedback_report')!
    for (const c of PROPOSAL_CRITERIA) expect(tool.description).toContain(`${c.n}. ${c.en}`)
    expect(textOf(await chat.callTool({ name: 'feedback_report', arguments: args }))).toMatch(/already sent this same report/)
    expect(textOf(await chat.callTool({ name: 'feedback_report', arguments: { ...args, what: '같은 파일을 네 번 읽는다' } }))).toMatch(/is kept/)
    // 앱 밖 입구는 연결마다 다른 이름으로 적힌다
    const outside = await connect(app, { outside: true })
    expect(textOf(await outside.callTool({ name: 'feedback_report', arguments: args }))).toMatch(/is kept/)
    expect(listReports(dir).find((r) => r.chat.startsWith('outside-'))).toBeTruthy()
    // 지난 보고의 검수 결과를 읽는다 (12/2 피드백 「에이전트 제안」 #3)
    const results = textOf(await chat.callTool({ name: 'feedback_report_results', arguments: { mine: true } }))
    expect(results).toMatch(/^Reports from this conversation: 2/)
    expect(results).toContain(' · this conversation · 대기\n')
    const found = textOf(await chat.callTool({ name: 'feedback_report_results', arguments: { query: '네 번' } }))
    expect(found).toContain('같은 파일을 네 번 읽는다')
    const id = /r-\d{8}-\d{6}-[a-z0-9]+/.exec(found)![0]
    expect(textOf(await chat.callTool({ name: 'feedback_report_results', arguments: { id } }))).toContain('state: 대기 (waiting for screening)\nevidence:')
    // 중앙도 보고한다: 대화 칸은 central (12/2 피드백 「중앙 대화」)
    const central = await connect(app, { central: true })
    expect(central.getInstructions()).toContain('feedback_report')
    expect(textOf(await central.callTool({ name: 'feedback_report', arguments: args }))).toMatch(/is kept/)
    expect(listReports(dir).find((r) => r.chat === 'central')).toBeTruthy()
    // 검수 대화는 보고하지 않는다, 대화가 정해지지 않은 연결에는 보고 도구가 없다
    const screen = await connect(app, { appChat: 'chat-8', screen: true })
    const sn = (await screen.listTools()).tools.map((t) => t.name)
    expect(sn).toEqual(expect.arrayContaining(['feedback_reports', 'feedback_screen', 'feedback_accept']))
    expect(names).not.toContain('feedback_accept')
    // 갱신 전에 열린 검수 대화는 첫 지시의 옛 기준 번호를 갖고 있다: 번호마다 뜻을 칸 설명에 적는다
    const props = JSON.stringify((await screen.listTools()).tools.find((x) => x.name === 'feedback_screen')!.inputSchema)
    for (const c of PROPOSAL_CRITERIA) expect(props).toContain(`${c.n} = ${c.short}`)
    expect(props).toContain('not numbers from an earlier message')
    expect(sn).not.toContain('feedback_report')
    expect(sn).not.toContain('feedback_report_results')
    expect(screen.getInstructions()).not.toContain('feedback_report')
    expect((await (await connect(app, {})).listTools()).tools.map((t) => t.name)).not.toContain('feedback_report')
    await app.close()
  })

  // 12/2 피드백 「피드백 제출」: 에이전트가 적지 않아도 보고한 대화의 모델이 붙는다
  it('앱 안 대화가 보낸 보고에는 그 대화의 모델이 적힌다', async () => {
    const dir = fresh()
    const fake: AgentRunner = async function* () { yield { type: 'session', id: 's-1' }; yield { type: 'text', text: '끝' } }
    const app = buildApp({ configDir: path.join(tmp, 'config-prop-model'), feedbackDir: dir, agentRunner: fake })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
    const made = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'sample-research', text: '요약해 줘' } })
    expect(made.statusCode, made.body).toBe(200)
    const { id, model } = made.json().chat as { id: string; model: string }
    const c = await connect(app, { appChat: id })
    const args = { kind: '도구 · 기능 필요', type: '제안', what: '다른 대화를 읽는 도구가 없다', evidence: [{ kind: '도구 기록', text: 'curl이 막힘' }], importance: '중간', urgency: '이번 주' }
    expect(textOf(await c.callTool({ name: 'feedback_report', arguments: args }))).toMatch(/is kept/)
    expect(listReports(dir)[0]).toMatchObject({ chat: id, model, kind: '도구 · 기능 필요' })
    await app.close()
  })
})
