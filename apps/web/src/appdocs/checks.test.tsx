// 완료의 확인 화면 (명세 133 PR 2c): 확인할 것 · 다시 열기 · 실패한 확인. 파일에 적는 쪽은 서버 appDocsMarks.test.ts · appDocsDone.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { confirmCondition, readSpecDoc, rejectCondition, reopenSpec, type SpecPr, type PressedOn } from '@rw/core'
import type { AppDocCheck, AppDocFile, AppDocs, AppDocWrite } from '../api'
import { ABOUT_INDEX } from '../about/pages'
import { qk } from '../queries'
import { evidenceLinks, userChecks } from './CheckList'
import { DocView } from './DocView'
import { docsModel } from './model'
import { canReopen } from './Reopen'
import { CALM, okOn, PLAIN } from './sample.fixture'
import { docTurns, turnCount } from './turns'
import { moving, writeOn } from './writes'

vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))

const SPEC = '.agents/specs/1-x.md', DAY = '2026-12-24'
const BUILT = '  - 근거: #7 · `sample/list.test.ts`\n  - 확인: 2026-12-20 · 맞음\n'
const text = (user: string, o: { end?: string; c1?: string } = {}) => `---\narea: [가]\n---\n# 1 명세\n\n**완료 조건.**\n- [x] C1. 하나 (시험)\n${o.c1 ?? BUILT}${user}\n**승인.** 2026-12-01, 사용자\n${o.end ?? ''}`
const ASK = '- [ ] C2. 글이 읽기 쉽다 (사용자 확인)\n'
const prs: SpecPr[] = [{ number: 7, branch: 'claude/x', state: 'merged', files: [SPEC], date: '2026-12-10', trusted: true }]
const pressed = (t: string, id: string) => ({ [id]: { sum: readSpecDoc(t, { file: SPEC }).conditions.list.find((c) => c.id === id)!.sum, date: DAY } })
const listOf = (body: string, o: Partial<AppDocs> = {}, at = SPEC, by: PressedOn | null = {}, ok = okOn(body, at)): AppDocs => ({
  source: 'main', admin: true, commit: 'c', fetchedAt: '2026-12-24T00:00:00Z', locks: [], prs: { at: null, error: null }, drafts: [], todo: { mine: [], asks: [] }, ...CALM,
  docs: [{ path: at, title: { ko: '글' }, summary: null, updated: '2026-12-01', locked: false, spec: readSpecDoc(body, { file: at, prs, pressed: by && { ...ok, ...by } }), ...PLAIN }], ...o,
})
const model = (list: AppDocs) => docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })
const failed = (o: Partial<AppDocCheck> = {}): AppDocCheck => ({ id: 'k1', kind: 'done', path: SPEC, state: 'failed', chat: null, at: '2026-12-24T00:00:00Z', words: null, hash: null, files: [], impact: null, error: '대화가 끊겼습니다', ...o })

let client: QueryClient
beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 })
  client = new QueryClient()
})
const view = (body: string, list = listOf(body), path = SPEC) => {
  client.setQueryData(qk.appDocs, list)
  client.setQueryData(qk.appDocFile(path), { path, from: null, text: body, hash: 'a'.repeat(64), approved: null, size: 1, updated: null, locked: false, fullPath: null } satisfies AppDocFile)
  return renderToStaticMarkup(<QueryClientProvider client={client}><DocView model={model(list)} path={path} rightOpen={false} onSaved={() => {}} /></QueryClientProvider>)
}
const has = (html: string, ui: string) => html.includes(`data-ui="${ui}"`)

describe('확인할 것 (C25 · C34)', () => {
  it('내 차례의 줄은 남은 첫 조건으로 가고, 여럿이어도 그 줄이 펴져 보인다', () => {
    const two = text(`${ASK}- [ ] C3. 단추가 보인다 (사용자 확인)\n`), list = listOf(two)
    const to = docTurns(list).find((x) => x.kind === 'check')!.to
    expect(to).toEqual({ page: 'docs', view: 'doc', id: SPEC, at: 'C2' })
    client.setQueryData(qk.appDocs, list)
    client.setQueryData(qk.appDocFile(SPEC), { path: SPEC, from: null, text: two, hash: 'a'.repeat(64), approved: null, size: 1, updated: null, locked: false, fullPath: null } satisfies AppDocFile)
    const draw = (at?: string) => renderToStaticMarkup(<QueryClientProvider client={client}><DocView model={model(list)} path={SPEC} at={at} rightOpen={false} onSaved={() => {}} /></QueryClientProvider>)
    // 여럿이면 접혀 있고, 내 차례에서 오면 펴서 그 줄을 가리킨다
    expect(has(draw(), '확인 항목 줄')).toBe(false)
    expect(draw('C2')).toMatch(/data-ui="확인 항목 줄" data-ui-item="C2" aria-current="true"/)
    expect(draw('C2')).toMatch(/data-ui="확인 항목 줄" data-ui-item="C3"(?! aria-current)/)
  })
  it('사용자 확인이 남은 조건마다 「확인함」과 「아님」이 있고, 해 보는 방법 · 화면 단추 · 초안 표시가 보인다', () => {
    const html = view(text(`${ASK}  - 해 보기 (초안): 목록을 연다 · 화면 \`#/library\`\n`))
    expect(['확인함', '아님', '해 볼 화면', '해 보는 방법'].map((x) => has(html, x))).toEqual([true, true, true, true])
    expect(html).toContain('href="#/library"'); expect(html).toContain('초안')
    expect(has(html, '다시 고르기')).toBe(false)
  })
  it('다른 에이전트가 「확인 못 함」으로 답한 조건도 같은 자리에 이유와 함께 오고, 「확인함」을 눌러야 채워진다 (명세 137)', () => {
    const body = text('', { c1: `  - 근거: #7\n  - 확인: ${DAY} · 확인 못 함 · 실제 휴대폰이 필요함 · 앱이 연 확인 대화\n` }), html = view(body)
    expect(['확인 못 함', '확인함', '아님', '방법 초안 받기'].map((x) => has(html, x))).toEqual([true, true, true, true])
    expect(html).toContain('실제 휴대폰이 필요함')
    expect(docTurns(listOf(body)).map((x) => [x.kind, x.n])).toEqual([['check', 1]])
    const after = confirmCondition(body, readSpecDoc(body, { file: SPEC }).conditions.list[0]!, DAY)!, done = listOf(after, {}, SPEC, pressed(after, 'C1'))
    expect([turnCount(docTurns(done)), done.docs[0]!.spec!.state]).toEqual([0, '완료'])
    const no = rejectCondition(body, readSpecDoc(body, { file: SPEC }).conditions.list[0]!, DAY, '글자가 겹침')!
    expect(userChecks(readSpecDoc(no, { file: SPEC })).picked.map((c) => c.id)).toEqual(['C1'])
  })
  it('앱의 기록을 읽지 못하는 동안에는 까닭이 보이고 완료로 보이지 않는다', () => {
    const before = text(ASK), body = confirmCondition(before, readSpecDoc(before, { file: SPEC }).conditions.list[1]!, DAY)!, list = listOf(body, {}, SPEC, null)
    expect(list.docs[0]!.spec).toMatchObject({ unread: true, state: '진행 중' }); expect([has(view(body, list), '읽지 못함'), has(view(body), '읽지 못함')]).toEqual([true, false])
  })
  it('방법이 없으면 초안을 받는 단추가 있다', () => expect(has(view(text(ASK)), '방법 초안 받기')).toBe(true))
  it('고칠 수 없는 앱에는 고르는 단추가 없다', () => {
    const html = view(text(ASK), listOf(text(ASK), { editable: false }))
    expect(has(html, '확인 항목 줄')).toBe(true)
    expect(['확인함', '아님', '방법 초안 받기', '다시 고르기'].some((x) => has(html, x))).toBe(false)
  })
  it('「확인함」이면 완료 조건의 수가 하나 늘고 내 차례의 수가 하나 준다', () => {
    const before = text(ASK), c = readSpecDoc(before, { file: SPEC }).conditions.list[1]!, after = confirmCondition(before, c, DAY)!
    const a = listOf(before), b = listOf(after, {}, SPEC, pressed(after, 'C2'))
    expect([a, b].map((l) => l.docs[0]!.spec!.conditions.done)).toEqual([1, 2])
    expect([a, b].map((l) => turnCount(docTurns(l)))).toEqual([1, 0])
    expect(b.docs[0]!.spec!.state).toBe('완료')
  })
  it('에이전트가 글에만 적은 「확인함」은 세지 않고, 그렇다고 알린다', () => {
    const before = text(ASK), after = confirmCondition(before, readSpecDoc(before, { file: SPEC }).conditions.list[1]!, DAY)!, html = view(after)
    expect(turnCount(docTurns(listOf(after)))).toBe(1)
    expect([has(html, '세지 않는 확인'), has(html, '확인함')]).toEqual([true, true])
    // 사용자가 눌렀는데 PR이 막힌 것이면 막혔다고 알린다
    const w: AppDocWrite = { id: 'w', path: SPEC, files: [SPEC], state: 'blocked', did: ['confirm'], locked: false, highRisk: false, pr: null, error: null, chat: null, at: new Date().toISOString(), undo: false }
    const stuck = '아직 세지 않습니다'
    expect([html.includes(stuck), view(after, listOf(after, { writes: [w] })).includes(stuck)]).toEqual([false, true])
  })
})

describe('완료의 확인과 다시 열기 (C23 · C48)', () => {
  const half = text('', { c1: '  - 근거: #7\n' })
  it('실패한 확인은 내 차례에 한 번 보이고 다시 시킬 수 있다. 확인할 것이 없어지면 사라진다', () => {
    const list = listOf(half, { checks: [failed(), failed({ id: 'k0', at: '2026-12-23T00:00:00Z' })] })
    expect(docTurns(list).map((x) => x.key)).toEqual(['stuck:write:k1'])
    expect(has(view(half, list), '완료의 확인 다시')).toBe(true)
    expect(docTurns(listOf(text(''), { checks: [failed()] }))).toEqual([])
  })
  it('다시 확인하는 중이면 앞의 실패를 알리지 않고, 오래 걸리는 확인 때문에 목록을 자주 받지 않는다', () => {
    const list = listOf(half, { checks: [failed(), failed({ id: 'k2', state: 'running', error: null, at: '2026-12-24T01:00:00Z' })] })
    expect(docTurns(list)).toEqual([]); expect(moving(list)).toBe(false)
  })
  it('완료한 명세에만 「다시 열기」가 있다. 그만둔 것 · 고칠 수 없는 앱에는 없다. 다시 열면 「진행 중」이다', () => {
    const done = text(''), old = '.agents/specs/archive/1-x.md', can = (l: AppDocs, p = SPEC) => canReopen(model(l), model(l).row(p))
    expect(has(view(done), '다시 열기')).toBe(true)
    expect([can(listOf(text(ASK))), can(listOf(done, { editable: false }))]).toEqual([false, false])
    expect(['이룸', '#12', '그만둠', '바뀜'].map((w) => can(listOf(text('', { end: `\n끝: 2026-12-08 · ${w}\n` }), {}, old), old))).toEqual([true, true, false, false])
    const again = reopenSpec(done, [readSpecDoc(done, { file: SPEC }).conditions.list[0]!], DAY)!
    expect(listOf(again).docs[0]!.spec!.state).toBe('진행 중')
  })
  it('글에만 적힌 「맞음」은 세지 않고, 그렇다고 알린다. 결과를 적는 PR이 막힌 것이면 막혔다고 알린다', () => {
    const body = text(''), bare = (o: Partial<AppDocs> = {}, by: PressedOn | null = {}) => listOf(body, o, SPEC, by, {}), html = view(body, bare())
    expect(bare().docs[0]!.spec!.state).toBe('진행 중'); expect(html).toMatch(/data-ui="세지 않는 확인">[^<]*「맞음」[^<]*세지 않습니다[^<]*C1</)
    const w: AppDocWrite = { id: 'w', path: SPEC, files: [SPEC], state: 'blocked', did: ['review'], locked: false, highRisk: false, pr: null, error: null, chat: null, at: new Date().toISOString(), undo: false }, stuck = '아직 세지 않습니다'
    expect([html.includes(stuck), view(body, bare({ writes: [w] })).includes(stuck)]).toEqual([false, true])
    // 기록이 있거나, 기록을 읽지 못했거나, 끝난 글이면 알리지 않는다
    const old = '.agents/specs/archive/1-x.md'
    expect([view(body), view(body, bare({}, null)), view(body, listOf(body, {}, old, {}, {}), old)].map((x) => has(x, '세지 않는 확인'))).toEqual([false, false, false])
  })
  it('앱이 확인한 결과를 적는 PR은 막혔을 때만 글 위에 보인다', () => {
    const w = (state: AppDocWrite['state']): AppDocWrite => ({ id: 'w', path: SPEC, files: [SPEC], state, did: ['review'], locked: false, highRisk: false, pr: null, error: null, chat: null, at: new Date().toISOString(), undo: false })
    expect([writeOn([w('waiting')], SPEC), writeOn([w('blocked')], SPEC)?.id]).toEqual([undefined, 'w'])
  })
})

it('근거 줄의 PR 번호와 파일은 링크다. 다른 줄은 그대로다', () => {
  const m = model(listOf(text(ASK))), out = evidenceLinks(`#7\n${BUILT}`, m, 'https://github.com/a/b')
  expect(out).toContain('[#7](https://github.com/a/b/pull/7)'); expect(out).toMatch(/\[sample\/list\.test\.ts\]\(#\/docs\/doc\//)
  expect(out.startsWith('#7\n')).toBe(true)
  expect(evidenceLinks(BUILT, m, undefined)).toContain('근거: #7 ·')
  // 완료 조건의 원문은 접혀 있어, 승인한 뒤에도 펼쳐 둔 칸에 같은 줄을 두고 본다
  expect(view(text(`${ASK}\n**확인할 것.** 까닭\n${BUILT}`))).toMatch(/<a [^>]*href="#\/docs\/doc\/sample/)
})
