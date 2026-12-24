// 말로 맡긴 고침 · 여파 · 승인하기 전의 견줌 (명세 133 PR 5)
import { specCompare } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sha256 } from './appDocs.js'
import { DAY, fixture, GOAL, SPEC, specText, type Fixture } from './appDocsWrite.fixture.js'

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
    expect(f.made[0]).toMatchObject({ rid: '_app', write: 'read' })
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
  it('읽기만인 글과 공개하지 않을 말은 맡기지 않는다', async () => {
    await expect(ask('.agents/notes/a.md')).rejects.toThrow('읽기만')
    await expect(ask('AGENTS.md', '/Users/someone/x를 봐')).rejects.toThrow('공개 저장소')
    expect(f.made).toHaveLength(0)
  })
})

it('여파: 물은 글의 해시를 함께 주어, 글을 또 고치면 다르다', async () => {
  const text = await f.text(a.docs, GOAL), body = text.replace('첫 글', '새 글')
  const r = await a.checker.start({ kind: 'impact', path: GOAL, hash: sha256(text), body })
  expect(f.made[0]).toMatchObject({ write: 'read', text: expect.stringContaining('+ **비전.** 새 글') })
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
    expect(specCompare(text)).toEqual({ date: DAY, commit, ok: true, text: '맞음' })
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
})
