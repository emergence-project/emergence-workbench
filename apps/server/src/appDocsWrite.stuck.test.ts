// 고친 글이 어느 상태에서도 멈추지 않는다: 상태마다 나가는 길이 있다 (명세 133 PR 5). GitHub는 가짜이고 origin은 임시 폴더다 (appDocsWrite.fixture.ts)
import fs from 'node:fs'
import path from 'node:path'
import { AppDocWrite } from '@rw/core/contract/appDocs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DAY, fixture, GOAL, SPEC, type Fixture } from './appDocsWrite.fixture.js'

vi.setConfig({ testTimeout: 60_000 })
let f: Fixture, a: ReturnType<Fixture['start']>
beforeEach(() => { f = fixture(); a = f.start() })
afterEach(async () => { await a.writer.idle(); f.clean() })
const settle = async () => { await a.writer.pump(); await a.writer.idle() }
const save = async (p: string, from: string, to: string) => a.writer.do({ op: 'save', path: p, hash: await f.hash(a.docs, p), body: (await f.text(a.docs, p)).replace(/^---[\s\S]*?\n---\r?\n/, '').replace(from, to) })
const fetch = () => f.g(f.root, 'fetch', '-q', 'origin')
const writes = async () => (await a.docs.list()).writes
const FILE = 'app-docs-writes.json'
/** 적어 둔 일을 고치고 앱을 다시 켠다 */
const restart = async (o: Record<string, unknown> = {}) => {
  await a.writer.idle()
  const s: { jobs: object[]; takes: object } = JSON.parse(fs.readFileSync(path.join(f.config, FILE), 'utf8'))
  f.put(f.config, FILE, JSON.stringify({ ...s, jobs: s.jobs.map((j) => ({ ...j, ...o })) }))
  a = f.start()
}
const hold = () => { f.claims.push(f.claim({ id: 'holder', pr: 7 })); return vi.spyOn(a.docs, 'prsOn').mockResolvedValue([{ number: 7, branch: 'claude/x', title: '' }]) }
const answer = async (words = '가') => { const r = await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words }); await settle(); return r.write! }

describe('대화에 전한 일에 더할 때', () => {
  it('그 대화가 더는 이 글을 맡지 않으면 앱의 PR로 앞의 것까지 합친다', async () => {
    const prsOn = hold()
    expect(await answer()).toMatchObject({ state: 'told', chat: 'holder' })
    prsOn.mockRestore()
    expect((await save(SPEC, '차례대로 한다', '내 방법이다')).write).toMatchObject({ state: 'opening', chat: null })
    await settle(); await settle()
    expect(f.onMain(SPEC)).toContain('내 방법이다'); expect(f.onMain(SPEC)).toContain(`답: ${DAY} · 가`)
    expect((await writes()).map((w) => w.state)).toEqual(['merged'])
  })
  it('맡은 이를 읽지 못하면 그 대화에 이어서 전한다', async () => {
    hold(); await answer()
    f.say.error = 'GitHub 502'
    expect((await save(SPEC, '차례대로 한다', '내 방법이다')).write).toMatchObject({ state: 'told', chat: 'holder' })
    await settle(); f.say.error = null; await settle()
    expect(f.st.prs).toHaveLength(0); expect(f.sent.map((s) => s.id)).toEqual(['holder', 'holder']); expect(f.sent[1]!.text).toContain('+ **방법.** 내 방법이다.')
  })
  it('다른 대화가 맡았으면 앞의 것까지 새 대화에 전한다', async () => {
    const prsOn = hold(); await answer()
    f.claims.splice(0, 1, f.claim({ id: 'next', pr: 8 })); prsOn.mockResolvedValue([{ number: 8, branch: 'claude/y', title: '' }])
    expect((await save(SPEC, '차례대로 한다', '내 방법이다')).write).toMatchObject({ state: 'told', chat: 'next' }); await settle()
    expect(f.sent.at(-1)).toMatchObject({ id: 'next', text: expect.stringContaining(`답: ${DAY} · 가`) }); expect(f.sent.at(-1)!.text).toContain('내 방법이다')
  })
  it('이미 멈춘 꼴로 적힌 일은 앱을 다시 켜면 풀린다', async () => {
    f.st.down = true; await save(SPEC, '차례대로 한다', '내 방법이다'); await settle()
    await restart({ state: 'opening', chat: 'holder' })
    f.st.down = false; await settle(); await settle()
    expect(f.onMain(SPEC)).toContain('내 방법이다')
  })
  it('버리면 쓴 글을 돌려주고, 이미 전한 줄은 넣지 말라고 알린다', async () => {
    hold(); const { id } = await answer()
    expect((await a.writer.choose({ id, act: 'drop' })).changed!.mine!.text).toContain(`답: ${DAY} · 가`)
    expect(await writes()).toEqual([]); expect(f.sent).toHaveLength(2); expect(f.sent[1]!.text).toContain('넣지 마세요')
    await expect(a.docs.file(SPEC)).resolves.toMatchObject({ text: expect.not.stringContaining('답:') })
  })
  it('승인 줄을 전할 때는, 합치기 전에는 승인이 아니고 다섯 칸이 다르면 넣지 말라고 함께 알린다', async () => {
    hold(); await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await settle()
    expect(f.sent[0]!.text).toContain('합쳐지기 전에는 승인이 아닙니다')
    expect(f.sent[0]!.text).toMatch(/커밋 `[0-9a-f]{12}`의 글과 다르면 이 줄을 넣지/)
  })
})

describe('맡긴 PR', () => {
  const handed = async () => {
    f.st.checks = 'FAILURE'; await save(GOAL, '첫 글', '내 글'); await settle()
    const [w] = await writes(); await a.writer.choose({ id: w!.id, act: 'hand' })
    return w!
  }
  it('맡긴 대화가 없어지면 막힌 PR로 돌아오고, 다시 시도하면 합친다', async () => {
    const w = await handed(); f.rows.delete(w.id); f.st.later += 3_600_000; await settle()
    expect((await writes())[0]).toMatchObject({ state: 'blocked', chat: null, error: expect.stringContaining('없어졌습니다') })
    f.st.checks = 'SUCCESS'; await a.writer.choose({ id: w.id, act: 'retry' }); await settle(); await settle()
    expect(f.onMain(GOAL)).toContain('내 글')
  })
  it('작업 폴더까지 없어졌으면 까닭을 알리고, GitHub에서 PR을 닫은 뒤 버릴 수 있다', async () => {
    const w = await handed(); f.rows.delete(w.id); fs.renameSync(path.join(f.base, w.id), path.join(f.tmp, 'gone')); f.st.later += 3_600_000; await settle()
    f.st.checks = 'SUCCESS'; await a.writer.choose({ id: w.id, act: 'retry' }); await settle()
    expect((await writes())[0]).toMatchObject({ state: 'blocked', error: expect.stringContaining('작업 폴더가 없') })
    await expect(a.writer.choose({ id: w.id, act: 'drop' })).rejects.toThrow('GitHub에서 PR을 닫은 뒤')
    f.st.prs[0]!.state = 'closed'
    expect((await a.writer.choose({ id: w.id, act: 'drop' })).changed!.mine!.text).toContain('내 글'); expect(await writes()).toEqual([])
  })
})

describe('버리기', () => {
  it('막힌 PR을 버리면 쓴 글을 돌려준다', async () => {
    f.st.checks = 'FAILURE'; await save(GOAL, '첫 글', '내 글'); await settle()
    const r = await a.writer.choose({ id: (await writes())[0]!.id, act: 'drop' })
    expect(r.changed).toMatchObject({ text: expect.stringContaining('첫 글'), mine: { base: expect.stringContaining('첫 글'), text: expect.stringContaining('내 글') } })
  })
  it('올린 뒤 번호를 적기 전에 멈춘 PR도 닫고 버린다', async () => {
    f.st.checks = 'PENDING'; await save(GOAL, '첫 글', '내 글'); await settle()
    await restart({ state: 'opening', pr: null, pushed: null })
    await a.writer.choose({ id: (await writes())[0]!.id, act: 'drop' }); await f.work.openPrs!()
    expect(f.g(f.origin, 'branch', '--list', f.st.prs[0]!.branch).trim()).toBe('')
  })
  it('그사이 다른 곳에서 합쳤으면 버리지 않고 합친 것으로 적는다', async () => {
    f.st.checks = 'PENDING'; await save(GOAL, '첫 글', '내 글'); await settle()
    await f.work.merge(path.join(f.base, (await writes())[0]!.id), f.st.prs[0]!.branch)
    await expect(a.writer.choose({ id: (await writes())[0]!.id, act: 'drop' })).rejects.toThrow('이미 합쳤습니다')
    expect(await writes()).toMatchObject([{ state: 'merged', undo: true }])
  })
  it('다른 사람의 커밋이 있는 PR은 닫지 않고, GitHub에서 닫으라고 알린다', async () => {
    f.st.checks = 'PENDING'; await save(GOAL, '첫 글', '내 글'); await settle()
    const { branch } = f.st.prs[0]!, dir = path.join(f.tmp, 'other-hand')
    f.g(f.tmp, 'clone', '-q', '-b', branch, f.origin, dir); f.put(dir, 'src/a.ts', '2\n'); f.g(dir, 'commit', '-qam', 'x'); f.g(dir, 'push', '-q', 'origin', branch)
    const { id } = (await writes())[0]!
    await expect(a.writer.choose({ id, act: 'drop' })).rejects.toThrow('GitHub에서 PR을 닫은 뒤')
    f.st.prs[0]!.state = 'closed'; await a.writer.choose({ id, act: 'drop' }); expect(await writes()).toEqual([])
  })
})

describe('앱이 견준 결과를 적는 일은 사용자의 차례로 남지 않는다', () => {
  it('그새 글이 바뀌면 스스로 치우고, 사용자가 누른 것은 그대로 들어간다', async () => {
    f.st.checks = 'PENDING'
    await a.writer.compared(SPEC, undefined, 'c'.repeat(40), await f.text(a.docs, SPEC), '맞음'); await settle()
    const first = f.st.prs[0]!
    f.mainChanged(SPEC, f.onMain(SPEC).replace(/견줌:.*/, '견줌: 다른 줄')); fetch()
    await save(SPEC, '차례대로 한다', '내 방법이다'); f.st.checks = 'SUCCESS'; await settle(); await settle()
    expect(f.onMain(SPEC)).toContain('내 방법이다'); expect((await writes()).map((w) => w.state)).toEqual(['merged'])
    expect(f.g(f.origin, 'branch', '--list', first.branch).trim()).toBe('')
  })
  it('확인한 결과를 적는 일도 그새 그 조건이 바뀌면 스스로 치운다', async () => {
    f.st.checks = 'PENDING'
    const { id, sum } = (await a.docs.now(SPEC))!.doc!.spec!.conditions.list[0]!
    await a.writer.reviewed(SPEC, () => true, [{ id, sum, ok: true, text: '' }], []); await settle()
    expect(f.st.prs).toHaveLength(1)
    f.mainChanged(SPEC, f.onMain(SPEC).replace('C1. 하나', 'C1. 다른 하나')); fetch()
    await save(SPEC, '차례대로 한다', '내 방법이다'); f.st.checks = 'SUCCESS'; await settle(); await settle()
    expect(f.onMain(SPEC)).toContain('내 방법이다'); expect(f.onMain(SPEC)).not.toContain('앱이 연 확인 대화')
    expect((await writes()).map((w) => w.did)).toEqual([['save']])
  })
  it('닫지 못한 PR은 사이를 벌려 다시 닫으려 하고, GitHub에서 닫으면 치운다', async () => {
    f.st.checks = 'PENDING'
    await a.writer.compared(SPEC, undefined, 'c'.repeat(40), await f.text(a.docs, SPEC), '맞음'); await settle()
    const { branch } = f.st.prs[0]!, dir = path.join(f.tmp, 'c2')
    f.g(f.tmp, 'clone', '-q', '-b', branch, f.origin, dir); f.put(dir, 'src/a.ts', '2\n'); f.g(dir, 'commit', '-qam', 'x'); f.g(dir, 'push', '-q', 'origin', branch)
    f.mainChanged(SPEC, f.onMain(SPEC).replace(/견줌:.*/, '견줌: 다른 줄')); fetch()
    await save(SPEC, '차례대로 한다', '내 방법이다'); f.st.checks = 'SUCCESS'; await settle(); await settle()
    expect((await writes()).map((w) => w.state).sort()).toEqual(['changed', 'merged'])
    f.st.later += 40 * 60_000; await settle()
    const asked = vi.spyOn(f.work, 'checks')
    for (let i = 0; i < 5; i++) { f.st.later += 60_000; await settle() }
    expect(asked).not.toHaveBeenCalled()
    f.st.prs[0]!.state = 'closed'; f.st.later += 10 * 60_000; await settle()
    expect((await writes()).map((w) => w.state)).toEqual(['merged'])
  })
})

describe('버리는 사이', () => {
  it('1분마다 도는 일이 그 PR을 합치지 않는다', async () => {
    f.st.checks = 'PENDING'; await save(GOAL, '첫 글', '내 글'); await settle()
    const [w] = await writes(), real = f.work.checks, seen = await real(path.join(f.base, w!.id), f.st.prs[0]!.branch)
    let go = () => {}, started = () => {}
    const asking = new Promise<void>((r) => { started = r }), held = new Promise<void>((r) => { go = r })
    vi.spyOn(f.work, 'checks').mockImplementationOnce(async () => { started(); await held; return seen })
    const dropped = a.writer.choose({ id: w!.id, act: 'drop' })
    await asking; f.st.checks = 'SUCCESS'; await a.writer.pump()
    expect(f.st.prs[0]!.state).toBe('open'); go()
    expect((await dropped).changed!.mine!.text).toContain('내 글')
    expect(await writes()).toEqual([]); expect(f.onMain(GOAL)).toContain('첫 글')
  })
  it('닫지 못해 버리지 못한 일은 다시 이어서 본다', async () => {
    f.st.checks = 'PENDING'; await save(GOAL, '첫 글', '내 글'); await settle()
    vi.spyOn(f.work, 'checks').mockRejectedValueOnce(new Error('GitHub 502'))
    await expect(a.writer.choose({ id: (await writes())[0]!.id, act: 'drop' })).rejects.toThrow('502')
    f.st.checks = 'SUCCESS'; await settle(); expect(f.onMain(GOAL)).toContain('내 글')
  })
})

/** 상태마다 나가는 길. 앱이 새 상태를 더하면 이 표에 없어 떨어진다. pr = GitHub에 PR이 있는 일 */
const EXITS: Record<AppDocWrite['state'], { chat: (null | 'alive' | 'gone')[]; pr: boolean[] }> = {
  queued: { chat: [null, 'alive', 'gone'], pr: [false, true] }, opening: { chat: [null, 'alive', 'gone'], pr: [false, true] }, waiting: { chat: [null, 'alive', 'gone'], pr: [false, true] },
  briefing: { chat: [null, 'alive', 'gone'], pr: [true] }, blocked: { chat: [null, 'alive', 'gone'], pr: [false, true] }, changed: { chat: [null, 'alive', 'gone'], pr: [false, true] },
  told: { chat: [null, 'alive', 'gone'], pr: [false] }, merged: { chat: [null, 'alive', 'gone'], pr: [true] },
}
describe('어느 상태로 적혀 있어도, 앱을 다시 켠 뒤 나갈 수 있고 그 글을 다시 저장할 수 있다', () => {
  it('표에 모든 상태가 있다', () => expect(Object.keys(EXITS).sort()).toEqual([...AppDocWrite.shape.state.options].sort()))
  for (const [state, { chat, pr }] of Object.entries(EXITS)) it(state, async () => {
    for (const c of chat) for (const p of pr) {
      f.clean(); f = fixture(); a = f.start()
      f.st.checks = 'PENDING'; f.st.down = !p
      await save(GOAL, '첫 글', '내 글'); await settle()
      if (c === 'alive') f.rows.set('c1', { id: 'c1', state: 'idle', items: [] })
      await restart({ state, chat: c && 'c1' }); f.st.down = false
      for (let i = 0; i < 2; i++) { f.st.later += 3_600_000; await settle() }
      const at = `${state} · ${c} · PR ${p}`, [w] = await writes()
      if (w && w.state !== 'merged') await a.writer.choose({ id: w.id, act: 'drop' })
      expect((await writes()).filter((x) => x.state !== 'merged'), at).toEqual([])
      f.st.checks = 'SUCCESS'; f.st.later += 1000
      expect((await save(GOAL, '마지막 줄', '끝 줄')).write, at).not.toBeNull()
      await settle(); await settle(); expect(f.onMain(GOAL), at).toContain('끝 줄')
    }
  }, 200_000)
})
