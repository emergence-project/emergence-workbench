// 명세 맡기 · 이어받기 · 초안 풀기 (명세 133 PR 4, C47): 실제 git과 가짜 gh로. 합치기 관문은 새 길에서도 그대로 막는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { specLinkOf } from '@rw/core/contract/agentWork'
import { openPrs, takeable, takenRecord } from './appTake.js'
import { appWorktrees, THIS_APP, type AppProfile, type AppWork } from './appWorktree.js'

const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString().trim()
const PROFILE: AppProfile = { ...THIS_APP, checks: [], about: false }
const SPEC = '.agents/specs/1-table.md', LINK = { spec: SPEC, unit: 'PR 2' }
const A = '2026-12-24-aaaaaaaa', B = '2026-12-24-bbbbbbbb', OUT = 'codex/table'
const claim = { link: LINK, title: () => '표 (명세 1 PR 2)', body: '앱이 연 초안' }
interface Pr { number: number; head: string; title: string; body: string; draft: boolean; open: boolean; fork?: boolean }

describe('맡기 · 이어받기 (실제 git)', () => {
  let tmp: string, root: string, origin: string, base: string, w: AppWork, prs: Pr[], calls: string[][]
  /** 가짜 gh가 다르게 굴 것 */
  let odd: { refuse?: boolean; lost?: boolean; raced?: boolean; mergeFails?: boolean; viewFork?: boolean; noField?: string; afterMerge?: () => void; readyFails?: boolean; patchFails?: boolean; moveHead?: () => void }
  const at = <T>(x: T) => Promise.resolve(x)
  const put = (dir: string, file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text) }
  const tip = (b: string) => g(root, 'ls-remote', 'origin', `refs/heads/${b}`).split('\t')[0]!
  const filesOf = (p: Pr) => { g(origin, 'gc', '--auto'); return g(origin, 'diff', '--name-only', `main...${p.head}`).split('\n').filter(Boolean) }
  const used = (...a: string[]) => calls.filter((c) => a.every((x, i) => c[i] === x))
  const arg = (a: string[], k: string) => a[a.indexOf(k) + 1]!
  const gh = async (_d: string, a: string[]): Promise<string> => {
    calls.push(a)
    const one = () => prs.find((p) => String(p.number) === a[2])!
    if (a[0] === 'pr' && a[1] === 'list') return JSON.stringify(prs.filter((p) => (a.includes('--head') ? p.head === arg(a, '--head') : true) && (arg(a, '--state') !== 'open' || p.open)).map((p) => ({ number: p.number, url: `https://x/pull/${p.number}`, title: p.title, body: p.body, headRefName: p.head, isDraft: p.draft, isCrossRepository: !!p.fork, createdAt: '2026-12-24T00:00:00Z', updatedAt: '2026-12-24T00:00:00Z', state: p.open ? 'OPEN' : 'MERGED', headRefOid: '', files: p.fork ? [] : filesOf(p).map((f) => ({ path: f })) })))
    if (a[0] === 'pr' && a[1] === 'create') {
      if (odd.refuse) throw Object.assign(new Error('Command failed'), { stderr: 'GraphQL: No commits between main and x\nmore' })
      if (odd.raced) { prs.push({ number: 12, head: arg(a, '--head'), title: '다른 이의 제목', body: '다른 이의 글', draft: true, open: true }); throw new Error('already exists') }
      prs.push({ number: 11, head: arg(a, '--head'), title: arg(a, '--title'), body: arg(a, '--body'), draft: a.includes('--draft'), open: true })
      if (odd.lost) throw new Error('timeout')
      return ''
    }
    if (a[0] === 'pr' && a[1] === 'view' && a.includes('mergeCommit')) return JSON.stringify({ mergeCommit: { oid: 'f'.repeat(40) } })
    if (a[0] === 'pr' && a[1] === 'view') { if (a.at(-1)!.includes('isDraft')) odd.moveHead?.(); const p = one(); return JSON.stringify({ title: p.title, headRefOid: tip(p.head), isDraft: p.draft, isCrossRepository: !!p.fork || !!odd.viewFork, changedFiles: filesOf(p).length }, (k, v: unknown) => (k && k === odd.noField ? undefined : v)) }
    if (a[0] === 'pr' && a[1] === 'ready') { if (odd.readyFails) throw new Error('ready failed'); one().draft = a.includes('--undo'); return '' }
    if (a[0] === 'pr' && a[1] === 'close') { one().open = false; return '' }
    if (a[0] === 'pr' && a[1] === 'merge') { const p = one(); if (p.draft) throw new Error('still a draft'); if (odd.mergeFails) throw new Error('merge failed'); p.open = false; odd.afterMerge?.(); return '' }
    if (a[0] === 'api' && a.includes('PATCH')) {
      if (odd.patchFails) throw new Error('HTTP 502')
      const p = prs.find((x) => a[3]!.endsWith(`/${x.number}`))!
      for (const f of a) { if (f.startsWith('title=')) p.title = f.slice(6); if (f.startsWith('body=')) p.body = f.slice(5) }
      return ''
    }
    if (a.some((x) => x.includes('/commits?'))) return JSON.stringify({ message: '표\n\n설명', emails: ['t@t'], merge: false })
    if (a[0] === 'api') return filesOf(prs.find((x) => a[2]!.includes(`/${x.number}/`))!).map((f) => JSON.stringify([f, null])).join('\n')
    throw new Error(`unexpected gh ${a.join(' ')}`)
  }
  /** 앱 밖 에이전트가 올린 브랜치 (작업 폴더는 남기지 않는다) */
  const outside = (branch = OUT, file = 'table.md') => {
    const d = fs.mkdtempSync(path.join(tmp, 'out-'))
    g(tmp, 'clone', '-q', origin, d); g(d, 'checkout', '-q', '-b', branch); put(d, file, 'half\n'); g(d, 'add', '.'); g(d, 'commit', '-qm', 'half'); g(d, 'push', '-q', 'origin', branch)
    return g(d, 'rev-parse', 'HEAD')
  }
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-take-'))
    origin = path.join(tmp, 'origin.git'); root = path.join(tmp, 'app'); base = path.join(tmp, 'config', 'agent-worktrees')
    g(tmp, 'init', '-q', '--bare', '-b', 'main', origin); g(tmp, 'clone', '-q', origin, root)
    g(root, 'config', 'user.name', 't'); g(root, 'config', 'user.email', 't@t')
    put(root, SPEC, '# 1 표\n'); g(root, 'add', '.'); g(root, 'commit', '-qm', 'first'); g(root, 'push', '-q', 'origin', 'HEAD:main')
    prs = []; calls = []; odd = {}
    w = appWorktrees(root, base, undefined, PROFILE, gh)
  })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const nothingLeft = (id = A) => {
    expect(fs.existsSync(path.join(base, id))).toBe(false)
    expect(takenRecord(path.join(base, id))).toBeUndefined()
    expect(fs.readdirSync(base)).toEqual([])
  }

  it('맡으면 빈 커밋 하나로 초안 PR이 열리고 설명에 명세 줄이 있다. 그 뒤의 prepare는 같은 폴더와 브랜치다', async () => {
    const r = await w.open!(A, { claim }, at)
    expect(r).toMatchObject({ branch: 'claude/app-aaaaaaaa', pr: { number: 11 } })
    expect(prs).toEqual([expect.objectContaining({ number: 11, draft: true, title: '표 (명세 1 PR 2)' })])
    expect(specLinkOf(prs[0]!.body)).toEqual(LINK)
    expect(g(r.dir, 'rev-list', '--count', 'origin/main..HEAD')).toBe('1')
    expect(filesOf(prs[0]!)).toEqual([])
    expect(await w.prepare(A)).toEqual({ dir: r.dir, branch: r.branch })
    expect(await w.openPrs!()).toEqual([expect.objectContaining({ number: 11, branch: r.branch, draft: true, link: LINK, files: [] })])
  })

  it('GitHub이 거절하면 까닭을 알리고 폴더 · 기록 · 올린 브랜치를 남기지 않는다', async () => {
    odd.refuse = true
    let used1 = false
    await expect(w.open!(A, { claim }, async () => { used1 = true })).rejects.toThrow(/초안 PR을 열지 않아 명세를 맡지 않았습니다: GraphQL: No commits between main and x$/)
    expect(used1).toBe(false)
    nothingLeft()
    expect(tip('claude/app-aaaaaaaa')).toBe('')
  })

  it('PR은 열렸는데 응답만 잃었으면 거절로 보지 않는다. 없는 명세 · 대화를 만들다 실패한 것은 되돌린다', async () => {
    odd.lost = true
    expect((await w.open!(A, { claim }, at)).pr?.number).toBe(11)
    await expect(w.open!(B, { claim: { ...claim, link: { spec: '.agents/specs/9-none.md' } } }, at)).rejects.toThrow(/그 명세가 없습니다/)
    expect(tip('claude/app-bbbbbbbb')).toBe('')
    await expect(w.open!(B, { claim }, async () => { throw new Error('no chat') })).rejects.toThrow('no chat')
    expect(tip('claude/app-bbbbbbbb')).toBe('')
    expect(fs.readdirSync(base)).toEqual([A])
  })

  it('이어받으면 GitHub의 그 브랜치 끝에서 시작하고 새 PR을 열지 않는다. 올리면 같은 PR로 간다', async () => {
    const head = outside()
    prs.push({ number: 5, head: OUT, title: '앞 사람', body: `명세: ${SPEC} · PR 2\n남은 일: 표`, draft: true, open: true })
    const r = await w.open!(A, { branch: OUT, claim }, at)
    expect(r).toMatchObject({ branch: OUT, pr: { number: 5 } })
    expect(g(r.dir, 'rev-parse', 'HEAD')).toBe(head)
    expect(await w.prepare(A)).toEqual({ dir: r.dir, branch: OUT })
    expect(prs[0]!.body).toContain('남은 일: 표')
    put(r.dir, 'table.md', 'whole\n')
    expect(await w.submit(r.dir, OUT, { title: '표를 마침', body: '남은 일: 없음' })).toMatchObject({ number: 5, created: false })
    expect(used('pr', 'create')).toEqual([])
    expect(tip(OUT)).toBe(g(r.dir, 'rev-parse', 'HEAD'))
    // 넘겨줄 수 있게 설명이 바뀌고, 명세 줄은 앱이 지킨다
    expect(prs[0]).toMatchObject({ title: '표를 마침', body: `명세: ${SPEC} · PR 2\n\n남은 일: 없음` })
  })

  it('이어받은 브랜치에 PR이 없으면 초안을 열고, 대화를 만들지 못하면 그 PR만 닫고 브랜치는 둔다', async () => {
    const head = outside()
    await expect(w.open!(A, { branch: OUT, claim }, async () => { throw new Error('no chat') })).rejects.toThrow('no chat')
    expect(prs).toEqual([expect.objectContaining({ head: OUT, draft: true, open: false })])
    expect(tip(OUT)).toBe(head)
    nothingLeft()
  })

  it('그 브랜치에서 일하는 대화나 작업 폴더가 있으면 열지 않는다. 동시에 둘이 열면 하나만', async () => {
    outside()
    const side = path.join(tmp, 'side')
    g(root, 'fetch', '-q', 'origin'); g(root, 'worktree', 'add', '-q', side, OUT)
    await expect(w.open!(A, { branch: OUT }, at)).rejects.toThrow(/일하는 중이라 열지 않았습니다.*side/)
    g(root, 'worktree', 'remove', side)
    // 앱 저장소 폴더 자신이 그 브랜치에 있어도
    g(root, 'checkout', '-q', OUT)
    await expect(w.open!(A, { branch: OUT }, at)).rejects.toMatchObject({ status: 409 })
    g(root, 'checkout', '-q', '--detach')
    nothingLeft()
    const two = await Promise.allSettled([w.open!(A, { branch: OUT }, at), w.open!(B, { branch: OUT }, at)])
    expect(two.map((x) => x.status)).toEqual(['fulfilled', 'rejected'])
    // 다른 대화가 제 폴더에서 그 브랜치로 옮겨 가 있어도
    const c = await w.prepare('2026-12-24-cccccccc')
    g(c.dir, 'checkout', '-q', '-b', 'claude/moved'); g(c.dir, 'push', '-q', 'origin', 'claude/moved')
    await expect(w.open!(B, { branch: 'claude/moved' }, at)).rejects.toThrow(/일하는 중/)
  })

  it('이어받을 수 없는 이름 · 없는 브랜치 · 이어받을 것이 없는 브랜치는 거절한다', async () => {
    for (const b of ['main', 'feature/x', '--upload-pack=x', 'claude/../main', 'claude/a b', 'claude/x.lock', 'claude/']) expect(takeable(b), b).toBe(false)
    for (const b of ['claude/app-0a1b2c3d', 'codex/a/b', 'claude/docs-133-p4']) expect(takeable(b), b).toBe(true)
    await expect(w.open!(A, { branch: 'main' }, at)).rejects.toMatchObject({ status: 400 })
    await expect(w.open!(A, { branch: 'codex/none' }, at)).rejects.toMatchObject({ status: 404 })
    g(root, 'push', '-q', 'origin', 'HEAD:refs/heads/codex/same')
    await expect(w.open!(A, { branch: 'codex/same', claim }, at)).rejects.toThrow(/이어받을 것이 없습니다/)
    nothingLeft()
  })

  it('빈 커밋만으로는 올리지 않고, 고친 뒤 올리면 앱의 자리 표시가 에이전트의 글로 바뀐다. 바꾸지 못하면 다시 부를 수 있다', async () => {
    const r = await w.open!(A, { claim }, at)
    await expect(w.submit(r.dir, r.branch, { title: 'x', body: '' })).rejects.toThrow(/바뀐 것이 없어/)
    put(r.dir, 'a.md', 'a\n')
    odd.patchFails = true
    await expect(w.submit(r.dir, r.branch, { title: '표를 고침', body: 'Not done: 없음' })).rejects.toThrow(/PR #11의 제목과 설명을 바꾸지 못했습니다/)
    odd.patchFails = false
    expect(await w.submit(r.dir, r.branch, { title: '표를 고침', body: '명세: .agents/specs/9-x.md · PR 9\nNot done: 없음' })).toMatchObject({ number: 11, created: false })
    expect(prs).toEqual([expect.objectContaining({ title: '표를 고침', body: `명세: ${SPEC} · PR 2\n\nNot done: 없음`, draft: true })])
  })

  it('합치기 전에 초안을 푼다. 합친 뒤에는 같은 브랜치로 다음 PR을 연다', async () => {
    const r = await w.open!(A, { claim }, at)
    put(r.dir, 'a.md', 'a\n')
    await w.submit(r.dir, r.branch, { title: '표를 고침', body: '' })
    const head = tip(r.branch)
    expect(await w.merge(r.dir, r.branch)).toMatchObject({ number: 11 })
    const order = calls.map((c) => c.slice(0, 2).join(' '))
    expect(order.indexOf('pr ready')).toBeGreaterThan(-1)
    expect(order.indexOf('pr ready')).toBeLessThan(order.indexOf('pr merge'))
    expect(used('pr', 'merge')[0]).toEqual(['pr', 'merge', '11', '--squash', '--subject', '표를 고침 (#11)', '--body', '설명', '--match-head-commit', head])
    expect(takenRecord(r.dir)).toEqual({ branch: r.branch, taken: false })
  })

  it('바뀐 파일이 없는 PR은 합치지 않고 초안도 풀지 않는다', async () => {
    const r = await w.open!(A, { claim }, at)
    await expect(w.merge(r.dir, r.branch)).rejects.toThrow(/바뀐 파일이 없는 PR은 합치지 않습니다/)
    // 초안이 풀려 있어도 (GitHub에서 누가 풀었다)
    prs[0]!.draft = false
    await expect(w.merge(r.dir, r.branch, { riskOk: tip(r.branch) })).rejects.toThrow(/바뀐 파일이 없는 PR/)
    expect(used('pr', 'ready')).toEqual([]); expect(used('pr', 'merge')).toEqual([])
  })

  it('고위험 관문이 먼저다: 허락 없이는 초안도 풀지 않고, 허락한 커밋이 아니면 막는다', async () => {
    const r = await w.open!(A, { claim }, at)
    put(r.dir, 'apps/server/src/agentPolicy.ts', 'x\n')
    await w.submit(r.dir, r.branch, { title: '판정', body: '' })
    const head = tip(r.branch)
    await expect(w.merge(r.dir, r.branch)).rejects.toThrow(/사용자 승인 없이 합치지 않습니다/)
    await expect(w.merge(r.dir, r.branch, { riskOk: 'b'.repeat(40) })).rejects.toThrow(/허락한 뒤에 커밋이 바뀌었습니다/)
    expect(used('pr', 'ready')).toEqual([]); expect(used('pr', 'merge')).toEqual([])
    expect(prs[0]!.draft).toBe(true)
    await w.merge(r.dir, r.branch, { riskOk: head })
    expect(used('pr', 'merge')).toHaveLength(1)
  })

  it('관문을 지난 뒤 커밋이 바뀌었거나, 앱이 맡지 않은 초안이거나, fork의 PR이거나, 초안을 풀지 못하면 합치지 않는다', async () => {
    const r = await w.open!(A, { claim }, at)
    put(r.dir, 'a.md', 'a\n')
    await w.submit(r.dir, r.branch, { title: '표', body: '' })
    odd.moveHead = () => { put(r.dir, 'b.md', `${Math.random()}\n`); g(r.dir, 'add', '.'); g(r.dir, 'commit', '-qm', 'late'); g(r.dir, 'push', '-q', 'origin', `HEAD:refs/heads/${r.branch}`) }
    await expect(w.merge(r.dir, r.branch)).rejects.toThrow(/확인하는 사이에 PR이 바뀌어/)
    odd = { readyFails: true }
    await expect(w.merge(r.dir, r.branch)).rejects.toThrow('ready failed')
    // 목록에서는 이 저장소의 것이었는데 합치기 앞에 다시 읽으니 fork거나, 답에 칸이 빠졌다
    odd = { viewFork: true }
    await expect(w.merge(r.dir, r.branch)).rejects.toThrow(/fork/)
    for (const noField of ['isCrossRepository', 'isDraft']) {
      odd = { noField }
      await expect(w.merge(r.dir, r.branch), noField).rejects.toThrow(noField)
    }
    expect(prs[0]!.draft).toBe(true)
    odd = {}
    expect(used('pr', 'merge')).toEqual([])
    // 평소 대화의 초안: 누가 합치지 말라고 둔 것일 수 있다
    const b = await w.prepare(B)
    put(b.dir, 'c.md', 'c\n'); g(b.dir, 'add', '.'); g(b.dir, 'commit', '-qm', 'c'); g(b.dir, 'push', '-q', 'origin', b.branch)
    prs = [{ number: 12, head: b.branch, title: 'c', body: '', draft: true, open: true }]; calls = []
    await expect(w.merge(b.dir, b.branch)).rejects.toThrow(/초안 PR이라 합치지 않았습니다/)
    expect(used('pr', 'ready')).toEqual([]); expect(used('pr', 'merge')).toEqual([])
  })

  it('이어받은 브랜치는 이 폴더에서 확인했거나 올린 커밋만 합친다', async () => {
    const more = () => { const d = fs.mkdtempSync(path.join(tmp, 'more-')); g(tmp, 'clone', '-q', '-b', OUT, origin, d); put(d, `${path.basename(d)}.md`, 'more\n'); g(d, 'add', '.'); g(d, 'commit', '-qm', 'more'); g(d, 'push', '-q', 'origin', OUT); return g(d, 'rev-parse', 'HEAD') }
    const open = async (id: string) => { prs = [{ number: 5, head: OUT, title: '앞 사람', body: '', draft: true, open: true }]; calls = []; return w.open!(id, { branch: OUT }, at) }
    outside()
    const r = await open(A), late = more()
    // 고위험 허락(riskOk)이 있어도 대신하지 못한다
    for (const o of [undefined, { riskOk: late }]) await expect(w.merge(r.dir, OUT, o)).rejects.toMatchObject({ status: 409, message: expect.stringContaining(late.slice(0, 8)) })
    expect(used('pr', 'ready')).toEqual([]); expect(used('pr', 'merge')).toEqual([])
    // 가져와 확인한 뒤에는 합친다
    g(r.dir, 'fetch', '-q', 'origin', OUT); g(r.dir, 'merge', '-q', '--ff-only', 'FETCH_HEAD')
    await w.merge(r.dir, OUT)
    expect(used('pr', 'merge')[0]).toContain(late)
    await w.dispose(r.dir, OUT)
    // 여기서 올린 커밋이면, 그 뒤에 올리지 않은 커밋이 있어도 합친다
    outside()
    const b = await open(B)
    put(b.dir, 'table.md', 'whole\n')
    await w.submit(b.dir, OUT, { title: '표', body: '' })
    const mine = tip(OUT)
    g(b.dir, 'commit', '-q', '--allow-empty', '-m', 'not pushed')
    await w.merge(b.dir, OUT)
    expect(used('pr', 'merge')[0]).toContain(mine)
  })

  it('이어받은 폴더가 없어지면 그 브랜치에서 다시 만든다. 대화를 지우면 올리지 않은 커밋을 이 대화의 이름으로 남기고 사용자의 같은 이름 브랜치는 그대로다', async () => {
    const head = outside()
    g(root, 'fetch', '-q', 'origin'); g(root, 'branch', OUT, 'origin/main')
    const r = await w.open!(A, { branch: OUT }, at)
    fs.rmSync(r.dir, { recursive: true, force: true })
    expect(await w.prepare(A)).toEqual({ dir: r.dir, branch: OUT })
    expect(g(r.dir, 'rev-parse', 'HEAD')).toBe(head)
    put(r.dir, 'd.md', 'd\n'); g(r.dir, 'add', '.'); g(r.dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'mine')
    const mine = g(r.dir, 'rev-parse', 'HEAD')
    await w.dispose(r.dir, OUT)
    expect(g(root, 'rev-parse', OUT)).toBe(g(root, 'rev-parse', 'origin/main'))
    expect(g(root, 'rev-parse', 'claude/app-aaaaaaaa--codex-table')).toBe(mine)
    expect(tip(OUT)).toBe(head)
    expect(takenRecord(r.dir)).toBeUndefined()
  })

  it('초안을 여는 사이에 다른 이가 PR을 열었으면 그 PR을 닫거나 고치지 않는다', async () => {
    const others = { number: 12, title: '다른 이의 제목', body: '다른 이의 글', open: true }
    odd.raced = true
    // 새 브랜치: 되돌릴 때 브랜치를 지우면 그 PR도 닫히므로 남긴다
    await expect(w.open!(A, { claim }, async () => { throw new Error('no chat') })).rejects.toThrow('no chat')
    expect(tip('claude/app-aaaaaaaa')).not.toBe('')
    nothingLeft()
    // 이어받은 브랜치
    prs = []; outside()
    await expect(w.open!(A, { branch: OUT, claim }, async () => { throw new Error('no chat') })).rejects.toThrow('no chat')
    expect(prs).toEqual([expect.objectContaining(others)])
    expect(used('pr', 'close')).toEqual([])
    // 이어받아 올려도 제목과 설명은 그대로
    prs = []
    const r = await w.open!(B, { branch: OUT, claim }, at)
    expect(r.pr?.number).toBe(12)
    put(r.dir, 'table.md', 'whole\n')
    expect(await w.submit(r.dir, OUT, { title: '새 제목', body: '새 글' })).toMatchObject({ created: false, kept: expect.stringContaining('다른 이가 연') })
    expect(prs).toEqual([expect.objectContaining(others)])
  })

  // 12/25 피드백 「app_submit」: 보통 PR은 다시 올려도 제목과 설명이 처음 그대로였는데 답은 「Updated PR」이었다
  it('보통 대화가 다시 올리면 제 PR의 제목과 설명을 새 글로 바꾸고, 바꾸지 못하면 올린 뒤 그 까닭을 답에 적는다', async () => {
    const c = await w.prepare('2026-12-24-dddddddd')
    put(c.dir, 'a.md', 'a\n')
    expect(await w.submit(c.dir, c.branch, { title: '처음 제목', body: '처음 글' })).toMatchObject({ number: 11, created: true })
    expect(used('api', '-X', 'PATCH')).toEqual([])
    put(c.dir, 'a.md', 'b\n')
    const again = await w.submit(c.dir, c.branch, { title: '새 제목', body: '새 글' })
    expect(again).toMatchObject({ number: 11, created: false })
    expect(again.kept).toBeUndefined()
    expect(prs).toEqual([expect.objectContaining({ number: 11, title: '새 제목', body: '새 글' })])
    put(c.dir, 'a.md', 'c\n')
    odd.patchFails = true
    const kept = await w.submit(c.dir, c.branch, { title: '셋째 제목', body: '셋째 글' })
    expect(kept).toMatchObject({ number: 11, created: false, kept: expect.stringContaining('HTTP 502') })
    expect(prs[0]).toMatchObject({ title: '새 제목' })
    // 올리기는 했다
    expect(g(origin, 'show', `${tip(c.branch)}:a.md`)).toBe('c')
  })

  // 1/2 피드백 「app_submit」: 사용자가 초안으로 올리라고 해도 일반 PR로만 열렸다
  it('draft면 새 PR을 초안으로 열고, 그 초안은 합치지 않는다. draft 없이 다시 올려도 초안을 풀지 않는다', async () => {
    const c = await w.prepare('2026-12-24-dddddddd')
    put(c.dir, 'a.md', 'a\n')
    expect(await w.submit(c.dir, c.branch, { title: '초안', body: '', draft: true })).toMatchObject({ number: 11, created: true, draft: 'hold' })
    expect(prs[0]!.draft).toBe(true)
    await expect(w.merge(c.dir, c.branch)).rejects.toThrow(/초안 PR이라 합치지 않았습니다/)
    put(c.dir, 'a.md', 'b\n')
    expect(await w.submit(c.dir, c.branch, { title: '초안', body: '' })).toMatchObject({ created: false, draft: 'hold' })
    expect(prs[0]).toMatchObject({ draft: true, open: true })
    expect(used('pr', 'ready')).toEqual([])
  })

  it('이미 연 일반 PR은 draft일 때만 초안으로 바꾸고, 바꾸지 못하면 올린 뒤 그 까닭을 답에 적는다', async () => {
    const c = await w.prepare('2026-12-24-dddddddd')
    const send = (text: string, draft?: boolean) => { put(c.dir, 'a.md', text); return w.submit(c.dir, c.branch, { title: '글', body: '', ...(draft !== undefined && { draft }) }) }
    const plain = [await send('a\n'), await send('b\n'), await send('c\n', false)]
    for (const r of plain) { expect(r.draft).toBeUndefined(); expect(r.notDraft).toBeUndefined() }
    expect(prs[0]!.draft).toBe(false)
    odd.readyFails = true
    expect(await send('d\n', true)).toMatchObject({ created: false, notDraft: 'ready failed' })
    expect(g(origin, 'show', `${tip(c.branch)}:a.md`)).toBe('d')
    odd.readyFails = false
    const r = await send('e\n', true)
    expect(r).toMatchObject({ number: 11, created: false, draft: 'hold' })
    expect(r.notDraft).toBeUndefined()
    expect(prs[0]!.draft).toBe(true)
  })

  /** 두 합치는 길: app_merge, 앱이 저절로 합치기(피드백 대화 돌보기가 still을 넘긴다) */
  const refusesBoth = async (r: { dir: string; branch: string }) => {
    for (const o of [undefined, { still: () => {} }]) await expect(w.merge(r.dir, r.branch, o)).rejects.toThrow(/초안 PR이라 합치지 않았습니다/)
    expect(prs[0]).toMatchObject({ draft: true, open: true })
    expect(used('pr', 'merge')).toEqual([])
  }

  // 1/2 독립 검토: 사용자의 뜻이 답의 글에만 있어, 앱이 맡은 PR은 나중의 합치기가 초안을 풀고 합쳤다
  it('앱이 맡은 PR도 draft로 올렸으면 그 뒤 draft 없이 다시 올려도 합치지 않고, 사용자가 GitHub에서 초안을 풀면 합친다', async () => {
    const r = await w.open!(A, { claim }, at)
    const send = (text: string, draft?: true) => { put(r.dir, 'table.md', text); return w.submit(r.dir, r.branch, { title: '표', body: '', ...(draft && { draft }) }) }
    expect(await send('a\n')).toMatchObject({ created: false, draft: 'app' })
    expect(await send('b\n', true)).toMatchObject({ draft: 'hold' })
    await refusesBoth(r)
    expect(await send('c\n')).toMatchObject({ draft: 'hold' })
    await refusesBoth(r)
    prs[0]!.draft = false
    await w.merge(r.dir, r.branch)
    expect(used('pr', 'merge')).toHaveLength(1)
  })

  it('사용자가 초안을 푼 뒤에는 표시가 남지 않아, 합치기가 실패하고 다시 초안이 되어도 앱이 맡은 초안으로 다룬다', async () => {
    for (const seen of ['merge', 'submit']) {
      prs = []; calls = []; odd = {}
      const r = await w.open!(seen === 'merge' ? A : B, { claim }, at)
      put(r.dir, 'table.md', `${seen}\n`)
      await w.submit(r.dir, r.branch, { title: '표', body: '', draft: true })
      expect(takenRecord(r.dir)?.hold, seen).toBe(11)
      prs[0]!.draft = false
      if (seen === 'merge') { odd.mergeFails = true; await expect(w.merge(r.dir, r.branch)).rejects.toThrow('merge failed'); odd = {} } else await w.submit(r.dir, r.branch, { title: '표', body: '' })
      expect(takenRecord(r.dir)?.hold, seen).toBeUndefined()
      prs[0]!.draft = true
      await w.merge(r.dir, r.branch)
      expect(used('pr', 'ready', '11'), seen).toHaveLength(1)
    }
  })

  it('초안으로 바꾸는 답을 잃었거나 상태를 읽지 못해도, 초안이면 합치지 않는다', async () => {
    const r = await w.open!(A, { claim }, at)
    put(r.dir, 'table.md', 'a\n')
    odd = { noField: 'isDraft', readyFails: true }
    expect(await w.submit(r.dir, r.branch, { title: '표', body: '', draft: true })).toMatchObject({ notDraft: 'ready failed' })
    odd = {}; calls = []
    await refusesBoth(r)
  })

  it('다른 이가 연 초안에 draft를 주면 합치지 않고, 일반 PR은 초안으로 바꾸지 않는다. draft가 없으면 다른 이의 초안이라고 답한다', async () => {
    outside()
    odd.raced = true
    const o = await w.open!(B, { branch: OUT, claim }, at), send = (text: string, draft?: true) => { put(o.dir, 'table.md', text); return w.submit(o.dir, OUT, { title: '표', body: '', ...(draft && { draft }) }) }
    expect(await send('a\n')).toMatchObject({ draft: 'theirs' })
    expect(await send('b\n', true)).toMatchObject({ draft: 'hold' })
    await refusesBoth(o)
    prs[0]!.draft = false
    expect(await send('c\n', true)).toMatchObject({ notDraft: expect.stringContaining('다른 이가 연') })
    expect(prs[0]!.draft).toBe(false)
  })

  // 12/26 피드백: CI 파일을 고친 PR이 workflow 권한이 없어 거절됐는데 git의 글만 돌려주었다
  it('GitHub가 workflow 권한이 없다고 거절하면 할 일을 알리고, 권한을 얻은 뒤 다시 부르면 남은 커밋이 PR로 올라간다', async () => {
    const c = await w.prepare('2026-12-24-eeeeeeee')
    put(c.dir, '.github/workflows/ci.yml', 'name: ci\n')
    const hook = path.join(origin, 'hooks', 'pre-receive')
    const refuse = (why: string) => { fs.mkdirSync(path.dirname(hook), { recursive: true }); fs.writeFileSync(hook, `#!/bin/sh\ncat >/dev/null\necho '${why}' >&2\nexit 1\n`, { mode: 0o755 }) }
    refuse('refusing to allow an OAuth App to create or update workflow `.github/workflows/ci.yml` without `workflow` scope')
    await expect(w.submit(c.dir, c.branch, { title: 'CI를 고침', body: '' })).rejects.toThrow(/workflow 권한이 없습니다[\s\S]*app_submit을 다시/)
    refuse('protected branch')
    await expect(w.submit(c.dir, c.branch, { title: 'CI를 고침', body: '' })).rejects.toThrow(/protected branch/)
    expect(prs).toEqual([])
    fs.rmSync(hook)
    expect(await w.submit(c.dir, c.branch, { title: 'CI를 고침', body: '' })).toMatchObject({ number: 11, created: true })
    expect(g(origin, 'show', `${tip(c.branch)}:.github/workflows/ci.yml`)).toBe('name: ci')
  })

  it('fork의 같은 이름 브랜치에서 연 PR은 이어받거나 올리거나 합치는 PR로 보지 않는다', async () => {
    outside()
    prs = [{ number: 9, head: OUT, title: 'x', body: '', draft: false, open: true, fork: true }]
    const r = await w.open!(A, { branch: OUT, claim }, at)
    expect(r.pr?.number).toBe(11)
    prs = prs.filter((p) => p.fork)
    await expect(w.merge(r.dir, OUT)).rejects.toThrow(/합칠 PR이 없습니다/)
    expect((await w.checks(r.dir, OUT)).pr).toBeUndefined()
  })

  it('이미 작업 폴더가 있는 대화는 다시 열지 않고, 있던 폴더와 기록은 그대로다', async () => {
    const r = await w.open!(A, { claim }, at), had = takenRecord(r.dir)
    await expect(w.open!(A, { claim }, at)).rejects.toThrow(/작업 폴더가 이미 있습니다/)
    expect(fs.existsSync(path.join(r.dir, '.git'))).toBe(true)
    expect(takenRecord(r.dir)).toEqual(had)
    // 폴더만 없어졌어도 기록이 있으면
    fs.rmSync(r.dir, { recursive: true, force: true })
    await expect(w.open!(A, { claim }, at)).rejects.toThrow(/작업 폴더가 이미 있습니다/)
  })

  it('기록의 브랜치 이름은 읽을 때도 본다', async () => {
    const r = await w.open!(A, { claim }, at), file = path.join(tmp, 'config', 'agent-branches', `${A}.json`)
    for (const branch of ['main', '--mirror', 'claude/../main']) {
      fs.writeFileSync(file, JSON.stringify({ branch, taken: false }))
      expect(() => takenRecord(r.dir), branch).toThrow()
      await expect(w.prepare(A), branch).rejects.toThrow()
    }
  })

  it('초안을 푼 뒤 합치지 못하면 다시 초안으로 돌린다. 앱이 풀지 않았으면 그대로 둔다', async () => {
    const r = await w.open!(A, { claim }, at)
    put(r.dir, 'a.md', 'a\n')
    await w.submit(r.dir, r.branch, { title: '표', body: '' })
    odd.mergeFails = true
    await expect(w.merge(r.dir, r.branch)).rejects.toThrow('merge failed')
    expect(prs[0]).toMatchObject({ draft: true, open: true })
    prs[0]!.draft = false
    await expect(w.merge(r.dir, r.branch)).rejects.toThrow('merge failed')
    expect(prs[0]!.draft).toBe(false)
  })

  it('합친 뒤 원격 브랜치는 합친 커밋에 있을 때만 지운다', async () => {
    const r = await w.open!(A, { claim }, at)
    put(r.dir, 'a.md', 'a\n')
    await w.submit(r.dir, r.branch, { title: '표', body: '' })
    let late = ''
    odd.afterMerge = () => { const d = fs.mkdtempSync(path.join(tmp, 'late-')); g(tmp, 'clone', '-q', '-b', r.branch, origin, d); g(d, 'commit', '-q', '--allow-empty', '-m', 'late'); g(d, 'push', '-q', 'origin', r.branch); late = g(d, 'rev-parse', 'HEAD') }
    await w.merge(r.dir, r.branch)
    expect(tip(r.branch)).toBe(late)
    odd = {}
    const b = await w.open!(B, { claim }, at)
    put(b.dir, 'b.md', 'b\n')
    prs = prs.filter((p) => p.open)
    await w.submit(b.dir, b.branch, { title: '표', body: '' })
    await w.merge(b.dir, b.branch)
    expect(tip(b.branch)).toBe('')
  })

  it('fork의 PR은 맡은 것으로 세지 않는다', async () => {
    prs = [{ number: 9, head: 'claude/app-aaaaaaaa', title: 'x', body: `명세: ${SPEC} · PR 2`, draft: true, open: true, fork: true }]
    expect(await openPrs(gh, root)).toEqual([])
  })
})
