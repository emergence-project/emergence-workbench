// 완료를 확인하는 대화 (명세 133 PR 2c): 언제 열고, 답을 어떻게 읽고, 실패하면 어떻게 되는가 (C22 · C23 · C48)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { heldKey, okKey, pressedLine, readSpecDoc, type SpecPr } from '@rw/core'
import type { NewChatBody } from '@rw/core/contract/agentChats'
import { AppDocs } from '@rw/core/contract/appDocs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appDocsReader } from './appDocs.js'
import { appDocsChecker, type CheckDeps } from './appDocsCheck.js'
import { askedOf, donePrompt, nextDone, readDone } from './appDocsDone.js'
import type { Job } from './appDocsJob.js'
import { marksOn } from './appDocsMarks.js'
import type { DocChats } from './appDocsWrite.js'
import { DAY, fixture, SPEC, specText, type Fixture } from './appDocsWrite.fixture.js'

vi.setConfig({ testTimeout: 30_000 })
const LIST = '- [x] C1. 하나 (시험)\n  - 근거: #8\n- [x] C2. 둘 (그림)\n  - 근거: `a.png`'
const ready = (conditions = LIST) => specText('2026-12-24 사용자: 「승인」').replace('- C1. 하나 (시험)', () => conditions)
const SECOND = '.agents/specs/6-second.md', END = '\nEND OF ANSWER', OK = `C1: 맞음\nC2: 맞음${END}`
let f: Fixture, a: ReturnType<Fixture['start']>
const begin = (files: Record<string, string> = { [SPEC]: ready() }) => { f = fixture(files); a = f.start() }
afterEach(async () => { await a.writer.idle(); f.clean() })
const settle = async () => { await a.writer.pump(); await a.writer.idle() }
const fetch = () => f.g(f.root, 'fetch', '-q', 'origin')
const spec = async (p = SPEC) => (await a.docs.list()).docs.find((d) => d.path === p)!.spec!
const row = () => a.checker.rows().find((r) => r.kind === 'done')
const wait = (min: number) => { f.st.later += min * 60_000 }

describe('확인하는 대화', () => {
  beforeEach(() => begin())
  it('근거가 다 붙으면 읽기만인 대화 하나를 열고, 모두 맞으면 에이전트가 손대지 않아도 완료다', async () => {
    expect((await spec()).state).toBe('진행 중')
    await a.checker.tick(); wait(120); await a.checker.tick()
    expect(f.made).toHaveLength(1)
    expect(f.made[0]).toMatchObject({ rid: '_app', write: 'read', text: expect.stringContaining('- C2. 둘 (그림)\n  evidence: `a.png`') })
    expect(f.made[0]!.text).not.toContain('차례대로 한다')
    f.answer('made-1', `모두 보았습니다.\n${OK}`); await a.checker.tick()
    expect((await spec()).state).toBe('완료')
    await settle()
    expect(f.st.prs[0]).toMatchObject({ title: '앱 문서: 「5 보기 명세」 확인한 결과를 적음', body: expect.stringContaining('앱이 연 확인 대화의 결과를 앱이 적은 PR입니다.') })
    expect(f.onMain(SPEC)).toContain(`  - 근거: #8\n  - 확인: ${DAY} · 맞음 · 앱이 연 확인 대화`)
    expect((await spec()).state).toBe('완료')
    await a.checker.tick(); expect(f.made).toHaveLength(1)
  })
  it('어긋난 조건은 [x]를 지우고 맡은 대화에 알린다. 새 근거가 붙으면 그 조건만 다시 확인한다', async () => {
    f.claims.push(f.claim({ id: 'c1', pr: 50 }))
    await a.checker.tick()
    f.answer('made-1', `C1: 맞음\nC2: 어긋남 — 그림에 단추가 없다${END}`); await a.checker.tick(); await settle()
    expect(await spec()).toMatchObject({ state: '진행 중', conditions: { done: 1 } })
    expect(f.onMain(SPEC)).toContain('- [ ] C2. 둘 (그림)')
    expect(f.sent).toMatchObject([{ id: 'c1', text: expect.stringContaining('C2: 그림에 단추가 없다') }])
    await a.checker.tick(); expect(f.made).toHaveLength(1)
    f.mainChanged(SPEC, f.onMain(SPEC).replace('- [ ] C2', '- [x] C2').replace('`a.png`', '`b.png`')); fetch()
    await a.checker.tick(); expect(f.made).toHaveLength(2)
    expect(f.made[1]!.text).toContain('C2. 둘'); expect(f.made[1]!.text).not.toContain('- C1. 하나')
  })
  it.each([['끊긴 대화', null], ['조건 하나가 빠진 답', `C1: 맞음${END}`], ['끝나지 않은 답', 'C1: 맞음\nC2: 맞음']])('실패하면 다시 열지 않고 한 번만 알린다: %s (C48)', async (_n, said) => {
    await a.checker.tick()
    if (said === null) f.rows.delete('made-1'); else f.answer('made-1', said)
    await a.checker.tick()
    expect(row()).toMatchObject({ state: 'failed', error: expect.any(String) })
    wait(24 * 60); await a.checker.tick(); a = f.start(); await a.checker.tick()
    expect(f.made).toHaveLength(1); expect(a.checker.rows()).toHaveLength(1); expect(f.st.prs).toHaveLength(0)
    a.checker.drop(row()!.id); expect(row()).toBeDefined()
    // 사용자가 누르면 새로 연다. 두 번 눌러도 하나다
    await a.checker.start({ kind: 'done', path: SPEC }); await a.checker.start({ kind: 'done', path: SPEC })
    expect(f.made).toHaveLength(2)
    f.answer('made-2', OK); await a.checker.tick()
    expect((await spec()).state).toBe('완료')
  })
  it('확인하는 사이 근거가 바뀌었으면 적지 않고 새 글로 다시 연다', async () => {
    await a.checker.tick()
    f.mainChanged(SPEC, ready().replace('#8', '#9')); fetch()
    f.answer('made-1', OK); await a.checker.tick()
    expect((await a.docs.list()).writes).toEqual([]); expect(f.made).toHaveLength(2)
  })
  it('결과를 적지 못하면 실패로 남기고, 다시 누르면 답은 두고 적기만 한다', async () => {
    await a.checker.tick()
    vi.spyOn(a.writer, 'reviewed').mockRejectedValueOnce(new Error('적을 수 없음'))
    f.answer('made-1', OK); await a.checker.tick()
    expect(row()).toMatchObject({ state: 'failed', error: expect.stringContaining('적을 수 없음') })
    await a.checker.start({ kind: 'done', path: SPEC })
    expect(f.made).toHaveLength(1); expect((await spec()).state).toBe('완료')
  })
  it('적은 결과가 글에 남지 않으면 한 번 알리고 저절로 다시 열지 않는다', async () => {
    f.st.checks = 'FAILURE'
    await a.checker.tick(); f.answer('made-1', OK); await a.checker.tick(); await settle()
    const w = (await a.docs.list()).writes[0]!
    expect(w.state).toBe('blocked')
    await a.writer.choose({ id: w.id, act: 'drop' }); await a.checker.tick()
    expect(row()).toMatchObject({ state: 'failed' }); expect(f.made).toHaveLength(1)
  })
  it('바뀐 것이 없으면 목록을 다시 만들지 않는다. 견줌이 실패해도 확인은 이어진다', async () => {
    await a.checker.tick()
    const list = vi.spyOn(a.docs, 'list')
    for (let i = 0; i < 3; i++) { wait(1); await a.checker.tick() }
    expect(list.mock.calls.length).toBeLessThanOrEqual(1)
  })
  it('다른 컴퓨터가 확인한 결과를 이미 올렸으면 열지 않고 한참 뒤에 본다', async () => {
    const on = vi.spyOn(a.docs, 'prsOn').mockResolvedValue([{ number: 9, branch: 'x', title: '앱 문서: 「5 보기 명세」 확인한 결과를 적음' }])
    await a.checker.tick(); wait(5); await a.checker.tick()
    expect(f.made).toHaveLength(0); expect(on).toHaveBeenCalledTimes(1)
    on.mockResolvedValue([]); wait(60); await a.checker.tick(); expect(f.made).toHaveLength(1)
  })
})

it('한 번에 하나만 열고, 하나가 실패해도 다음 명세로 이어진다', async () => {
  begin({ [SPEC]: ready(), [SECOND]: ready() })
  await a.checker.tick(); await a.checker.tick(); expect(f.made).toHaveLength(1)
  f.rows.delete('made-1'); await a.checker.tick(); expect(f.made).toHaveLength(2)
  f.answer('made-2', OK); await a.checker.tick()
  expect([(await spec()).state, (await spec(SECOND)).state]).toEqual(['진행 중', '완료'])
})
it('해 볼 방법이 없으면 초안을 함께 받아 「초안」으로 적는다. 이 컴퓨터의 경로가 든 답은 적지 않는다', async () => {
  begin({ [SPEC]: ready(`${LIST.split('\n- [x] C2')[0]}\n- C3. 셋 (사용자 확인)`) })
  await a.checker.tick()
  expect(f.made[0]!.text).toContain('TRY C1:')
  f.answer('made-1', `C1: 맞음\nTRY C3: 「설정」을 열면 셋이 보인다 · 화면 \`#/settings\`${END}`); await a.checker.tick()
  expect(await spec()).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C3' }] })
  expect((await spec()).conditions.list[1]!.how).toEqual({ text: '「설정」을 열면 셋이 보인다', to: '#/settings', draft: true })
  await expect(a.checker.start({ kind: 'done', path: SPEC })).rejects.toThrow('확인할 조건이 없습니다')
})
it('이 컴퓨터의 경로가 든 결과는 저장소에 적지 않고 실패로 알린다', async () => {
  begin()
  await a.checker.tick(); f.answer('made-1', `C1: 맞음\nC2: 어긋남 — /Users/someone/a.png가 없다${END}`); await a.checker.tick()
  expect(row()).toMatchObject({ state: 'failed', error: expect.stringContaining('공개 저장소') })
  expect((await a.docs.list()).writes).toEqual([])
})

describe('확인 못 함 (명세 137)', () => {
  beforeEach(() => begin())
  it('이유를 글에 적고 사용자의 확인할 것으로 보낸다. 맡은 대화에는 어긋났다고 알리지 않고, 다시 확인하지도 않는다', async () => {
    f.claims.push(f.claim({ id: 'c1', pr: 50 }))
    await a.checker.tick()
    expect(f.made[0]!.text).toContain('"C1: 확인 못 함 — ')
    f.answer('made-1', `C1: 맞음\nC2: 확인 못 함 — 휴대폰에서 봐야 함\nTRY C2: 휴대폰에서 목록을 연다${END}`); await a.checker.tick(); await settle()
    expect(f.onMain(SPEC)).toContain(`- [x] C2. 둘 (그림)\n  - 근거: \`a.png\`\n  - 확인: ${DAY} · 확인 못 함 · 휴대폰에서 봐야 함 · 앱이 연 확인 대화\n  - 해 보기 (초안): 휴대폰에서 목록을 연다`)
    expect(await spec()).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C2' }], conditions: { done: 1 } })
    wait(24 * 60); await a.checker.tick()
    expect(f.sent).toEqual([]); expect(f.made).toHaveLength(1); expect(row()).toMatchObject({ state: 'done' })
  })
  it('사용자가 화면에서 「확인함」을 눌러야 완료다. 에이전트가 글에 적은 「확인함」으로는 닫히지 않는다', async () => {
    await a.checker.tick(); f.answer('made-1', `C1: 맞음\nC2: 확인 못 함 — 휴대폰에서 봐야 함${END}`); await a.checker.tick(); await settle()
    const sum = (await spec()).conditions.list[1]!.sum, was = f.onMain(SPEC)
    f.mainChanged(SPEC, was.replace('앱이 연 확인 대화\n\n', `앱이 연 확인 대화\n  - 확인함: ${DAY} · 사용자가 누름\n\n`)); fetch()
    expect((await spec()).conditions.list[1]).toMatchObject({ claimed: DAY, confirmed: null })
    expect((await spec()).state).toBe('확인 기다림')
    await a.writer.do({ op: 'confirm', path: SPEC, id: 'C2', sum }); await settle(); fetch()
    expect((await spec()).state).toBe('완료')
  })
  const LINE = `  - 확인: ${DAY} · 확인 못 함 · 휴대폰에서 봐야 함 · 앱이 연 확인 대화\n`
  /** C2를 「확인 못 함」으로 적어 합친다 */
  const unsure = async (n = 1) => { await a.checker.tick(); f.answer(`made-${n}`, `C1: 맞음\nC2: 확인 못 함 — 휴대폰에서 봐야 함${END}`); await a.checker.tick(); await settle(); fetch() }
  const change = (g: (x: string) => string, message?: string) => { const was = f.onMain(SPEC), next = g(was); expect(next).not.toBe(was); f.mainChanged(SPEC, next, message); fetch() }
  const c2 = async () => (await spec()).conditions.list.find((c) => c.id === 'C2')!
  const press = async () => { await a.writer.do({ op: 'confirm', path: SPEC, id: 'C2', sum: (await c2()).sum }); await settle(); fetch() }
  it('검토가 찾은 경우 1: 에이전트의 PR이 그 아래에 「확인: 날짜 · 맞음」을 적어도 사용자가 누르기 전에는 완료가 아니다', async () => {
    await unsure(); const { sum } = await c2()
    expect(f.st.prs[0]!.body).toContain(pressedLine(SPEC, heldKey('C2', sum), { sum, date: DAY })); expect(f.st.prs[0]!.body).toContain('확인한 결과: C1 맞음 · C2 확인 못 함 — 휴대폰에서 봐야 함')
    // 제 PR에 앱의 기록과 같은 꼴의 줄을 적어도 지워지지 않는다
    change((x) => x.replace(LINE, `${LINE}  - 확인: ${DAY} · 맞음\n`), `고침 (#90)\n\n${pressedLine(SPEC, heldKey('C2', sum), null)}\n${pressedLine(SPEC, 'C2', { sum, date: DAY })}`)
    expect(await spec()).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C2' }] })
    a = f.start(); expect((await spec()).state).toBe('확인 기다림')
    await press(); expect((await spec()).state).toBe('완료')
  })
  it('검토가 찾은 경우 2: 같은 날 다시 「확인 못 함」이 되면 앞의 누름을 거둔다. 지웠던 「확인함」 줄을 되살려도 세지 않는다', async () => {
    await unsure(); await press(); expect((await spec()).state).toBe('완료')
    const on = f.onMain(SPEC)
    change((x) => x.replace(LINE, '').replace(/  - 확인함: .*\n/, ''))
    await unsure(2); expect((await spec()).state).toBe('확인 기다림')
    expect(f.st.prs.at(-1)!.body).toContain(pressedLine(SPEC, 'C2', null))
    change(() => on); expect(await c2()).toMatchObject({ confirmed: null, claimed: DAY }); expect((await spec()).state).toBe('확인 기다림')
    await press(); expect((await spec()).state).toBe('완료')
  })
  it('앱이 연 확인의 새 결과가 맞음이면 기록을 지우고 닫는다. 「아님」 뒤에 에이전트가 맞음을 적는 것으로는 닫히지 않는다', async () => {
    f.claims.push(f.claim({ id: 'c1', pr: 50 })); await unsure(); const { sum } = await c2()
    await a.writer.do({ op: 'reject', path: SPEC, id: 'C2', sum: (await c2()).sum, words: '글자가 겹침' }); await settle(); fetch()
    change((x) => x.replace(/  - 아님: .*\n/, '')); const fixed = f.onMain(SPEC)
    change((x) => x.replace(/  - 확인: .*「아님」/, `  - 확인: ${DAY} · 맞음`)); expect((await spec()).state).toBe('확인 기다림')
    change(() => fixed); await a.checker.tick(); expect(f.made).toHaveLength(2)
    f.answer('made-2', `C2: 맞음${END}`); await a.checker.tick(); await settle(); fetch()
    expect(f.st.prs.at(-1)!.body).toContain(pressedLine(SPEC, heldKey('C2', sum), null)); expect((await spec()).state).toBe('완료')
  })
  it('조건을 지우면 그 기록이 확인할 것으로 남고, 사용자가 누르면 닫힌다', async () => {
    await unsure(); const { sum } = await c2()
    change((x) => x.replace(/- \[x\] C2[\s\S]*?\n\n/, '\n'))
    expect(await c2()).toMatchObject({ gone: true, sum })
    expect(AppDocs.parse(await a.docs.list()).docs.find((d) => d.path === SPEC)!.spec!.conditions.list.at(-1)).toMatchObject({ gone: true, held: [] })
    const ask = { path: SPEC, id: 'C2', sum }
    await expect(a.writer.do({ op: 'reject', ...ask, words: '있어야 함' })).rejects.toThrow('글에서 없어진 조건')
    await press(); expect((await spec()).state).toBe('완료'); expect(f.onMain(SPEC)).toMatch(/고침: .* 완료 조건 C2 · 사용자가 앱에서 없어진 것을 확인함\n$/)
  })
  it('에이전트가 같은 날 똑같은 「확인함」 줄을 적어 두었어도 누르면 앱의 기록이 남는다', async () => {
    await unsure(); change((x) => x.replace(LINE, `${LINE}  - 확인함: ${DAY} · 앱에서 「확인함」 단추를 누름\n`))
    expect((await spec()).state).toBe('확인 기다림')
    await press(); expect((await spec()).state).toBe('완료')
    expect(f.onMain(SPEC).match(/확인함:/g)).toHaveLength(1)
  })
  const FORGED = `  - 확인: ${DAY} · 맞음 · 앱이 연 확인 대화\n`
  it.each([['번호는 그대로', '.agents/specs/5-new.md', '둘'], ['번호도', '.agents/specs/8-new.md', '둘'], ['번호와 조건의 글도', '.agents/specs/8-new.md', '셋']])('재검토의 차례 1: 파일 이름을 바꾸고 맞음을 적어도 사용자가 누르기 전에는 완료가 아니다: %s', async (_n, to, word) => {
    await unsure(); const text = f.onMain(SPEC).replace(LINE, FORGED).replace('C2. 둘', `C2. ${word}`)
    // 한 커밋에서 바꾼다
    f.g(f.root, 'fetch', '-q', 'origin'); const side = path.join(f.tmp, 'moved'); f.g(f.root, 'worktree', 'add', '-q', '--detach', side, 'origin/main')
    f.g(side, 'mv', SPEC, to); f.put(side, to, text); f.g(side, 'add', '-A'); f.g(side, 'commit', '-qm', '이름을 고침 (#90)'); f.g(side, 'push', '-q', 'origin', 'HEAD:main'); fetch()
    // 「맞음」의 기록은 「확인함」처럼 새 이름을 따라가지 않아 C1은 앱이 다시 확인한다. C2의 「확인 못 함」은 따라온다
    expect(await spec(to)).toMatchObject({ state: '진행 중', checks: [] })
    await a.checker.tick(); expect(f.made).toHaveLength(2); expect(f.made[1]!.text.split('Conditions the user checks')[0]).not.toContain('- C2.')
    f.answer('made-2', `C1: 맞음${END}`); await a.checker.tick(); await settle(); fetch()
    expect(await spec(to)).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C2' }] })
    const { sum } = (await spec(to)).conditions.list.find((c) => c.id === 'C2')!
    await a.writer.do({ op: 'confirm', path: to, id: 'C2', sum }); await settle(); fetch()
    expect((await spec(to)).state).toBe('완료')
  })
  it('재검토의 차례 2: 번호에 쉬운 조건을 앉혀 앱의 맞음을 받아도 앞의 기록은 지워지지 않는다', async () => {
    await unsure()
    change((x) => x.replace(/- \[x\] C2[\s\S]*?\n\n/, `- [x] C2. README가 있다 (시험)\n  - 근거: #8\n- [x] C9. 둘째가 보인다 (그림)\n  - 근거: \`a.png\`\n${FORGED}\n`))
    await a.checker.tick(); expect(f.made).toHaveLength(2)
    f.answer('made-2', `C2: 맞음\nC9: 맞음${END}`); await a.checker.tick(); await settle(); fetch()
    expect(f.st.prs.at(-1)!.body).not.toContain('거둔 확인 못 함'); expect(await spec()).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C2' }] })
    await press(); expect((await spec()).state).toBe('완료')
  })
  it('재검토의 차례 3: 기록을 읽지 못하면 완료로 보지 않고 대화도 열지 않는다. 다음에 다시 읽는다', async () => {
    await unsure(); change((x) => x.replace(LINE, FORGED))
    // 앱의 기록을 찾는 git log만 실패하는 git
    const bin = path.join(f.tmp, 'bin'), off = path.join(f.tmp, 'off'), git = execFileSync('which', ['git'], { encoding: 'utf8' }).trim(), was = process.env.PATH
    fs.mkdirSync(bin); fs.writeFileSync(off, ''); fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\nif [ -e '${off}' ]; then case "$*" in *'--grep=거둔 확인'*) exit 1;; esac; fi\nexec '${git}' "$@"\n`, { mode: 0o755 })
    try {
      process.env.PATH = `${bin}:${was}`
      let clock = 0; const again = appDocsReader({ root: f.root, admin: true, now: () => clock }), read = async () => (await again.list()).docs.find((d) => d.path === SPEC)!.spec!
      expect(await read()).toMatchObject({ unread: true, state: '진행 중' })
      a = f.start(); expect(await spec()).toMatchObject({ unread: true, state: '진행 중', checks: [] })
      wait(11); await a.checker.tick(); expect(f.made).toHaveLength(1)
      const gather = path.resolve(import.meta.dirname, '../../../scripts/dev-status-gather.mjs'), code = `const { runner, specLinks } = await import(${JSON.stringify(gather)}); console.log(JSON.stringify((await specLinks(runner(${JSON.stringify(f.root)}, Date.now() + 20000))).pressed(${JSON.stringify(SPEC)})))`
      const links = (): unknown => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' }))
      expect(links()).toBeNull()
      AppDocs.parse(await again.list())
      // 잠깐은 다시 읽지 않고, 그동안에도 완료로 보지 않는다
      fs.rmSync(off); clock = 29_000; expect(await read()).toMatchObject({ unread: true, state: '진행 중' })
      clock = 30_000; expect(await read()).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C2' }] }); expect(await read()).not.toHaveProperty('unread')
      expect(links()).toMatchObject({ C2: null })
    } finally { process.env.PATH = was }
  })
  it('기록을 적는 PR이 막혀도 이 앱은 사용자의 확인으로 본다', async () => {
    f.st.checks = 'FAILURE'; await unsure(); const { sum } = await c2()
    expect((await a.docs.list()).writes[0]!.state).toBe('blocked')
    expect(a.writer.pending.marks(SPEC).pressed).toMatchObject({ [heldKey('C2', sum)]: { date: DAY } })
    expect(AppDocs.parse(await a.docs.list()).docs.find((d) => d.path === SPEC)!.spec!.conditions.list[1]!.held).toEqual([heldKey('C2', sum)])
  })
  it('막힌 일이 거둔 확인은 다시 세지 않는다. 막힌 일이 지운 기록과 누른 확인은 얹지 않는다', async () => {
    await unsure(); await press(); expect((await spec()).state).toBe('완료')
    const on = f.onMain(SPEC), { sum } = await c2(); change((x) => x.replace(LINE, '')); expect((await spec()).state).toBe('진행 중')
    f.st.checks = 'FAILURE'; await a.checker.tick(); f.answer('made-2', `C2: 확인 못 함 — 휴대폰에서 봐야 함${END}`); await a.checker.tick(); await settle()
    expect((await a.docs.list()).writes.map((w) => w.state)).toContain('blocked')
    // 막힌 사이 에이전트가 앞의 줄을 되살려도 닫히지 않는다
    change(() => on.replace(LINE, FORGED)); expect(await spec()).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C2' }] })
    const job = (pressed: Job['pressed'], state = 'blocked') => ({ path: SPEC, from: null, landed: false, state, pressed, opened: null }) as unknown as Job, key = heldKey('C2', sum), p = { sum, date: DAY }
    expect(marksOn([job({ C1: null, C2: p, [key]: null })], SPEC).pressed).toEqual({ C1: null, C2: null })
    expect(marksOn([job({ C2: null, [key]: p })], SPEC).pressed).toEqual({ C2: null, [key]: p })
    expect(marksOn([job({ C2: p, [key]: null }, 'waiting')], SPEC).pressed).toEqual({ C2: p, [key]: null })
  })
})

describe('손으로 적은 「맞음」 (12/26 사용자 결정)', () => {
  const line = (id: string) => (x: string) => x.replace(new RegExp(`(\\] ${id}\\. .*\\n  - 근거: .*\\n)`), `$1  - 확인: ${DAY} · 맞음 · 앱이 연 확인 대화\n`)
  const change = (to: (x: string) => string, message?: string) => { const was = f.onMain(SPEC), next = to(was); expect(next).not.toBe(was); f.mainChanged(SPEC, next, message); fetch() }
  const both = (x: string) => line('C2')(line('C1')(x)), look = async () => { await a.checker.tick(); await settle(); fetch() }
  beforeEach(() => begin())
  it('세지 않고 앱이 스스로 확인한다. 앱이 적을 줄과 똑같아도 기록이 남아 완료가 되고, 대화는 한 번만 연다', async () => {
    const sums = (await spec()).conditions.list.map((c) => c.sum), forged = sums.map((sum, i) => pressedLine(SPEC, okKey(`C${i + 1}`), { sum, date: DAY }))
    // 여느 PR의 커밋에 앱의 기록과 똑같은 줄을 적어도 받지 않는다
    change(both, `고침 (#90)\n\n${forged.join('\n')}`)
    expect((await spec()).state).toBe('진행 중'); expect((await spec()).conditions.list[0]!.review).toMatchObject({ ok: false, claimed: true })
    AppDocs.parse(await a.docs.list())
    await look(); expect(f.made).toHaveLength(1); expect(f.made[0]!.text).toContain('- C1. 하나')
    f.answer('made-1', OK); await look()
    for (const l of forged) expect(f.st.prs[0]!.body).toContain(l)
    expect((await spec()).state).toBe('완료'); expect(f.onMain(SPEC).match(/확인:/g)).toHaveLength(2)
    // 다른 컴퓨터도 합친 커밋만으로 같게 본다
    expect((await appDocsReader({ root: f.root, admin: true, now: () => 0 }).list()).docs.find((d) => d.path === SPEC)!.spec!.state).toBe('완료')
    for (let i = 0; i < 3; i++) { wait(24 * 60); await look() }
    expect(f.made).toHaveLength(1); expect(row()).toMatchObject({ state: 'done' })
  })
  it('확인하는 사이나 실패한 뒤에 「맞음」을 적어도 확인을 또 열지 않는다', async () => {
    await look(); change(both); f.answer('made-1', 'C1: 맞음'); await look()
    expect(row()).toMatchObject({ state: 'failed' })
    change((x) => x.replaceAll(`${DAY} · 맞음`, '2026-12-24 · 맞음')); await look()
    expect(f.made).toHaveLength(1); expect((await spec()).state).toBe('진행 중')
  })
  it('결과를 적는 PR이 막힌 동안은 완료가 아니고 다시 확인하지도 않는다. 풀리면 완료다', async () => {
    f.st.checks = 'PENDING'; await look(); f.answer('made-1', OK); await look()
    expect((await a.docs.list()).writes[0]!.state).toBe('waiting'); expect((await spec()).state).toBe('완료')
    f.st.checks = 'FAILURE'; wait(5); await settle()
    const w = (await a.docs.list()).writes[0]!; expect(w.state).toBe('blocked'); expect((await spec()).state).toBe('진행 중')
    for (let i = 0; i < 3; i++) { wait(61); await a.checker.tick() }
    expect(f.made).toHaveLength(1); expect(row()).toMatchObject({ state: 'done' })
    f.st.checks = 'SUCCESS'; await a.writer.choose({ id: w.id, act: 'retry' }); await settle(); fetch()
    expect((await spec()).state).toBe('완료')
  })
  it('뒤에 어긋남 · 확인 못 함이 나오거나 다시 열면 「맞음」의 기록을 거둔다. 옛 줄을 되살려도 세지 않는다', async () => {
    await look(); f.answer('made-1', OK); await look(); const done = f.onMain(SPEC), { sum } = (await spec()).conditions.list[0]!, off = pressedLine(SPEC, okKey('C1'), null)
    const back = async () => { change(() => `${done}\n`); expect((await spec()).conditions.list[0]).toMatchObject({ reviewed: false, review: { claimed: true } }); expect((await spec()).state).toBe('진행 중') }
    const again = async () => { change((x) => x.replace(/(C1[\s\S]*?)  - 확인: .*\n/, '$1')); await a.writer.reviewed(SPEC, () => true, [{ id: 'C1', sum, ok: true, text: '' }], []); await settle(); fetch(); change(() => done); expect((await spec()).state).toBe('완료') }
    await a.writer.reviewed(SPEC, () => true, [{ id: 'C1', sum, ok: false, text: '시험이 없음' }], []); await settle(); fetch()
    expect(f.st.prs.at(-1)!.body).toContain(off); await back(); await again()
    await a.writer.do({ op: 'reopen', path: SPEC, picks: [{ id: 'C1', sum }] }); await settle(); fetch()
    expect(f.st.prs.at(-1)!.body).toContain(off); await back(); await again()
    await a.writer.reviewed(SPEC, () => true, [], [{ id: 'C1', sum, text: '', unsure: '휴대폰이 필요함' }]); await settle(); fetch()
    expect(f.st.prs.at(-1)!.body).toContain(off); change(() => `${done}\n`); expect(await spec()).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C1' }] })
  })
})

describe('돈과 한도 (명세 137)', () => {
  type Port = NonNullable<ReturnType<CheckDeps['accounts']>>
  let paid: ReturnType<Port['paid']>, rest: ReturnType<Port['rest']>, opened: { b: NewChatBody; link: unknown }[]
  const make = () => appDocsChecker({ docs: a.docs, writer: a.writer, configDir: f.config, now: () => new Date(Date.parse(`${DAY}T12:00:00`) + f.st.later), accounts: () => ({ paid: () => paid, rest: () => rest }), chats: (): DocChats => ({
    get: (id) => f.rows.get(id)!, send: () => {}, specClaims: async () => ({ claims: [], at: null, error: null }),
    create: (b, link) => { opened.push({ b, link }); const c = { id: `k${opened.length}`, state: 'running' as const, items: [] }; f.rows.set(c.id, c); return c },
  }) })
  const only = (c: ReturnType<typeof make>) => c.rows().filter((r) => r.kind === 'done')
  beforeEach(() => { begin({ [SPEC]: ready(), [SECOND]: ready() }); paid = undefined; rest = undefined; opened = [] })
  it('돈이 들 수 있는 계정이면 대화를 열지 않고 명세마다 이유를 남긴다. 저절로 다시 열지 않고, 사용자가 누르면 연다', async () => {
    paid = { why: '추가 사용량이 켜져 있음' }
    let c = make(); await c.tick(); wait(24 * 60); await c.tick(); c = make(); await c.tick()
    expect(opened).toEqual([])
    expect(only(c).map((r) => [r.path, r.state, r.chat, r.error])).toEqual([SPEC, SECOND].map((p) => [p, 'failed', null, '돈이 들 수 있어 확인하는 대화를 열지 않음: 추가 사용량이 켜져 있음']))
    await c.start({ kind: 'done', path: SPEC })
    expect(opened).toMatchObject([{ b: { write: 'read' }, link: { typed: true, openedBy: { kind: 'user' } } }])
    expect(only(c).filter((r) => r.path === SPEC)).toMatchObject([{ state: 'running', chat: 'k1' }])
  })
  it('새로 읽는 동안은 기다리고, 돈이 들지 않으면 연다. 10분이 지나도 모르면 돈이 드는 쪽으로 본다', async () => {
    paid = { why: '확인하지 못함', asking: true }
    const c = make(); await c.tick(); wait(5); await c.tick()
    expect([opened.length, only(c).length]).toEqual([0, 0])
    paid = undefined; wait(1); await c.tick()
    expect(opened.map((x) => x.link)).toEqual([{ openedBy: { kind: 'app', spec: SPEC } }]) // 저절로 연 것에는 typed가 없다
    f.rows.set('k1', { id: 'k1', state: 'idle', items: [{ kind: 'text', at: DAY, text: OK }] }); paid = { why: '확인하지 못함', asking: true }
    await c.tick(); wait(9); await c.tick(); expect(only(c)).toHaveLength(1)
    wait(1); await c.tick()
    expect(only(c)).toMatchObject([{ state: 'done' }, { path: SECOND, state: 'failed', error: expect.stringContaining('확인하지 못함') }]); expect(opened).toHaveLength(1)
  })
  it('모르는 계정이라 열지 않은 확인은 계정을 읽게 되면 한 번만 더 본다. 돈이 든다고 읽히면 그 이유로 남는다', async () => {
    const unknown = { why: '확인하지 못함', asking: true as const }, refuse = async (x: ReturnType<typeof make>) => { paid = unknown; await x.tick(); wait(10); await x.tick() }, states = (x: ReturnType<typeof make>) => only(x).map((r) => r.state)
    let c = make(); await refuse(c); wait(24 * 60); await c.tick()
    expect([states(c), opened.length]).toEqual([['failed', 'failed'], 0])
    // 앱이 다시 켜진 뒤 읽게 됐다. 여는 순간 다시 모르면 그것이 마지막이다
    c = make(); const real = a.docs.list; let once = true
    paid = undefined
    a.docs.list = async () => { if (once) { once = false; paid = unknown } return real() }
    await c.tick(); wait(10); await c.tick(); a.docs.list = real
    expect([states(c), opened.length]).toEqual([['failed', 'failed'], 0])
    paid = undefined; wait(24 * 60); await c.tick(); await c.tick(); expect(opened).toHaveLength(0)
  })
  it('모르던 계정이 돈이 들지 않으면 그 확인을 열고, 돈이 들면 열지 않는다', async () => {
    paid = { why: '확인하지 못함', asking: true }
    const c = make(); await c.tick(); wait(10); await c.tick(); expect(only(c)).toHaveLength(2)
    paid = undefined; await c.tick()
    expect(opened).toHaveLength(1); expect(only(c).find((r) => r.path === SPEC)).toMatchObject({ state: 'running' })
    f.rows.set('k1', { id: 'k1', state: 'idle', items: [{ kind: 'text', at: DAY, text: OK }] }); paid = { why: '추가 사용량이 켜져 있음' }
    await c.tick(); await c.tick()
    expect(only(c).find((r) => r.path === SECOND)).toMatchObject({ state: 'failed', error: expect.stringContaining('추가 사용량이 켜져') }); expect(opened).toHaveLength(1)
    paid = undefined; wait(24 * 60); await c.tick(); expect(opened).toHaveLength(1)
  })
  it('한도에 걸려 끊긴 확인은 실패도 어긋남도 아니다. 앱이 다시 켜져도 기다리고, 이은 뒤의 답을 읽는다', async () => {
    let c = make(); await c.tick()
    f.rows.set('k1', { id: 'k1', state: 'error', items: [{ kind: 'text', at: DAY, text: 'C1: 맞음\nC2: 어긋남 — 아직 보는 중' }] }); rest = 'wait'
    await c.tick(); wait(5 * 60); c = make(); await c.tick()
    expect(only(c)).toMatchObject([{ state: 'running', error: null }]); expect(opened).toHaveLength(1)
    expect((await spec()).conditions.list.map((x) => x.review)).toEqual([null, null])
    rest = undefined; f.rows.set('k1', { id: 'k1', state: 'idle', items: [...f.rows.get('k1')!.items, { kind: 'text', at: DAY, text: OK }] })
    await c.tick(); expect((await spec()).state).toBe('완료')
  })
  it('되풀이 한도에 걸리거나 돈 때문에 잇지 못하면 그 이유로 한 번 실패한다', async () => {
    const c = make(); await c.tick()
    f.rows.set('k1', { id: 'k1', state: 'error', items: [] }); rest = { why: '고친 것 없이 3번 되풀이함' }
    await c.tick(); expect(only(c)[0]).toMatchObject({ path: SPEC, state: 'failed', error: '고친 것 없이 3번 되풀이함' })
    expect((await spec()).conditions.list.every((x) => x.checked && !x.review)).toBe(true)
  })
})

describe('저절로 여는 견줌의 돈 (명세 137)', () => {
  let paid: { why: string; asking?: true } | undefined
  const make = () => { let n = f.made.length; return appDocsChecker({ docs: a.docs, writer: a.writer, configDir: f.config, now: () => new Date(Date.parse(`${DAY}T12:00:00`) + f.st.later), accounts: () => ({ paid: () => paid, rest: () => undefined }), chats: (): DocChats => ({
    get: (id) => f.rows.get(id)!, send: () => {}, specClaims: async () => ({ claims: [], at: null, error: null }),
    create: (b) => { f.made.push(b); const c = { id: `k${++n}`, state: 'running' as const, items: [] }; f.rows.set(c.id, c); return c },
  }) }) }
  const rows = (c: ReturnType<typeof make>) => c.rows().filter((r) => r.kind === 'compare'), WHY = '돈이 들 수 있어 확인하는 대화를 열지 않음: 추가 사용량이 켜져 있음'
  beforeEach(() => { begin({ [SPEC]: specText() }); paid = undefined })
  it('돈이 들 수 있으면 열지 않고 이유를 한 줄로 남긴다. 두 번까지만 다시 보고, 사용자가 누르면 연다', async () => {
    paid = { why: '추가 사용량이 켜져 있음' }
    const c = make(); for (let i = 0; i < 6; i++) { await c.tick(); wait(11) }
    expect(f.made).toEqual([]); expect(rows(c)).toMatchObject([{ state: 'failed', chat: null, error: WHY }])
    paid = undefined; wait(24 * 60); await c.tick(); expect(f.made).toEqual([])
    paid = { why: '추가 사용량이 켜져 있음' }; await c.start({ kind: 'compare', path: SPEC })
    expect(f.made).toHaveLength(1); expect(rows(c)).toMatchObject([{ state: 'running', chat: 'k1' }])
  })
  it('실패한 견줌을 다시 할 때도 본다. 답을 받아 적기만 하는 것은 막지 않는다', async () => {
    const c = make(); await c.tick(); expect(f.made).toHaveLength(1)
    f.rows.set('k1', { id: 'k1', state: 'error', items: [] }); paid = { why: '추가 사용량이 켜져 있음' }; await c.tick()
    wait(11); await c.tick(); expect(f.made).toHaveLength(1); expect(rows(c)).toMatchObject([{ state: 'failed', error: WHY }])
    paid = undefined; wait(11); await c.tick(); expect(f.made).toHaveLength(2)
    vi.spyOn(a.writer, 'compared').mockRejectedValueOnce(new Error('적을 수 없음'))
    paid = { why: '추가 사용량이 켜져 있음' }; f.rows.set('k2', { id: 'k2', state: 'idle', items: [{ kind: 'text', at: DAY, text: `RESULT: 맞음${END}` }] }); await c.tick()
    expect(rows(c)[0]!.error).toContain('적을 수 없음')
    await c.start({ kind: 'compare', path: SPEC }); expect(f.made).toHaveLength(2); expect(rows(c)).toMatchObject([{ state: 'done' }])
  })
  it('새로 읽는 동안은 10분까지 기다리고, 돈이 들지 않으면 연다', async () => {
    paid = { why: '확인하지 못함', asking: true }
    const c = make(); await c.tick(); wait(5); await c.tick(); expect([f.made.length, rows(c).length]).toEqual([0, 0])
    paid = undefined; await c.tick(); expect(f.made).toHaveLength(1)
    f.rows.set('k1', { id: 'k1', state: 'error', items: [] }); paid = { why: '확인하지 못함', asking: true }; await c.tick()
    wait(11); await c.tick(); expect(rows(c)[0]!.error).toBe('에이전트가 답을 마치지 못했습니다')
    wait(10); await c.tick(); expect(rows(c)[0]!.error).toContain('확인하지 못함'); expect(f.made).toHaveLength(1)
    // 거절한 뒤의 다시 보기도 바로 거절하지 않고 새로 읽기를 기다린다
    wait(11); await c.tick(); paid = undefined; wait(5); await c.tick(); expect(f.made).toHaveLength(2)
  })
})

describe('답과 차례', () => {
  const read = (text: string, prs: SpecPr[] = []) => readSpecDoc(text, { file: SPEC, prs })
  const asked = askedOf(read(ready()))
  it('마지막으로 말한 결과를 읽고, 모르는 말과 빠진 조건은 받지 않는다', () => {
    expect(readDone('- **C1**: 어긋남 — 아직\nC1: 맞음\n`C2`: 어긋남', asked)!.results).toMatchObject([{ id: 'C1', ok: true }, { id: 'C2', ok: false, text: '이유를 적지 않음' }])
    for (const bad of ['', 'C1: 맞음', 'C1: 맞음\nC2: 맞음직함', 'C1: 맞음\nC2: 모름', 'C1: 맞음\nC20: 맞음']) expect(readDone(bad, asked), bad).toBeNull()
  })
  it('「확인 못 함」은 이유가 있을 때만 받고, 맞음이나 어긋남으로 세지 않는다', () => {
    const got = readDone('C1: 맞음\nC2: 확인 못 함 — 실제 기기가 필요함\nTRY C2: 폰에서 연다', asked)!
    expect(got.results.map((r) => r.id)).toEqual(['C1']); expect(got.tries).toMatchObject([{ id: 'C2', unsure: '실제 기기가 필요함', text: '폰에서 연다' }])
    for (const bad of ['C2: 확인 못 함', 'C2: 확인 못 함 —', 'C2: 확인 못 함 — .', 'C2: 맞음\nC2: 확인 못 함', 'C2: 확인 못 함직 — 가']) expect(readDone(`C1: 맞음\n${bad}`, asked), bad).toBeNull()
    // 마지막 말을 읽는다
    expect(readDone('C1: 맞음\nC2: 확인 못 함 — 폰\nC2: 어긋남 — 없음', asked)).toMatchObject({ results: [{ ok: true }, { ok: false, text: '없음' }], tries: [] })
  })
  it('조건과 PR만 주고 명세의 방법은 주지 않는다', () => {
    const text = donePrompt(read(ready(), [{ number: 8, branch: 'x', state: 'merged', files: ['a.ts', SPEC], date: '2026-12-24' }]), asked, 'abc1234', () => 'RULES')
    expect(text).toContain('#8'); expect(text).toContain('abc1234'); expect(text).not.toContain('차례대로')
  })
  it('열린 PR이 있거나 GitHub를 읽지 못하면 열지 않고 기다린다', () => {
    const list = (s: ReturnType<typeof read>, error: string | null = null) => ({ docs: [{ path: SPEC, title: { ko: '' }, summary: null, updated: null, locked: false, highRisk: false, risk: [], chars: 0, spec: s, course: null }], prs: { at: null, error }, writes: [] })
    expect(nextDone(list(read(ready())), [])).toMatchObject({ open: [{ path: SPEC }], wait: false })
    expect(nextDone(list(read(ready()), 'offline'), [])).toEqual({ open: [], wait: true, lost: [] })
    expect(nextDone(list(read(ready(), [{ number: 9, branch: 'x', state: 'open', files: ['a.ts', SPEC] }])), [])).toEqual({ open: [], wait: true, lost: [] })
  })
})
