// 하던 작업을 클라우드에 넘기고 돌려받기 (명세 167): 실제 git과 가짜 gh로
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { takenRecord, writeTaken } from './appTake.js'
import { appWorktrees, THIS_APP, type AppWork } from './appWorktree.js'
import { privateIn } from './cloudLink.js'

const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString().trim()
const ID = '2026-12-29-aaaaaaaa', BODY = '## 진행\n- 한 일: 표\n- 다음: 시험'
interface Pr { number: number; head: string; title: string; body: string; draft: boolean; open: boolean }

describe('하던 작업 올리기 · 돌려받기', () => {
  let tmp: string, origin: string, w: AppWork, prs: Pr[], dir: string, branch: string
  const tip = () => g(tmp, 'ls-remote', origin, `refs/heads/${branch}`).split('\t')[0]!
  const arg = (a: string[], k: string) => a[a.indexOf(k) + 1]!
  const gh = async (_d: string, a: string[]): Promise<string> => {
    const one = () => prs.find((p) => String(p.number) === a[2])!
    if (a[1] === 'list') return JSON.stringify(prs.filter((p) => p.open && p.head === arg(a, '--head')).map((p) => ({ number: p.number, url: `u/${p.number}`, isCrossRepository: false })))
    if (a[1] === 'create') { prs.push({ number: 11, head: arg(a, '--head'), title: arg(a, '--title'), body: arg(a, '--body'), draft: a.includes('--draft'), open: true }); return '' }
    if (a[1] === 'view') { const p = one(); return JSON.stringify({ title: p.title, body: p.body, headRefOid: tip(), isDraft: p.draft, isCrossRepository: false, changedFiles: 1, mergeCommit: { oid: 'f'.repeat(40) } }) }
    if (a[1] === 'ready') { one().draft = a.includes('--undo'); return '' }
    if (a[1] === 'merge') { one().open = false; return '' }
    if (a.includes('PATCH')) { const p = prs.find((x) => a[3]!.endsWith(`/${x.number}`))!; for (const f of a) if (f.startsWith('body=')) p.body = f.slice(5); return '' }
    if (a.some((x) => x.includes('/commits?'))) return JSON.stringify({ message: '표', emails: ['t@t'], merge: false })
    if (a[0] === 'api') return JSON.stringify(['a.md', null])
    throw new Error(`unexpected gh ${a.join(' ')}`)
  }
  const put = (file: string, text: string) => fs.writeFileSync(path.join(dir, file), text)
  const lift = (o: object = {}) => w.lift!(dir, branch, { title: '표 고치기', body: BODY, found: (x) => privateIn(x, ['secret-study']), ...o })
  /** 클라우드가 그 브랜치에 커밋을 더한다 */
  const cloud = (o: { rewrite?: boolean } = {}) => {
    const d = fs.mkdtempSync(path.join(tmp, 'cloud-'))
    g(tmp, 'clone', '-q', '-b', branch, origin, d)
    fs.writeFileSync(path.join(d, 'cloud.md'), 'more\n'); g(d, 'add', '.')
    if (o.rewrite) g(d, 'commit', '-q', '--amend', '-m', 'again'); else g(d, 'commit', '-qm', 'cloud')
    g(d, 'push', '-qf', 'origin', branch)
  }
  beforeEach(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-applift-'))
    origin = path.join(tmp, 'origin.git')
    const root = path.join(tmp, 'app')
    g(tmp, 'init', '-q', '--bare', '-b', 'main', origin); g(tmp, 'clone', '-q', origin, root)
    g(root, 'config', 'user.name', 't'); g(root, 'config', 'user.email', 't@t')
    fs.writeFileSync(path.join(root, 'a.md'), '1\n'); g(root, 'add', '.'); g(root, 'commit', '-qm', 'first'); g(root, 'push', '-q', 'origin', 'HEAD:main')
    prs = []
    w = appWorktrees(root, path.join(tmp, 'config', 'agent-worktrees'), undefined, { ...THIS_APP, checks: [], about: false }, gh);
    ({ dir, branch } = await w.prepare(ID))
  })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('커밋한 것 · 고친 것 · 새 파일을 모두 올리고 초안 PR에 정리한 글을 적는다 (C2)', async () => {
    put('a.md', '2\n'); g(dir, 'commit', '-qam', 'step'); put('a.md', '3\n'); put('new.md', 'n\n')
    const got = await lift()
    expect(got).toMatchObject({ number: 11, head: tip() })
    expect(g(origin, 'show', `${branch}:a.md`)).toBe('3')
    expect(g(origin, 'show', `${branch}:new.md`)).toBe('n')
    expect(prs[0]).toMatchObject({ draft: true, body: BODY, title: '표 고치기' })
    expect(g(dir, 'status', '--porcelain')).toBe('')
    expect(takenRecord(dir)).toMatchObject({ lifted: true, taken: false, pr: 11 })
  })

  it('바뀐 것이 없어도 정리한 글을 적을 초안 PR을 연다', async () => {
    await lift()
    expect(prs).toHaveLength(1)
    expect(g(origin, 'diff', '--name-only', `main...${branch}`)).toBe('')
  })

  it('있던 PR은 초안으로 돌리고, 정리한 글을 앞에 둔다. 다시 올려도 진행 칸은 하나다', async () => {
    put('a.md', '2\n')
    await w.submit(dir, branch, { title: '표', body: '원래 설명' })
    expect(prs[0]!.draft).toBe(false)
    await lift()
    await lift()
    expect(prs).toHaveLength(1)
    expect(prs[0]).toMatchObject({ draft: true, body: `${BODY}\n\n원래 설명` })
  })

  it.each([
    ['고친 파일', () => put('a.md', 'mail me: person@corp.kr\n'), 'a.md'],
    ['지난 커밋에만 있는 글', () => { put('a.md', '/Users/someone/x\n'); g(dir, 'commit', '-qam', 'one'); put('a.md', '1\n'); g(dir, 'commit', '-qam', 'two') }, 'a.md'],
    ['커밋 글', () => { put('a.md', '2\n'); g(dir, 'commit', '-qam', 'secret-study에서 옴') }, ''],
    ['파일 이름', () => put('secret-study.md', 'x\n'), ''],
  ])('%s에 공개하면 안 되는 것이 있으면 아무것도 올리지 않고 폴더도 그대로다 (C4)', async (_n, make, file) => {
    make()
    const was = [g(dir, 'rev-parse', 'HEAD'), g(dir, 'status', '--porcelain')]
    await expect(lift()).rejects.toThrow(file)
    expect(tip()).toBe('')
    expect(prs).toEqual([])
    expect([g(dir, 'rev-parse', 'HEAD'), g(dir, 'status', '--porcelain')]).toEqual(was)
  })

  it('정리한 글도 보고, 시험에 쓰는 가짜 주소는 막지 않는다', async () => {
    await expect(lift({ body: `${BODY}\nperson@corp.kr` })).rejects.toMatchObject({ status: 400 })
    put('a.md', 'name@example.com\n'); g(dir, 'commit', '-qam', 'x\n\nCo-Authored-By: Agent <noreply@anthropic.com>')
    await expect(lift()).resolves.toMatchObject({ number: 11 })
  })

  it('클라우드의 커밋을 빨리 감기로 받는다. 받기 전에는 합치지 않는다 (C6)', async () => {
    put('a.md', '2\n')
    await lift()
    cloud()
    await expect(w.merge(dir, branch)).rejects.toMatchObject({ status: 409 })
    await w.takeBack!(dir, branch)
    expect(g(dir, 'rev-parse', 'HEAD')).toBe(tip())
    await expect(w.merge(dir, branch)).resolves.toMatchObject({ number: 11 })
    expect(takenRecord(dir)?.lifted).toBeUndefined()
  })

  it('역사를 바꿔 올렸거나 폴더를 고쳤으면 받지 않고 그대로 둔다', async () => {
    put('a.md', '2\n')
    const { head } = await lift()
    put('a.md', '9\n')
    await expect(w.takeBack!(dir, branch)).rejects.toMatchObject({ status: 409 })
    put('a.md', '2\n')
    cloud({ rewrite: true })
    await expect(w.takeBack!(dir, branch)).rejects.toMatchObject({ status: 409 })
    expect(g(dir, 'rev-parse', 'HEAD')).toBe(head)
  })

  // 1/2 독립 검토: 클라우드에 다녀오면 앱이 맡은 PR이 되어, 사용자가 초안으로 두라고 한 것을 앱이 풀고 합쳤다
  it('사용자가 초안으로 두라고 한 PR은 클라우드에 다녀와도 합치지 않고, 그 전에 초안을 풀었으면 앱의 초안으로 다룬다', async () => {
    put('a.md', '2\n')
    await w.submit(dir, branch, { title: '표', body: '', draft: true })
    await lift(); cloud(); await w.takeBack!(dir, branch)
    await expect(w.merge(dir, branch)).rejects.toThrow(/초안 PR이라 합치지 않았습니다/)
    expect(prs[0]).toMatchObject({ draft: true, open: true })
    prs[0]!.draft = false
    await lift()
    expect(prs[0]!.draft).toBe(true)
    await w.merge(dir, branch)
    expect(prs[0]!.open).toBe(false)
  })

  it('이어받은 브랜치는 올리지 않는다', async () => {
    writeTaken(dir, { branch, taken: true })
    await expect(lift()).rejects.toMatchObject({ status: 409 })
  })
})
