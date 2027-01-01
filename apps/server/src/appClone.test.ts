// 앱 고치기 대화의 작업 폴더를 떼어 낸 clone으로 (12/22 명세 58 PR 3): 앱 저장소와 나눠 쓰는 것이 없는가, 지울 때 잃는 커밋이 없는가, 커밋 뒤 되돌리기
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { handOver, isClone, leftIn, makeClone, REWOUND, sweepHalves } from './appClone.js'
import { withRepoLock } from './repoLock.js'
import { repoState } from './repoStatus.js'
import { appWorktrees, type AppProfile, type AppWork } from './appWorktree.js'

const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString().trim()
const PROFILE: AppProfile = { name: 'x', checks: [], about: false }

describe('떼어 낸 작업 폴더 (실제 git)', () => {
  let tmp: string, root: string, origin: string, base: string
  let w: AppWork
  let prs: { number: number; state: string; headRefOid: string; url?: string; isCrossRepository?: boolean }[]
  const write = (dir: string, text: string, file = 'README.md') => fs.writeFileSync(path.join(dir, file), text)
  const read = (dir: string, file = 'README.md') => fs.readFileSync(path.join(dir, file), 'utf8')
  const commit = (dir: string, text: string) => { write(dir, text); g(dir, 'commit', '-am', text.trim()); return g(dir, 'rev-parse', 'HEAD') }
  const branches = () => g(root, 'branch', '--format=%(refname:short)').split('\n')
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-clone-'))
    origin = path.join(tmp, 'origin.git'); root = path.join(tmp, 'app'); base = path.join(tmp, 'config', 'agent-worktrees')
    g(tmp, 'init', '--bare', '-b', 'main', origin)
    g(tmp, 'clone', origin, root)
    write(root, 'app\n')
    g(root, 'add', '.'); g(root, 'commit', '-m', 'first'); g(root, 'push', 'origin', 'HEAD:main')
    g(root, 'branch', 'claude/app-another'); g(root, 'config', 'user.name', 'local name'); g(root, 'config', 'user.email', 't@t')
    prs = []
    w = appWorktrees(root, base, undefined, PROFILE, async (_d, args) => {
      if (args[1] === 'create') prs = [{ number: 5, state: 'OPEN', headRefOid: '', url: 'u', isCrossRepository: false }]
      return JSON.stringify(args.includes('open') ? prs.filter((p) => p.state === 'OPEN') : prs)
    })
  })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('앱 저장소와 파일도 브랜치도 나눠 쓰지 않는다: 하드 링크 · alternates · 다른 브랜치가 없다', async () => {
    const a = await w.prepare('2026-12-22-aaaaaaaa')
    expect(isClone(a.dir)).toBe(true)
    const files = fs.readdirSync(path.join(a.dir, '.git', 'objects'), { recursive: true, encoding: 'utf8' }).map((f) => fs.statSync(path.join(a.dir, '.git', 'objects', f))).filter((s) => s.isFile())
    expect(files.length).toBeGreaterThan(0)
    expect(files.every((s) => s.nlink === 1)).toBe(true)
    expect(fs.existsSync(path.join(a.dir, '.git', 'objects', 'info', 'alternates'))).toBe(false)
    expect(g(a.dir, 'for-each-ref', '--format=%(refname)').split('\n').sort()).toEqual([`refs/heads/${a.branch}`, 'refs/remotes/origin/main'])
    expect(g(a.dir, 'remote', 'get-url', 'origin')).toBe(origin)
    expect(g(a.dir, 'config', '--local', 'user.name')).toBe('local name')
    // 이 폴더에서 브랜치를 망가뜨려도 앱 저장소는 그대로다
    g(a.dir, 'update-ref', '-d', 'refs/remotes/origin/main')
    expect(branches()).toEqual(['claude/app-another', 'main'])
    expect(g(root, 'rev-parse', 'origin/main')).toMatch(/^[0-9a-f]{40}$/)
    expect(fs.readdirSync(base)).toEqual([path.basename(a.dir)])
  })

  it('같은 이름의 브랜치가 GitHub에 있는지 묻지 못하면 폴더를 만들지 않는다. 다시 부르면 만들고, 있던 끝 커밋을 적어 둔다', async () => {
    fs.mkdirSync(base, { recursive: true })
    const dir = path.join(base, 'chat'), B = 'claude/app-another'
    g(root, 'push', 'origin', B)
    g(root, 'remote', 'set-url', 'origin', path.join(tmp, 'gone.git'))
    await expect(makeClone(root, dir, B)).rejects.toThrow('gone.git')
    expect(fs.readdirSync(base)).toEqual([])
    g(root, 'remote', 'set-url', 'origin', origin)
    await makeClone(root, dir, B)
    expect(g(dir, 'rev-parse', `refs/start/${B}`)).toBe(g(root, 'rev-parse', B))
  })

  it('중앙의 저장소 표에 작업 폴더로 보인다. 다른 앱의 clone은 빼고', async () => {
    const a = await w.prepare('2026-12-22-99999999')
    commit(a.dir, 'ahead\n')
    const other = path.join(base, '2026-12-22-88888888')
    g(tmp, 'init', other); g(other, 'remote', 'add', 'origin', 'https://example.invalid/x.git')
    const s = await repoState({ kind: 'app', dir: root, clones: base }, async () => '[]')
    expect(s.worktrees).toEqual([{ name: path.basename(a.dir), branch: a.branch, dirty: 0, ahead: 1 }])
  })

  it('만들다 실패하면 반쯤 된 폴더가 남지 않는다', async () => {
    g(root, 'remote', 'set-url', 'origin', path.join(tmp, 'gone.git'))
    await expect(w.prepare('2026-12-22-bbbbbbbb')).rejects.toThrow()
    expect(fs.existsSync(base) ? fs.readdirSync(base) : []).toEqual([])
  })

  it('대화를 지우면 올리지 않은 커밋 · 다른 브랜치 · stash를 앱 저장소의 브랜치로 남긴다', async () => {
    const a = await w.prepare('2026-12-22-cccccccc')
    const mine = commit(a.dir, 'mine\n')
    g(a.dir, 'checkout', '-b', 'try/two'); const two = commit(a.dir, 'two\n')
    write(a.dir, 'stashed\n'); g(a.dir, 'stash')
    g(a.dir, 'checkout', a.branch)
    await w.dispose(a.dir, a.branch)
    expect(fs.existsSync(a.dir)).toBe(false)
    expect(g(root, 'rev-parse', a.branch)).toBe(mine)
    expect(g(root, 'rev-parse', `${a.branch}--try-two`)).toBe(two)
    expect(g(root, 'show', `${g(root, 'for-each-ref', '--format=%(refname)', 'refs/heads').split('\n').find((r) => r.includes('--stash-'))}:README.md`)).toBe('stashed')
  })

  it('옮기지 못하면 폴더를 지우지 않는다', async () => {
    const a = await w.prepare('2026-12-22-dddddddd')
    commit(a.dir, 'mine\n')
    // 앱 저장소가 그 브랜치를 체크아웃하고 있으면 git이 거절한다
    g(root, 'checkout', '-b', a.branch)
    await expect(w.dispose(a.dir, a.branch)).rejects.toThrow()
    expect(read(a.dir)).toBe('mine\n')
    await expect(handOver(root, a.dir, a.branch)).rejects.toThrow()
  })

  it('저절로 치우기: 다른 브랜치 · 되돌리기 전의 모습을 앱 저장소로 옮긴 뒤에 치운다. 옮기지 못하면 둔다', async () => {
    const a = await w.prepare('2026-12-22-eeeeeeee')
    g(a.dir, 'checkout', '-b', 'side'); commit(a.dir, 'side\n'); g(a.dir, 'checkout', a.branch)
    const side = g(a.dir, 'rev-parse', 'side')
    // GitHub에서 지워진 브랜치의 받은 때 ref는 믿지 않는다
    g(a.dir, 'update-ref', 'refs/remotes/origin/side', side)
    expect(await leftIn(a.dir, a.branch)).toEqual([{ sha: side, to: `refs/heads/${a.branch}--side` }])
    // 커밋하고 되돌린 것: 되돌리기 전의 커밋은 refs/rewound에만 있다
    const snap = await w.snapshot!(a.dir)
    commit(a.dir, 'undone\n'); const undone = g(a.dir, 'rev-parse', 'HEAD')
    await w.restore!(a.dir, snap)
    // 앱 저장소를 쓰지 못하면 그대로 둔다
    const refs = path.join(root, '.git', 'refs')
    fs.renameSync(refs, `${refs}-x`); fs.writeFileSync(refs, '')
    await expect(w.tidy!(a.dir, a.branch)).rejects.toThrow()
    expect(fs.existsSync(a.dir)).toBe(true)
    fs.rmSync(refs); fs.renameSync(`${refs}-x`, refs)
    expect(await w.tidy!(a.dir, a.branch)).toBe(true)
    expect(fs.readdirSync(base)).toEqual([])
    expect(g(root, 'rev-parse', `${a.branch}--side`)).toBe(side)
    expect(g(root, 'for-each-ref', '--contains', undone, '--format=%(refname)', REWOUND)).toContain(`${REWOUND}/${a.branch}/`)
  })

  it('저절로 치우기: 저장소 잠금을 기다리는 사이 커밋이 생기면 지우지 않는다', async () => {
    const a = await w.prepare('2026-12-22-dededede')
    let go!: () => void
    const held = withRepoLock(root, () => new Promise<void>((r) => { go = r }))
    const tidy = w.tidy!(a.dir, a.branch)
    await new Promise((r) => setTimeout(r, 600))
    const late = commit(a.dir, 'late\n')
    go(); await held
    expect(await tidy).toBe(false)
    expect(g(a.dir, 'rev-parse', 'HEAD')).toBe(late)
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('되돌리다 한 파일을 쓰지 못하면 되돌리기 전 그대로 둔다', async () => {
    const a = await w.prepare('2026-12-22-fafafafa')
    fs.mkdirSync(path.join(a.dir, 'z')); fs.writeFileSync(path.join(a.dir, 'z', 'f'), 'old'); write(a.dir, 'old\n')
    const snap = await w.snapshot!(a.dir)
    fs.writeFileSync(path.join(a.dir, 'z', 'f'), 'new'); write(a.dir, 'new\n'); fs.writeFileSync(path.join(a.dir, 'added'), 'x')
    fs.chmodSync(path.join(a.dir, 'z'), 0o555)
    await expect(w.restore!(a.dir, snap)).rejects.toThrow()
    fs.chmodSync(path.join(a.dir, 'z'), 0o755)
    expect(['README.md', 'z/f', 'added'].map((f) => fs.readFileSync(path.join(a.dir, f), 'utf8'))).toEqual(['new\n', 'new', 'x'])
  })

  it('지우기: 쌓인 stash 모두 · 브랜치 밖 커밋 · 태그를 남기고, 앱 저장소의 같은 이름 브랜치는 덮지 않는다', async () => {
    const a = await w.prepare('2026-12-22-abababab')
    for (const x of ['one\n', 'two\n']) { fs.writeFileSync(path.join(a.dir, 'README.md'), x); g(a.dir, 'stash') }
    commit(a.dir, 'mine\n'); const mine = g(a.dir, 'rev-parse', 'HEAD')
    g(a.dir, 'checkout', '--detach'); commit(a.dir, 'loose\n'); const loose = g(a.dir, 'rev-parse', 'HEAD')
    g(a.dir, 'checkout', '--detach', 'origin/main'); commit(a.dir, 'tagged\n'); g(a.dir, 'tag', '-a', '-m', 'x', 'keep/me'); const tagged = g(a.dir, 'rev-parse', 'HEAD')
    g(a.dir, 'checkout', '--detach', loose)
    // 앱 저장소에 같은 이름의 다른 커밋
    const tree = g(root, 'rev-parse', 'origin/main^{tree}'), other = g(root, 'commit-tree', tree, '-m', 'other')
    g(root, 'update-ref', `refs/heads/${a.branch}`, other)
    await w.dispose(a.dir, a.branch)
    expect(fs.readdirSync(base)).toEqual([])
    expect(g(root, 'rev-parse', a.branch)).toBe(other)
    expect(g(root, 'rev-parse', `${a.branch}-${mine.slice(0, 8)}`)).toBe(mine)
    expect(g(root, 'rev-parse', `${a.branch}--detached-${loose.slice(0, 8)}`)).toBe(loose)
    expect(g(root, 'rev-parse', `${a.branch}--tag-keep-me`)).toBe(tagged)
    expect(g(root, 'for-each-ref', '--format=%(refname)', 'refs/heads').split('\n').filter((r) => r.includes('--stash-'))).toHaveLength(2)
  })

  it('지우다 멈춘 폴더는 비켜 두고 새로 만들며, 하루 지난 우리 임시 폴더만 치운다', async () => {
    const id = '2026-12-22-cdcdcdcd'
    fs.mkdirSync(path.join(base, id), { recursive: true }); fs.writeFileSync(path.join(base, id, 'left.txt'), 'x')
    const [a, b] = await Promise.all([w.prepare(id), w.prepare(id)])
    expect(isClone(a.dir)).toBe(true)
    expect(b).toEqual(a)
    expect(fs.readdirSync(base).filter((n) => n.startsWith('.left-'))).toHaveLength(1)
    fs.mkdirSync(path.join(base, '.clone-x-00000000')); fs.mkdirSync(path.join(base, '.other'))
    sweepHalves(base)
    expect(fs.existsSync(path.join(base, '.clone-x-00000000'))).toBe(true)
    sweepHalves(base, Date.now() + 2 * 86_400_000)
    expect(fs.existsSync(path.join(base, '.clone-x-00000000'))).toBe(false)
    expect(fs.existsSync(path.join(base, '.other')) && fs.existsSync(a.dir)).toBe(true)
  })

  it('12/22 전에 만든 worktree 대화는 그대로 쓰고 전처럼 치운다', async () => {
    const dir = path.join(base, '2026-12-01-ffffffff'), branch = 'claude/app-ffffffff'
    g(root, 'worktree', 'add', '-B', branch, dir, 'origin/main')
    expect(await w.prepare('2026-12-01-ffffffff')).toEqual({ dir, branch })
    expect(isClone(dir)).toBe(false)
    const mine = commit(dir, 'old\n')
    await w.dispose(dir, branch)
    expect(g(root, 'worktree', 'list')).not.toContain(dir)
    expect(g(root, 'rev-parse', branch)).toBe(mine)
  })

  it('git이 무시하는 시안도 찍어 두고 되돌린다: 지운 것 · 바뀐 것은 돌아오고, 그 뒤에 그린 것은 남는다. 다시 만들 수 있는 무시 파일은 찍지 않는다', async () => {
    write(root, '/mockups/\ndist/\n', '.gitignore'); g(root, 'add', '.'); g(root, 'commit', '-m', 'ignore'); g(root, 'push', 'origin', 'HEAD:main')
    const a = await w.prepare('2026-12-25-77777777')
    const before = await w.snapshot!(a.dir) // 시안을 그리기 전의 자리
    for (const d of ['mockups', 'dist']) fs.mkdirSync(path.join(a.dir, d))
    write(a.dir, 'one', 'mockups/1.html'); write(a.dir, 'two', 'mockups/2.html'); write(a.dir, 'built', 'dist/x.js'); write(a.dir, 'kept', 'plain.txt')
    const snap = await w.snapshot!(a.dir)
    expect(g(a.dir, 'ls-tree', '-r', '--name-only', snap.tree).split('\n')).toEqual(['.gitignore', 'README.md', 'mockups/1.html', 'mockups/2.html', 'plain.txt'])
    for (const f of ['mockups/1.html', 'plain.txt', 'README.md']) fs.rmSync(path.join(a.dir, f))
    write(a.dir, 'changed', 'mockups/2.html'); write(a.dir, 'three', 'mockups/3.html')
    expect(await w.restore!(a.dir, snap)).toBe(4)
    expect(['mockups/1.html', 'mockups/2.html', 'mockups/3.html', 'plain.txt', 'README.md'].map((f) => read(a.dir, f))).toEqual(['one', 'two', 'three', 'kept', 'app\n'])
    // 시안을 찍지 않은 자리로 되돌려도 시안을 지우지 않는다. 시안은 올릴 것에 들지 않는다
    expect(await w.restore!(a.dir, before)).toBe(1)
    expect(read(a.dir, 'mockups/1.html')).toBe('one')
    expect(g(a.dir, 'status', '--porcelain')).toBe('')
  })

  it('커밋한 뒤에도 되돌리고, 되돌리기 전의 커밋과 커밋하지 않은 파일을 따로 남긴다', async () => {
    const a = await w.prepare('2026-12-22-11111111')
    write(a.dir, 'draft\n')
    const snap = await w.snapshot!(a.dir)
    const later = commit(a.dir, 'later\n')
    write(a.dir, 'new\n', 'new.txt'); write(a.dir, 'later, editing\n')
    expect(await w.restore!(a.dir, snap)).toBe(2)
    expect(read(a.dir)).toBe('draft\n')
    expect(fs.existsSync(path.join(a.dir, 'new.txt'))).toBe(false)
    expect(g(a.dir, 'rev-parse', 'HEAD')).toBe(snap.head)
    expect(g(a.dir, 'branch', '--show-current')).toBe(a.branch)
    const kept = g(a.dir, 'for-each-ref', '--format=%(refname)', REWOUND)
    expect(g(a.dir, 'rev-parse', `${kept}^`)).toBe(later)
    expect(g(a.dir, 'show', `${kept}:new.txt`)).toBe('new')
    expect(g(a.dir, 'show', `${kept}:README.md`)).toBe('later, editing')
    // 새로 만든 작업 폴더에는 그때의 모습이 없다: 아무것도 바꾸지 않는다
    const b = await w.prepare('2026-12-22-22222222')
    write(b.dir, 'keep\n')
    await expect(w.restore!(b.dir, snap)).rejects.toMatchObject({ status: 409 })
    // 브랜치 밖
    g(a.dir, 'checkout', '--detach')
    await expect(w.restore!(a.dir, snap)).rejects.toMatchObject({ status: 409 })
    expect(read(b.dir)).toBe('keep\n')
  })

  it('옛 커밋에 「소개: 그대로」가 있어도 고친 소개 절을 조각에 적고, 그 줄이 있는 커밋만 고친 절은 답에 알린다 (2027-01-02 피드백)', async () => {
    const about = appWorktrees(root, base, undefined, { ...PROFILE, about: true }, async (_d, args) => {
      if (args[1] === 'create') prs = [{ number: 5, state: 'OPEN', headRefOid: '', url: 'u', isCrossRepository: false }]
      return JSON.stringify(args.includes('open') ? prs.filter((p) => p.state === 'OPEN') : prs)
    })
    const a = await about.prepare('2027-01-02-aaaaaaaa')
    const put = (file: string) => { fs.mkdirSync(path.dirname(path.join(a.dir, file)), { recursive: true }); write(a.dir, 'x\n', file); g(a.dir, 'add', '.') }
    write(a.dir, 'old\n'); g(a.dir, 'commit', '-am', '옛 커밋\n\n소개: 그대로 — 번호만')
    put('docs/about/notes/moved.md'); g(a.dir, 'commit', '-m', '옮김\n\n소개: 그대로 — 옮김')
    put('docs/about/notes/info.md')
    const r = await about.submit(a.dir, a.branch, { title: '고침', body: '' })
    const frag = 'apps/web/src/about/prs/5.json'
    expect(g(origin, 'show', `${a.branch}:${frag}`)).toBe('["notes/info"]')
    expect(r.notes).toEqual([expect.stringContaining('notes/moved')])
    // 알린 대로 손으로 더하면 다시 올려도 남고, 더 알리지 않는다
    write(a.dir, '["notes/info","notes/moved"]\n', frag)
    expect((await about.submit(a.dir, a.branch, { title: '조각', body: '' })).notes).toBeUndefined()
    expect(g(origin, 'show', `${a.branch}:${frag}`)).toBe('["notes/info","notes/moved"]')
  })

  it('올린 커밋 앞으로 되돌린 뒤 다시 올릴 수 있다. 그 사이 남이 더 올렸으면 덮지 않는다', async () => {
    const a = await w.prepare('2026-12-22-33333333')
    const snap = await w.snapshot!(a.dir)
    write(a.dir, 'first try\n')
    await w.submit(a.dir, a.branch, { title: 'one', body: '' })
    await w.restore!(a.dir, snap)
    write(a.dir, 'second try\n')
    await w.submit(a.dir, a.branch, { title: 'two', body: '' })
    expect(g(origin, 'show', `${a.branch}:README.md`)).toBe('second try')
    expect(g(origin, 'rev-list', '--count', `main..${a.branch}`)).toBe('1')
    // 다른 곳에서 이 브랜치에 더 올렸다
    const other = path.join(tmp, 'other')
    g(tmp, 'clone', '-b', a.branch, origin, other)
    const theirs = commit(other, 'theirs\n'); g(other, 'push', 'origin', a.branch)
    await w.restore!(a.dir, snap)
    write(a.dir, 'third try\n')
    await expect(w.submit(a.dir, a.branch, { title: 'three', body: '' })).rejects.toThrow()
    expect(g(origin, 'rev-parse', a.branch)).toBe(theirs)
    // 그것을 받아 온 뒤 되돌려도, 그 위에 앱이 올린 뒤 되돌려도 빼지 않는다
    g(a.dir, 'fetch', 'origin'); g(a.dir, 'reset', '--hard', `origin/${a.branch}`)
    const withTheirs = await w.snapshot!(a.dir)
    await w.restore!(a.dir, snap)
    write(a.dir, 'fourth try\n')
    await expect(w.submit(a.dir, a.branch, { title: 'four', body: '' })).rejects.toThrow()
    expect(g(origin, 'rev-parse', a.branch)).toBe(theirs)
    await w.restore!(a.dir, withTheirs)
    write(a.dir, 'on theirs\n')
    await w.submit(a.dir, a.branch, { title: 'five', body: '' })
    const five = g(origin, 'rev-parse', a.branch)
    await w.restore!(a.dir, snap)
    write(a.dir, 'sixth try\n')
    await expect(w.submit(a.dir, a.branch, { title: 'six', body: '' })).rejects.toThrow()
    expect(g(origin, 'rev-parse', a.branch)).toBe(five)
  })
})
