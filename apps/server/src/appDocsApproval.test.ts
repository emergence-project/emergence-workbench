// 승인한 명세가 언제 다시 승인을 기다리는가: 사용자의 저장은 앱이 연 PR이 합쳐진 기록으로만 센다 (명세 133 C26, appDocsApproval.ts)
import { APPROVED_SECTIONS, specApproval } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sectionsSum } from './appDocsApproval.js'
import { DAY, fixture, SPEC, type Fixture } from './appDocsWrite.fixture.js'

vi.setConfig({ testTimeout: 30_000 })
let f: Fixture, a: ReturnType<Fixture['start']>
beforeEach(() => { f = fixture(); a = f.start() })
afterEach(async () => { await a.writer.idle(); f.clean() })
const settle = async () => { await a.writer.pump(); await a.writer.idle() }
const fetch = () => f.g(f.root, 'fetch', '-q', 'origin')
const spec = async () => { fetch(); return (await a.docs.now(SPEC))!.doc!.spec! }
const approve = async () => { await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await settle() }
const save = async (from: string, to: string) => a.writer.do({ op: 'save', path: SPEC, hash: await f.hash(a.docs, SPEC), body: (await f.text(a.docs, SPEC)).replace(/^---[\s\S]*?\n---\n/, '').replace(from, to) })
const agent = (change: (t: string) => string, message?: string) => f.mainChanged(SPEC, change(f.onMain(SPEC)), message)
const end = (line: string) => (t: string) => `${t.trimEnd()}\n${line}\n`
const harder = (t: string) => t.replace('C1. 하나', 'C1. 쉬운 하나')
const APP_LINE = `고침: ${DAY} · 완료 조건 · 사용자가 앱에서 직접 고침`

describe('에이전트가 적은 고침 줄은 승인이 아니다', () => {
  beforeEach(approve)
  const waits = async () => expect(await spec()).toMatchObject({ approved: true, state: '승인 기다림', changedSections: ['완료 조건'] })
  it('조건을 바꾸고 고침 줄을 함께 적었다', async () => {
    agent((t) => end(`고침: ${DAY} · 완료 조건을 쉽게 함 · 시험이 어려움`)(harder(t))); await waits()
  })
  it('커밋 둘로 나누어 적었다 (어느 것이 먼저든)', async () => {
    agent(harder); agent(end(`고침: ${DAY} · 완료 조건을 쉽게 함 · 시험이 어려움`)); await waits()
    agent((t) => t.replace('C1. 쉬운', 'C1. 더 쉬운')); await waits()
  })
  it('앱이 적는 줄을 글자까지 베꼈다. PR의 제목까지 베껴도 같다', async () => {
    agent((t) => end(APP_LINE)(harder(t))); await waits()
    agent((t) => end(APP_LINE)(t.replace('C1. 쉬운', 'C1. 더 쉬운')), '앱 문서: 「5 보기 명세」 고침 (#91)'); await waits()
  })
})

describe('사용자의 저장', () => {
  beforeEach(approve)
  it('합친 뒤에도 승인으로 세고, 에이전트가 방법을 고치며 적은 고침 줄은 그것을 바꾸지 않는다', async () => {
    await save('C1. 하나', 'C1. 둘')
    expect(await spec()).toMatchObject({ state: '승인함', changedSections: [] })
    await settle()
    expect(f.onMain(SPEC)).toContain(APP_LINE)
    expect(await spec()).toMatchObject({ state: '승인함', changedSections: [] })
    agent((t) => end(`고침: ${DAY} · 차례를 바꿈 · 까닭`)(t.replace('차례대로', '거꾸로')))
    expect((await spec()).state).toBe('승인함')
    agent((t) => end(APP_LINE)(t.replace('C1. 둘', 'C1. 셋')))
    expect((await spec()).state).toBe('승인 기다림')
  })
  it('저장을 되돌려도 승인함이다', async () => {
    await save('C1. 하나', 'C1. 둘'); await settle(); f.st.later += 1000; await save('C1. 둘', 'C1. 셋'); await settle()
    await a.writer.do({ op: 'undo', id: (await a.docs.list()).writes.find((w) => w.undo)!.id }); await settle()
    expect(f.onMain(SPEC)).toContain('C1. 둘')
    expect((await spec()).state).toBe('승인함')
  })
  it('그 PR을 이어받은 에이전트가 다섯 칸을 바꾸어 합쳤으면 승인을 기다린다', async () => {
    f.st.checks = 'PENDING'
    await save('C1. 하나', 'C1. 둘'); await a.writer.idle()
    const pr = f.st.prs.at(-1)!, text = f.g(f.origin, 'show', `${pr.branch}:${SPEC}`)
    f.st.prs.splice(0); fetch()
    f.mainChanged(SPEC, text.replace('C1. 둘', 'C1. 아무거나'), `${pr.title} (#${pr.number})\n\n${pr.body}`)
    f.st.down = true
    const other = f.start(); fetch()
    const now = (await other.docs.file(SPEC))!
    expect(now.text).toContain('C1. 아무거나')
    f.put(f.config, 'app-docs-writes.json', '{"jobs":[],"takes":{}}')
    expect((await f.start().docs.now(SPEC))!.doc!.spec!.state).toBe('승인 기다림')
  })
  it('아직 합치지 않은 저장 위에 에이전트의 고침이 합쳐졌으면 승인을 기다린다', async () => {
    f.st.checks = 'PENDING'
    await save('C1. 하나', 'C1. 둘'); await a.writer.idle()
    agent((t) => t.replace('첫 문장', '남의 문장'))
    expect(await spec()).toMatchObject({ state: '승인 기다림' })
  })
})

describe('사용자의 저장에 다른 것이 섞이면 승인으로 세지 않는다', () => {
  beforeEach(approve)
  const others = (t: string) => t.replace('첫 문장', '남의 문장')
  const fresh = async () => { fetch(); f.put(f.config, 'app-docs-writes.json', '{"jobs":[],"takes":{}}'); return (await f.start().docs.now(SPEC))!.doc!.spec! }
  it('저장한 PR이 열린 사이 에이전트가 다른 칸을 바꾸고, 사용자가 같은 글에 답해도 승인을 기다린다', async () => {
    f.st.checks = 'PENDING'
    await save('C1. 하나', 'C1. 둘'); await a.writer.idle()
    agent(others); expect((await spec()).state).toBe('승인 기다림')
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await a.writer.idle()
    expect(await spec()).toMatchObject({ state: '승인 기다림', changedSections: ['목표', '완료 조건'] })
    f.st.checks = 'SUCCESS'; await settle(); await settle()
    expect(f.onMain(SPEC)).toContain('남의 문장'); expect(f.onMain(SPEC)).toContain('C1. 둘'); expect(f.onMain(SPEC)).toContain('답: ')
    expect(await spec()).toMatchObject({ state: '승인 기다림', changedSections: ['목표', '완료 조건'] })
    expect((await fresh()).state).toBe('승인 기다림')
  })
  it('같은 글에 이어서 한 일이 사용자의 것뿐이면 그대로 승인함이다', async () => {
    f.st.checks = 'PENDING'
    await save('C1. 하나', 'C1. 둘'); await a.writer.idle()
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await save('첫 문장', '새 문장'); await a.writer.idle()
    f.st.checks = 'SUCCESS'; await settle(); await settle()
    expect((await fresh()).state).toBe('승인함')
  })
  it('승인한 뒤 바뀐 칸이 있을 때의 저장은 들어가지만 승인이 아니다. 「승인」을 누르면 승인함이다', async () => {
    agent(others); fetch()
    await save('C1. 하나', 'C1. 둘')
    expect((await spec()).state).toBe('승인 기다림')
    await settle(); await settle()
    expect(f.onMain(SPEC)).toContain('C1. 둘'); expect(f.st.prs.at(-1)!.body).not.toContain('사용자가 저장한 칸')
    expect(await spec()).toMatchObject({ state: '승인 기다림', changedSections: ['목표', '완료 조건'] })
    await approve(); expect((await spec()).state).toBe('승인함')
  })
  it('다시 승인하며 함께 저장한 것을 되돌리면, 승인하지 않은 에이전트의 고침은 승인되지 않는다', async () => {
    f.st.later += 1000; agent(others); f.st.checks = 'PENDING'; await spec()
    await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await save('C1. 하나', 'C1. 둘'); await a.writer.idle()
    f.st.checks = 'SUCCESS'; await settle(); await settle()
    expect((await spec()).state).toBe('승인함')
    f.st.later += 1000
    await a.writer.do({ op: 'undo', id: (await a.docs.list()).writes.find((w) => w.undo)!.id }); await settle(); await settle()
    expect(f.onMain(SPEC)).toContain('남의 문장'); expect(f.onMain(SPEC)).toContain('C1. 하나'); expect((await fresh()).state).toBe('승인 기다림')
  })
})

describe('대화의 말로 한 승인 (커밋을 적지 않는다)', () => {
  const said = (day: string) => (t: string) => t.replace('승인 전.', `${day}, 사용자: 「승인」`)
  it('2026-12-25부터는 승인 줄이 main에 들어온 커밋의 글과 견준다', async () => {
    agent(said(DAY)); expect((await spec()).state).toBe('승인함')
    agent((t) => t.replace('차례대로', '거꾸로')); expect((await spec()).state).toBe('승인함')
    agent(harder); expect(await spec()).toMatchObject({ state: '승인 기다림', changedSections: ['완료 조건'] })
    // 바뀐 글을 보고 다시 한 승인
    agent((t) => t.replace(`${DAY}, 사용자: 「승인」`, `${DAY}, 사용자: 「바뀐 것도 승인」`)); expect((await spec()).state).toBe('승인함')
  })
  it('승인을 청하며 조건도 함께 바꾼 커밋이면 그 글이 승인한 글이다. 앱에서 저장한 것도 센다', async () => {
    agent((t) => said(DAY)(harder(t))); expect((await spec()).state).toBe('승인함')
    await save('C1. 쉬운 하나', 'C1. 둘'); await settle(); await settle()
    expect((await spec()).state).toBe('승인함')
  })
  it('커밋과 해시를 함께 적으면 앱에서 한 승인과 같이 견준다', async () => {
    agent((t) => t.replace('승인 전.', `2026-12-24, 사용자: 「승인」 · 글 \`${'c'.repeat(12)}\` · 칸 \`${sectionsSum(t).slice(0, 12)}\``))
    expect((await spec()).state).toBe('승인함')
    agent(harder); expect(await spec()).toMatchObject({ state: '승인 기다림', changedSections: ['완료 조건'] })
  })
  it('그 앞의 승인은 견주지 않는다', async () => {
    agent(said('2026-12-24')); agent(harder)
    expect((await spec()).state).toBe('승인함')
  })
})

describe('다섯 칸', () => {
  beforeEach(approve)
  const add = (line: string) => (t: string) => t.replace('C1. 하나 (시험)', `C1. 하나 (시험)\n${line}`)
  it('칸 하나하나가 바뀌면 그 칸의 이름으로 승인을 기다린다', async () => {
    const was = f.onMain(SPEC), cases: [string, (t: string) => string][] = [['내가 읽을 것', (t) => t.replace('**위험.** 없음.', '**위험.** 있음.')], ['목표', (t) => t.replace('첫 문장', '다른 문장')], ['완료 조건', harder],
      ['하지 않을 것', (t) => t.replace('**방법.**', '**하지 않을 것.** 새 것.\n\n**방법.**')], ['건드릴 영역', (t) => t.replace('`AGENTS.md`, ', '')]]
    expect(cases.map(([n]) => n)).toEqual(APPROVED_SECTIONS)
    for (const [name, change] of cases) { agent(change); expect(await spec(), name).toMatchObject({ state: '승인 기다림', changedSections: [name] }); f.mainChanged(SPEC, was); expect((await spec()).changedSections).toEqual([]) }
  })
  it('근거 · 확인 · 답과 [x]는 세지 않는다. 비슷하게 적은 다른 줄은 센다', async () => {
    agent(add('  - 근거: #1 · `a.test.ts`\n  - 확인: 2026-12-25 · 맞음')); agent((t) => t.replace('- C1.', '- [x] C1.').replace('  - 선택: 가 — 하나', '  - 선택: 가 — 하나\n  - 답: 2026-12-25 · 가'))
    expect((await spec()).changedSections).toEqual([])
    const was = f.onMain(SPEC)
    for (const line of ['- 근거: 맨 앞의 줄', '  - 근거 없이 끝낸다', '  - 예외: 쉬운 것']) { agent(add(line)); expect((await spec()).changedSections, line).toEqual(['완료 조건']); f.mainChanged(SPEC, was) }
  })
})

describe('승인한 때의 글을 읽지 못하면', () => {
  const line = (sum = '') => `${DAY} 앱에서 「승인」 단추를 누름 · 글 \`${'c'.repeat(12)}\`${sum}.`
  it('승인을 기다린다', async () => {
    agent((t) => t.replace('승인 전.', line()))
    expect(specApproval(f.onMain(SPEC)).approved).toBe(true)
    expect((await spec()).state).toBe('승인 기다림')
  })
  it('초안을 승인한 커밋은 합치며 사라진다: 승인 줄에 적은 다섯 칸의 해시와 같을 때만 승인함이다', async () => {
    agent((t) => t.replace('승인 전.', line(` · 칸 \`${sectionsSum(t).slice(0, 12)}\``)))
    expect((await spec()).state).toBe('승인함')
    agent(harder)
    expect(await spec()).toMatchObject({ state: '승인 기다림', changedSections: ['완료 조건'] })
  })
})
