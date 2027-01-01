// 앱 문서의 저장 · 승인 · 답 · 되돌리기 (명세 133 PR 5). GitHub는 가짜이고 origin은 임시 폴더다 (appDocsWrite.fixture.ts)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { docHunks, specApproval, specFrontMatter } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { putInFolder } from './appDocsFolder.js'
import { docsRound, guardDocs, safeFile, tellSpoken } from './appDocsJob.js'
import { sectionsSum } from './appDocsApproval.js'
import { COMPARED, DAY, fixture, GOAL, RULES, SPEC, specText, TODO, type Fixture } from './appDocsWrite.fixture.js'

vi.setConfig({ testTimeout: 30_000 })
let f: Fixture, a: ReturnType<Fixture['start']>
beforeEach(() => { f = fixture(); a = f.start() })
afterEach(async () => { await a.writer.idle(); f.clean() })
const settle = async () => { await a.writer.pump(); await a.writer.idle() }
const save = async (p: string, change: (t: string) => string, op: 'save' = 'save') => {
  const text = await f.text(a.docs, p), body = change(text.replace(/^---[\s\S]*?\n---\r?\n/, ''))
  return a.writer.do({ op, path: p, hash: await f.hash(a.docs, p), body })
}
const opened = () => f.st.prs.length
const changedIn = (n: number) => f.g(f.origin, 'diff', '--name-only', `main...${f.st.prs[n]!.branch}`).split('\n').filter(Boolean)
const inPr = (n: number, p: string) => f.g(f.origin, 'show', `${f.st.prs[n]!.branch}:${p}`)

describe('저장', () => {
  it('그 글만 바꾼 PR을 열고, 고치지 않은 줄과 머리말 · 줄 끝은 그대로다', async () => {
    f.st.checks = 'PENDING'
    const before = f.onMain(GOAL)
    const r = await save(GOAL, (t) => t.replace(/\r\n/g, '\n').replace('첫 글', '새 글'))
    expect(r.write).toMatchObject({ path: GOAL, state: 'opening', did: ['save'], locked: true })
    await a.writer.idle()
    expect(opened()).toBe(1)
    expect(changedIn(0)).toEqual([GOAL])
    expect(inPr(0, GOAL)).toBe(before.replace('첫 글', '새 글'))
    expect(f.st.prs[0]!.body).toMatch(/^허락: 2026-12-25 사용자가 앱에서 직접 고쳐 저장함$/m)
    expect(f.st.prs[0]!.body).toMatch(/^소개: 그대로 — \S/m)
    // 화면은 고친 글을 바로 보이고, main은 아직 그대로다
    expect(await f.text(a.docs, GOAL)).toContain('새 글')
    expect(f.onMain(GOAL)).toBe(before)
  })
  it('검사가 통과하기 전에는 합치지 않고, 통과하면 합친다', async () => {
    f.st.checks = 'PENDING'
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await settle()
    expect(f.st.prs[0]!.state).toBe('open')
    expect(f.st.calls.some((c) => c[1] === 'merge')).toBe(false)
    f.st.checks = 'SUCCESS'; await settle()
    expect(f.st.prs[0]!.state).toBe('merged')
    expect(f.onMain(GOAL)).toContain('새 글')
    expect((await a.docs.list()).writes).toMatchObject([{ state: 'merged', undo: true, locked: true }])
  })
  it('검사가 떨어지면 막힌 PR이고 합치지 않는다. 맡기면 그 브랜치에서 대화 하나가 열린다', async () => {
    f.st.checks = 'FAILURE'
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await settle()
    const [w] = (await a.docs.list()).writes
    expect(w).toMatchObject({ state: 'blocked', pr: { number: 100 } })
    expect(w!.error).toContain('check')
    const one = await a.writer.choose({ id: w!.id, act: 'hand' }), two = await a.writer.choose({ id: w!.id, act: 'hand' })
    expect([one.chat, two.chat]).toEqual([w!.id, w!.id])
    expect(f.made).toHaveLength(1)
    // 맡긴 뒤에는 앱이 합치지 않는다
    f.st.checks = 'SUCCESS'; await settle()
    expect(f.st.prs[0]!.state).toBe('open')
  })
  it('맡긴 PR을 버려도 그 대화의 커밋과 PR은 남는다', async () => {
    f.st.checks = 'FAILURE'
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await settle()
    const [w] = (await a.docs.list()).writes, dir = path.join(f.base, w!.id), { branch } = f.st.prs[0]!
    await a.writer.choose({ id: w!.id, act: 'hand' })
    f.put(dir, 'src/a.ts', '2\n'); f.g(dir, 'commit', '-qam', '대화의 커밋'); f.g(dir, 'push', '-q', 'origin', `HEAD:refs/heads/${branch}`)
    await a.writer.choose({ id: w!.id, act: 'drop' })
    expect(f.g(f.origin, 'log', '-1', '--format=%s', branch).trim()).toBe('대화의 커밋')
    expect(fs.existsSync(dir)).toBe(true)
    expect((await a.docs.list()).writes).toEqual([])
  })
  it('다른 PR과 부딪히면 막힌 PR이고, 버리면 PR이 닫히고 앞의 글이 보인다', async () => {
    f.st.conflict = true
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await settle()
    const [w] = (await a.docs.list()).writes
    expect(w!.state).toBe('blocked')
    await a.writer.choose({ id: w!.id, act: 'drop' })
    await f.work.checks(path.join(f.base, w!.id), f.st.prs[0]!.branch)
    expect(f.st.prs[0]!.state).toBe('closed')
    expect((await a.docs.list()).writes).toEqual([])
    expect(await f.text(a.docs, GOAL)).toContain('첫 글')
  })
  it('화면에 보인 글과 지금 글이 다르면 저장하지 않고 지금 글을 준다', async () => {
    const hash = await f.hash(a.docs, GOAL)
    f.mainChanged(GOAL, '# 비전\n\n남이 고친 글\n'); f.g(f.root, 'fetch', '-q', 'origin')
    const r = await a.writer.do({ op: 'save', path: GOAL, hash, body: '# 비전\n\n내 글\n' })
    expect(r).toMatchObject({ write: null, changed: { text: '# 비전\n\n남이 고친 글\n' } })
    await settle(); expect(opened()).toBe(0)
  })
  it('저장한 뒤 PR을 열기 전에 main이 바뀌었으면 PR을 열지 않고, 새 글 위에 내가 바꾼 곳을 얹어 돌려준다', async () => {
    const now = f.onMain(GOAL).replace('마지막 줄', '남이 고친 줄')
    f.mainChanged(GOAL, now) // 이 컴퓨터는 아직 모른다
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await settle()
    expect(opened()).toBe(0)
    const [w] = (await a.docs.list()).writes
    expect(w!.state).toBe('changed')
    const r = await a.writer.choose({ id: w!.id, act: 'drop' })
    expect(r.changed).toMatchObject({ text: now, before: now.replace('첫 글', '새 글') })
  })
  it('앞에 저장한 것이 그새 바뀐 main에 얹히지 않으면, 새로 한 일을 거절하고 앞의 글을 돌려준다', async () => {
    f.st.checks = 'PENDING'
    await save(GOAL, (t) => t.replace('첫 글', '내 글')); await settle()
    f.mainChanged(GOAL, f.onMain(GOAL).replace('첫 글', '남의 글')); f.g(f.root, 'fetch', '-q', 'origin')
    await expect(save(GOAL, (t) => t.replace('마지막 줄', '끝 줄'))).rejects.toMatchObject({ status: 409 })
    const [w] = (await a.docs.list()).writes
    expect(w).toMatchObject({ state: 'changed', error: expect.stringContaining('바뀐 main') })
    f.st.checks = 'SUCCESS'; await settle(); expect(f.st.prs[0]!.state).toBe('open')
    const r = await a.writer.choose({ id: w!.id, act: 'drop' })
    expect(r.changed!.mine!.text).toContain('내 글'); expect(r.changed!.text).toContain('남의 글')
    await save(GOAL, (t) => t.replace('마지막 줄', '끝 줄')); await settle()
    expect(f.onMain(GOAL)).toContain('남의 글'); expect(f.onMain(GOAL)).toContain('끝 줄')
  })
  it('잇따라 저장하면 열린 PR 하나에 모은다', async () => {
    f.st.checks = 'PENDING'
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await a.writer.idle()
    await a.writer.do({ op: 'idea', path: GOAL, title: '빠르게', line: '1. **빠르게.** 하나' }); await a.writer.do({ op: 'idea', path: GOAL, title: '쉽게', line: '2. **쉽게.** 둘' }); await a.writer.idle()
    expect(opened()).toBe(1)
    expect(inPr(0, GOAL)).toContain('새 글')
    expect(inPr(0, GOAL).match(/\(승인: 2026-12-25\)/g)).toHaveLength(2)
  })
  it('고위험 글은 검사가 통과해도 합치지 않고 브리핑을 기다린다. 맡기면 대화가 브리핑한다', async () => {
    // 규칙은 말로 먼저 고치는 글이라 「직접 고치기」로 저장한다
    await save(RULES, (t) => t.replace('keep this line', 'new line')); await settle(); await settle()
    const [w] = (await a.docs.list()).writes
    expect(w).toMatchObject({ state: 'briefing', locked: true })
    expect(f.st.prs[0]).toMatchObject({ state: 'open', body: expect.stringContaining(`High-risk area: ${RULES}`) })
    expect(f.st.calls.some((c) => c[1] === 'merge')).toBe(false)
    await a.writer.choose({ id: w!.id, act: 'hand' })
    expect(f.made[0]!.text).toContain('독립 검토')
    await settle()
    expect(f.st.prs[0]!.state).toBe('open')
  })
  it('다른 사람이 그 브랜치에 더 올렸으면 합치지 않는다', async () => {
    f.st.checks = 'PENDING'
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await a.writer.idle()
    const { branch } = f.st.prs[0]!, dir = path.join(f.tmp, 'intruder')
    f.g(f.tmp, 'clone', '-q', '-b', branch, f.origin, dir); f.put(dir, 'src/a.ts', '2\n'); f.g(dir, 'commit', '-qam', 'x'); f.g(dir, 'push', '-q', 'origin', branch)
    f.st.checks = 'SUCCESS'; await settle()
    expect(f.st.prs[0]!.state).toBe('open')
    expect((await a.docs.list()).writes[0]!.state).toBe('blocked')
  })
})

describe('고칠 수 있는 글', () => {
  it('목록에 없는 글 · 읽기만인 글 · 저장소 밖은 거절한다', async () => {
    const hash = 'a'.repeat(64)
    for (const p of ['../x.md', '/etc/hosts', '.agents/goals/../../x.md', '.git/config', '.agents/goals/none.md']) await expect(a.writer.do({ op: 'save', path: p, hash, body: 'x' }), p).rejects.toThrow('앱 문서에 없는')
    for (const p of ['.agents/notes/a.md', 'docs/about/home/a.md', TODO]) await expect(save(p, (t) => `${t}x`), p).rejects.toThrow('읽기만')
    await settle(); expect(opened()).toBe(0)
  })
  it('링크와 폴더 밖을 가리키는 자리에는 쓰지 않는다', () => {
    const dir = path.join(f.tmp, 'w'), out = path.join(f.tmp, 'out')
    fs.mkdirSync(path.join(dir, 'a'), { recursive: true }); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'x.md'), '밖'); fs.writeFileSync(path.join(dir, 'a/ok.md'), '')
    fs.symlinkSync(path.join(out, 'x.md'), path.join(dir, 'a/link.md')); fs.symlinkSync(out, path.join(dir, 'b'))
    expect(safeFile(dir, 'a/ok.md')).toBe(path.join(dir, 'a/ok.md'))
    for (const p of ['a/link.md', 'b/x.md', '../out/x.md', path.join(out, 'x.md'), 'a', 'a/none.md', '.git/config']) expect(() => safeFile(dir, p), p).toThrow()
  })
  it('이 컴퓨터의 경로나 대화의 링크를 새로 적으면 저장하지 않는다', async () => {
    for (const s of ['/Users/someone/x', 'http://localhost:4400/#/agent/1', 'https://claude.ai/chat/1']) await expect(save(GOAL, (t) => t.replace('첫 글', s)), s).rejects.toThrow('공개 저장소')
    await expect(a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '/Users/someone/x를 보세요' })).rejects.toThrow('공개 저장소')
  })
})

describe('승인', () => {
  it('화면의 글과 같을 때만 승인하고, 커밋과 날짜를 적고, 맡은 대화에 한 번 알린다', async () => {
    f.claims.push(f.claim({ id: 'holder', pr: 7 }))
    const commit = f.g(f.root, 'rev-parse', 'origin/main').trim(), before = f.onMain(SPEC)
    expect((await a.docs.now(SPEC))!.doc!.spec!.state).toBe('승인 기다림')
    await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) })
    // 누르자마자 내 차례에서 빠진다
    expect((await a.docs.now(SPEC))!.doc!.spec!.state).toBe('승인함')
    await settle()
    const text = f.onMain(SPEC)
    expect(specApproval(text)).toMatchObject({ approved: true, date: DAY })
    expect(text).toContain(`${DAY} 앱에서 「승인」 단추를 누름 · 글 \`${commit.slice(0, 12)}\` · 칸 \`${sectionsSum(before).slice(0, 12)}\`.`)
    // 승인한 글에 status가 남으면 명세 파일 시험(specFiles.test.ts)이 앱의 PR을 떨어뜨린다
    expect(specFrontMatter(before).fields.status).toBe('승인 기다림')
    expect(specFrontMatter(text).fields).not.toHaveProperty('status')
    expect(docHunks(before, text)).toHaveLength(2)
    expect(f.sent.map((s) => s.id)).toEqual(['holder'])
    await settle(); expect(f.sent).toHaveLength(1)
    // 대화의 말로 한 승인도 같은 칸에서 읽는다
    expect(specApproval(specText('2026-12-25 사용자: 「승인」')).approved).toBe(true)
  })
  it('대화에서 말로 한 승인이 main에 들어오면 기다리던 맡은 대화에 한 번만 알린다. 단추의 승인은 두 번 알리지 않는다 (C13)', async () => {
    f.claims.push(f.claim({ id: 'holder', pr: 7 }))
    await a.writer.spoken(); expect(f.sent).toEqual([]) // 처음 볼 때는 적어 두기만 한다
    f.mainChanged(SPEC, specText('2026-12-25 사용자: 「승인」', { compare: COMPARED })); f.g(f.root, 'fetch', '-q', 'origin')
    f.say.deaf = true; await expect(a.writer.spoken()).rejects.toThrow('busy')
    f.say.deaf = false; await a.writer.spoken(); await a.writer.spoken()
    expect(f.sent).toEqual([{ id: 'holder', text: expect.stringContaining('대화에서 한 승인이 main에 들어왔습니다') }])
    // 서버를 다시 켜도 다시 알리지 않는다
    await f.start().writer.spoken(); expect(f.sent).toHaveLength(1)
    // 단추로 한 승인은 그 일의 말로 한 번만 간다
    f.mainChanged(SPEC, specText('승인 전.', { compare: COMPARED })); f.g(f.root, 'fetch', '-q', 'origin'); await a.writer.spoken()
    await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await settle(); await a.writer.spoken()
    expect(f.sent.map((x) => x.text)).toEqual([expect.stringContaining('대화에서 한 승인'), expect.stringContaining('「승인」을 눌렀습니다')])
  })
  it('말로 한 승인의 기준은 main을 제대로 읽은 뒤에만 만들고, 화면이 승인으로 보는 것이고 전에 승인이 없었을 때만 알린다', async () => {
    const P = '.agents/specs/9-x.md', line = (on: string) => `# 9 x\n\n**승인.** ${on}\n`, sent: string[] = [], store: Parameters<typeof tellSpoken>[0] = { jobs: [], takes: {} }
    const chats = { send: (id: string) => { sent.push(id) } } as unknown as Parameters<typeof tellSpoken>[2]
    const run = (source: 'main' | 'bundle', text: string, spec: { approved: boolean; changedSections: string[] }) => tellSpoken(store, () => undefined, chats, { texts: async () => new Map([[P, text]]), list: async () => ({ source, docs: [{ path: P, spec }] }) }, async () => ({ kind: 'chat', id: 'holder' }))
    // main을 읽지 못해 앱에 실린 글을 본 때는 기준을 만들지 않는다: 만들면 main을 읽은 첫 차례에 옛 승인을 모두 새 승인으로 알린다
    await run('bundle', line('승인 전.'), { approved: false, changedSections: [] })
    expect(store.approved).toBeUndefined()
    await run('main', line('승인 전.'), { approved: false, changedSections: [] })
    expect(store.approved).toEqual({})
    // 승인 줄이 생겼어도 승인한 뒤 바뀐 칸이 있으면 화면은 승인으로 보지 않는다
    await run('main', line('2026-12-25 사용자: 「승인」'), { approved: true, changedSections: ['목표'] })
    expect(sent).toEqual([])
    await run('main', line('2026-12-25 사용자: 「승인」'), { approved: true, changedSections: [] })
    expect(sent).toEqual(['holder'])
    // 이미 승인이던 글의 승인 줄만 바뀐 것은 새 승인이 아니다
    await run('main', line('2026-12-26 사용자: 「다시 승인」'), { approved: true, changedSections: [] })
    expect(sent).toEqual(['holder'])
  })
  it('말로 한 승인을 알리다 던져도 확인한 결과를 적는 차례는 돈다', async () => {
    const ran: string[] = [], warned: string[] = []
    await docsRound({ pump: async () => { ran.push('pump') }, spoken: async () => { throw new Error('대화가 바쁨') } }, { tick: async () => { ran.push('tick') } }, (m) => warned.push(m))
    expect(ran).toEqual(['pump', 'tick']); expect(warned).toEqual([expect.stringContaining('대화가 바쁨')])
  })
  it('화면을 연 뒤 글이 바뀌었으면(자세한 글만이라도) 승인하지 않는다', async () => {
    const hash = await f.hash(a.docs, SPEC)
    f.mainChanged(SPEC, f.onMain(SPEC).replace('차례대로', '거꾸로')); f.g(f.root, 'fetch', '-q', 'origin')
    const r = await a.writer.do({ op: 'approve', path: SPEC, hash })
    expect(r.write).toBeNull(); expect(r.changed!.text).toContain('거꾸로')
    await settle(); expect(opened()).toBe(0)
  })
  it('맡은 대화에는 승인이 main에 들어간 뒤에 알린다. 그새 바뀌어 적지 못했으면 알리지 않는다', async () => {
    f.claims.push(f.claim({ id: 'holder', pr: 7 }))
    const approve = async () => { await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await settle() }
    f.mainChanged(SPEC, f.onMain(SPEC).replace('C1. 하나', 'C1. 다른 것')) // 이 컴퓨터는 아직 모른다
    await approve()
    const [w] = (await a.docs.list()).writes
    expect(w!.state).toBe('changed'); await settle(); expect(f.sent).toEqual([])
    await a.writer.choose({ id: w!.id, act: 'drop' })
    f.mainChanged(SPEC, specText('승인 전.', { compare: COMPARED })); f.g(f.root, 'fetch', '-q', 'origin')
    f.st.checks = 'PENDING'; await approve(); expect(f.sent).toEqual([])
    f.st.checks = 'SUCCESS'; await settle(); await settle()
    expect(f.sent.map((s) => s.id)).toEqual(['holder'])
  })
  it('합치기 전에 승인을 취소하면 승인했다고 알리지 않는다', async () => {
    f.claims.push(f.claim({ id: 'holder', pr: 7 })); f.st.checks = 'PENDING'
    for (const op of ['approve', 'cancel'] as const) await a.writer.do({ op, path: SPEC, hash: await f.hash(a.docs, SPEC) })
    f.st.checks = 'SUCCESS'; await settle(); await settle()
    expect(f.sent).toHaveLength(1); expect(f.sent[0]!.text).toContain('승인을 취소했습니다')
  })
  it('비전에 더할 것은 화면에 보인 줄과 같을 때만 승인한다', async () => {
    f.mainChanged(GOAL, f.onMain(GOAL).replace('**빠르게.** 하나', '**빠르게.** 전혀 다른 뜻')); f.g(f.root, 'fetch', '-q', 'origin')
    await expect(a.writer.do({ op: 'idea', path: GOAL, title: '빠르게', line: '1. **빠르게.** 하나' })).rejects.toThrow('그새 바뀌어')
    await settle(); expect(opened()).toBe(0)
  })
  it('견주지 않은 명세는 승인하지 않는다', async () => {
    f.mainChanged(SPEC, specText()); f.g(f.root, 'fetch', '-q', 'origin')
    await expect(a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) })).rejects.toThrow('승인을 기다리는')
  })
  it('승인한 뒤 다섯 칸이 바뀌면 승인 기다림으로 돌아가고 다시 승인할 수 있다. 방법만 바뀌면 그대로다', async () => {
    await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await settle()
    const ok = f.onMain(SPEC), spec = async () => { f.g(f.root, 'fetch', '-q', 'origin'); return (await a.docs.now(SPEC))!.doc!.spec! }
    f.mainChanged(SPEC, ok.replace('차례대로', '거꾸로'))
    expect(await spec()).toMatchObject({ state: '승인함', changedSections: [] })
    f.mainChanged(SPEC, ok.replace('C1. 하나', 'C1. 둘'))
    expect(await spec()).toMatchObject({ state: '승인 기다림', changedSections: ['완료 조건'] })
    await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) })
    expect((await spec()).state).toBe('승인함')
    await settle()
    expect((await spec()).state).toBe('승인함')
  })
  it('승인한 명세를 직접 고치면 고침 줄을 한 번 적고, 합친 뒤에도 승인함이다', async () => {
    await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await settle()
    await save(SPEC, (t) => t.replace('C1. 하나', 'C1. 둘'))
    expect((await a.docs.now(SPEC))!.doc!.spec!.state).toBe('승인함')
    await settle()
    expect(f.onMain(SPEC).match(/^고침: 2026-12-25 · 완료 조건/gm)).toHaveLength(1)
    expect((await a.docs.now(SPEC))!.doc!.spec).toMatchObject({ state: '승인함', changedSections: [] })
    await save(SPEC, (t) => t.replace('차례대로', '거꾸로')); await settle()
    expect(f.onMain(SPEC).match(/^고침:/gm)).toHaveLength(1)
  })
  it('승인을 취소하면 승인 전으로 돌아가고 그 명세의 PR은 합쳐지지 않는다', async () => {
    await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await settle()
    f.claims.push(f.claim({ id: 'holder', pr: 7 }))
    await a.writer.do({ op: 'cancel', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await a.writer.idle()
    expect(f.sent.at(-1)!.text).toContain('승인을 취소했습니다')
    expect(f.stopped).toEqual([7])
    const merge = vi.fn(async () => ({ number: 7, sha: 'x' }))
    const work = { ...f.work, merge, openPrs: async () => [{ number: 7, title: '', url: '', branch: 'claude/x', draft: true, created: DAY, updated: DAY, files: [], link: { spec: SPEC } }, { number: 8, title: '', url: '', branch: 'claude/y', draft: true, created: DAY, updated: DAY, files: [] }] }
    Object.assign(f.work, { openPrs: work.openPrs })
    const held = guardDocs(work, a.writer.held, a.writer.keep)
    const list = vi.spyOn(a.docs, 'list'), one = vi.spyOn(a.docs, 'now')
    await expect(held.merge('d', 'claude/x', { riskOk: 'sha' })).rejects.toThrow('승인을 취소한')
    expect([list.mock.calls.length, one.mock.calls.length]).toEqual([1, 0])
    await held.merge('d', 'claude/y')
    expect(merge).toHaveBeenCalledTimes(1)
    await settle()
    expect(specApproval(f.onMain(SPEC)).approved).toBe(false)
    await expect(held.merge('d', 'claude/x')).rejects.toThrow('승인을 취소한')
    // 다시 승인하면 합쳐진다
    await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) })
    await held.merge('d', 'claude/x'); expect(merge).toHaveBeenCalledTimes(2)
  })
})

describe('답과 할 일', () => {
  it('새 양식에서 「정할 것」이 두 번 나오면 그 칸에 답을 적고, 번호가 겹치면 까닭을 말하고 적지 않는다 (명세 146 PR 2)', async () => {
    const two = (id: string) => `---\narea: 가\n---\n# 200 보기\n\n## 1. 목표\n\n글.\n\n## 4. 정할 것\n\n- Q1. 하나?\n\n## 11. 참고\n\n글\n\n## 4. 정할 것\n\n- ${id}. 둘?\n`
    f.mainChanged(SPEC, two('Q1')); f.g(f.root, 'fetch', '-q', 'origin')
    await expect(a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' })).rejects.toThrow('같은 번호의 물음이 둘')
    f.mainChanged(SPEC, two('Q2')); f.g(f.root, 'fetch', '-q', 'origin')
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q2', words: '나' }); await settle(); await settle()
    expect(f.onMain(SPEC)).toMatch(/- Q2\. 둘\?\n {2}- 답: 2026-12-25 · 나/)
  })
  it('명세의 물음에 답하면 답 줄이 한 번 적히고, 새 대화 하나에 한 번 전해진다', async () => {
    const asks = async () => (await a.docs.now(SPEC))!.doc!.spec!.questions.filter((q) => !q.answer).length
    expect(await asks()).toBe(1)
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가로 합니다' })
    expect(await asks()).toBe(0)
    await expect(a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '다시' })).rejects.toThrow('그새 바뀌어')
    await settle(); await settle()
    expect(f.onMain(SPEC).match(/- 답: 2026-12-25 · 가로 합니다/g)).toHaveLength(1)
    expect(f.made).toHaveLength(1)
    expect(f.made[0]).toMatchObject({ rid: '_app', source: { spec: SPEC }, text: expect.stringContaining('가로 합니다') })
    expect(f.onMain(SPEC)).not.toContain('made-1')
  })
  it('여럿에 한 번에 답하면 모두 적히고 한 번만 전해진다. 하나라도 적지 못하면 하나도 적지 않는다', async () => {
    f.mainChanged(SPEC, `---\narea: 가\n---\n# 200 보기\n\n## 1. 목표\n\n글.\n\n## 4. 정할 것\n\n- Q1. 하나?\n  - 선택: 가\n    - 장점: 빠르다\n- Q2. 둘?\n  - 고르기: 여럿\n  - 선택: 나\n- Q3. 셋?\n`); f.g(f.root, 'fetch', '-q', 'origin')
    await expect(a.writer.do({ op: 'answers', path: SPEC, answers: [{ id: 'Q1', words: '가' }, { id: 'Q9', words: '나' }] })).rejects.toThrow('그새 바뀌어')
    expect((await a.docs.now(SPEC))!.doc!.spec!.questions.every((q) => !q.answer)).toBe(true)
    await a.writer.do({ op: 'answers', path: SPEC, answers: [{ id: 'Q1', words: '가' }, { id: 'Q2', words: '나 · 다' }] })
    await settle(); await settle()
    expect(f.onMain(SPEC)).toMatch(/장점: 빠르다\n {2}- 답: 2026-12-25 · 가\n- Q2\. 둘\?\n[\s\S]*- 답: 2026-12-25 · 나 · 다\n- Q3/)
    expect(f.made).toHaveLength(1)
    const text = f.made[0]!.text
    for (const s of ['물음 2개에 답했습니다', '물음 Q1: 하나?\n답: 가', '물음 Q2: 둘?\n답: 나 · 다', '아직 답하지 않은 물음: 1']) expect(text).toContain(s)
  })
  it('승인하기 전에는 적힌 답을 바꾼다. 읽은 답이 그새 달라졌으면 적지 않는다 (명세 177)', async () => {
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await settle(); await settle()
    const was = (await a.docs.now(SPEC))!.doc!.spec!.questions[0]!.answer!
    await a.writer.do({ op: 'answers', path: SPEC, answers: [{ id: 'Q1', words: '나', was }] }); await settle(); await settle()
    expect(f.onMain(SPEC).match(/- 답: .*/g)).toEqual(['- 답: 2026-12-25 · 나'])
    await expect(a.writer.do({ op: 'answers', path: SPEC, answers: [{ id: 'Q1', words: '다', was }] })).rejects.toThrow('그새 바뀌어')
  })
  it('답한 물음은 앱 밖에서 부른 개발 현황에서도 빠진다 (C39)', async () => {
    // 앱 없이 도는 스크립트를 그대로 부른다. gh는 실패하는 가짜다: GitHub에 닿지 않는다
    const bin = path.join(f.tmp, 'bin'), script = path.join(import.meta.dirname, '../../../scripts/agent-dev-status.mjs')
    fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    const outside = () => execFileSync(process.execPath, [script, '정할 것'], { cwd: f.root, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, RW_CONFIG_DIR: f.config, INIT_CWD: f.root } })
    const q = (await a.docs.now(SPEC))!.doc!.spec!.questions[0]!.text
    expect(outside()).toContain(q)
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가로 합니다' }); await settle(); await settle()
    expect(f.onMain(SPEC).match(/- 답: /g)).toHaveLength(1)
    expect(outside()).not.toContain(q)
  })
  it('목표의 물음에 답해 연 대화에도 그 목표 글이 출처로 붙는다 (명세 133 「대화와 잇기」)', async () => {
    const goal = '.agents/goals/2026-12-20-sample.md'
    f.mainChanged(goal, '---\narea: []\ngoal: 없음\nshort: "보기"\nsummary: "보기 목표"\nstatus: 작성 중\n---\n# 보기 목표\n\n**목표.** 하나.\n\n**정할 것.**\n- Q1. 언제 할까요?\n'); f.g(f.root, 'fetch', '-q', 'origin')
    await a.writer.do({ op: 'answer', path: goal, id: 'Q1', words: '내일' }); await settle(); await settle()
    expect(f.onMain(goal)).toContain('답: 2026-12-25 · 내일')
    expect(f.made).toHaveLength(1)
    expect(f.made[0]).toMatchObject({ rid: '_app', source: { spec: goal }, text: expect.stringContaining('내일') })
  })
  it('앱 밖 에이전트가 맡은 명세면 새 대화를 열지 않고, 맡은 대화가 있으면 그 대화에 전한다', async () => {
    f.claims.push(f.claim({ pr: 7 }))
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await settle()
    expect([f.made.length, f.sent.length]).toEqual([0, 0])
    expect(f.onMain(SPEC)).toContain('답: 2026-12-25 · 가')
  })
  it('누가 맡았는지 읽지 못하면 새 대화를 열지 않고, 읽힌 뒤 한 번 전한다', async () => {
    f.say.error = 'offline'
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await settle()
    expect(f.made).toHaveLength(0)
    f.say.error = null; await settle(); await settle()
    expect(f.made).toHaveLength(1)
  })
  it('맡은 대화의 PR이 같은 글을 고치고 있으면 PR을 따로 열지 않고 그 대화에 줄을 전한다', async () => {
    f.claims.push(f.claim({ id: 'holder', pr: 7 }))
    const prsOn = vi.spyOn(a.docs, 'prsOn').mockResolvedValue([{ number: 7, branch: 'claude/x', title: '' }])
    const r = await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await settle()
    expect(r.write).toMatchObject({ state: 'told', chat: 'holder' })
    expect(opened()).toBe(0)
    expect(f.sent).toHaveLength(1)
    expect(f.sent[0]!.text).toContain('+   - 답: 2026-12-25 · 가')
    prsOn.mockRestore()
    f.mainChanged(SPEC, await f.text(a.docs, SPEC)); f.g(f.root, 'fetch', '-q', 'origin'); await settle()
    expect((await a.docs.list()).writes).toEqual([])
  })
  describe('맡은 대화의 PR이 그 글을 고치지 않으면 답은 앱의 PR로 가고, 알림에 번호와 공개 줄이 있다 (2027-01-02 피드백)', () => {
    const ask = (rows: string) => `---\narea: 가\n---\n# 200 보기\n\n## 1. 목표\n\n글.\n\n## 4. 정할 것\n\n${rows}\n`
    const WAIT = ask('- Q1. 답 기다림\n- Q2. 답 기다림\n- Q3. 답 기다림'), DONE = ask(`- Q1. 답 기다림\n- Q2. 가 (${DAY})\n- Q3. 정함 (${DAY})`)
    /** 맡은 대화 holder의 폴더에 이 글이 있다. null이면 폴더가 없다 */
    const answered = async (folder: string | null) => {
      const dir = path.join(f.base, 'holder')
      f.mainChanged(SPEC, WAIT); f.g(f.root, 'fetch', '-q', 'origin')
      for (const id of ['Q1', 'Q2', 'Q3']) a.talks.ask({ path: SPEC, id, question: `${id}의 원문?`, options: [{ name: '가' }, { name: '나' }] })
      if (folder !== null) { f.g(f.tmp, 'clone', '-q', f.origin, dir); f.put(dir, SPEC, folder) }
      f.claims.push(f.claim({ id: 'holder', pr: 7 }))
      await a.writer.do({ op: 'answers', path: SPEC, answers: [{ id: 'Q2', words: '가' }, { id: 'Q3', words: '내가 쓴 말' }] }); await settle(); await settle()
      expect(f.onMain(SPEC)).toBe(DONE)
      expect(f.sent.map((x) => x.id)).toEqual(['holder'])
      const text = f.sent[0]!.text
      for (const s of ['물음 Q2: Q2의 원문?\n답: 가', '물음 Q3: Q3의 원문?\n답: 내가 쓴 말', `+ - Q2. 가 (${DAY})`, `+ - Q3. 정함 (${DAY})`, '먼저 바꾸면 main과 부딪힙니다']) expect(text).toContain(s)
      return { text, now: folder === null ? null : fs.readFileSync(path.join(dir, SPEC), 'utf8') }
    }
    it('받는 대화의 폴더에도 같은 줄을 적고, 그 대화가 고친 다른 곳은 그대로 둔다', async () => {
      const r = await answered(WAIT.replace('글.', '대화가 고친 글.'))
      expect(r.now).toBe(DONE.replace('글.', '대화가 고친 글.'))
      expect(r.text).toContain('이 줄이 들어 있습니다')
    })
    it('그 대화가 같은 줄을 고쳤으면 덮어쓰지 않고, 적지 않았다고 알린다', async () => {
      const mine = WAIT.replace('- Q2. 답 기다림', '- Q2. 대화가 적은 줄')
      const r = await answered(mine)
      expect(r.now).toBe(mine)
      expect(r.text).toContain('이 대화의 폴더에는 적지 않았습니다')
    })
    it('합쳐지기 전에 버리거나 main이 먼저 바뀌면 그 폴더에서 도로 빼고 알린다', async () => {
      const dir = path.join(f.base, 'holder'), doc = path.join(dir, SPEC), read = () => fs.readFileSync(doc, 'utf8')
      f.mainChanged(SPEC, WAIT); f.g(f.root, 'fetch', '-q', 'origin'); f.g(f.tmp, 'clone', '-q', f.origin, dir)
      a.talks.ask({ path: SPEC, id: 'Q2', question: '둘?', options: [{ name: '가' }] })
      f.claims.push(f.claim({ id: 'holder', pr: 7 })); f.st.checks = 'PENDING'
      const r = await a.writer.do({ op: 'answer', path: SPEC, id: 'Q2', words: '가' }); await settle()
      expect(read()).toContain(`- Q2. 가 (${DAY})`)
      f.put(dir, SPEC, read().replace('글.', '대화가 고친 글.'))
      await a.writer.choose({ id: r.write!.id, act: 'drop' }); await settle()
      expect(read()).toBe(WAIT.replace('글.', '대화가 고친 글.'))
      expect(f.sent).toHaveLength(2)
      expect(f.sent[1]!.text).toContain('main에 들어가지 않습니다')
      // 화면을 연 뒤 GitHub의 main이 같은 줄을 바꿨다: PR을 열지 못한다
      f.mainChanged(SPEC, WAIT.replace('- Q2. 답 기다림', '- Q2. 다른 줄'))
      await a.writer.do({ op: 'answer', path: SPEC, id: 'Q2', words: '가' }); await settle(); await settle(); await settle()
      expect((await a.docs.list()).writes.map((w) => w.state)).toEqual(['changed'])
      expect(read()).toBe(WAIT.replace('글.', '대화가 고친 글.'))
      expect(f.sent).toHaveLength(4)
      expect(fs.readdirSync(path.dirname(doc)).filter((x) => x.endsWith('.tmp'))).toEqual([])
    })
    it('그 대화의 PR로 답이 먼저 main에 들어갔으면, 앱의 PR을 버려도 그 줄을 빼라고 하지 않는다', async () => {
      const dir = path.join(f.base, 'holder'), doc = path.join(dir, SPEC)
      f.mainChanged(SPEC, WAIT); f.g(f.root, 'fetch', '-q', 'origin'); f.g(f.tmp, 'clone', '-q', f.origin, dir)
      a.talks.ask({ path: SPEC, id: 'Q2', question: '둘?', options: [{ name: '가' }] })
      f.claims.push(f.claim({ id: 'holder', pr: 7 })); f.st.checks = 'PENDING'
      const r = await a.writer.do({ op: 'answer', path: SPEC, id: 'Q2', words: '가' }); await settle()
      const put = fs.readFileSync(doc, 'utf8')
      f.mainChanged(SPEC, put)
      await a.writer.choose({ id: r.write!.id, act: 'drop' }); await settle()
      expect(fs.readFileSync(doc, 'utf8')).toBe(put)
      expect(f.sent).toHaveLength(1)
    })
    describe('새 main을 읽지 못하면 아무것도 빼지 않고 다시 본다', () => {
      const MIN = 60_000, backs = () => (JSON.parse(fs.readFileSync(path.join(f.config, 'app-docs-writes.json'), 'utf8')) as { backs?: unknown[] }).backs ?? []
      const fetches = () => f.g(f.root, 'rev-parse', 'origin/main').trim()
      /** 답을 전하고, main을 받지 못하는 채로 버린다 */
      const dropped = async () => {
        const dir = path.join(f.base, 'holder'), doc = path.join(dir, SPEC), read = () => fs.readFileSync(doc, 'utf8')
        f.mainChanged(SPEC, WAIT); f.g(f.root, 'fetch', '-q', 'origin'); f.g(f.tmp, 'clone', '-q', f.origin, dir)
        a.talks.ask({ path: SPEC, id: 'Q2', question: '둘?', options: [{ name: '가' }, { name: '나' }] })
        f.claims.push(f.claim({ id: 'holder', pr: 7 })); f.st.checks = 'PENDING'
        const r = await a.writer.do({ op: 'answer', path: SPEC, id: 'Q2', words: '가' }); await settle()
        const put = read()
        expect(put).toContain(`- Q2. 가 (${DAY})`)
        return { read, put, drop: async () => { await a.writer.choose({ id: r.write!.id, act: 'drop' }); await settle() } }
      }
      const kept = (h: { read: () => string; put: string }) => { expect(h.read()).toBe(h.put); expect(f.sent).toHaveLength(1); expect(backs()).toHaveLength(1) }

      it('main을 받지 못하면 남기고, 앱을 다시 켜고 연결된 뒤 답이 이미 main에 있으면 그대로 둔다', async () => {
        const h = await dropped(); f.st.stale = true
        f.mainChanged(SPEC, h.put)
        await h.drop(); kept(h)
        a = f.start(); f.st.stale = false; f.st.later = 2 * MIN; await settle()
        expect(h.read()).toBe(h.put); expect(f.sent).toHaveLength(1); expect(backs()).toEqual([])
      })
      it('main의 글을 읽지 못해도 남기고, 읽힌 뒤 답이 없으면 빼고 한 번 알린다', async () => {
        const h = await dropped(), real = a.docs.now.bind(a.docs)
        const now = vi.spyOn(a.docs, 'now').mockRejectedValue(new Error('unreadable'))
        // 버린 뒤 화면에 돌려줄 글도 읽지 못한다: 버리기는 이미 끝났다
        await expect(h.drop()).rejects.toThrow('unreadable'); await settle(); kept(h)
        now.mockResolvedValue(null); f.st.later = 2 * MIN; await settle(); kept(h)
        now.mockImplementation(real); f.st.later = 4 * MIN; await settle(); await settle()
        expect(h.read()).toBe(WAIT); expect(f.sent).toHaveLength(2); expect(backs()).toEqual([])
      })
      it('1분 안에는 다시 받지 않고, 이레가 지나면 빼지 않은 채 확인하지 못했다고 알리고 끝낸다', async () => {
        const h = await dropped(); f.st.stale = true; await h.drop(); kept(h)
        const was = fetches(); f.st.stale = false; f.mainChanged('src/a.ts', '2\n')
        f.st.later = MIN / 2; await settle(); await settle()
        expect(fetches()).toBe(was); kept(h)
        f.st.stale = true; f.st.later = 8 * 24 * 60 * MIN; await settle()
        expect(h.read()).toBe(h.put); expect(backs()).toEqual([])
        expect(f.sent).toHaveLength(2); expect(f.sent[1]!.text).toContain('확인하지 못했고')
      })
      it('다시 보기 전에 옆 물음에만 답했으면 버린 답은 그대로 뺀다', async () => {
        const h = await dropped(); f.st.stale = true; await h.drop(); kept(h)
        a.talks.ask({ path: SPEC, id: 'Q1', question: '하나?', options: [{ name: '가' }] })
        await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await settle()
        f.st.stale = false; f.st.later = 2 * MIN; await settle()
        expect(h.read()).not.toContain('- Q2. 가'); expect(backs()).toEqual([])
      })
      it.each(['가', '나'])('다시 보기 전에 사용자가 그 물음에 다시 답했으면(%s) 빼지 않고 멈추라고도 하지 않는다', async (words) => {
        const h = await dropped(); f.st.stale = true; await h.drop(); kept(h)
        await a.writer.do({ op: 'answer', path: SPEC, id: 'Q2', words }); await settle()
        f.st.stale = false; f.st.later = 2 * MIN; await settle()
        expect(h.read()).toBe(h.put); expect(backs()).toEqual([])
        expect(f.sent.filter((x) => x.text.includes('들어가지 않습니다'))).toEqual([])
      })
    })
    it('앞의 답을 전하지 못한 사이 맡은 대화의 PR이 그 글을 고치기 시작해도, 두 답이 모두 앱의 PR로 main에 간다', async () => {
      f.mainChanged(SPEC, WAIT); f.g(f.root, 'fetch', '-q', 'origin')
      for (const id of ['Q1', 'Q2']) a.talks.ask({ path: SPEC, id, question: `${id}?`, options: [{ name: '가' }] })
      f.claims.push(f.claim({ id: 'holder', pr: 7 })); f.say.deaf = true; f.st.checks = 'PENDING'
      await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await settle()
      expect(f.sent).toEqual([])
      vi.spyOn(a.docs, 'prsOn').mockResolvedValue([{ number: 7, branch: 'claude/x', title: '' }])
      const r = await a.writer.do({ op: 'answer', path: SPEC, id: 'Q2', words: '가' })
      expect(r.write!.state).not.toBe('told')
      f.say.deaf = false; f.st.checks = 'SUCCESS'; f.st.later = 60_000; await settle(); await settle(); await settle()
      expect(f.onMain(SPEC)).toBe(WAIT.replace('- Q1. 답 기다림', `- Q1. 가 (${DAY})`).replace('- Q2. 답 기다림', `- Q2. 가 (${DAY})`))
      expect(f.sent).toHaveLength(2)
      for (const x of f.sent) expect(x.text).toContain('따로 PR로 main에')
    })
    it('main이 다른 물음에 같은 답을 먼저 적었으면 답을 말없이 버리지 않고, 내 답이 먼저 들어갔으면 PR을 열지 않고 끝낸다', async () => {
      const two = (q1: string, q2: string) => ask(`- Q1. 하나?${q1}\n- Q2. 둘?${q2}`), said = `\n  - 답: ${DAY} · 가`
      f.mainChanged(SPEC, two('', '')); f.g(f.root, 'fetch', '-q', 'origin'); await a.docs.list()
      f.mainChanged(SPEC, two('', said))
      await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await settle(); await settle()
      expect((await a.docs.list()).writes.map((w) => w.state)).toEqual(['changed'])
      await a.writer.choose({ id: (await a.docs.list()).writes[0]!.id, act: 'drop' })
      f.mainChanged(SPEC, two('', '')); f.g(f.root, 'fetch', '-q', 'origin')
      f.mainChanged(SPEC, two(said, ''))
      await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await settle(); await settle()
      expect((await a.docs.list()).writes).toEqual([])
      expect(opened()).toBe(0)
    })
    it('대화가 짐작한 결과를 적어 두었으면 이 줄이 있다고 하지 않는다', async () => {
      const mine = WAIT.replace('- Q3. 답 기다림', '- Q3. 짐작한 문장 (2026-12-20)')
      const r = await answered(mine)
      expect(r.now).toBe(mine)
      expect(r.text).toContain('이 대화의 폴더에는 적지 않았습니다')
    })
    it('폴더가 없으면 적지 않았다고 알린다', async () => {
      expect((await answered(null)).text).toContain('이 대화의 폴더에는 적지 않았습니다')
    })
    it('그 글이 바로 가기면 따라가 쓰지 않는다', async () => {
      const dir = path.join(f.tmp, 'linked'), out = path.join(f.tmp, 'out.md')
      fs.writeFileSync(out, WAIT); fs.mkdirSync(path.dirname(path.join(dir, SPEC)), { recursive: true }); fs.symlinkSync(out, path.join(dir, SPEC))
      expect(await putInFolder(dir, SPEC, { before: WAIT, after: DONE })).toBe(false)
      expect(fs.readFileSync(out, 'utf8')).toBe(WAIT)
    })
  })
  it('할 일 하나의 물음 여럿에 한 번에 답하면 그 할 일에만 모두 적히고 한 번만 전해진다', async () => {
    f.mainChanged(TODO, '# 할 일\n\n## 다음\n\n- **2 표를 고친다.** 글\n  - Q1. 어느 표인가요?\n  - Q2. 언제 할까요?\n  - Q3. 누가 하나요?\n- **3 이름을 바꾼다.**\n  - Q1. 무슨 이름인가요?\n'); f.g(f.root, 'fetch', '-q', 'origin')
    const todo = (await a.docs.list()).todo.asks[0]!.id.split('#')[0]!
    await expect(a.writer.do({ op: 'answers', path: TODO, todo, answers: [{ id: 'Q1', words: '첫 표' }, { id: 'Q9', words: '없음' }] })).rejects.toThrow('그새 바뀌어')
    await a.writer.do({ op: 'answers', path: TODO, todo, answers: [{ id: 'Q1', words: '첫 표' }, { id: 'Q2', words: '내일' }] })
    expect((await a.docs.list()).todo.asks.map((x) => x.id.split('#')[1])).toEqual(['Q3', 'Q1'])
    await settle(); await settle()
    expect(f.onMain(TODO)).toMatch(/Q1\. 어느 표인가요\?\n +- 답: 2026-12-25 · 첫 표\n +- Q2\. 언제 할까요\?\n +- 답: 2026-12-25 · 내일\n +- Q3\. 누가 하나요\?\n- \*\*3 /)
    expect(f.onMain(TODO).match(/- 답: /g)).toHaveLength(2)
    expect(opened()).toBe(1); expect(f.made).toHaveLength(1)
    for (const s of ['물음 2개에 답했습니다', '물음 Q1: 어느 표인가요?\n답: 첫 표', '물음 Q2: 언제 할까요?\n답: 내일', '아직 답하지 않은 물음: 1']) expect(f.made[0]!.text).toContain(s)
  })
  it('할 일을 더하는 같은 요청이 두 번 와도 한 줄이다', async () => {
    await Promise.all([a.writer.do({ op: 'add', words: '새 일.' }), a.writer.do({ op: 'add', words: '새 일.' })]); await settle(); await settle()
    await a.writer.do({ op: 'add', words: '새  일' }); await settle()
    expect(f.onMain(TODO).match(/새 일/g)).toHaveLength(1); expect(opened()).toBe(1)
  })
  it('할 일: 했음은 줄을 지우고, 더하면 한 줄이 늘고, 맡기면 대화 하나가 열린다', async () => {
    const todo = async () => (await a.docs.list()).todo
    const mine = (await todo()).mine[0]!, ask = (await todo()).asks[0]!
    await a.writer.do({ op: 'done', todo: mine.id }); await a.writer.do({ op: 'add', words: '새 일' })
    await a.writer.do({ op: 'answer', path: TODO, todo: ask.id.split('#')[0]!, id: 'Q1', words: '첫 표' })
    expect(await todo()).toEqual({ mine: [], asks: [] })
    await settle(); await settle()
    expect(opened()).toBe(1)
    expect(f.onMain(TODO)).toContain('- **새 일.**'); expect(f.onMain(TODO)).not.toContain('앱을 깐다')
    const id = ask.id.split('#')[0]!
    // 답한 할 일은 답을 받은 대화가 이미 있다
    expect(await a.writer.takeTodo(id)).toEqual(await a.writer.takeTodo(id))
    expect(f.made).toHaveLength(1)
    expect(f.made[0]!.source).toMatchObject({ todo: expect.stringContaining('표를 고친다') })
  })
})

describe('대화에 전한 말은 말없이 사라지지 않는다', () => {
  const told = async () => {
    f.claims.push(f.claim({ id: 'holder', pr: 7 }))
    vi.spyOn(a.docs, 'prsOn').mockResolvedValue([{ number: 7, branch: 'claude/x', title: '' }])
    return (await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' })).write!
  }
  const now = async () => (await a.docs.list()).writes[0]
  it('보내는 사이 그 명세를 맡은 이가 바뀌어도, 전하기로 한 대화에 보낸다', async () => {
    f.say.deaf = true
    expect(await told()).toMatchObject({ state: 'told', chat: 'holder' })
    await a.writer.idle(); f.claims.splice(0); await settle()
    expect(f.sent).toHaveLength(0); expect((await now())!.state).toBe('told')
    f.say.deaf = false; await settle(); await settle()
    expect(f.sent.map((s) => s.id)).toEqual(['holder'])
  })
  it('글이 바뀌었는데 내 줄이 없으면 「그새 바뀜」으로 돌려주고 쓴 글을 준다. 그 PR이 열려 있으면 기다린다', async () => {
    const { id } = await told(); await settle()
    f.mainChanged(SPEC, f.onMain(SPEC).replace('차례대로', '거꾸로')); f.g(f.root, 'fetch', '-q', 'origin'); await settle()
    expect((await now())!.state).toBe('told')
    vi.spyOn(a.docs, 'prsOn').mockResolvedValue([]); await settle()
    expect(await now()).toMatchObject({ state: 'changed', error: expect.stringContaining('넣지 않았습니다') })
    const r = await a.writer.choose({ id, act: 'drop' })
    expect(r.changed!.text).toContain('거꾸로'); expect(r.changed!.mine!.text).toContain('답: 2026-12-25 · 가')
  })
  it('전하지 못한 채 그 대화가 없어졌으면 돌려준다', async () => {
    f.say.deaf = true; await told(); f.rows.delete('holder'); await settle()
    expect((await now())!.state).toBe('changed')
  })
  it('그 대화가 내 줄과 다른 줄을 함께 넣었으면 끝난 일이다', async () => {
    await told(); await settle()
    f.mainChanged(SPEC, (await f.text(a.docs, SPEC)).replace('차례대로', '거꾸로')); f.g(f.root, 'fetch', '-q', 'origin'); await settle()
    expect(await now()).toBeUndefined()
  })
})

describe('대화에 전한 고침에 더할 때', () => {
  it('그 대화가 다른 줄만 바꾸어 앞의 고침이 없으면 새로 한 일을 거절하고, 앞의 고침은 남긴다', async () => {
    f.claims.push(f.claim({ id: 'holder', pr: 7 }))
    vi.spyOn(a.docs, 'prsOn').mockResolvedValue([{ number: 7, branch: 'claude/x', title: '' }])
    await a.writer.do({ op: 'answer', path: SPEC, id: 'Q1', words: '가' }); await settle()
    f.mainChanged(SPEC, f.onMain(SPEC).replace('차례대로', '거꾸로')); f.g(f.root, 'fetch', '-q', 'origin')
    await expect(save(SPEC, (t) => t.replace('거꾸로', '함께'))).rejects.toMatchObject({ status: 409 })
    expect((await a.docs.list()).writes).toMatchObject([{ state: 'told', did: ['answer'] }])
  })
})

describe('PR을 보는 사이', () => {
  const looks = async () => { const n = f.st.calls.length; await settle(); return f.st.calls.length - n }
  const later = (hours: number) => { f.st.later += hours * 3_600_000 }
  it('오래 걸리면 뜸하게 보고, 이레가 지나면 그만 보고 알린다. 다시 시도하면 다시 본다', async () => {
    f.st.checks = 'PENDING'
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await a.writer.idle()
    expect(await looks()).toBeGreaterThan(0)
    later(1); expect(await looks()).toBeGreaterThan(0); expect(await looks()).toBe(0)
    later(48); expect(await looks()).toBeGreaterThan(0); later(0.5); expect(await looks()).toBe(0)
    later(24 * 6); await settle()
    const w = (await a.docs.list()).writes[0]!
    expect(w).toMatchObject({ state: 'blocked', error: expect.stringContaining('더 보지 않습니다') })
    later(24); expect(await looks()).toBe(0)
    f.st.checks = 'SUCCESS'
    await a.writer.choose({ id: w.id, act: 'retry' }); await a.writer.idle()
    expect(f.st.prs[0]!.state).toBe('merged')
  })
  it('막힌 PR도 뜸하게 보고, 다른 곳에서 합쳐진 것은 알아챈다', async () => {
    f.st.checks = 'FAILURE'
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await settle()
    later(1); await settle(); expect(await looks()).toBe(0)
    later(24 * 8); await settle()
    expect((await a.docs.list()).writes[0]!.error).toMatch(/check.*더 보지 않습니다/)
  })
})

describe('연결이 없을 때와 다시 켰을 때', () => {
  it('소개 글을 올린 뒤 PR의 번호를 적기 전에 앱이 멈췄어도 이어서 합친다', async () => {
    const ABOUT = 'docs/about/home/a.md'
    f.mainChanged('docs/about/index.yaml', `tabs:\n  - { id: guides, groups: [ { items: [ ${ABOUT} ] } ] }\n`); f.g(f.root, 'fetch', '-q', 'origin')
    const submit = f.work.submit
    let up: () => void = () => {}
    const pushed = new Promise<void>((r) => { up = r })
    Object.assign(f.work, { submit: async (...x: Parameters<typeof submit>) => { await submit(...x); up(); return new Promise(() => {}) } })
    await save(ABOUT, (t) => `${t}\n한 줄\n`); await pushed
    expect(changedIn(0)).toContain('apps/web/src/about/prs/100.json')
    Object.assign(f.work, { submit }); a = f.start(); await settle(); await settle()
    expect((await a.docs.list()).writes[0]).toMatchObject({ state: 'merged', error: null })
    expect(opened()).toBe(1)
  })
  it('둔 승인은 연결된 뒤 한 번만 보낸다. 앱을 다시 켜도 같다', async () => {
    f.st.down = true
    await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await settle()
    expect((await a.docs.list()).writes).toMatchObject([{ state: 'queued' }])
    expect(opened()).toBe(0)
    a = f.start()
    expect((await a.docs.now(SPEC))!.doc!.spec!.state).toBe('승인함')
    f.st.down = false; await settle(); await settle()
    expect(opened()).toBe(1)
    expect(f.onMain(SPEC).match(/단추를 누름/g)).toHaveLength(1)
  })
  it('둔 저장도 연결된 뒤 한 번만 보낸다. 앱을 다시 켜도 같다 (C42)', async () => {
    f.st.down = true
    await save(GOAL, (t) => t.replace('첫 글', '둔 글')); await settle()
    expect((await a.docs.list()).writes).toMatchObject([{ state: 'queued' }])
    a = f.start(); await settle()
    expect(opened()).toBe(0); expect(await f.text(a.docs, GOAL)).toContain('둔 글')
    f.st.down = false
    for (let i = 0; i < 3; i++) await settle()
    a = f.start(); await settle()
    expect(opened()).toBe(1)
    expect(f.onMain(GOAL)).toContain('둔 글')
    expect(f.g(f.origin, 'log', '--format=%s', 'main', '--', GOAL).trim().split('\n')).toHaveLength(2)
  })
  it('합치고 앱이 멈췄어도 새 PR을 열지 않는다', async () => {
    f.st.checks = 'PENDING'
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await a.writer.idle()
    f.st.checks = 'SUCCESS'
    await f.work.merge(path.join(f.base, (await a.docs.list()).writes[0]!.id), f.st.prs[0]!.branch)
    a = f.start(); await settle()
    expect(opened()).toBe(1)
    expect((await a.docs.list()).writes[0]!.state).toBe('merged')
  })
})

describe('되돌리기', () => {
  it('합쳤지만 이 컴퓨터가 아직 받지 못했을 때 되돌려도 잃지 않는다', async () => {
    const before = f.onMain(GOAL)
    f.st.stale = true
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await settle()
    expect(f.onMain(GOAL)).toContain('새 글')
    f.st.later += 1000
    await a.writer.do({ op: 'undo', id: (await a.docs.list()).writes[0]!.id })
    expect(await f.text(a.docs, GOAL)).toBe(before)
    await settle(); f.st.stale = false; await settle()
    expect(f.onMain(GOAL)).toBe(before); expect(opened()).toBe(2)
    expect(await f.text(a.docs, GOAL)).toBe(before)
  })
  it('고위험인지를 글마다 알린다: 둘 다 잠긴 글이어도 AGENTS.md는 아니고 development.md는 고위험이다', async () => {
    const at = (await a.docs.list()).docs, of = (p: string) => at.find((d) => d.path === p)
    expect(of('AGENTS.md')).toMatchObject({ locked: true, highRisk: false })
    expect(of(RULES)).toMatchObject({ locked: true, highRisk: true })
  })
  it('여러 글을 되돌릴 때 뒤의 글이 잠겨 있으면 허락 줄을 적는다', async () => {
    const files = await Promise.all(['.agents/decisions.md', 'AGENTS.md'].map(async (path) => { const before = await f.text(a.docs, path); return { path, before, after: `${before}\n더함\n` } }))
    await a.writer.approveWords('더해 줘', files); await settle()
    expect((await a.docs.list()).writes[0]).toMatchObject({ state: 'merged', locked: true, highRisk: false })
    await a.writer.do({ op: 'undo', id: (await a.docs.list()).writes[0]!.id }); await a.writer.idle()
    expect(f.st.prs[1]!.body).toMatch(/^허락: .*「되돌리기」/m)
  })
  it('앞의 글과 바이트까지 같게 만든다', async () => {
    const before = f.onMain(GOAL)
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await settle()
    await a.writer.do({ op: 'undo', id: (await a.docs.list()).writes[0]!.id })
    expect(await f.text(a.docs, GOAL)).toBe(before)
    await settle()
    expect(f.onMain(GOAL)).toBe(before)
    expect(await f.text(a.docs, GOAL)).toBe(before)
    expect(f.st.prs[1]!.body).toMatch(/^허락: /m)
  })
  it('그 뒤에 글이 또 바뀌었으면 되돌리지 않고 바뀐 곳을 준다', async () => {
    const before = f.onMain(GOAL)
    await save(GOAL, (t) => t.replace('첫 글', '새 글')); await settle()
    const now = `${f.onMain(GOAL)}\n남의 줄`
    f.mainChanged(GOAL, now); f.g(f.root, 'fetch', '-q', 'origin')
    expect(await a.writer.do({ op: 'undo', id: (await a.docs.list()).writes[0]!.id })).toMatchObject({ write: null, changed: { text: now, before } })
    await settle(); expect(opened()).toBe(1)
  })
})

describe('화면의 사용자만', () => {
  it('에이전트의 저장 · 승인 · 답 · 되돌리기 · 맡기기 요청은 모두 거절하고, 화면의 요청만 듣는다', async () => {
    const app = buildApp({ configDir: f.config, aboutRepo: { root: f.root, running: 'x' }, agentApp: f.work })
    try {
      const hash = await f.hash(a.docs, GOAL), text = await f.text(a.docs, GOAL)
      const all = [
        ...[{ op: 'save', path: GOAL, hash, body: 'x' }, { op: 'front', path: GOAL, hash, fields: {} }, { op: 'approve', path: SPEC, hash }, { op: 'cancel', path: SPEC, hash }, { op: 'idea', path: GOAL, title: '빠르게', line: '1. **빠르게.** 하나' },
          { op: 'answer', path: SPEC, id: 'Q1', words: '가' }, { op: 'answers', path: SPEC, answers: [{ id: 'Q1', words: '가' }] }, { op: 'done', todo: '1' }, { op: 'add', words: '가' }, { op: 'words', id: 'x' }, { op: 'undo', id: 'x' },
          ...['confirm', 'repick'].map((op) => ({ op, path: SPEC, id: 'C1', sum: 'a'.repeat(14) })), { op: 'reject', path: SPEC, id: 'C1', sum: 'a'.repeat(14), words: '가' }, { op: 'reopen', path: SPEC, picks: [{ id: 'C1', sum: 'a'.repeat(14) }] }, { op: 'lock', path: 'AGENTS.md', on: false }, { op: 'lock', path: GOAL, on: true }].map((payload) => ['/api/app-docs/write', payload] as const),
        ...['hand', 'drop', 'retry'].map((act) => ['/api/app-docs/write/act', { id: 'x', act }] as const),
        ['/api/app-docs/check', { kind: 'words', path: SPEC, words: '가' }] as const, ['/api/app-docs/check', { kind: 'done', path: SPEC }] as const, ['/api/app-docs/todo/take', { todo: '1' }] as const,
      ]
      for (const [url, payload] of all) for (const headers of [{}, { 'x-rw-agent': 'claude' }, { 'x-rw-agent': 'claude', 'x-rw-screen': '1' }]) {
        const r = await app.inject({ method: 'POST', url, payload, headers })
        expect(r.statusCode, `${url} ${JSON.stringify(payload)} ${JSON.stringify(headers)}`).toBe(403)
      }
      expect((await app.inject({ method: 'DELETE', url: '/api/app-docs/check?id=x', headers: { 'x-rw-agent': 'claude' } })).statusCode).toBe(403)
      expect((await app.inject('/api/app-docs')).json()).toMatchObject({ editable: true, writes: [], checks: [] })
      // 에이전트의 다시 시도는 대화의 길로만 온다: 앱 문서의 길에는 없고, 없는 대화와 없는 중앙은 거절하고, 번호 말고 다른 칸은 받지 않는다
      const retry = (url: string, payload: object = { number: 1 }) => app.inject({ method: 'POST', url, headers: { 'x-rw-agent': 'claude' }, payload }).then((r) => r.statusCode)
      expect(await retry('/api/app-docs/retry')).toBe(404); expect(await retry('/api/agent-chats/none/doc-pr-retry')).toBe(404); expect(await retry('/api/agent-central/doc-pr-retry')).toBe(409)
      expect(await retry('/api/agent-chats/none/doc-pr-retry', { number: 1, act: 'drop' })).toBe(400)
      // 이유가 없는 「아님」은 보내지지 않는다 (명세 133 C25)
      for (const more of [{}, { words: '' }, { words: '  ' }]) expect((await app.inject({ method: 'POST', url: '/api/app-docs/write', headers: { 'x-rw-screen': '1' }, payload: { op: 'reject', path: SPEC, id: 'C1', sum: 'a'.repeat(14), ...more } })).statusCode).toBe(400)
      const ok = await app.inject({ method: 'POST', url: '/api/app-docs/write', headers: { 'x-rw-screen': '1' }, payload: { op: 'save', path: GOAL, hash, body: text.replace('첫 글', '새 글') } })
      expect(ok.json()).toMatchObject({ write: { path: GOAL, did: ['save'] }, changed: null })
      expect((await app.inject(`/api/app-docs/reach?path=${encodeURIComponent('AGENTS.md')}`)).json()).toMatchObject({ files: 3, names: expect.arrayContaining([RULES]) })
      await vi.waitFor(() => expect(f.st.prs).toHaveLength(1), { timeout: 20_000 })
      await vi.waitFor(async () => expect((await app.inject('/api/app-docs')).json().writes[0].pr).not.toBeNull(), { timeout: 20_000 })
    } finally { await app.close() }
  })
})
