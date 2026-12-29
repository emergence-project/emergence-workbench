import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { splitSmall } from './agentSmallFix.js'
import { buildApp } from './app.js'
import { hashOf } from './fsutil.js'

// 작은 실수는 내 문단이어도 바로 고치고 버전 기록에 이유를 남긴다. 확인한 노트 · 잠긴 노트 · 여러 문단은 제안으로 (명세 136 C11)
const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const until = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 100)); expect(ok()).toBe(true) }
const TEXT = '# Note\n\nThe degre is at most 3.\n\nSo $a = b$.\n\nThe last paragraph.\n'

describe('작은 고침 가르기', () => {
  const e = (old: string, to: string, small = true) => ({ old, new: to, reason: '오타', small })
  it('한 문단 안의 고침만 바로 쓰고, 문단을 더하거나 지우거나 합치면 제안으로 보낸다', () => {
    const r = splitSmall(TEXT, [e('degre ', 'degree '), e('So $a = b$.', 'So $a = b$.\n\nNew.'), e('The last paragraph.\n', '')], new Set(), new Set(['The degre is at most 3.']))
    expect(r.text).toBe(TEXT.replace('degre ', 'degree '))
    expect(r.fixes).toEqual([{ before: 'The degre is at most 3.', after: 'The degree is at most 3.', reason: '오타', user: true }])
    expect(r.rest.map((x) => x.hold)).toEqual([true, true])
  })
  it('바뀐 글자(지운 글자 + 더한 글자)가 30자까지면 바로 쓰고, 넘으면 제안으로 보낸다. 바뀌지 않은 앞뒤 글은 세지 않는다', () => {
    const last = 'The last paragraph.', add = (n: number) => e(last, `The last${'x'.repeat(n)} paragraph.`)
    expect(splitSmall(TEXT, [add(30)], new Set(), new Set())).toMatchObject({ fixes: [{ before: last }], rest: [] })
    expect(splitSmall(TEXT, [add(31)], new Set(), new Set())).toMatchObject({ text: TEXT, fixes: [], rest: [{ hold: true }] })
    // 한 글자를 바꾸면 둘로 센다: 16자를 바꾸면 32자
    expect(splitSmall('0123456789abcdef.\n', [e('0123456789abcdef', '가나다라마바사아자차카타파하거너')], new Set(), new Set()).rest).toMatchObject([{ hold: true }])
    // 함께 보낸 작은 고침은 그대로 바로 쓴다
    expect(splitSmall(TEXT, [e('degre ', 'degree '), add(31)], new Set(), new Set())).toMatchObject({ text: TEXT.replace('degre ', 'degree '), rest: [{ hold: true }] })
  })
  it('한 번에 보낸 작은 고침은 문단마다 합쳐서 재고, 넘으면 그 문단의 것을 모두 제안으로 보낸다', () => {
    const last = 'The last paragraph has nine words in it now.', body = `The degre is 3.\n\n${last}\n`
    // 하나씩은 26 · 17 · 12자지만 합치면 53자다
    const three = [e('The last paragraph', 'Our main theorem'), e('has nine words', 'fails for all'), e('in it now', 'n above two')]
    const r = splitSmall(body, three, new Set(), new Set([last]))
    expect(r).toMatchObject({ text: body, fixes: [] })
    expect(r.rest).toEqual(three.map((x) => ({ ...x, hold: true })))
    // 다른 문단의 작은 고침은 바로 쓴다
    const two = splitSmall(body, [three[0]!, e('degre ', 'degree '), ...three.slice(1)], new Set(), new Set([last]))
    expect(two).toMatchObject({ text: body.replace('degre ', 'degree '), fixes: [{ before: 'The degre is 3.', after: 'The degree is 3.' }] })
    expect(two.fixes).toHaveLength(1)
    expect(two.rest.map((x) => x.hold)).toEqual([true, true, true])
    // 합쳐서 30자까지는 바로 쓰고, 31자부터 제안이다
    const add = (n: number) => [e('The last', `The last${'x'.repeat(15)}`), e('it now', `it now${'y'.repeat(n)}`)]
    expect(splitSmall(body, add(15), new Set(), new Set())).toMatchObject({ fixes: [{ before: last, reason: '오타 · 오타' }], rest: [] })
    expect(splitSmall(body, add(16), new Set(), new Set())).toMatchObject({ text: body, fixes: [], rest: [{ hold: true }, { hold: true }] })
    // 혼자 한도를 넘은 고침 뒤의 글에 기댄 고침도 함께 제안이 된다
    const long = 'z'.repeat(40)
    expect(splitSmall(body, [e('nine', long), e(`${long} words`, `${long} word`)], new Set(), new Set())).toMatchObject({ text: body, fixes: [], rest: [{ hold: true }, { hold: true }] })
  })
  it('머리말은 바로 고치지 않고, 검토를 기다리는 에이전트 문단과 작다고 하지 않은 고침은 보통 길로 간다', () => {
    expect(splitSmall('---\nstatus: draft\n---\n\nA.\n', [e('draft', 'solved')], new Set(), new Set())).toMatchObject({ fixes: [], rest: [{ hold: true }] })
    const r = splitSmall(TEXT, [e('last', 'final'), e('So', 'Then', false)], new Set(['The last paragraph.']), new Set())
    expect(r).toMatchObject({ fixes: [], text: TEXT })
    expect(r.rest.some((x) => x.hold)).toBe(false)
  })
  it('틀린 바꾸기가 하나라도 있으면 아무것도 나누지 않고 거절한다', () => {
    expect(() => splitSmall(TEXT, [e('degre ', 'degree '), e('없는 글', 'x', false)], new Set(), new Set())).toThrow()
  })
})

describe('내 문단의 작은 고침', () => {
  let tmp: string, mac: string, app: ReturnType<typeof buildApp>, rid: string
  const at = (n: string) => `workbench/notes/${n}/note.md`
  const text = (n: string) => fs.readFileSync(path.join(mac, at(n)), 'utf8')
  const put = (n: string, body: string) => { fs.mkdirSync(path.dirname(path.join(mac, at(n))), { recursive: true }); fs.writeFileSync(path.join(mac, at(n)), body) }
  const write = async (n: string, edits: object[], more: object = {}) => app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target: { kind: 'note', rid, file: at(n) }, baseHash: hashOf(text(n)), edits, agent: 'claude', ...more } })
  const history = async (n: string) => (await app.inject({ method: 'GET', url: `/api/researches/${rid}/history?path=${encodeURIComponent(at(n))}` })).json().commits as { hash: string; subject: string; authors: { name: string }[]; fix?: { reasons: string[]; reverted?: boolean } }[]
  const revert = (n: string, commit: string, headers = {}) => app.inject({ method: 'POST', url: `/api/researches/${rid}/history/revert`, payload: { path: at(n), commit }, headers })
  const lists = async () => (await app.inject({ method: 'GET', url: `/api/agent-edits?scope=${rid}` })).json() as { reviews: { key: string }[]; attempts: unknown[]; suggestions: { id: string; key: string; before: string; after: string }[] }
  const mineIn = async (n: string) => (await lists()).suggestions.filter((s) => s.key.endsWith(at(n)))
  const small = { old: 'degre ', new: 'degree ', reason: '철자', small: true }

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-smallfix-'))
    const remote = path.join(tmp, 'r.git'); mac = path.join(tmp, 'mac')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]); execFileSync('git', ['clone', '-q', remote, mac], { stdio: 'ignore' })
    g(mac, 'config', 'user.name', 'Researcher'); g(mac, 'config', 'user.email', 'me@example.com')
    fs.mkdirSync(path.join(mac, 'workbench'), { recursive: true }); fs.writeFileSync(path.join(mac, 'workbench/research.yaml'), 'title: T\n')
    for (const n of ['a', 'b', 'c', 'd', 'many', 'bare', 'long', 'sum', 'reasons']) put(n, TEXT)
    put('solved', TEXT); put('locked', TEXT)
    put('twice', '# N\n\n## A\n\nWe are done..\n\n## B\n\nWe are done.\n')
    put('mixed', '# N\n\nWe are done..\n\nThe end.\n')
    fs.writeFileSync(path.join(mac, 'workbench/notes/solved/note.yaml'), 'state: done\n'); fs.writeFileSync(path.join(mac, 'workbench/notes/locked/note.yaml'), 'locked: true\n')
    g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'init'); g(mac, 'push', '-q', '-u', 'origin', 'main')
    fs.mkdirSync(path.join(tmp, 'config')); fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `researches:\n  - id: p\n    path: ${mac}\n`)
    app = buildApp({ configDir: path.join(tmp, 'config') }); rid = 'p'
    await app.ready()
  })
  // 뒤에서 도는 git이 아직 .git에 쓰고 있으면 지우기가 실패한다(ENOTEMPTY): 끝날 때까지 다시 지운다
  afterAll(async () => { await app.close(); await until(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); return true } catch { return false } }) })

  it('이유 없이 고친 뒤에도 그 문단은 내 문단이라 다음 고침이 제안으로 남는다', async () => {
    expect((await write('bare', [{ old: 'degre ', new: 'degree ', small: true }])).json()).toMatchObject({ fixed: 1 })
    await until(() => g(mac, 'log', '-1', '--format=%B', '--', at('bare')).includes('Small-Fix:'))
    expect((await write('bare', [{ old: 'at most 3', new: 'at most 4' }])).json()).toMatchObject({ suggested: 1 })
    expect(text('bare')).toContain('at most 3')
  })
  const settled = (n: string, k: number) => until(() => g(mac, 'log', '--format=%h', '--', at(n)).split('\n').length === k)

  it('파일이 바로 바뀌고 버전 기록에 이유가 보이며, 되돌리면 앞의 글이 된다', async () => {
    const r = await write('a', [small])
    expect(r.json()).toMatchObject({ ok: true, fixed: 1, changes: 0 })
    expect(r.json().suggested).toBeUndefined()
    expect(text('a')).toBe(TEXT.replace('degre ', 'degree '))
    await settled('a', 2)
    const [c] = await history('a')
    expect(c).toMatchObject({ subject: 'Claude: 철자', fix: { reasons: ['철자'] }, authors: [{ name: 'Claude' }] })
    expect((await lists()).reviews.filter((x) => x.key.endsWith(at('a')))).toEqual([])
    // 되돌리기는 사용자만
    expect((await revert('a', c!.hash, { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    expect((await revert('a', c!.hash)).statusCode).toBe(200)
    expect(text('a')).toBe(TEXT)
    const after = await history('a')
    expect(after[0]!.authors).toMatchObject([{ name: 'Researcher' }])
    expect(after[1]!.fix).toEqual({ reasons: ['철자'], reverted: true })
    expect((await revert('a', c!.hash)).statusCode).toBe(409)
  })

  it('고친 글과 같은 문단이 다른 절에 있어도 되돌리고, 두 번 되돌려도 글을 또 바꾸지 않는다', async () => {
    const twice = text('twice')
    await write('twice', [{ old: 'done..', new: 'done.', small: true, reason: '마침표' }]); await settled('twice', 2)
    const [c] = await history('twice')
    expect((await revert('twice', c!.hash)).statusCode).toBe(200)
    expect(text('twice')).toBe(twice)
    expect((await revert('twice', c!.hash)).statusCode).toBe(409)
    expect(text('twice')).toBe(twice)
  })

  it('올리지 않은 고침이 섞여 되돌리기를 커밋하지 못해도 되돌림으로 보이고, 두 번 되돌리지 않는다', async () => {
    await write('mixed', [{ old: 'done..', new: 'done.', small: true, reason: '마침표' }]); await settled('mixed', 2)
    fs.appendFileSync(path.join(mac, at('mixed')), '\nMy draft.\n')
    const [c] = await history('mixed')
    expect(c!.fix).toEqual({ reasons: ['마침표'] })
    expect((await revert('mixed', c!.hash)).statusCode).toBe(200)
    const back = text('mixed')
    expect(back).toContain('We are done..\n')
    const after = await history('mixed')
    expect(after).toHaveLength(2) // 되돌린 커밋은 없다
    expect(after[0]!.fix).toEqual({ reasons: ['마침표'], reverted: true })
    expect((await revert('mixed', c!.hash)).json().error).toContain('이미 되돌린')
    expect(text('mixed')).toBe(back)
    // 되돌린 문단을 더 고친 뒤에는 고친 글이 들어 있어도 바꾸지 않는다
    put('mixed', back.replace('done..', 'done... Yes.'))
    expect((await revert('mixed', c!.hash)).statusCode).toBe(409)
    expect(text('mixed')).toBe(back.replace('done..', 'done... Yes.'))
    // 고친 글로 돌려놓으면 다시 되돌릴 수 있다
    put('mixed', back.replace('done..', 'done.'))
    expect((await history('mixed'))[0]!.fix).toEqual({ reasons: ['마침표'] })
  })

  it('작은 고침이 든 뒤에도 내 문단이라 큰 고침은 제안이 된다', async () => {
    await write('b', [small]); await settled('b', 2)
    const now = text('b')
    expect((await write('b', [{ old: 'at most 3', new: 'at most 4', reason: '조건' }])).json()).toMatchObject({ suggested: 1 })
    expect(text('b')).toBe(now)
    // 한 번에 보낸 것도: 작은 고침은 쓰고, 큰 고침은 고친 글 위의 제안으로
    expect((await write('d', [small, { old: 'at most 3', new: 'at most 4', reason: '조건' }])).json()).toMatchObject({ fixed: 1, suggested: 1 })
    expect(text('d')).toBe(TEXT.replace('degre ', 'degree '))
    expect(await mineIn('d')).toMatchObject([{ before: 'The degree is at most 3.', after: 'The degree is at most 4.' }])
  })

  it('30자를 넘게 바꾸는 작은 고침은 파일을 두고 제안으로 남는다', async () => {
    expect((await write('long', [{ ...small, old: 'is at most 3', new: 'is at least 4 whenever the graph is connected' }])).json()).toMatchObject({ suggested: 1, changes: 0 })
    expect(text('long')).toBe(TEXT)
    expect(await mineIn('long')).toHaveLength(1)
  })

  it('나눠 보낸 작은 고침이 한 문단에서 합쳐서 30자를 넘으면 파일을 두고 제안 하나로 남는다', async () => {
    const parts = [{ ...small, old: 'is at most', new: 'can be more than' }, { ...small, old: '3.', new: '3 for all graphs.' }]
    expect((await write('sum', parts)).json()).toMatchObject({ suggested: 1, changes: 0 })
    expect(text('sum')).toBe(TEXT)
    expect(await mineIn('sum')).toMatchObject([{ before: 'The degre is at most 3.', after: 'The degre can be more than 3 for all graphs.' }])
  })

  it('커밋할 수 없으면 수정 검토에 이유와 함께 올리고, 그 문단은 여전히 내 문단이다', async () => {
    fs.appendFileSync(path.join(mac, at('c')), '\nMy draft.\n') // 올리지 않은 고침이 섞인 파일
    await write('c', [small])
    let key = ''
    for (let i = 0; i < 50 && !key; i++) { await new Promise((r) => setTimeout(r, 100)); key = (await lists()).reviews.find((x) => x.key.endsWith(at('c')))?.key ?? '' }
    const rv = (await app.inject({ method: 'GET', url: `/api/agent-edits/review?key=${encodeURIComponent(key)}` })).json().review
    expect(rv.hunks).toMatchObject([{ base: 'The degre is at most 3.', current: 'The degree is at most 3.', reason: { reason: '철자' } }])
    expect((await write('c', [{ old: 'at most 3', new: 'at most 4', reason: '조건' }])).json()).toMatchObject({ suggested: 1 })
    await app.inject({ method: 'POST', url: '/api/agent-edits/review', payload: { key, hash: hashOf(text('c')), hunk: rv.hunks[0].id, action: 'revert' } })
    expect(text('c')).toBe(`${TEXT}\nMy draft.\n`)
  })

  it('LaTeX 노트는 버전 기록을 보일 화면이 없으므로, 커밋했어도 수정 검토에 이유와 함께 올린다', async () => {
    const file = 'workbench/notes/tex/main.tex', full = path.join(mac, file)
    fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, 'The degre is at most 3.\n\nSo $a = b$.\n')
    g(mac, 'add', file); g(mac, 'commit', '-qm', 'tex')
    const r = await app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target: { kind: 'note', rid, file }, baseHash: hashOf(fs.readFileSync(full, 'utf8')), edits: [small], agent: 'claude' } })
    expect(r.json()).toMatchObject({ fixed: 1 })
    let key = ''
    for (let i = 0; i < 50 && !key; i++) { await new Promise((ok) => setTimeout(ok, 100)); key = (await lists()).reviews.find((x) => x.key.endsWith(file))?.key ?? '' }
    const rv = (await app.inject({ method: 'GET', url: `/api/agent-edits/review?key=${encodeURIComponent(key)}` })).json().review
    expect(rv?.hunks).toMatchObject([{ base: 'The degre is at most 3.', current: 'The degree is at most 3.', reason: { reason: '철자' } }])
    expect(g(mac, 'status', '--porcelain', '--', file)).toBe('') // 고친 글은 커밋된다
  })

  it('한 번에 보낸 제안은 저마다 자기 이유를 보인다: 지우는 고침의 이유가 다른 카드에 붙지 않는다', async () => {
    await write('reasons', [{ old: 'So $a = b$.\n\n', new: '', reason: '앞 절과 겹침' }, { old: 'last paragraph', new: 'final paragraph of the note', reason: '표현' }])
    expect((await mineIn('reasons')).map((s) => [s.before, (s as { reason?: string }).reason])).toEqual([['So $a = b$.', '앞 절과 겹침'], ['The last paragraph.', '표현']])
  })

  it('확인한 노트 · 잠긴 노트 · 여러 문단의 고침은 파일을 두고 제안으로 남는다', async () => {
    for (const n of ['solved', 'locked']) {
      const was = text(n)
      const r = await write(n, [small, { old: 'The last paragraph.', new: 'The last paragraph.\n\nNew one.', reason: '더함' }], { approved: true })
      expect(r.statusCode).toBe(200)
      expect(r.json()).toMatchObject({ suggested: 2 })
      expect(text(n)).toBe(was)
      expect(await mineIn(n)).toMatchObject([{ after: 'The degree is at most 3.' }, { before: 'The last paragraph.', after: 'The last paragraph.\n\nNew one.' }])
    }
    expect((await lists()).attempts).toEqual([])
    const [s] = await mineIn('solved'), [l] = await mineIn('locked')
    const take = (id: string) => app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id, take: true } })
    expect((await take(s!.id)).statusCode).toBe(200)
    expect(text('solved')).toContain('degree')
    expect((await take(l!.id)).statusCode).toBe(423) // 잠금을 푼 뒤에 승인한다
    expect((await write('many', [{ old: 'at most 3.\n\nSo $a = b$.', new: 'at most 3, so $a = b$.', reason: '합침', small: true }])).json()).toMatchObject({ suggested: 2, changes: 0 })
    expect(text('many')).toBe(TEXT)
  })
})
