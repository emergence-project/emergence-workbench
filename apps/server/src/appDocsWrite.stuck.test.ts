// 고친 글이 어느 상태에서도 멈추지 않는다: 상태마다 나가는 길이 있다 (명세 133 PR 5). GitHub는 가짜이고 origin은 임시 폴더다 (appDocsWrite.fixture.ts)
import fs from 'node:fs'
import path from 'node:path'
import { askRules, denyWritePaths, FIXED_PROTECTED, protectedPaths } from '@rw/core'
import { AppDocWrite } from '@rw/core/contract/appDocs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { digest, guardDocs, UNLOCKED_TITLE } from './appDocsJob.js'
import { DAY, fixture, GOAL, RULES, SPEC, type Fixture } from './appDocsWrite.fixture.js'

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

describe('다시 시도 (12/28): 떨어진 검사를 다시 돌린다', () => {
  const reruns = () => f.st.calls.filter((c) => c[1] === 'rerun')
  const blocked = async () => { f.st.checks = 'FAILURE'; await save(GOAL, '첫 글', '내 글'); await settle(); const [w] = await writes(); expect(w!.state).toBe('blocked'); return w! }
  it('화면의 단추: 한 번만 다시 돌리고, GitHub가 앞의 실패를 답하는 동안 다시 막지 않으며, 통과하면 합친다', async () => {
    const w = await blocked(); expect(reruns()).toEqual([])
    await a.writer.choose({ id: w.id, act: 'retry' }); await settle(); await settle()
    expect(reruns()).toEqual([['run', 'rerun', '55', '--failed']]); expect((await writes())[0]).toMatchObject({ state: 'waiting', error: null })
    f.st.checks = 'PENDING'; f.st.later += 60_000; await settle()
    f.st.checks = 'SUCCESS'; await settle(); expect(f.onMain(GOAL)).toContain('내 글'); expect(reruns()).toHaveLength(1)
  })
  it('다시 돌려도 떨어지면 다시 막히고, 저절로 또 돌리지 않는다', async () => {
    const w = await blocked()
    await a.writer.choose({ id: w.id, act: 'retry' }); await settle()
    f.st.later += 3 * 60_000; await settle(); await settle()
    expect((await writes())[0]).toMatchObject({ state: 'blocked', error: expect.stringContaining('check') }); expect(reruns()).toHaveLength(1)
  })
  it('다시 돌리지 못하면 까닭과 함께 막힌 채로 둔다', async () => {
    const w = await blocked(); f.st.noRerun = 'run too old'
    await a.writer.choose({ id: w.id, act: 'retry' }); await settle()
    expect((await writes())[0]).toMatchObject({ state: 'blocked', error: expect.stringContaining('run too old') })
  })
  it('에이전트는 번호로 막힌 PR만 다시 시도한다. 없는 PR · 막히지 않은 PR · 맡긴 PR · 잠금 PR은 거절한다', async () => {
    const w = await blocked(), number = w.pr!.number
    await expect(a.writer.retryPr(1)).rejects.toThrow('앱 문서에서 연 PR이 아닙니다')
    expect(await a.writer.retryPr(number)).toMatchObject({ number, state: 'waiting', error: null, rerun: true }); expect(reruns()).toHaveLength(1)
    await expect(a.writer.retryPr(number)).rejects.toThrow('막힌 PR이 아닙니다')
    f.st.later += 3 * 60_000; await settle(); await a.writer.choose({ id: w.id, act: 'hand' })
    await expect(a.writer.retryPr(number)).rejects.toThrow('다른 대화가 맡은')
    expect(reruns()).toHaveLength(1)
  })
  it('에이전트가 다시 시도해도 고위험 글은 저절로 합치지 않는다', async () => {
    f.st.checks = 'FAILURE'; await save(RULES, 'keep this line', 'x'); await settle()
    const number = (await writes())[0]!.pr!.number
    await a.writer.retryPr(number); f.st.checks = 'SUCCESS'; await settle()
    expect((await writes())[0]!.state).toBe('briefing'); expect(f.st.prs[0]!.state).toBe('open')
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

describe('글마다의 「잠금」 스위치 (12/25)', () => {
  const NOTE = '.agents/notes/a.md', TODAY = 'docs/about/home/a.md', FORM = '.agents/forms/answer.md', JSON_FILE = '.claude/settings.json'
  const list = `# Rules\n\n- **Never changed without permission.** x\n  - guides: ${[...FIXED_PROTECTED, FORM].map((p) => `\`${p}\``).join(', ')}\n  - other words\n\nkeep this line\n`
  const settings = (paths: string[]) => `${JSON.stringify({ permissions: { ask: askRules(paths) }, sandbox: { enabled: true, filesystem: { denyWrite: denyWritePaths(paths, [], []) } } }, null, 2)}\n`
  const ROW = '  - Texts the user locked one by one on the app docs screen: '
  beforeEach(() => { f.clean(); f = fixture({ [RULES]: list, [JSON_FILE]: settings(protectedPaths(list)), [FORM]: '# 답\n' }); a = f.start() })
  const titleOfLock = (did: 'lock' | 'unlock') => `앱 문서: 「기록」 ${did === 'lock' ? '잠금' : UNLOCKED_TITLE}`
  const press = (p: string, on: boolean) => a.writer.do({ op: 'lock', path: p, on })
  const locks = async () => (await a.docs.list()).locks!
  const diff = (branch: string, file: string) => f.g(f.origin, 'diff', '-U0', `main...${branch}`, '--', file).split('\n').filter((l) => /^[-+](?![-+]{2})/.test(l))
  const matches = () => expect(JSON.parse(f.onMain(JSON_FILE)).permissions.ask).toEqual(askRules(protectedPaths(f.onMain(RULES))))

  it('잠그면 목록에 한 줄만 더한 PR을 열고, 검사가 통과하면 저절로 합친다. 그때까지 목록은 그대로다', async () => {
    f.st.checks = 'PENDING'
    expect((await press(NOTE, true)).write).toMatchObject({ path: RULES, did: ['lock'], state: 'opening', lock: { on: true, paths: [NOTE], landed: false }, undo: false })
    await settle()
    const pr = f.st.prs[0]!
    expect(pr.title).toBe('앱 문서: 「기록」 잠금')
    expect(pr.body).toMatch(new RegExp(`^허락: ${DAY} 사용자가 앱에서 「잠금」 스위치를 켬: \`${NOTE}\`$`, 'm'))
    expect(pr.body).toMatch(/^High-risk area: \.agents\/rules\/development\.md$/m)
    expect(f.g(f.origin, 'diff', '--name-only', `main...${pr.branch}`).trim().split('\n').sort()).toEqual([RULES, JSON_FILE])
    expect(diff(pr.branch, RULES)).toEqual([`+${ROW}\`${NOTE}\``])
    expect(await locks()).not.toContain(NOTE)
    expect((await writes())[0]).toMatchObject({ state: 'waiting', lock: { landed: false } })
    f.st.checks = 'SUCCESS'; await settle()
    expect(pr.state).toBe('merged'); matches()
    expect(f.onMain(RULES)).toBe(list.replace('  - other words', `${ROW}\`${NOTE}\`\n  - other words`))
    expect(await locks()).toContain(NOTE)
    expect((await writes())[0]).toMatchObject({ state: 'merged', undo: false, lock: { landed: true } })
    await expect(press(NOTE, true)).rejects.toThrow('이미 잠긴')
  })
  it('푸는 PR은 한 줄만 바꾸고, 어느 길로도 앱이 합치지 않는다. 사용자가 GitHub에서 합치면 끝난다', async () => {
    const w = (await press(FORM, false)).write!
    await settle(); await settle()
    const pr = f.st.prs[0]!
    expect(diff(pr.branch, RULES)).toEqual([expect.stringMatching(/^-.*answer\.md`$/), expect.not.stringContaining('answer.md')])
    expect((await writes())[0]).toMatchObject({ state: 'briefing', did: ['unlock'] })
    expect(f.st.calls.filter((c) => c.includes('merge') || c.includes('--auto'))).toEqual([])
    const guard = guardDocs(f.work, a.writer.held, a.writer.keep), dir = `${f.base}/${w.id}`
    await expect(guard.merge(dir, pr.branch, { riskOk: f.g(f.origin, 'rev-parse', pr.branch).trim() })).rejects.toThrow('GitHub에서 합칩니다')
    await expect(a.writer.choose({ id: w.id, act: 'hand' })).rejects.toThrow('맡길 PR이 없습니다')
    expect(pr.state).toBe('open'); expect(await locks()).toContain(FORM)
    // 사용자가 GitHub에서 합쳤다
    f.g(f.root, 'fetch', '-q', 'origin')
    await f.work.merge(dir, pr.branch, { riskOk: f.g(f.origin, 'rev-parse', pr.branch).trim() })
    await settle()
    expect(await locks()).not.toContain(FORM); matches()
    expect((await writes())[0]).toMatchObject({ state: 'merged', lock: { landed: true } })
  })
  it('고정된 글 · 폴더째 잠긴 글 · 꼴이 이상한 목록은 까닭과 함께 거절하고 PR을 열지 않는다', async () => {
    for (const on of [true, false]) {
      await expect(press('AGENTS.md', on)).rejects.toThrow('코드에 고정된')
      await expect(press(GOAL, on)).rejects.toThrow('.agents/goals/ 폴더째')
    }
    await expect(press(NOTE, false)).rejects.toThrow('이미 잠기지 않은')
    await expect(press('docs/none.md', true)).rejects.toThrow('없는 글')
    f.mainChanged(RULES, list.replace('- **Never', '- **Not')); fetch()
    await expect(press(NOTE, true)).rejects.toThrow('목록')
    expect(await writes()).toEqual([]); expect(f.st.prs).toEqual([])
  })
  it('누른 뒤 main의 목록이 바뀌었으면 새 목록에 넣고, 이미 그렇게 바뀌었으면 PR을 열지 않는다', async () => {
    const other = list.replace('guides:', 'guide texts:').replace('keep this line', 'changed line')
    f.mainChanged(RULES, other)
    await press(NOTE, true); await settle()
    expect(f.onMain(RULES)).toBe(other.replace('  - other words', `${ROW}\`${NOTE}\`\n  - other words`)); matches()
    f.mainChanged(RULES, f.onMain(RULES).replace(`\`${NOTE}\``, `\`${NOTE}\`, \`${TODAY}\``))
    await press(TODAY, true); await settle()
    expect(await writes()).toHaveLength(1); expect(f.st.prs).toHaveLength(1)
  })
  it('같은 쪽은 한 PR에 더하고, 다른 쪽과 목록의 글을 고치는 일은 끝날 때까지 거절한다', async () => {
    f.st.checks = 'PENDING'
    await press(NOTE, true); await settle(); await press(TODAY, true); await settle()
    expect(f.st.prs).toHaveLength(1)
    expect(diff(f.st.prs[0]!.branch, RULES)).toEqual([`+${ROW}\`${NOTE}\`, \`${TODAY}\``])
    expect((await press(NOTE, true)).write).toMatchObject({ lock: { paths: [NOTE, TODAY] } })
    await expect(press(NOTE, false)).rejects.toThrow('아직 바뀌는 중')
    await expect(press(FORM, false)).rejects.toThrow('아직 바뀌는 중')
    await expect(save(RULES, 'keep this line', 'x')).rejects.toThrow('끝나지 않았습니다')
    f.st.checks = 'SUCCESS'; await settle(); matches()
    expect(await locks()).toEqual(expect.arrayContaining([NOTE, TODAY]))
    // 거꾸로도: 목록의 글을 고치는 PR이 열려 있으면 잠금을 바꾸지 않는다
    f.st.checks = 'PENDING'; await save(RULES, 'keep this line', 'x')
    await expect(press(FORM, false)).rejects.toThrow('끝나지 않았습니다')
  })
  it('막히면 까닭이 남고, 다시 시도하면 앞의 PR을 닫고 지금 목록에서 새로 연다. 버리면 닫는다', async () => {
    f.st.conflict = true
    const w = (await press(NOTE, true)).write!
    await settle()
    expect((await writes())[0]).toMatchObject({ state: 'blocked', error: expect.stringContaining('부딪혀') })
    f.st.conflict = false; f.mainChanged(RULES, list.replace('keep this line', 'changed line'))
    expect((await a.writer.choose({ id: w.id, act: 'retry' })).write).toMatchObject({ state: 'opening', lock: { on: true, paths: [NOTE] } })
    await settle()
    expect(f.st.prs.map((p) => p.state)).toEqual(['closed', 'merged']); expect(f.onMain(RULES)).toContain('changed line'); matches()
    f.st.checks = 'FAILURE'
    const off = (await press(FORM, false)).write!
    await settle(); await expect(a.writer.retryPr((await writes()).find((x) => x.id === off.id)!.pr!.number)).rejects.toThrow('사용자가 화면에서만')
    expect((await writes()).find((x) => x.id === off.id)).toMatchObject({ state: 'blocked', error: expect.stringContaining('check') })
    expect(await a.writer.choose({ id: off.id, act: 'drop' })).toEqual({ write: null, changed: null })
    f.st.checks = 'SUCCESS'; await settle()
    expect(f.onMain(RULES)).toContain(FORM)
  })
  it('설정 파일을 읽지 못하면 올리지 않고 막힘으로 알리며, 앱을 다시 켜도 이어 한다', async () => {
    f.mainChanged(JSON_FILE, '{}\n')
    await press(NOTE, true); await settle()
    expect((await writes())[0]).toMatchObject({ state: 'blocked', error: expect.stringContaining('settings.json') }); expect(f.st.prs).toEqual([])
    f.mainChanged(JSON_FILE, settings(protectedPaths(list)))
    await restart(); await a.writer.choose({ id: (await writes())[0]!.id, act: 'retry' }); await settle()
    expect(await locks()).toContain(NOTE)
  })
  it('앱이 만든 두 글이 아닌 것이 그 PR에 있으면 잠그는 PR도 저절로 합치지 않는다', async () => {
    f.st.checks = 'PENDING'
    const w = (await press(NOTE, true)).write!, dir = `${f.base}/${w.id}`
    await settle()
    f.put(dir, RULES, list.replace(`, \`${FORM}\``, '')); f.g(dir, 'commit', '-qam', 'x'); f.g(dir, 'push', '-q', 'origin', `HEAD:${f.st.prs[0]!.branch}`)
    f.st.checks = 'SUCCESS'; await settle()
    expect((await writes())[0]!.state).toBe('briefing'); expect(f.st.prs[0]!.state).toBe('open')
  })
  it('적어 둔 기록이 브랜치와 같아도, main에서 다시 만든 두 글과 다르면 저절로 합치지 않는다. 고위험으로 보이지 않아도 견준다', async () => {
    for (const [at, change] of [['목록', { [RULES]: 'keep this line' }], ['설정', { [JSON_FILE]: '"enabled": true' }], ['다른 글', { [NOTE]: '# 기록' }]] as const) for (const risky of [true, false]) {
      f.clean(); f = fixture({ [RULES]: list, [JSON_FILE]: settings(protectedPaths(list)), [FORM]: '# 답\n' }); a = f.start()
      f.st.checks = 'PENDING'
      const w = (await press(TODAY, true)).write!, dir = `${f.base}/${w.id}`
      await settle(); await a.writer.idle()
      const store: { jobs: { files: Record<string, { before: string; after: string }>; pushed: string }[] } = JSON.parse(fs.readFileSync(path.join(f.config, FILE), 'utf8')), job = store.jobs[0]!
      for (const [p, from] of Object.entries(change)) {
        const before = fs.readFileSync(path.join(dir, p), 'utf8'), after = before.replace(from, `${from} `)
        expect(after, at).not.toBe(before)
        f.put(dir, p, after); job.files[p] = { before: job.files[p]?.before ?? before, after }
      }
      job.pushed = digest(job as unknown as Parameters<typeof digest>[0])
      f.g(dir, 'commit', '-qam', 'x'); f.g(dir, 'push', '-q', 'origin', `HEAD:${f.st.prs[0]!.branch}`)
      f.put(f.config, FILE, JSON.stringify(store)); a = f.start()
      if (!risky) vi.spyOn(f.work, 'risk').mockResolvedValue(undefined)
      f.st.checks = 'SUCCESS'; await settle(); await settle()
      expect((await writes())[0]!.state, at).toBe('briefing'); expect(f.st.prs[0]!.state, at).toBe('open')
    }
  }, 120_000)
  it('풀기를 기다리는 사이 글을 다시 열면 GitHub를 한 번 보고, 합쳤으면 끝낸다. 잇따라 열면 묻지 않는다', async () => {
    const { id } = (await press(FORM, false)).write!, look = () => a.writer.choose({ id, act: 'retry' })
    await settle(); await settle()
    f.st.later += 40 * 60_000
    const before = f.st.calls.length
    expect((await look()).write).toMatchObject({ id, state: 'briefing' })
    const once = f.st.calls.length; expect(once).toBeGreaterThan(before)
    await look(); await a.writer.idle(); expect(f.st.calls).toHaveLength(once); expect(f.st.prs).toHaveLength(1)
    const pr = f.st.prs[0]!
    await f.work.merge(`${f.base}/${id}`, pr.branch, { riskOk: f.g(f.origin, 'rev-parse', pr.branch).trim() })
    f.st.later += 60_000
    expect((await look()).write).toMatchObject({ state: 'merged' }); await settle()
    expect(await locks()).not.toContain(FORM)
  })
  it('일의 기록이 없어도 푸는 PR은 제목으로 알아보고 앱이 합치지 않는다', async () => {
    const merge = vi.fn(async () => ({ number: 1, sha: 'a' })), pr = (branch: string, title: string) => ({ branch, title, number: 1, url: '', draft: false, created: '', updated: '', files: [] })
    const guard = guardDocs({ ...f.work, merge, openPrs: async () => [pr('a', titleOfLock('unlock')), pr('b', titleOfLock('lock')), pr('c', '잠금을 풂')] }, async () => null, () => undefined)
    await expect(guard.merge('', 'a', { riskOk: 'x' })).rejects.toThrow('GitHub에서 합칩니다')
    await guard.merge('', 'b'); await guard.merge('', 'c'); expect(merge).toHaveBeenCalledTimes(2)
  })
  it('설정이 목록과 이미 다르면 다른 줄을 맞추지 않고, 올리지 않은 채 까닭을 알린다', async () => {
    f.mainChanged(JSON_FILE, settings(protectedPaths(list).filter((p) => p !== FORM)))
    await press(NOTE, true); await settle()
    expect((await writes())[0]).toMatchObject({ state: 'blocked', error: expect.stringContaining('이미 달라') }); expect(f.st.prs).toEqual([])
  })
  it('main과 도는 앱의 목록이 다른 글만 알린다', async () => {
    const later = async () => (await a.docs.list()).docs.filter((d) => d.lockLater).map((d) => d.path)
    expect(await later()).toEqual([])
    f.st.running = [...protectedPaths(list).filter((p) => p !== FORM), NOTE]
    expect((await later()).sort()).toEqual([FORM, NOTE].sort())
  })
})
