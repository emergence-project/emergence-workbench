// 하는 일 (명세 135): PR 없는 일이 보이고, 합친 일은 빠지고, 정말 부딪히는 것만 알리는지. 임시 저장소만 쓰고 네트워크를 쓰지 않는다
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { DevStatus } from '@rw/core'
import { APP_RID } from '@rw/core/contract/agentChats'
import { FileWorksReply } from '@rw/core/contract/devStatus'
import Fastify from 'fastify'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { appDocsReader } from './appDocs.js'
import { devStatus, fileWorksOf, readWork, setWorkPlaces, workOf } from './devStatus.js'
import { gatherWork, keepWork, readStatus, type WorkGit, type WorkPr } from './devWork.mjs'
import type { RepoGh } from './repoStatus.js'
import { registerAppDocs } from './routes/appDocs.js'

const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dev-work-test-')))
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../scripts/agent-dev-status.mjs')
const URL = 'https://github.com/a/b.git', DAY = 86_400_000
const LINES = Array.from({ length: 30 }, (_, i) => `줄 ${i + 1}`)
/** 스무 줄 넘는 글에서 한 줄만 바꾼다 */
const text = (o: Record<number, string> = {}) => `${LINES.map((l, i) => o[i + 1] ?? l).join('\n')}\n`
const S = (n: number) => `.agents/specs/${n}-s.md`
const spec = (n: number, paths: string) => `---\narea: 가 영역\ngoal: 없음\n---\n# ${n} 명세 ${n}\n\n**목표.** 가.\n\n**완료 조건.**\n- C1. 하나 (시험)\n\n**건드릴 영역.** ${paths}\n\n**승인.** 2026-01-01 「승인」\n`

let n = 0, tmp = '', root = '', config = '', bin = '', scratch = ''
const g = (dir: string, ...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const write = (dir: string, f: string, t: string) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t) }
const save = (dir: string, files: Record<string, string>, msg = '고침') => { for (const [f, t] of Object.entries(files)) write(dir, f, t); g(dir, 'add', '-A'); g(dir, 'commit', '-qm', msg); return g(dir, 'rev-parse', 'HEAD') }
/** main에서 갈라진 작업 폴더 */
const tree = (name: string, from = 'main') => { const d = path.join(tmp, name); g(root, 'worktree', 'add', '-q', d, '-b', `claude/${name}`, from); return d }
const push = (...branches: string[]) => { for (const b of branches) g(root, 'update-ref', `refs/remotes/origin/${b}`, b) }
/** GitHub의 squash 합치기 */
const squash = (branch: string, pr: number) => { g(root, 'merge', '--squash', branch); g(root, 'commit', '-qm', `합침 (#${pr})`); push('main') }

const plain: WorkGit = (dir, args, { env, input }) => new Promise((resolve) => {
  const p = execFile('git', ['-C', dir, ...args], { encoding: 'utf8', env: { ...process.env, ...env } }, (e, out) => resolve({ code: e ? (typeof e.code === 'number' ? e.code : -1) : 0, out }))
  p.stdin!.on('error', () => {})
  p.stdin!.end(input ?? '')
})
const chatsDir = () => path.join(config, 'agent-worktrees')
const look = async (prs: WorkPr[] = [], o: { git?: WorkGit; work?: string; until?: number } = {}) => (await gatherWork({ root, chats: chatsDir(), git: plain, prs: Promise.resolve(prs), since: Date.now() - 3 * DAY, ...o }))!
const branches = (r: Awaited<ReturnType<typeof look>>) => r.list.map((x) => x.branch ?? x.folders[0]!.name).sort()

const gh: RepoGh = async (_d, a) => (a[0] === 'pr' ? '[]' : 'me\n')
const status = async () => (await devStatus(appDocsReader({ root, admin: true, chats: chatsDir(), gh }), { chats: null, feedback: null, at: new Date().toISOString() }))!
const outside = (...args: string[]) => execFileSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, TMPDIR: scratch, PATH: `${bin}:${process.env.PATH}`, RW_CONFIG_DIR: config, INIT_CWD: root } })
const group = (s: DevStatus, id: string) => s.sections.flatMap((x) => x.groups).find((x) => x.id === id)!
const body = (t: string) => t.replace(/모은 때 [\d-]+ [\d:]+/, '').split('\n\n## 이 폴더')[0]!.trim()

beforeEach(() => {
  tmp = path.join(base, String(n++)); root = path.join(tmp, 'app'); config = path.join(tmp, 'config'); bin = path.join(tmp, 'bin'); scratch = path.join(tmp, 'scratch')
  for (const d of [root, scratch, config]) fs.mkdirSync(d, { recursive: true })
  g(root, 'init', '-q', '-b', 'main')
  g(root, 'remote', 'add', 'origin', URL)
  save(root, { 'a.txt': text(), 'b.txt': text(), '.agents/todo.md': '# 할 일\n', [S(1)]: spec(1, '`a.txt` · `lib/`'), [S(2)]: spec(2, '`docs/none.md`') }, '처음')
  push('main')
  write(bin, 'gh', '#!/bin/sh\ncase "$*" in "pr "*) echo "[]";; *) echo me;; esac\n')
  fs.chmodSync(path.join(bin, 'gh'), 0o755)
})
afterAll(() => fs.rmSync(base, { recursive: true, force: true }))

describe('보이는 일', () => {
  it('C1 · C3 커밋하지 않은 고침도 PR 없이 보이고, 앱을 꺼도 같은 줄이다', async () => {
    const d = tree('wip')
    write(d, 'a.txt', text({ 3: '고침' })); write(d, 'lib/새 파일.txt', '새것\n')
    const s = await status(), row = group(s.status, 'work').rows[0]!
    expect(group(s.status, 'work').rows).toHaveLength(1)
    expect(row.title).toBe('claude/wip')
    expect(row.sub.ko).toMatch(/^명세 모름 · \d\d\/\d\d \d\d:\d\d에 고침 · 작업 폴더 wip · 고치는 파일: a\.txt, 새 파일\.txt$/)
    expect(s.text).toContain('### PR 없는 일 (1)')
    expect(body(outside())).toBe(body(s.text))
    // 경로는 어디에도 없다
    expect(JSON.stringify(s)).not.toContain(tmp)
  })
  it('맡은 명세는 커밋 글의 명세 줄, 고친 명세 파일의 차례로 읽고, 승인한 명세의 줄에도 알린다', async () => {
    const a = tree('claimed'), b = tree('edited')
    save(a, { 'a.txt': text({ 3: '고침' }), [S(1)]: `${spec(1, '`a.txt`')}\n고침\n` }, `Do it\n\n명세: ${S(2)} · PR 1`)
    write(b, S(1), `${spec(1, '`a.txt`')}\n고침\n`)
    const s = (await status()).status, sub = (t: string) => group(s, 'work').rows.find((r) => r.title === t)!.sub.ko
    expect(sub('claude/claimed')).toMatch(/^명세 2 「명세 2」 · /)
    expect(sub('claude/edited')).toMatch(/^명세 1 「명세 1」 · /)
    // 명세 글만 고친 일은 그 명세를 만드는 일이 아니다
    expect(group(s, 'approved').rows.map((r) => r.sub.ko)).toEqual(['', 'PR 없이 하는 중: 브랜치 claude/claimed'])
  })
  it('올린 브랜치는 PR이 없을 때만 보이고, 다른 계정의 PR이 가리키는 브랜치도 뺀다', async () => {
    const ids = ['pushed', 'open', 'other'].map((x) => { const id = save(tree(x), { [`${x}.txt`]: 'x\n' }); push(`claude/${x}`); g(root, 'worktree', 'remove', path.join(tmp, x)); return id })
    const r = await look([{ number: 1, branch: 'claude/open', oid: ids[1]!, trusted: true }, { number: 2, branch: 'claude/other', oid: ids[2]!, trusted: false }])
    expect(r.list.filter((x) => x.pr === null)).toMatchObject([{ branch: 'claude/pushed', pushed: true, folders: [], files: ['pushed.txt'] }])
  })
  it('C2 고친 것이 없는 폴더 · 합쳐진 브랜치 · 다른 저장소의 폴더는 보이지 않는다', async () => {
    tree('clean')
    const merged = tree('merged'), behind = tree('behind'), fast = tree('fast')
    save(merged, { 'a.txt': text({ 3: '하나' }) }); save(merged, { 'c.txt': '둘\n' }); save(behind, { 'b.txt': text({ 9: '셋' }) }); save(fast, { 'd.txt': '넷\n' })
    push('claude/merged', 'claude/behind')
    squash('claude/merged', 1); squash('claude/behind', 2)
    g(root, 'merge', '-q', '--no-ff', '-m', '그냥 합침', 'claude/fast'); push('main')
    // 합친 뒤 main이 같은 줄을 또 고치고, 합친 파일을 지운다: 브랜치를 main에 합쳐 보면 부딪히지만 이미 들어간 일이다
    save(root, { 'a.txt': text({ 3: '뒤에 또 고침' }), 'b.txt': text({ 9: '이것도' }) }); fs.rmSync(path.join(root, 'c.txt')); g(root, 'commit', '-qam', '지움'); push('main')
    // 앱 고치기 대화의 자리에 있는 다른 앱의 사본과, 이 앱의 사본
    for (const [name, url] of [['other-app', 'https://github.com/x/y.git'], ['this-app', URL]] as const) {
      const d = path.join(chatsDir(), name)
      g(root, 'clone', '-q', root, d); g(d, 'remote', 'set-url', 'origin', url); g(d, 'checkout', '-qb', `claude/${name}`); write(d, 'e.txt', 'x\n')
    }
    const r = await look()
    expect(r.list).toMatchObject([{ branch: 'claude/this-app', folders: [{ name: 'this-app', chat: true }], files: ['e.txt'] }])
    expect(r.missed).toBe(0)
  })
  it('합친 뒤 같은 이름으로 더 일하면 더 한 것만 보인다', async () => {
    const more = tree('more'), dirty = tree('dirty')
    save(more, { 'a.txt': text({ 3: '하나' }) }); save(dirty, { 'b.txt': text({ 3: '하나' }) })
    squash('claude/more', 1); squash('claude/dirty', 2)
    save(root, { 'a.txt': text({ 3: '뒤에 또 고침' }), 'b.txt': text({ 3: '이것도' }) }); push('main')
    save(more, { 'c.txt': '더 함\n' }); write(dirty, 'd.txt', '더 함\n')
    const r = await look()
    expect(r.list.map((x) => [x.branch, x.files, x.main]).sort()).toEqual([['claude/dirty', ['d.txt'], []], ['claude/more', ['c.txt'], []]])
  })
  it('main과 이어지지 않은 브랜치는 일이 아니다', async () => {
    const d = path.join(tmp, 'shots')
    g(root, 'worktree', 'add', '-q', '--detach', d); g(d, 'checkout', '-q', '--orphan', 'claude/shots'); save(d, { 'p.txt': 'x\n' }); push('claude/shots'); g(root, 'worktree', 'remove', d)
    expect(branches(await look())).toEqual([])
  })
  it('따로 둔 작업 폴더(다른 사본)의 worktree도 본다', async () => {
    const other = path.join(tmp, 'work')
    g(root, 'clone', '-q', root, other); g(other, 'remote', 'set-url', 'origin', URL)
    save(other, { 'a.txt': text({ 2: '저쪽' }) }); g(other, 'branch', '-m', 'claude/there')
    write(tree('here'), 'a.txt', text({ 2: '이쪽' }))
    const r = await look([], { work: other })
    expect(branches(r)).toEqual(['claude/here', 'claude/there'])
    expect(r.pairs).toMatchObject([{ files: ['a.txt'] }])
    setWorkPlaces(() => ({ work: other }))
    try { expect(group((await status()).status, 'work').rows).toHaveLength(2) } finally { setWorkPlaces(() => ({})) }
  })
})

describe('부딪히는 일', () => {
  it('C4 같은 파일의 떨어진 곳은 알리지 않고, 같은 줄은 알린다. 커밋하지 않은 고침도 견준다', async () => {
    const one = tree('one'), two = tree('two'), three = tree('three')
    save(one, { 'a.txt': text({ 3: '하나' }) }); write(two, 'a.txt', text({ 27: '둘' })); write(three, 'a.txt', text({ 3: '셋' }))
    const r = await look()
    expect(branches(r)).toEqual(['claude/one', 'claude/three', 'claude/two'])
    expect(r.pairs.map((p) => [[p.a, p.b].sort(), p.files])).toEqual([[['branch:claude/one', 'branch:claude/three'], ['a.txt']]])
    const s = (await status()).status
    expect(group(s, 'clash').rows).toMatchObject([{ title: 'a.txt', to: null }])
    expect(group(s, 'clash').rows[0]!.sub.ko).toMatch(/브랜치 claude\/one/)
    expect(group(s, 'clash').rows[0]!.sub.ko).not.toMatch(/claude\/two/)
  })
  it('같은 파일을 고치지 않아도 부딪히면 버리지 않는다 (옮긴 폴더에 새 파일)', async () => {
    save(root, { 'old/x.txt': text(), 'old/y.txt': text({ 1: 'y' }) }); push('main')
    const move = tree('move'), add = tree('add')
    g(move, 'mv', 'old', 'new'); g(move, 'commit', '-qm', '옮김')
    write(add, 'old/z.txt', '새것\n')
    expect((await look()).pairs).toHaveLength(1)
  })
  it('PR과도 견주고, main과 부딪히는 파일을 준다. 받지 못한 커밋은 합쳐 보지 못한 것으로 남긴다', async () => {
    const p = tree('pr'), q = tree('q')
    const oid = save(p, { 'a.txt': text({ 3: '하나' }), 'b.txt': text({ 3: '하나' }) })
    write(q, 'a.txt', text({ 3: '둘' }))
    save(root, { 'b.txt': text({ 3: '먼저 들어간 것' }) }); push('main')
    const r = await look([{ number: 7, branch: 'claude/pr', oid, trusted: true }, { number: 8, branch: 'claude/gone', oid: '1'.repeat(40), trusted: true }])
    expect(r.list.find((x) => x.pr === 7)).toMatchObject({ main: ['b.txt'], files: ['a.txt', 'b.txt'] })
    expect(r.pairs).toMatchObject([{ a: 'pr:7', files: ['a.txt'] }])
    expect(r.list.find((x) => x.pr === 8)!.main).toBeNull()
    expect(r.checked).not.toContain('pr:8')
  })
  it('올리지 않은 고침은 그 브랜치의 PR에 더한다', async () => {
    const p = tree('pr'), oid = save(p, { 'a.txt': text({ 3: '하나' }) })
    write(p, 'c.txt', '아직\n')
    expect((await look([{ number: 7, branch: 'claude/pr', oid, trusted: true }])).list).toMatchObject([{ pr: 7, files: ['a.txt', 'c.txt'] }])
  })
})

describe('읽기만 한다', () => {
  /** git은 이미 있는 객체를 또 쓰게 되면 그 파일의 때만 새로 적는다: 객체는 이름과 크기로 견준다 */
  const all = (dir: string): string[] => fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => fs.lstatSync(path.join(dir, f)).isFile()).sort().map((f) => { const st = fs.statSync(path.join(dir, f)); return `${f} ${f.includes('.git/objects/') ? '' : st.mtimeMs} ${st.size}` })
  it('index · 파일 · 참조 · 객체를 바꾸지 않고, 임시 폴더를 남기지 않는다', async () => {
    const d = tree('wip')
    save(d, { 'a.txt': text({ 3: '고침' }) }); write(d, 'b.txt', text({ 4: '올릴 것' })); g(d, 'add', 'b.txt'); write(d, 'b.txt', text({ 4: '그 뒤' })); write(d, 'c.txt', '새것\n'); fs.rmSync(path.join(d, '.agents/todo.md'))
    const before = [...all(root), ...all(d)]
    expect((await look()).list[0]!.files).toEqual(['.agents/todo.md', 'a.txt', 'b.txt', 'c.txt'])
    outside()
    expect([...all(root), ...all(d)]).toEqual(before)
    expect(fs.readdirSync(scratch)).toEqual([])
  })
  it('앱이 이어서 물으면 바뀌지 않은 것은 git을 다시 돌리지 않고, 바뀐 것은 바로 보인다', async () => {
    const a = tree('a'), b = tree('b')
    save(a, { 'a.txt': text({ 3: '하나' }) }); save(b, { 'a.txt': text({ 3: '둘' }) }); push('claude/a'); write(b, 'b.txt', text({ 5: '아직' }))
    const kept = keepWork(), memo = new Map<string, unknown>(), ran: string[] = []
    const counted: WorkGit = (dir, args, o) => { ran.push(args.find((x) => !x.startsWith('-') && !x.includes('='))!); return plain(dir, args, o) }
    const ask = async () => { ran.length = 0; const r = await gatherWork({ root, chats: chatsDir(), git: counted, prs: Promise.resolve([]), since: Date.now() - 3 * DAY, memo, kept }); expect(r).toEqual(await look()); return r! }
    const first = await ask()
    expect(first.pairs).toHaveLength(1)
    await ask()
    expect(ran.filter((x) => ['merge-tree', 'merge-base', 'diff-tree', 'commit-tree', 'log'].includes(x))).toEqual([])
    // 커밋하지 않은 고침 · 새 커밋: 견줄 커밋의 하나는 앞서 만든 것이다
    write(b, 'c.txt', '새것\n')
    expect((await ask()).list.find((x) => x.branch === 'claude/b')!.files).toContain('c.txt')
    save(a, { 'a.txt': text({ 20: '떨어진 곳' }) })
    expect((await ask()).pairs).toEqual([])
    // main이 옮겨 가면 임시 폴더를 새로 만든다
    const dir = kept.open(g(root, 'rev-parse', 'main'))
    // 물을 때마다 만든 색인은 남지 않는다
    expect(fs.readdirSync(dir)).toEqual(['objects'])
    squash('claude/a', 1)
    expect(branches(await ask())).toEqual(['claude/b'])
    const next = kept.open(g(root, 'rev-parse', 'main'))
    expect(next).not.toBe(dir)
    // 임시 폴더가 밖에서 지워져도 다시 만든다
    fs.rmSync(next, { recursive: true })
    await ask()
    const last = kept.open(g(root, 'rev-parse', 'main'))
    await kept.drop()
    expect([dir, next, last].map((d) => fs.existsSync(d))).toEqual([false, false, false])
  })
  it('도중에 실패하거나 때가 지나도 나머지를 주고, 임시 폴더를 지운다', async () => {
    write(tree('ok'), 'a.txt', text({ 3: '하나' })); write(tree('bad'), 'a.txt', text({ 3: '둘' }))
    const was = process.env.TMPDIR
    process.env.TMPDIR = scratch
    try {
      const broken: WorkGit = async (dir, args, o) => (args.includes('status') && dir.endsWith('bad') ? { code: -1, out: '' } : plain(dir, args, o))
      const r = await look([], { git: broken })
      expect([branches(r), r.missed]).toEqual([['claude/ok'], 1])
      // 합쳐 보기를 모르는 옛 git: 일은 보이고, 견준 것으로 치지 않는다
      const old: WorkGit = async (dir, args, o) => (args.includes('merge-tree') ? { code: 129, out: '' } : plain(dir, args, o)), o = await look([], { git: old })
      expect([branches(o), o.pairs, o.list.map((x) => x.main)]).toEqual([['claude/bad', 'claude/ok'], [], [null, null]])
      expect(o.failed.length || o.checked.length === 0).toBeTruthy()
      expect(await gatherWork({ root, git: plain, prs: Promise.resolve([]), since: 0, until: Date.now() - 1 })).toBeNull()
      expect(fs.readdirSync(scratch)).toEqual([])
    } finally { if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was }
  })
  it('때가 지나 덜 본 결과는 cut으로 알리고, 외우지 않는다', async () => {
    save(tree('merged'), { 'a.txt': text({ 3: '하나' }) }); push('claude/merged'); squash('claude/merged', 1)
    save(root, { 'a.txt': text({ 3: '뒤에 또 고침' }) }); push('main')
    // main의 기록을 읽을 때 시간이 지난다: 합친 일인지 알 수 없다
    const until = Date.now() + 1500, memo = new Map<string, unknown>(), kept = keepWork(), o = { root, chats: chatsDir(), prs: Promise.resolve([]), since: Date.now() - 3 * DAY, memo, kept }
    const slow: WorkGit = async (dir, args, x) => { if (args.includes('--first-parent')) { await new Promise((r) => setTimeout(r, until - Date.now() + 20)); return { code: -1, out: '' } } return plain(dir, args, x) }
    expect(await gatherWork({ ...o, git: slow, until })).toMatchObject({ cut: true })
    expect(memo.size).toBe(0)
    // 커밋으로 정해지는 git의 답은 남아, 다음에는 견준 데서 이어 간다
    expect(kept.known.size).toBeGreaterThan(0)
    const r =(await gatherWork({ ...o, git: plain }))!
    expect([r.cut, r.list]).toEqual([undefined, []])
    await kept.drop()
  })
  it('기다리는 때가 지나면 앞서 끝까지 모은 것을 모은 때와 함께 주고, 그런 것이 없으면 모른다고 한다', async () => {
    write(tree('wip'), 'a.txt', text({ 3: '하나' }))
    const docs = appDocsReader({ root, admin: true, chats: chatsDir(), gh }), facts = docs.facts(), at = new Date().toISOString()
    expect(await readWork(docs, facts, at, 0)).toEqual({ work: null, workWhy: 'collecting' })
    expect((await workOf(docs, facts, at, Infinity))!.list).toHaveLength(1)
    const again = (await workOf(docs, facts, at, 0))!
    expect([again.asOf, again.list.length]).toEqual([at, 1])
    await workOf(docs, facts, at, Infinity)
  })
  it('한도를 넘겨 멈추면 멈췄다고 하고, 잠시는 다시 모으지 않는다. 앞서 모은 것이 있으면 함께 준다', async () => {
    write(tree('wip'), 'a.txt', text({ 3: '하나' }))
    const docs = appDocsReader({ root, admin: true, chats: chatsDir(), gh }), facts = docs.facts(), at = new Date().toISOString()
    // 기다리는 동안 한도를 넘겨 끝난다
    expect(await readWork(docs, facts, at, 20_000, 0)).toEqual({ work: null, workWhy: 'stopped' })
    // 다시 모으기 시작했으면 collecting이다
    expect(await readWork(docs, facts, at, 0)).toEqual({ work: null, workWhy: 'stopped' })
    // 끝까지 기다리는 쪽은 바로 다시 모은다
    expect((await readWork(docs, facts, at, Infinity)).work!.list).toHaveLength(1)
    expect(await readWork(docs, facts, at, 20_000, 0)).toMatchObject({ workWhy: 'stopped', work: { asOf: at, list: [{ branch: 'claude/wip' }] } })
  })
  it('앱 없이 모으다 때가 지나면 덜 본 결과 대신 「모름」의 까닭을 준다', async () => {
    write(tree('wip'), 'a.txt', text({ 3: '하나' }))
    const code = `const { gather, runner } = await import(${JSON.stringify(path.join(path.dirname(script), 'dev-status-gather.mjs'))})
      const [root, chats, until] = process.argv.slice(1), r = await gather({ run: runner(root, Date.now() + 20000), root, chats, feedback: null, until: Date.now() + Number(until) })
      console.log(JSON.stringify([r.work?.list.length ?? null, r.workWhy ?? null, r.status.sections.flatMap((s) => s.groups).find((g) => g.id === 'work').note.ko]))`
    const at = (until: number) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code, root, chatsDir(), String(until)], { encoding: 'utf8', env: { ...process.env, TMPDIR: scratch, PATH: `${bin}:${process.env.PATH}` } })) as unknown[]
    expect(at(-1)).toEqual([null, 'cut', expect.stringContaining('시간 안에 다 견주지 못했습니다')])
    expect(at(20_000).slice(0, 2)).toEqual([1, null])
  })
  it('git status의 답을 읽는다', () => {
    const z = (...l: string[]) => l.join('\0') + '\0', h = 'a'.repeat(40)
    expect(readStatus(z(`# branch.oid ${h}`, '# branch.head (detached)', `1 .M N... 100644 100644 100644 ${h} ${h} 가 나.txt`, `u UU N... 1 2 3 4 ${h} ${h} ${h} c d`, '? 새 것'))).toEqual({ head: h, branch: null, dirty: ['가 나.txt', 'c d', '새 것'] })
    expect(readStatus(z('# branch.oid (initial)', '# branch.head main')).head).toBeNull()
  })
})

describe('명세를 맡기 전에', () => {
  it('C5 「건드릴 영역」이 하는 일과 겹치면 그 일과 파일을 알리고, 막지 않는다', () => {
    write(tree('here'), 'lib/x.txt', 'x\n'); write(tree('far'), 'far.txt', 'x\n')
    const hit = outside('1')
    expect(hit).toContain('## 건드릴 영역과 겹치는 하는 일 (1)')
    expect(hit).toContain('- 브랜치 claude/here: lib/x.txt')
    expect(hit).not.toContain('claude/far')
    expect(outside('명세', '2')).toMatch(/겹치는 하는 일 \(0\)\n없음/)
    expect(() => outside('99')).toThrow(/명세 99/)
  })
  it('파일을 주면 그 파일을 고치는 다른 일만 알린다: 커밋하지 않은 고침과 PR도 나오고, 앱과 명령의 글이 같다', async () => {
    write(tree('here'), 'a.txt', text({ 3: '하나' })); write(tree('far'), 'far.txt', 'x\n')
    const list = JSON.stringify([{ number: 7, title: '앱 밖의 PR', headRefName: 'fix-a', headRefOid: '1'.repeat(40), author: { login: 'me' }, isCrossRepository: false, files: [{ path: 'a.txt' }], updatedAt: new Date().toISOString(), url: 'u', body: '', isDraft: false, autoMergeRequest: null, statusCheckRollup: [] }])
    write(tmp, 'prs.json', list); write(bin, 'gh', `#!/bin/sh\ncase "$*" in "pr "*) cat "${tmp}/prs.json";; *) echo me;; esac\n`)
    const run: RepoGh = async (_d, a) => (a[0] === 'pr' ? list : 'me\n')
    const app = (await fileWorksOf(appDocsReader({ root, admin: true, chats: chatsDir(), gh: run }), { files: ['a.txt'], chats: null, at: new Date().toISOString() }))!
    expect(app).toMatchObject({ count: 2, found: true, gaps: [] })
    expect(app.text).toContain('- PR #7 앱 밖의 PR: a.txt\n- 브랜치 claude/here: a.txt')
    expect(app.text).not.toContain('far')
    expect(outside('a.txt').trim()).toBe(app.text)
    expect(outside('none/')).toContain('다른 일 (0)')
  })
  it('서버 길에 대화 id를 주면 그 대화의 일은 빼고 다른 일은 남긴다', async () => {
    write(tree('mine'), 'a.txt', text({ 3: '하나' })); write(tree('other'), 'a.txt', text({ 9: '둘' }))
    const chat = (name: string) => ({ id: `c-${name}`, rid: APP_RID, title: name, state: 'idle', branch: `claude/${name}` })
    const app = Fastify()
    registerAppDocs(app, { opts: { configDir: config, aboutRepo: { root, running: 'x' } }, registry: {}, agentChats: { list: () => [chat('mine'), chat('other')] } } as never, undefined, undefined, gh)
    try {
      const ask = async (q: string) => { const r = await app.inject(`/api/app-docs/works?files=a.txt${q}`); expect(r.statusCode, r.body).toBe(200); return FileWorksReply.parse(r.json()) }
      const mine = await ask('&chat=c-mine')
      expect(mine.count).toBe(1)
      expect(mine.text).toContain('claude/other'); expect(mine.text).not.toContain('claude/mine')
      // 대화를 주지 않으면 둘 다, 모르는 대화면 빼는 것이 없다
      expect((await ask('')).count).toBe(2)
      expect((await ask('&chat=c-none')).count).toBe(2)
    } finally { await app.close() }
  })
  it('이 폴더의 일이 부딪히면 이 폴더의 절에 알린다', () => {
    const a = tree('a'), b = tree('b')
    write(a, 'a.txt', text({ 3: '하나' })); write(b, 'a.txt', text({ 3: '둘' }))
    const out = execFileSync(process.execPath, [script], { cwd: a, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, RW_CONFIG_DIR: config, INIT_CWD: a } })
    expect(out).toMatch(/### 이 폴더가 부딪히는 파일 \(1\)\n- a\.txt \(/)
  })
})
