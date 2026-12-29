// 말로 맡긴 고침 · 여파 · 승인하기 전의 견줌 (명세 133 PR 5)
import fs from 'node:fs'
import path from 'node:path'
import { comparedSum, compareDoc, specCompare } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sha256 } from './appDocsApproval.js'
import { appDocsChecker } from './appDocsCheck.js'
import { DAY, COMPARED, fixture, GOAL, SPEC, specText, type Fixture } from './appDocsWrite.fixture.js'

vi.setConfig({ testTimeout: 30_000 })
let f: Fixture, a: ReturnType<Fixture['start']>
beforeEach(() => { f = fixture(); a = f.start() })
afterEach(async () => { await a.writer.idle(); f.clean() })
const settle = async () => { await a.writer.pump(); await a.writer.idle() }
const block = (p: string, find: string, put: string) => `FILE: ${p}\n<<<<<<< SEARCH\n${find}\n=======\n${put}\n>>>>>>> REPLACE\n`
const IMPACT = 'IMPACT:\n함께 고친 글이 없습니다.\nEND OF ANSWER'
const tip = () => f.g(f.origin, 'for-each-ref', '--format=%(refname) %(objectname)')

describe('말로 맡긴 고침', () => {
  const ask = (path = 'AGENTS.md', words = '「한 줄」을 「두 줄」로') => a.checker.start({ kind: 'words', path, words })
  const one = () => a.checker.rows().find((r) => r.kind === 'words')
  it('읽기만인 대화에 묻고, 승인하기 전에는 파일도 PR도 생기지 않는다', async () => {
    const before = tip(), r = await ask()
    expect(f.made[0]).toMatchObject({ rid: '_app', write: 'read' }); expect(f.links).toEqual([{ openedBy: { kind: 'user' } }])
    expect(r).toMatchObject({ state: 'running', words: '「한 줄」을 「두 줄」로' })
    f.answer(r.chat!, `${block('AGENTS.md', '한 줄', '두 줄')}${IMPACT}`)
    await a.checker.collect(); await settle()
    expect(one()).toMatchObject({ state: 'done', impact: '함께 고친 글이 없습니다.', files: [{ path: 'AGENTS.md', before: '# 지침\n\n한 줄\n', after: '# 지침\n\n두 줄\n' }] })
    expect(tip()).toBe(before); expect(f.st.prs).toHaveLength(0)
    expect(await f.text(a.docs, 'AGENTS.md')).toContain('한 줄')
  })
  it('승인하면 함께 고친 글까지 한 PR로 열고, 허락 줄에 사용자의 말과 날짜를 적는다', async () => {
    f.st.checks = 'PENDING'
    const r = await ask()
    f.answer(r.chat!, `${block('AGENTS.md', '한 줄', '두 줄')}${block('.agents/decisions.md', '- **D1.** 하나', '- **D1.** 둘')}${IMPACT}`)
    await a.checker.collect()
    expect((await a.checker.approve(r.id)).write).toMatchObject({ did: ['words'], files: ['AGENTS.md', '.agents/decisions.md'] })
    await settle()
    expect(f.g(f.origin, 'diff', '--name-only', `main...${f.st.prs[0]!.branch}`).trim().split('\n').sort()).toEqual(['.agents/decisions.md', 'AGENTS.md'])
    expect(f.st.prs[0]!.body).toMatch(/^허락: 사용자의 말 「「한 줄」을 「두 줄」로」 · 2026-12-25 앱에서 「승인」 단추를 누름$/m)
    await expect(a.checker.approve(r.id)).rejects.toThrow('찾지 못했습니다')
  })
  it('질문에만 답했으면 바꿀 곳이 없어도 끝난 일이고, 승인할 것이 없다 (명세 177)', async () => {
    const r = await ask('AGENTS.md', '왜 한 줄인가요?')
    f.answer(r.chat!, `ANSWER:\n짧게 읽으려고 정했습니다.\n${IMPACT}`)
    await a.checker.collect()
    expect(one()).toMatchObject({ state: 'done', files: [], impact: expect.stringMatching(/^짧게 읽으려고 정했습니다\.\n\n함께/) })
    await expect(a.checker.approve(r.id)).rejects.toThrow()
    const both = await ask()
    f.answer(both.chat!, `ANSWER:\n그렇습니다.\n${block('AGENTS.md', '한 줄', '두 줄')}${IMPACT}`)
    await a.checker.collect()
    expect(a.checker.rows().find((x) => x.id === both.id)).toMatchObject({ state: 'done', files: [{ path: 'AGENTS.md' }], impact: '그렇습니다.\n\n함께 고친 글이 없습니다.' })
  })
  it('답이 잘렸거나, 찾는 글이 없거나, 고칠 수 없는 글을 함께 고치면 실패로 알린다', async () => {
    for (const [said, why] of [[block('AGENTS.md', '한 줄', '두 줄'), '끝까지'], [`${block('AGENTS.md', '없는 줄', 'x')}${IMPACT}`, '찾지 못했습니다'], [`${block('AGENTS.md', '한 줄', 'x')}${block('src/a.ts', '1', '2')}${IMPACT}`, 'src/a.ts'],
      [`${block('AGENTS.md', '한 줄', 'x')}${block('../x.md', '1', '2')}${IMPACT}`, '../x.md'], [`${block('AGENTS.md', '한 줄', 'x')}${block('.agents/notes/a.md', '기록', 'x')}${IMPACT}`, '읽기만'], [IMPACT, '함께 고친 글이 없습니다']] as const) {
      const r = await ask()
      f.answer(r.chat!, said); await a.checker.collect()
      expect(a.checker.rows().find((x) => x.id === r.id), why).toMatchObject({ state: 'failed', error: expect.stringContaining(why) })
      await expect(a.checker.approve(r.id)).rejects.toThrow()
    }
  })
  it('그새 글이 바뀌었으면 승인해도 열지 않고 지금 글을 준다', async () => {
    const r = await ask()
    f.answer(r.chat!, `${block('AGENTS.md', '한 줄', '두 줄')}${IMPACT}`); await a.checker.collect()
    f.mainChanged('AGENTS.md', '# 지침\n\n한 줄\n남의 줄\n'); f.g(f.root, 'fetch', '-q', 'origin')
    expect(await a.checker.approve(r.id)).toMatchObject({ write: null, changed: { text: '# 지침\n\n한 줄\n남의 줄\n' } })
  })
  it('에이전트가 낸 글로는 승인 칸을 바꾸지 못한다', async () => {
    const r = await ask(SPEC, '승인으로 바꿔')
    f.answer(r.chat!, `${block(SPEC, '승인 전.', '2026-12-25 사용자: 「승인」')}${IMPACT}`); await a.checker.collect()
    await expect(a.checker.approve(r.id)).rejects.toThrow('「승인」 단추로만')
  })
  it.each([
    ['승인 줄의 커밋', '글 `aaaaaaaaaaaa`', '글 `bbbbbbbbbbbb`'], ['승인 줄 아래의 글', '앞의 말', '바꾼 말'], ['견줌 줄', '· 맞음', '· 맞음 (다시 봄)'],
    ['고침 줄', '사용자가 앱에서 직접 고침', '사용자가 앱에서 직접 고침\n고침: 2026-12-25 · 목표 · 사용자가 앱에서 직접 고침'], ['승인 앞에 새 승인 칸', '**방법.**', '**승인.** 2026-12-25\n\n**방법.**'],
  ])('함께 고친 글에서도 승인 칸 · 견줌 줄 · 고침 줄은 바꾸지 못한다: %s', async (_n, find, put) => {
    f.mainChanged(SPEC, specText('2026-12-24 앱에서 「승인」 단추를 누름 · 글 `aaaaaaaaaaaa`.\n\n앞의 말', { compare: `${COMPARED}\n\n고침: 2026-12-24 · 목표 · 사용자가 앱에서 직접 고침` })); f.g(f.root, 'fetch', '-q', 'origin')
    const r = await ask()
    f.answer(r.chat!, `${block('AGENTS.md', '한 줄', '두 줄')}${block(SPEC, find, put)}${IMPACT}`); await a.checker.collect()
    expect(one()!.state).toBe('done')
    await expect(a.checker.approve(r.id)).rejects.toThrow('「승인」 단추로만')
    await settle(); expect(f.st.prs).toHaveLength(0)
  })
  it('함께 고친 명세의 다섯 칸을 승인하면 그 저장도 승인으로 센다', async () => {
    await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await settle()
    const r = await ask()
    f.answer(r.chat!, `${block('AGENTS.md', '한 줄', '두 줄')}${block(SPEC, 'C1. 하나', 'C1. 둘')}${IMPACT}`); await a.checker.collect()
    await a.checker.approve(r.id); await settle(); await settle()
    expect(f.onMain(SPEC)).toMatch(/^고침: 2026-12-25 · 완료 조건 · 사용자가 말로/m)
    expect((await a.docs.now(SPEC))!.doc!.spec).toMatchObject({ approved: true, changedSections: [] })
  })
  it('읽기만인 글과 공개하지 않을 말은 맡기지 않는다', async () => {
    await expect(ask('.agents/notes/a.md')).rejects.toThrow('읽기만')
    await expect(ask('AGENTS.md', '/Users/someone/x를 봐')).rejects.toThrow('공개 저장소')
    expect(f.made).toHaveLength(0)
  })
})

it('여파: 물은 글의 해시를 함께 주어, 글을 또 고치면 다르다', async () => {
  const text = await f.text(a.docs, GOAL), body = text.replace('첫 글', '새 글')
  const r = await a.checker.start({ kind: 'impact', path: GOAL, hash: sha256(text), body })
  expect(f.made[0]).toMatchObject({ write: 'read', text: expect.stringContaining('+ **비전.** 새 글') }); expect(f.links).toEqual([{ openedBy: { kind: 'user' } }])
  f.answer(r.chat!, `IMPACT:\n결정 D1과 부딪힙니다.\nEND OF ANSWER`); await a.checker.collect()
  expect(a.checker.rows()[0]).toMatchObject({ state: 'done', hash: sha256(body), impact: '결정 D1과 부딪힙니다.' })
  expect(f.st.prs).toHaveLength(0)
})

describe('승인하기 전의 견줌', () => {
  const spec = async () => (await a.docs.now(SPEC))!.doc!.spec!
  beforeEach(() => { f.mainChanged(SPEC, specText()); f.g(f.root, 'fetch', '-q', 'origin') })
  it('승인을 청한 명세마다 견주는 대화 하나를 열고, 결과를 적은 뒤에만 승인 기다림이 된다', async () => {
    expect(await spec()).toMatchObject({ state: '작성 중', asks: true, compare: null })
    await a.checker.tick(); await a.checker.tick()
    expect(f.made).toHaveLength(1)
    expect(f.made[0]).toMatchObject({ write: 'read' })
    f.answer('made-1', '모두 읽었습니다.\nRESULT: 맞음\nEND OF ANSWER'); await a.checker.tick()
    expect((await spec()).state).toBe('승인 기다림')
    await settle(); await settle()
    const text = f.onMain(SPEC), commit = f.g(f.origin, 'rev-parse', 'main~1').trim()
    expect(specCompare(text)).toEqual({ date: DAY, commit, sum: comparedSum(text), ok: true, text: '맞음' })
    expect((await spec()).state).toBe('승인 기다림')
    await a.checker.tick(); expect(f.made).toHaveLength(1)
    // 견준 뒤 자세한 글이 바뀌면 다시 견준다
    f.mainChanged(SPEC, text.replace('차례대로', '거꾸로')); f.g(f.root, 'fetch', '-q', 'origin')
    expect((await spec()).state).toBe('작성 중')
    await a.checker.tick(); expect(f.made).toHaveLength(2)
  })
  it('빠진 것이 있으면 결과만 적고 승인 기다림이 되지 않는다', async () => {
    await a.checker.tick()
    f.answer('made-1', 'RESULT: 빠짐 — 고위험 파일이 적혀 있지 않습니다\nEND OF ANSWER'); await a.checker.tick()
    expect(await spec()).toMatchObject({ state: '작성 중', compare: { ok: false, text: '빠짐 — 고위험 파일이 적혀 있지 않습니다' } })
  })
  it('네 칸이 다 없으면 견주지 않는다. 고위험 · 잠긴 파일은 앱이 읽어 준다', async () => {
    f.mainChanged(SPEC, specText().replace('- **위험.** 없음.\n', '')); f.g(f.root, 'fetch', '-q', 'origin')
    expect((await spec()).gaps).toEqual(['위험'])
    await a.checker.tick(); expect(f.made).toHaveLength(0)
    expect((await a.docs.list()).docs.find((d) => d.path === SPEC)!.risk).toEqual(['AGENTS.md', 'apps/server/src/highRisk.ts'])
  })
  const SECOND = '.agents/specs/6-second.md', DONE = 'RESULT: 맞음\nEND OF ANSWER'
  const rows = () => a.checker.rows().filter((r) => r.kind === 'compare')
  const wait = (min: number) => { f.st.later += min * 60_000 }
  it('바뀐 것이 없으면 목록을 다시 만들지 않고, main이나 대화의 초안이 바뀌면 본다', async () => {
    f.mainChanged(SPEC, specText('승인 전.', { compare: COMPARED })); f.g(f.root, 'fetch', '-q', 'origin')
    const dir = path.join(f.base, 'c1'), DRAFT = '.agents/specs/7-draft.md', prs = vi.spyOn(a.docs, 'prsOn')
    f.g(f.tmp, 'clone', '-q', f.origin, dir)
    const list = vi.spyOn(a.docs, 'list')
    const lists = async () => { list.mockClear(); for (let i = 0; i < 3; i++) { wait(1); await a.writer.pump(); await a.checker.tick() } return list.mock.calls.length }
    await a.checker.tick(); expect(await lists()).toBe(0); expect(prs).not.toHaveBeenCalled()
    f.mainChanged('src/a.ts', '2\n'); f.g(f.root, 'fetch', '-q', 'origin')
    expect(await lists()).toBe(1)
    // 커밋하지 않은 초안은 견주지 않는다. 커밋하면 글이 그대로여도 본다
    f.put(dir, DRAFT, specText()); f.g(dir, 'add', '-A'); a = f.start(); await a.checker.tick(); expect(f.made).toHaveLength(0)
    f.g(dir, 'commit', '-qm', '초안'); await a.checker.tick(); expect(f.made).toHaveLength(1)
  })
  it('결과를 적지 못하면 실패로 남기고 다른 명세를 이어서 견준다. 답은 두고 적기만 다시 한다', async () => {
    f.mainChanged(SECOND, specText()); f.g(f.root, 'fetch', '-q', 'origin')
    await a.checker.tick()
    const put = vi.spyOn(a.writer, 'compared').mockRejectedValueOnce(new Error('적을 수 없음'))
    f.answer('made-1', DONE); await a.checker.tick()
    expect(rows().find((r) => r.path === SPEC)).toMatchObject({ state: 'failed', error: expect.stringContaining('적을 수 없음') })
    expect(f.made).toHaveLength(2)
    f.answer('made-2', DONE); await a.checker.tick(); await settle()
    wait(11); await a.checker.tick()
    expect(put).toHaveBeenCalledTimes(3); expect(f.made).toHaveLength(2)
    expect((await spec()).state).toBe('승인 기다림')
  })
  it('적은 줄이 글에 들어가지 못하고 치워졌으면 묻지 않고 적기만 다시 한다. 두 번까지만 한다', async () => {
    // 답을 전할 대화도 열린다: 견주는 대화만 센다
    const asks = () => f.made.filter((m) => m.write === 'read').length
    f.st.checks = 'PENDING'
    await a.checker.tick(); f.answer('made-1', DONE); await a.checker.tick(); await settle()
    // 견줌 줄이 들어갈 자리를 다른 사람이 고쳤고, 그 위에 사용자가 답했다: 앞의 견줌은 치워진다
    f.mainChanged(SPEC, f.onMain(SPEC).replace('승인 전.\n', '승인 전.\n\n조각마다 받는다.\n')); f.g(f.root, 'fetch', '-q', 'origin')
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); f.st.checks = 'SUCCESS'; await settle(); await settle()
    expect(f.onMain(SPEC)).not.toContain('견줌:'); expect((await spec()).state).toBe('작성 중')
    wait(11); await a.checker.tick(); await settle(); await settle()
    expect(asks()).toBe(1); expect(f.onMain(SPEC)).toContain('견줌:'); expect((await spec()).state).toBe('승인 기다림')
    const put = vi.spyOn(a.writer, 'compared')
    for (let i = 0; i < 4; i++) {
      f.mainChanged(SPEC, `${f.onMain(SPEC).replace(/\n견줌:.*/, '')}\n`); f.g(f.root, 'fetch', '-q', 'origin')
      wait(11); await a.checker.tick(); await settle(); await settle()
    }
    expect(put).toHaveBeenCalledTimes(1); expect(asks()).toBe(1)
  })
  it('앱이 보기 전에 사용자가 먼저 누른 견줌은 사용자가 연 것이다', async () => {
    await a.checker.start({ kind: 'compare', path: SPEC })
    expect(f.links).toEqual([{ openedBy: { kind: 'user' } }])
  })
  it('답을 받지 못한 견줌은 쉬었다가 두 번까지만 다시 하고, 그 뒤에는 사용자가 누를 때 한다', async () => {
    const bad = async () => { f.answer(`made-${f.made.length}`, '끝나지 않은 답'); await a.checker.collect() }
    await a.checker.tick(); await bad(); await a.checker.tick(); expect(f.made).toHaveLength(1)
    for (const n of [2, 3]) { wait(11); await a.checker.tick(); expect(f.made).toHaveLength(n); await bad() }
    wait(600); await a.checker.tick(); expect(f.made).toHaveLength(3)
    expect(rows()).toHaveLength(1); expect(rows()[0]!.state).toBe('failed')
    await a.checker.start({ kind: 'compare', path: SPEC }); await a.checker.start({ kind: 'compare', path: SPEC })
    expect(f.made).toHaveLength(4)
    // 대화의 「연 곳」: 저절로 연 것과 다시 연 것은 앱과 그 명세, 누른 것은 사용자. 견줌은 눌러도 typed가 아니다
    const byApp = { openedBy: { kind: 'app', spec: SPEC } }
    expect(f.links).toEqual([byApp, byApp, byApp, { openedBy: { kind: 'user' } }])
    f.answer('made-4', DONE); await a.checker.collect()
    expect((await spec()).state).toBe('승인 기다림')
  })
  it('견준 커밋을 읽지 못하는 옛 줄은 바뀐 것으로 본다', async () => {
    f.mainChanged(SPEC, specText('승인 전.', { compare: `견줌: 2026-12-24 · ${'d'.repeat(40)} · 맞음` })); f.g(f.root, 'fetch', '-q', 'origin')
    expect(await spec()).toMatchObject({ state: '작성 중', compare: { stale: true } })
    const commit = f.g(f.origin, 'rev-parse', 'main').trim()
    f.mainChanged(SPEC, specText('승인 전.', { compare: `견줌: 2026-12-24 · ${commit} · 맞음` })); f.g(f.root, 'fetch', '-q', 'origin')
    expect((await spec()).state).toBe('승인 기다림')
  })
  describe('대화의 초안에 견줌 줄을 전할 때', () => {
    const DRAFT = '.agents/specs/7-draft.md', state = (s: 'running' | 'idle' | 'stopped') => f.rows.set('c1', { id: 'c1', state: s, items: [] })
    let dir: string
    const text = () => fs.readFileSync(path.join(dir, DRAFT), 'utf8')
    const commit = (next: string) => { f.put(dir, DRAFT, next); f.g(dir, 'add', '-A'); f.g(dir, 'commit', '-qm', '초안') }
    /** 1분마다 도는 한 차례. 새로 켠 앱처럼 폴더를 다시 읽는다 */
    const round = async (min = 1) => { wait(min); a = f.start(); await a.writer.pump(); await a.checker.tick(); await a.writer.idle() }
    /** 에이전트가 전한 줄을 그대로 넣는다 */
    const putLine = () => commit(compareDoc(text(), /^\+ (견줌:.*)$/m.exec(f.sent[0]!.text)![1]!))
    beforeEach(async () => {
      f.mainChanged(SPEC, specText('승인 전.', { compare: COMPARED })); f.g(f.root, 'fetch', '-q', 'origin')
      dir = path.join(f.base, 'c1'); f.g(f.tmp, 'clone', '-q', f.origin, dir); commit(specText()); state('running')
      await round(); f.answer('made-1', 'RESULT: 빠짐 — 까닭\nEND OF ANSWER')
    })
    it('전한 뒤 대화가 글의 다른 곳을 고치고 멈춰도 같은 말을 다시 보내지 않는다. 이어서 넣으면 끝난다', async () => {
      await round(11); await round(); expect(f.sent.map((s) => s.id)).toEqual(['c1'])
      expect(f.sent[0]!.text).toContain('같은 견줌 줄이 이미 있으면 넣지 말고')
      commit(text().replace('goal: 없음', 'goal: 없음\nsummary: 새 요약')); state('stopped')
      for (let i = 0; i < 3; i++) await round(11)
      expect(f.sent).toHaveLength(1)
      state('running'); putLine(); await round(); state('idle'); await round(11)
      expect(f.sent).toHaveLength(1); expect((await a.docs.list()).writes).toEqual([])
    })
    it('멈춘 대화에 전한 견줌이 남아 있어도 사용자의 답은 막히지 않는다', async () => {
      await round(11); commit(text().replace('차례대로', '거꾸로')); state('stopped'); await round()
      const r = await a.writer.do({ op: 'answer', path: DRAFT, from: 'chat:c1', id: 'Q1', words: '가' }); await a.writer.idle()
      expect(r.write).toMatchObject({ state: 'told', did: ['answer'] }); expect(f.sent.at(-1)!.text).toContain(`답: ${DAY} · 가`)
    })
    it('보내기 전에 글을 읽는 사이 사용자가 답을 더하면 그 답을 버리지 않는다', async () => {
      f.say.deaf = true; await round(11); a = f.start()
      const next = compareDoc(text(), a.writer.pending.text(DRAFT, text(), 'chat:c1').split('\n').find((l) => l.startsWith('견줌:'))!)
      const real = a.docs.now.bind(a.docs)
      vi.spyOn(a.docs, 'now').mockImplementationOnce(async (p, from) => {
        await a.writer.do({ op: 'answer', path: DRAFT, from: 'chat:c1', id: 'Q1', words: '가' })
        return { ...(await real(p, from))!, raw: next }
      })
      f.say.deaf = false; await a.writer.pump(); await a.writer.idle()
      expect(f.sent.some((s) => s.text.includes(`답: ${DAY} · 가`))).toBe(true)
    })
    it('맡은 이를 읽는 사이 전한 견줌이 끝나 치워져도 사용자의 답은 남는다', async () => {
      f.claims.push(f.claim({ id: 'holder', pr: 7 }))
      const prsOn = vi.spyOn(a.docs, 'prsOn').mockResolvedValue([{ number: 7, branch: 'claude/x', title: '' }])
      await a.writer.compared(SPEC, undefined, 'c'.repeat(40), await f.text(a.docs, SPEC), '빠짐 — 까닭'); await settle()
      const next = await f.text(a.docs, SPEC)
      expect((await a.docs.list()).writes).toMatchObject([{ state: 'told', did: ['compare'] }])
      prsOn.mockImplementationOnce(async () => {
        f.mainChanged(SPEC, next); f.g(f.root, 'fetch', '-q', 'origin'); await a.writer.pump()
        return [{ number: 7, branch: 'claude/x', title: '' }]
      })
      await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await a.writer.idle()
      expect((await a.docs.list()).writes).toMatchObject([{ state: 'told', did: ['answer'] }])
      expect(f.sent.at(-1)!.text).toContain(`답: ${DAY} · 가`)
    })
    it('전한 줄이 들어간 것을 읽는 사이 사용자가 답을 더하면 그 답을 버리지 않는다', async () => {
      await round(11); expect(f.sent).toHaveLength(1); state('idle')
      wait(1); a = f.start()
      const next = compareDoc(text(), /^\+ (견줌:.*)$/m.exec(f.sent[0]!.text)![1]!), real = a.docs.now.bind(a.docs)
      vi.spyOn(a.docs, 'now').mockImplementationOnce(async (p, from) => {
        await a.writer.do({ op: 'answer', path: DRAFT, from: 'chat:c1', id: 'Q1', words: '가' })
        return { ...(await real(p, from))!, raw: next }
      })
      state('running'); await a.writer.pump(); await a.writer.idle()
      expect(f.sent.at(-1)!.text).toContain(`답: ${DAY} · 가`)
      expect((await a.docs.list()).writes).toMatchObject([{ state: 'told', did: expect.arrayContaining(['answer']) }])
    })
    it.each([['글의 다른 곳만 고치고', true], ['아무것도 고치지 않고', false]])('%s 차례를 마쳤으면 쉬었다가 두 번까지만 다시 전한다', async (_n, moved) => {
      await round(11); if (moved) commit(text().replace('goal: 없음', 'goal: 없음\nsummary: 새 요약'))
      state('idle'); await round(); expect(f.sent).toHaveLength(1)
      await round(11); expect(f.sent).toHaveLength(2)
      for (let i = 0; i < 6; i++) await round(11)
      expect(f.sent).toHaveLength(3); expect(f.made).toHaveLength(1)
    })
    it('아무것도 고치지 않은 채 멈춘 대화에는 다시 전하지 않는다', async () => {
      await round(11); state('stopped')
      for (let i = 0; i < 3; i++) await round(11)
      expect(f.sent).toHaveLength(1)
    })
    it.each(['대화의 글', 'main'])('보내지 못한 사이 같은 줄이 %s에 들어갔으면 보내지 않는다', async (where) => {
      f.say.deaf = true; await round(11); expect(f.sent).toHaveLength(0)
      const next = compareDoc(text(), a.writer.pending.text(DRAFT, text(), 'chat:c1').split('\n').find((l) => l.startsWith('견줌:'))!)
      if (where === 'main') { f.mainChanged(DRAFT, next); f.g(f.root, 'fetch', '-q', 'origin') } else commit(next)
      f.say.deaf = false; await round(); await round(11)
      expect(f.sent).toHaveLength(0); expect((await a.docs.list()).writes).toEqual([])
    })
    it('PR에 올린 글에는 아직 없어도 대화의 글에 견줌 줄이 있으면 다시 적거나 견주지 않는다', async () => {
      await round(11); putLine(); await round()
      const list = a.docs.list, put = vi.fn(a.writer.compared)
      wait(11); a.writer.compared = put
      vi.spyOn(a.docs, 'list').mockImplementation(async () => { const l = await list(); return { ...l, drafts: l.drafts.map((x) => ({ ...x, spec: x.spec && { ...x.spec, compare: null } })) } })
      a.checker = appDocsChecker({ docs: a.docs, writer: a.writer, configDir: f.config, chats: () => undefined, accounts: () => undefined, now: () => new Date(Date.parse(`${DAY}T12:00:00`) + f.st.later) })
      await a.checker.tick()
      expect(put).not.toHaveBeenCalled(); expect(rows().map((r) => r.state)).toEqual(['done']); expect(f.sent).toHaveLength(1)
    })
  })
  it('초안도 견준 뒤 바뀌면 다시 견준다', async () => {
    const dir = path.join(f.base, 'c1'), DRAFT = '.agents/specs/7-draft.md'
    f.g(f.tmp, 'clone', '-q', f.origin, dir); f.put(dir, DRAFT, specText('승인 전.', { compare: COMPARED }))
    const state = async () => (await a.docs.list()).drafts.find((x) => x.path === DRAFT)!.spec!.state
    expect(await state()).toBe('승인 기다림')
    f.put(dir, DRAFT, specText('승인 전.', { compare: COMPARED }).replace('- **위험.** 없음.', '- **위험.** 크다.'))
    a = f.start()
    expect(await state()).toBe('작성 중')
  })
})
