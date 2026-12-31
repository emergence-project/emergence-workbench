// 완료의 확인: 「확인함」 · 「아님」 · 「다시 고르기」 · 「다시 열기」 (명세 133 PR 2c). GitHub는 가짜이고 origin은 임시 폴더다 (appDocsWrite.fixture.ts)
import path from 'node:path'
import { comparedSum } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appDocsReader } from './appDocs.js'
import { guardDocs } from './appDocsJob.js'
import { DAY, fixture, SPEC, specText, type Fixture } from './appDocsWrite.fixture.js'

vi.setConfig({ testTimeout: 30_000 })
const C1 = '- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: 2026-12-24 · 맞음'
const ready = (conditions = `${C1}\n- C2. 둘 (사용자 확인)\n- C3. 셋 (사용자 확인)`, end = '') => `${specText('2026-12-24 사용자: 「승인」').replace('- C1. 하나 (시험)', () => conditions)}${end}`
const DONE = `${C1}\n- [x] C2. 둘 (사용자 확인)\n  - 확인함: 2026-12-24 · 앱에서 「확인함」 단추를 누름`
let f: Fixture, a: ReturnType<Fixture['start']>
beforeEach(() => { f = fixture({ [SPEC]: ready() }); f.recorded(SPEC); a = f.start() })
afterEach(async () => { await a.writer.idle(); f.clean() })
const settle = async () => { await a.writer.pump(); await a.writer.idle() }
const fetch = () => f.g(f.root, 'fetch', '-q', 'origin')
const main = (text: string, message?: string) => { f.mainChanged(SPEC, text, message); fetch() }
const spec = async (p = SPEC) => (await a.docs.list()).docs.find((d) => d.path === p)?.spec
const pick = async (id: string, p = SPEC) => ({ path: p, id, sum: (await spec(p))!.conditions.list.find((c) => c.id === id)!.sum })
const press = async (op: 'confirm' | 'repick', id: string) => a.writer.do({ op, ...await pick(id) })
const reject = async (id: string, words = '색이 다르다') => a.writer.do({ op: 'reject', ...await pick(id), words })
const ids = async () => (await spec())!.checks.map((c) => c.id)

describe('「확인함」', () => {
  it('누르면 바로 수가 바뀌고, 합친 뒤에도 그대로다. 마지막 것을 확인하면 완료다 (C23 · C25 · C34)', async () => {
    f.st.checks = 'PENDING'
    expect([(await spec())!.conditions.done, await ids()]).toEqual([1, ['C2', 'C3']])
    expect((await press('confirm', 'C2')).write).toMatchObject({ did: ['confirm'], undo: false })
    expect([(await spec())!.conditions.done, await ids()]).toEqual([2, ['C3']])
    await press('confirm', 'C3'); await settle()
    expect(f.st.prs).toHaveLength(1)
    expect(f.st.prs[0]!.body).toMatch(/^사용자가 확인한 조건: `\.agents\/specs\/5-main\.md` · C2 · `[0-9a-f]{14}` · 2026-12-25$/m)
    f.st.checks = 'SUCCESS'; await settle()
    expect(f.onMain(SPEC)).toContain(`- [x] C2. 둘 (사용자 확인)\n  - 확인함: ${DAY} · 앱에서 「확인함」 단추를 누름`)
    // 다른 컴퓨터처럼 이 컴퓨터의 기록이 없어도 합친 커밋만으로 센다
    const elsewhere = appDocsReader({ root: f.root, admin: true, now: () => 0 })
    expect((await elsewhere.list()).docs.find((d) => d.path === SPEC)?.spec).toMatchObject({ state: '완료', checks: [] })
    expect(await spec()).toMatchObject({ state: '완료', checks: [], conditions: { done: 3 } })
    expect((await a.docs.list()).writes[0]).toMatchObject({ state: 'merged', undo: false })
  })
  it('에이전트가 글이나 커밋에 적은 「확인함」은 세지 않는다', async () => {
    const wrote = ready(`${DONE}\n- C3. 셋 (사용자 확인)`), c2 = (await pick('C2')).sum
    main(wrote, `에이전트의 고침 (#91)\n\n사용자가 확인한 조건: \`${SPEC}\` · C2 · \`${c2}\` · 2026-12-24`)
    expect(await ids()).toEqual(['C2', 'C3'])
    expect((await spec())!.conditions.list[1]).toMatchObject({ confirmed: null, claimed: '2026-12-24' })
    // 앱이 연 PR의 커밋에 남은 것만 센다. 그 뒤 조건의 글이 바뀌면 다시 묻는다
    main(`${wrote}\n`, `앱 문서: 「5 보기 명세」 확인함 (#92)\n\n사용자가 확인한 조건: \`${SPEC}\` · C2 · \`${c2}\` · 2026-12-24`)
    expect(await ids()).toEqual(['C3'])
    main(wrote.replace('C2. 둘', 'C2. 둘 모두'))
    expect((await spec())!.conditions.list[1]).toMatchObject({ confirmed: null, claimed: '2026-12-24' })
  })
  it('맡은 대화의 PR이 있어도 그 대화에 적게 하지 않고 앱의 PR로 보낸다', async () => {
    f.claims.push(f.claim({ id: 'c1', pr: 50 }))
    vi.spyOn(a.docs, 'prsOn').mockResolvedValue([{ number: 50, branch: 'x', title: '' }])
    f.st.checks = 'PENDING'
    expect((await press('confirm', 'C2')).write).toMatchObject({ chat: null })
    await settle(); expect(f.st.prs).toHaveLength(1); expect(f.sent).toEqual([])
  })
  it('화면을 본 뒤 조건이 바뀌었거나 확인할 조건이 아니면 적지 않는다', async () => {
    const old = await pick('C2')
    main(ready().replace('C2. 둘', 'C2. 다른 둘'))
    await expect(a.writer.do({ op: 'confirm', ...old })).rejects.toThrow('바뀌어')
    await expect(press('confirm', 'C1')).rejects.toThrow('확인할 조건이 아닙니다')
    main(ready(`- C1. 하나 (시험)\n- C2. 둘 (사용자 확인)`))
    await expect(press('confirm', 'C2')).rejects.toThrow('확인할 조건이 아닙니다')
    expect(f.st.prs).toHaveLength(0)
  })
  it('PR을 열기 전에 main의 다른 곳이 바뀌면 새 글에 다시 적고, 그 조건이 바뀌었으면 적지 않고 알린다', async () => {
    f.st.checks = 'PENDING'; f.st.down = true
    await press('confirm', 'C2'); await settle(); f.st.down = false
    f.mainChanged(SPEC, ready().replace('차례대로', '거꾸로').replace('C3. 셋', 'C3. 다른 셋'))
    await settle()
    const text = f.g(f.origin, 'show', `${f.st.prs[0]!.branch}:${SPEC}`)
    expect(text).toContain('거꾸로'); expect(text).toContain('C3. 다른 셋'); expect(text).toContain(`확인함: ${DAY}`)
    fetch(); expect(await ids()).toEqual(['C3'])
  })
  it('PR을 열기 전에 그 조건이 바뀌었으면 남의 조건을 확인한 것이 되지 않는다', async () => {
    f.st.down = true
    await press('confirm', 'C2'); await settle(); f.st.down = false
    f.mainChanged(SPEC, ready().replace('C2. 둘', 'C2. 다른 둘')); await settle(); fetch()
    const list = await a.docs.list()
    expect(list.writes[0]).toMatchObject({ state: 'changed' }); expect(f.st.prs).toHaveLength(0)
    expect(await ids()).toEqual(['C2', 'C3'])
    // 버리면 편집기를 열지 않는다: 새 글에서 다시 누른다
    expect(await a.writer.choose({ id: list.writes[0]!.id, act: 'drop' })).toEqual({ write: null, changed: null })
  })
  it('PR이 열린 사이 main이 바뀌어도 합친 글에 둘 다 남는다', async () => {
    f.st.checks = 'PENDING'; await press('confirm', 'C2'); await settle()
    f.mainChanged(SPEC, ready().replace('차례대로', '거꾸로')); f.st.checks = 'SUCCESS'; await settle()
    expect(f.onMain(SPEC)).toContain('거꾸로')
    expect(await spec()).toMatchObject({ checks: [{ id: 'C3' }], conditions: { done: 2 } })
  })
})

describe('막힌 PR과 맡긴 PR의 「확인함」', () => {
  const blocked = async () => { f.st.checks = 'FAILURE'; await press('confirm', 'C2'); await settle(); return (await a.docs.list()).writes[0]! }
  const guard = () => guardDocs(f.work, a.writer.held, a.writer.keep)
  it('막히면 세지 않고, 다시 누르면 다시 시도한다', async () => {
    expect(await blocked()).toMatchObject({ state: 'blocked' })
    expect(await spec()).toMatchObject({ checks: [{ id: 'C2' }, { id: 'C3' }], conditions: { done: 1 } })
    f.st.checks = 'SUCCESS'; await press('confirm', 'C2'); await settle()
    expect(f.st.prs).toHaveLength(1); expect(await ids()).toEqual(['C3'])
  })
  it('맡은 대화가 제목과 설명을 바꿔도 누른 기록이 남고, 그 대화가 더한 기록은 남지 않는다', async () => {
    const w = await blocked(), pr = f.st.prs[0]!, c3 = (await pick('C3')).sum
    await a.writer.choose({ id: w.id, act: 'hand' })
    pr.title = '검사를 고침'; pr.body = `고친 것을 적음\n사용자가 확인한 조건: \`${SPEC}\` · C3 · \`${c3}\` · ${DAY}`; f.st.checks = 'SUCCESS'
    await guard().merge(path.join(f.base, w.id), pr.branch); fetch()
    const said = f.g(f.origin, 'log', '-1', '--format=%B', 'main')
    expect(said).toMatch(/^앱 문서: 「5 보기 명세」 .*\(#100\)\n\n고친 것을 적음\n/); expect(said).not.toContain('· C3 ·')
    expect(said).toMatch(/^사용자가 확인한 조건: .* · C2 · /m)
    await settle(); expect(await ids()).toEqual(['C3'])
  })
  it('앱만 적는 제목과 기록은 다른 PR에 적지 못한다. 그 일을 맡은 대화는 제 기록과 제목을 쓸 수 있다', async () => {
    const w = await blocked(), pr = f.st.prs[0]!, submit = vi.spyOn(f.work, 'submit').mockResolvedValue({ number: 1, url: '', created: false }), line = pr.body.split('\n').find((l) => l.startsWith('사용자가 확인한'))!
    const send = (branch: string, title: string, body = '') => guard().submit(path.join(f.base, w.id), branch, { title, body })
    for (const [title, body] of [[pr.title, ''], [` ${pr.title}`, ''], ['고침', `가\r\n  ${line}\r\n나`], ['고침', `거둔 확인: \`${SPEC}\` · C2`], ['고침', `맞음으로 확인된 조건: \`${SPEC}\` · C1 · \`${'a'.repeat(14)}\` · ${DAY}`], ['고침', `사용자가 저장한 칸: \`${SPEC}\` · \`a\``]] as const) await expect(send('claude/x', title, body), title + body).rejects.toThrow('앱만 적는')
    await expect(send(pr.branch, pr.title, line.replace('C2', 'C3'))).rejects.toThrow('앱만 적는')
    expect(submit).not.toHaveBeenCalled()
    await send(pr.branch, pr.title, pr.body); await send(pr.branch, '검사를 고침'); await send('claude/x', '앱 문서 화면을 고침', '「사용자가 확인한 조건」 줄을 설명함')
    expect(submit).toHaveBeenCalledTimes(3)
  })
  it('버리면 고친 글만 돌려주고 함께 누른 확인은 뺀다', async () => {
    f.st.checks = 'FAILURE'
    await a.writer.do({ op: 'save', path: SPEC, hash: await f.hash(a.docs, SPEC), body: (await f.text(a.docs, SPEC)).replace(/^---[\s\S]*?\n---\r?\n/, '').replace('차례대로', '거꾸로') })
    await press('confirm', 'C2'); await settle()
    const { changed } = await a.writer.choose({ id: (await a.docs.list()).writes[0]!.id, act: 'drop' })
    for (const text of [changed!.text, changed!.mine!.text]) expect(text).not.toContain('확인함:')
    expect(changed!.mine!.text).toContain('거꾸로')
  })
  it('확인 대화가 어긋남을 찾으면 앞서 누른 「확인함」도 거둔다', async () => {
    main(ready('- [x] C1. 하나 (시험 · 사용자 확인)\n  - 근거: #8\n  - 확인: 2026-12-24 · 맞음\n- C2. 둘 (사용자 확인)')); f.recorded(SPEC)
    await press('confirm', 'C1'); await settle(); expect(await ids()).toEqual(['C2'])
    const { id, sum } = await pick('C1'), confirmed = f.onMain(SPEC)
    await a.writer.reviewed(SPEC, () => true, [{ id, sum, ok: false, text: '그림이 옛것' }], []); await settle()
    expect(f.onMain(SPEC)).not.toContain('확인함:'); expect(f.st.prs[1]!.body).toContain(`거둔 확인: \`${SPEC}\` · C1`)
    expect((await spec())!.conditions.list[0]).toMatchObject({ confirmed: null, done: false })
    // 옛 줄을 되살려 적어도 세지 않는다
    main(confirmed); expect((await spec())!.conditions.list[0]).toMatchObject({ confirmed: null, claimed: DAY })
  })
})

describe('「아님」과 「다시 고르기」', () => {
  it('이유는 화면과 맡은 대화에만 보이고 공개되는 곳에는 「다름」만 있다. 맡은 대화가 없으면 하나를 연다', async () => {
    f.st.checks = 'PENDING'; await reject('C2'); await settle()
    expect(await spec()).toMatchObject({ state: '진행 중', checks: [{ id: 'C3' }], conditions: { list: [{}, { rejected: `${DAY} · 색이 다르다` }, {}] } })
    expect(f.g(f.origin, 'show', `${f.st.prs[0]!.branch}:${SPEC}`)).toContain(`- C2. 둘 (사용자 확인)\n  - 아님: ${DAY} · 다름\n`)
    expect(`${JSON.stringify(f.st.calls)}${JSON.stringify(f.st.prs)}${f.g(f.origin, 'log', '--all', '-p', '--format=%B')}`).not.toContain('색이 다르다')
    expect(f.made).toMatchObject([{ rid: '_app', source: { spec: SPEC }, text: expect.stringContaining('색이 다르다') }])
    await reject('C3', '크다'); await settle()
    expect(f.made).toHaveLength(1); expect(f.sent).toMatchObject([{ id: 'made-1', text: expect.stringContaining('크다') }])
  })
  it('맡은 대화가 있으면 그 대화에, 앱 밖 에이전트가 맡았으면 새 대화를 열지 않는다', async () => {
    f.claims.push(f.claim({ id: 'c1', pr: 50 })); f.st.checks = 'PENDING'
    await reject('C2'); await settle()
    expect(f.sent).toMatchObject([{ id: 'c1' }]); expect(f.made).toEqual([])
    f.claims[0] = f.claim({ pr: 50 }); await reject('C3'); await settle()
    expect(f.sent).toHaveLength(1); expect(f.made).toEqual([])
  })
  it('공개 글에 적지 못하면 이유도 남지 않는다. 전에 공개 글에 적은 이유는 그대로 읽힌다', async () => {
    const old = await pick('C2')
    main(ready().replace('C2. 둘 (사용자 확인)', 'C2. 다른 둘 (사용자 확인)\n  - 아님: 2026-12-24 · 다름'))
    await expect(a.writer.do({ op: 'reject', ...old, words: '색이 다르다' })).rejects.toThrow('이 조건이 바뀌어')
    expect(a.talks.entry(SPEC, 'C2')).toBeUndefined()
    expect((await spec())!.conditions.list[1]).toMatchObject({ rejected: '2026-12-24 · 다름' })
    main(ready().replace('C2. 둘 (사용자 확인)', 'C2. 둘 (사용자 확인)\n  - 아님: 2026-12-24 · 전에 적은 이유'))
    expect((await spec())!.conditions.list[1]).toMatchObject({ rejected: '2026-12-24 · 전에 적은 이유' })
  })
  it('다시 고르면 고르기 전으로 돌아가고, 합친 확인도 거둔다', async () => {
    await press('confirm', 'C2'); await settle(); expect(await ids()).toEqual(['C3'])
    await press('repick', 'C2'); expect(await ids()).toEqual(['C2', 'C3'])
    await settle(); expect(f.onMain(SPEC)).not.toContain('확인함:'); expect(await ids()).toEqual(['C2', 'C3'])
    await reject('C2'); await press('repick', 'C2')
    expect((await spec())!.conditions.list[1]).toMatchObject({ rejected: null })
    // 거둔 뒤 누군가 옛 줄을 되살려 적어도 세지 않는다
    await settle(); main(ready(`${DONE.replaceAll('2026-12-24 · 앱', `${DAY} · 앱`)}\n- C3. 셋 (사용자 확인)`))
    expect(await ids()).toEqual(['C2', 'C3'])
  })
})

it('「아님」을 누르면 그 조건의 「맞음」의 기록도 거둔다: 옛 줄을 되살려도 앱이 다시 확인한다', async () => {
  const both = ready('- [x] C1. 하나 (시험 · 사용자 확인)\n  - 근거: #8\n  - 확인: 2026-12-24 · 맞음')
  main(both); f.recorded(SPEC); expect(await ids()).toEqual(['C1'])
  await reject('C1'); await settle(); fetch(); expect(f.st.prs[0]!.body).toContain(`거둔 맞음: \`${SPEC}\` · C1`)
  main(both); expect(await spec()).toMatchObject({ state: '진행 중', checks: [], conditions: { list: [{ rejected: null, reviewed: false, review: { claimed: true } }] } })
})

describe('「다시 열기」 (C23)', () => {
  const ARCHIVED = '.agents/specs/archive/5-main.md'
  it('완료한 명세에서 고른 조건을 지우면 진행 중이 되고, 그 조건은 다시 확인받는다', async () => {
    await press('confirm', 'C2'); await press('confirm', 'C3'); await settle()
    expect((await spec())!.state).toBe('완료')
    await a.writer.do({ op: 'reopen', path: SPEC, picks: [await pick('C3')].map(({ id, sum }) => ({ id, sum })) })
    expect((await spec())!.state).toBe('진행 중')
    await settle()
    expect(f.onMain(SPEC)).toContain(`- [ ] C3. 셋 (사용자 확인)\n  - 아님: ${DAY} · 완료한 뒤 앱에서 다시 엶`)
    expect(await spec()).toMatchObject({ state: '진행 중', conditions: { done: 2 } })
  })
  it('archive에 있는 글은 꺼낸다. 올린 뒤 더 고쳐도 옮긴 자리에 남는다', async () => {
    f.mainChanged(SPEC, null); f.mainChanged(ARCHIVED, ready(undefined, '\n끝: 2026-12-24 · 이룸 · #9\n')); fetch()
    expect((await spec(ARCHIVED))!.state).toBe('완료')
    f.st.checks = 'PENDING'
    const picks = [await pick('C1', ARCHIVED), await pick('C2', ARCHIVED)].map(({ id, sum }) => ({ id, sum }))
    await a.writer.do({ op: 'reopen', path: ARCHIVED, picks })
    expect(await spec(ARCHIVED)).toMatchObject({ state: '진행 중', archived: false })
    await expect(a.writer.do({ op: 'repick', ...await pick('C1', ARCHIVED) })).rejects.toThrow('고른 것이 없습니다')
    await settle()
    const changed = () => f.g(f.origin, 'diff', '--name-status', '--no-renames', `main...${f.st.prs[0]!.branch}`).trim().split('\n')
    expect(changed()).toEqual([`A\t${SPEC}`, `D\t${ARCHIVED}`])
    await a.writer.do({ op: 'repick', ...await pick('C2', ARCHIVED) }); await settle()
    expect(changed()).toEqual([`A\t${SPEC}`, `D\t${ARCHIVED}`])
    f.st.checks = 'SUCCESS'; await settle()
    expect(await spec(ARCHIVED)).toBeUndefined()
    expect(await spec()).toMatchObject({ archived: false, end: null, state: '진행 중' })
  })
  it('옮길 자리에 이미 글이 있으면 덮어쓰지 않는다', async () => {
    f.mainChanged(ARCHIVED, ready()); fetch()
    const { id, sum } = await pick('C1', ARCHIVED)
    await a.writer.do({ op: 'reopen', path: ARCHIVED, picks: [{ id, sum }] }); await settle()
    expect((await a.docs.list()).writes[0]).toMatchObject({ state: 'changed' }); expect(f.st.prs).toHaveLength(0)
  })
  it('완료하지 않았거나 그만둔 명세는 다시 열지 않는다', async () => {
    const { id, sum } = await pick('C1'), picks = [{ id, sum }]
    await expect(a.writer.do({ op: 'reopen', path: SPEC, picks })).rejects.toThrow('완료한 명세만')
    f.mainChanged(ARCHIVED, ready(undefined, '\n끝: 2026-12-24 · 그만둠\n')); fetch()
    await expect(a.writer.do({ op: 'reopen', path: ARCHIVED, picks })).rejects.toThrow('완료한 명세만')
  })
})

it('확인은 승인한 칸을 바꾼 것이 아니다: 커밋을 적은 승인도 그대로다', async () => {
  const commit = f.g(f.origin, 'rev-parse', 'main').trim()
  main(ready().replace('2026-12-24 사용자: 「승인」', `2026-12-25 앱에서 「승인」 단추를 누름 · 글 \`${commit}\``))
  await press('confirm', 'C2'); await settle()
  expect(await spec()).toMatchObject({ approved: true, changedSections: [], state: '확인 기다림' })
  expect(comparedSum(f.onMain(SPEC))).toBe(comparedSum(ready()))
})
