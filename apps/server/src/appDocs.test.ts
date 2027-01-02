// 앱 문서의 읽기 (명세 133 PR 2a): 임시 저장소와 가짜 gh로 본다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import YAML from 'yaml'
import { appDocsReader, Tabs } from './appDocs.js'
import type { RepoGh } from './repoStatus.js'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'app-docs-')))
const root = path.join(tmp, 'app'), outside = path.join(tmp, 'outside'), chats = path.join(tmp, 'agent-worktrees')
const SPEC = '.agents/specs/5-main.md'
const spec = (title: string, approval = '승인 전.') => `---\narea: 가 영역\ngoal: 없음\nsummary: 한 줄\n---\n# ${title}\n\n**완료 조건.**\n- C1. 하나 (시험)\n\n**승인.** ${approval}\n`
const g = (dir: string, ...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const write = (dir: string, f: string, text: string | Buffer) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text) }

interface Pr { number: number; title: string; headRefName: string; headRefOid: string; author: { login: string }; isCrossRepository: boolean; files: { path: string }[]; updatedAt: string; url: string; body?: string }
const pr = (n: number, o: Partial<Pr>): Pr => ({ number: n, title: `PR ${n}`, headRefName: `claude/p${n}`, headRefOid: String(n).padStart(40, '0'), author: { login: 'me' }, isCrossRepository: false, files: [], updatedAt: '2026-12-24T00:00:00Z', url: `https://example.com/${n}`, ...o })
/** list는 부를 때마다 읽는다. 글을 달라는 요청에는 그 주소를 적은 명세를 준다 */
const fakeGh = (list: () => Pr[], calls: string[][] = []): RepoGh => async (_dir, args) => {
  calls.push(args)
  if (args[0] === 'pr') return JSON.stringify(list())
  if (args[1] === 'user') return 'me\n'
  return spec(`GitHub의 글 ${args.at(-1)}`)
}
const NEW = '.agents/specs/9-new.md'

beforeAll(() => {
  fs.mkdirSync(root)
  g(root, 'init', '-q', '-b', 'main')
  g(root, 'remote', 'add', 'origin', 'https://github.com/a/b.git')
  write(root, '.agents/rules/development.md', '# Rules\n\n- **Never changed without permission.** x\n  - `.agents/goals/`, `AGENTS.md`\n')
  write(root, 'AGENTS.md', '# 지침\n')
  write(root, '.agents/goals/2026-12-01-g.md', '---\narea: 가 영역\ngoal: 없음\nshort: 짧게\nsummary: 목표 한 줄\n---\n# 목표\n\n**승인.** 2026-12-01\n')
  write(root, '.agents/skills/rw-x/SKILL.md', '---\nname: rw-x\ndescription: 스킬 설명\n---\n# 스킬\n')
  write(root, '.agents/specs/8-gone.md', spec('지운 명세'))
  write(root, 'docs/about/home/a.md', '---\nid: a\ntitle: { ko: 첫 글, en: First }\nsummary:\n  ko: 설명\n  en: Words\n---\n본문\n')
  write(root, '한글 이름.txt', '가나다')
  write(root, 'img.png', Buffer.from([137, 80, 0, 1, 255]))
  write(root, '.env', 'TOKEN=1\n')
  fs.symlinkSync('/etc/hosts', path.join(root, 'link.md'))
  g(root, 'add', '-A'); g(root, 'commit', '-qm', '처음 (#1)')
  g(root, 'rm', '-q', '.agents/specs/8-gone.md')
  write(root, SPEC, spec('5 main의 명세', '2020-01-01 「승인」')); write(root, 'apps/a.ts', '1\n')
  g(root, 'add', '-A'); g(root, 'commit', '-qm', '만듦 (#2)')
  g(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  g(root, 'worktree', 'add', '-q', outside, '-b', 'side')
  // main을 받은 뒤 앱 폴더에서 고친 글은 보이지 않는다
  write(root, SPEC, spec('폴더에서 고친 글')); write(root, 'secret.txt', '비밀')
})
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

const admin = (gh?: RepoGh, now?: () => number) => appDocsReader({ root, admin: true, chats, ...(gh && { gh }), ...(now && { now }) })
const paths = (l: { path: string }[]) => l.map((d) => d.path).sort()

describe('main의 글', () => {
  it('이 저장소의 탭 목록을 읽는다: 꼴이 어긋나면 모든 글이 읽기만이 된다', () => {
    const { tabs } = Tabs.parse(YAML.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../../docs/about/index.yaml'), 'utf8')))
    expect(tabs.map((x) => x.id)).toEqual(expect.arrayContaining(['goals', 'decisions', 'guides', 'specs']))
  })
  it('앱 폴더가 아니라 받아 둔 origin/main에서 읽는다', async () => {
    const r = await admin().list()
    expect(r).toMatchObject({ source: 'main', admin: true, commit: g(root, 'rev-parse', 'origin/main'), locks: ['.agents/goals/', 'AGENTS.md'], prs: { at: null, error: null } })
    const at = (p: string) => r.docs.find((d) => d.path === p)
    expect(at(SPEC)).toMatchObject({ title: { ko: '5 main의 명세' }, summary: { ko: '한 줄' }, locked: false, spec: { state: '진행 중', prs: [2], area: ['가 영역'] } })
    expect(at('.agents/goals/2026-12-01-g.md')).toMatchObject({ locked: true, spec: { kind: 'goal', short: '짧게', state: '승인함' } })
    expect(at('docs/about/home/a.md')).toMatchObject({ title: { ko: '첫 글', en: 'First' }, summary: { ko: '설명', en: 'Words' }, spec: null })
    expect(at('.agents/skills/rw-x/SKILL.md')).toMatchObject({ title: { ko: '스킬' }, summary: { ko: '스킬 설명' } })
    expect(at('AGENTS.md')).toMatchObject({ locked: true })
    expect(at('link.md')).toBeUndefined()
  })
  it('모든 파일 목록은 git ls-tree -r과 같다', async () => {
    expect((await admin().tree())!.files).toEqual(g(root, '-c', 'core.quotepath=false', 'ls-tree', '-r', '--name-only', 'origin/main').split('\n'))
  })
  it('origin/main이 움직이면 새 글을 읽는다', async () => {
    const r = admin(), before = g(root, 'rev-parse', 'origin/main')
    expect((await r.file('AGENTS.md'))!.text).toBe('# 지침\n')
    const blob = execFileSync('git', ['-C', root, 'hash-object', '-w', '--stdin'], { input: '# 새 지침\n', encoding: 'utf8' }).trim()
    const env = { ...process.env, GIT_INDEX_FILE: path.join(tmp, 'index') }
    const run = (...a: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { env, encoding: 'utf8' }).trim()
    run('read-tree', before); run('update-index', '--cacheinfo', `100644,${blob},AGENTS.md`)
    run('update-ref', 'refs/remotes/origin/main', run('commit-tree', run('write-tree'), '-p', before, '-m', 'x'))
    expect((await r.file('AGENTS.md'))!.text).toBe('# 새 지침\n')
    run('update-ref', 'refs/remotes/origin/main', before)
  })
  it('남긴 명세의 다시 볼 때를 main에 합친 PR과 이 컴퓨터의 날짜로 본다 (명세 142 C3)', async () => {
    const other = path.join(tmp, 'later'), at = (n: number) => `.agents/specs/${n}-later.md`, day = new Date(2027, 0, 15, 0, 30).getTime()
    const later = (when: string) => `---\nstatus: 작성 중\narea: 가\ngoal: 없음\nsummary: 가\n---\n# 나중\n\n**다시 볼 때.** ${when}\n`
    fs.mkdirSync(other); g(other, 'init', '-q', '-b', 'main')
    write(other, at(1), later('#7 합친 뒤')); write(other, at(2), later('#8 합친 뒤')); write(other, at(3), later('2027-01-15'))
    g(other, 'add', '-A'); g(other, 'commit', '-qm', '가 (#7)'); g(other, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
    const due = async (now: number) => (await appDocsReader({ root: other, admin: true, now: () => now }).list()).docs.map((d) => [d.path, d.revisit?.due])
    expect(await due(day)).toEqual([[at(1), true], [at(2), false], [at(3), true]])
    expect(await due(day - 3_600_000)).toEqual([[at(1), true], [at(2), false], [at(3), false]])
  })
  it('목록을 읽지 못하면 모든 글을 잠긴 것으로 보인다', async () => {
    const other = path.join(tmp, 'nolist')
    fs.mkdirSync(other); g(other, 'init', '-q', '-b', 'main'); write(other, SPEC, spec('x')); g(other, 'add', '-A'); g(other, 'commit', '-qm', 'a'); g(other, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
    expect(await appDocsReader({ root: other, admin: true }).list()).toMatchObject({ locks: null, docs: [{ locked: true }] })
  })
})

describe('파일 하나', () => {
  it('글 · 그림 · 링크', async () => {
    const r = admin()
    expect(await r.file('한글 이름.txt')).toMatchObject({ text: '가나다', size: 9, fullPath: path.join(root, '한글 이름.txt') })
    expect(await r.file('img.png')).toMatchObject({ text: null, size: 5 })
    expect(await r.file('link.md')).toMatchObject({ text: null })
  })
  it('목록에 없는 것은 주지 않는다: 저장소 밖 · 새 파일 · 비밀 · 받은 이름의 속임수', async () => {
    const r = admin(fakeGh(() => []))
    for (const p of ['../outside/AGENTS.md', '/etc/hosts', 'docs/../AGENTS.md', './AGENTS.md', 'secret.txt', '.env', '.git/config', '--help', 'HEAD:AGENTS.md', 'AGENTS.md\0', 'docs']) expect(await r.file(p), p).toBeNull()
    for (const from of ['folder:app', 'folder:../app', 'pr:1', 'x']) expect(await r.file('secret.txt', from), from).toBeNull()
  })
})

describe('main에 아직 없는 초안', () => {
  it('앱 고치기 대화 · 앱 밖 작업 폴더 · 열린 PR에서 찾아 한 줄로 모은다', async () => {
    write(outside, NEW, spec('폴더의 초안')); write(outside, '.agents/specs/8-gone.md', spec('지운 명세')); write(outside, '.agents/specs/README.md', '# x')
    fs.symlinkSync('/etc/hosts', path.join(outside, '.agents/specs/7-link.md'))
    const chat = path.join(chats, 'abc-1a2b3c4d'), foreign = path.join(chats, 'other-app')
    for (const [dir, url] of [[chat, 'https://github.com/a/b.git'], [foreign, 'https://github.com/a/other.git']] as const) { fs.mkdirSync(dir, { recursive: true }); g(dir, 'init', '-q'); g(dir, 'remote', 'add', 'origin', url) }
    write(chat, '.agents/goals/2026-12-24-n.md', spec('대화의 목표')); write(foreign, '.agents/specs/1-other.md', spec('다른 앱'))
    const r = await admin(fakeGh(() => [pr(3, { files: [{ path: NEW }] })])).list()
    expect(paths(r.drafts)).toEqual(['.agents/goals/2026-12-24-n.md', NEW])
    expect(r.drafts.find((d) => d.path === NEW)).toMatchObject({ trusted: true, title: expect.stringContaining('GitHub의 글'), sources: [{ id: 'pr:3', pr: 3 }, { id: 'folder:outside', kind: 'folder' }] })
    expect(r.drafts.find((d) => d.path !== NEW)).toMatchObject({ spec: { kind: 'goal', state: '작성 중' }, sources: [{ id: 'chat:abc-1a2b3c4d', name: 'abc-1a2b3c4d' }] })
    const again = admin(fakeGh(() => []))
    expect(await again.file(NEW, 'folder:outside')).toMatchObject({ text: spec('폴더의 초안'), fullPath: path.join(outside, NEW) })
    expect(await again.file('AGENTS.md', 'folder:outside')).toBeNull()
  })
  it('작업 폴더가 한도보다 많아도 열린 PR을 맡은 대화와 최근 대화, 앱 밖 폴더의 초안을 찾는다', async () => {
    const many = path.join(tmp, 'many'), old = new Date('2026-01-01'), at = (n: number) => `.agents/specs/${n}-many.md`
    const copy = (id: string, file: string, when?: Date) => {
      const dir = path.join(many, id)
      write(dir, file, spec(id)); g(dir, 'init', '-q'); g(dir, 'remote', 'add', 'origin', 'https://github.com/a/b.git')
      if (when) for (const f of ['', '.agents/specs', '.git/index', '.git/logs/HEAD']) try { fs.utimesSync(path.join(dir, f), when, when) } catch { /* 커밋이 없는 폴더 */ }
    }
    for (let i = 0; i < 65; i++) fs.mkdirSync(path.join(many, `a${i}`), { recursive: true })
    for (let i = 0; i < 65; i++) fs.utimesSync(path.join(many, `a${i}`), new Date('2026-06-01'), new Date('2026-06-01'))
    copy('z-held0001', at(101), old); copy('z-fresh', at(102)); copy('z-old', at(103), old)
    write(outside, at(104), spec('앱 밖'))
    try {
      const r = appDocsReader({ root, admin: true, chats: many, gh: fakeGh(() => [pr(8, { headRefName: 'claude/app-held0001', files: [{ path: at(101) }] })]) })
      const l = await r.list(), of = (n: number) => l.drafts.find((d) => d.path === at(n))?.sources.map((s) => s.id)
      // 그 PR을 맡은 대화의 글이 첫 자리다: 앱은 거기서 견주고 승인한다
      expect(of(101)).toEqual(['chat:z-held0001', 'pr:8'])
      expect(l.drafts.find((d) => d.path === at(101))!.title).toBe('z-held0001')
      expect(of(102)).toEqual(['chat:z-fresh']); expect(of(103)).toBeUndefined(); expect(of(104)).toEqual(['folder:outside'])
      // 다른 자리의 글은 그 글로 읽는다
      expect((await r.now(at(101), 'pr:8'))!.doc).toMatchObject({ spec: { title: expect.stringContaining('GitHub의 글') } })
    } finally { fs.rmSync(path.join(outside, at(104))) }
  })
  it('링크로 둔 명세 폴더는 따라가지 않는다', async () => {
    const dir = path.join(chats, 'linked'); fs.mkdirSync(path.join(dir, '.agents'), { recursive: true }); g(dir, 'init', '-q'); g(dir, 'remote', 'add', 'origin', 'https://github.com/a/b.git')
    write(tmp, 'elsewhere/6-out.md', spec('밖')); fs.symlinkSync(path.join(tmp, 'elsewhere'), path.join(dir, '.agents/specs'))
    expect(paths((await admin().list()).drafts)).not.toContain('.agents/specs/6-out.md')
  })
  it('다른 계정이나 fork의 PR은 제목만 주고, 글을 읽지도 상태에 쓰지도 않는다', async () => {
    const calls: string[][] = [], files = [{ path: '.agents/specs/77-theirs.md' }, { path: SPEC }, { path: 'apps/a.ts' }]
    const r = admin(fakeGh(() => [pr(4, { author: { login: 'them' }, title: '남의 PR', files }), pr(5, { isCrossRepository: true, title: 'fork의 PR', files })], calls))
    const l = await r.list()
    expect(l.drafts.filter((d) => d.path === '.agents/specs/77-theirs.md')).toEqual([4, 5].map((n) => expect.objectContaining({ trusted: false, spec: null, title: n === 4 ? '남의 PR' : 'fork의 PR', sources: [expect.objectContaining({ pr: n })] })))
    expect(l.docs.find((d) => d.path === SPEC)!.spec).toMatchObject({ prs: [2], agents: [] })
    expect(await r.file('.agents/specs/77-theirs.md', 'pr:4')).toBeNull()
    expect(calls.filter((a) => a.some((x) => x.includes('contents/')))).toEqual([])
  })
  it('이 컴퓨터의 계정을 모르면 모두 남의 PR로 본다', async () => {
    const gh: RepoGh = async (d, a) => { if (a[1] === 'user') throw new Error('no login'); return fakeGh(() => [pr(3, { files: [{ path: '.agents/specs/78-a.md' }] })])(d, a) }
    expect((await admin(gh).list()).drafts.find((d) => d.path.includes('78-a'))).toMatchObject({ trusted: false, spec: null })
  })
  it('앱 밖에서 `명세:` 줄만 적어 연 빈 초안 PR이면 진행 중이고, fork의 것은 세지 않는다 (명세 133 C38)', async () => {
    const body = `명세: ${SPEC} · PR 1`, of = async (o: Partial<Pr>) => (await admin(fakeGh(() => [pr(9, { headRefName: 'codex/take', body, ...o })])).list()).docs.find((d) => d.path === SPEC)!.spec!
    expect(await of({})).toMatchObject({ state: '진행 중', agents: [{ pr: 9, where: 'outside', name: 'Codex' }] })
    expect((await of({ isCrossRepository: true })).agents).toEqual([])
  })
  it('내 PR은 상태와 맡은 에이전트에 쓴다', async () => {
    const l = await admin(fakeGh(() => [pr(6, { headRefName: 'claude/app-1a2b3c4d', files: [{ path: SPEC }, { path: 'apps/a.ts' }] })])).list()
    expect(l.docs.find((d) => d.path === SPEC)!.spec).toMatchObject({ state: '진행 중', prs: [6, 2], agents: [{ pr: 6, where: 'app', chat: '1a2b3c4d' }] })
  })
})

describe('GitHub에 묻는 횟수와 실패', () => {
  it('1분에 한 번만 묻고, 실패하면 앞서 읽은 PR과 그때를 그대로 준다', async () => {
    let at = 1_000_000, fail = false
    const calls: string[][] = [], ok = fakeGh(() => [pr(3, { files: [{ path: '.agents/specs/79-b.md' }] })], calls)
    const r = admin(async (d, a) => { if (fail) { calls.push(a); throw Object.assign(new Error('x'), { stderr: 'could not connect\nmore' }) } return ok(d, a) }, () => at)
    const lists = () => calls.filter((a) => a[0] === 'pr').length
    await Promise.all([r.list(), r.list(), r.list()]); await r.list()
    expect(lists()).toBe(1)
    fail = true; at += 61_000
    const l = await r.list()
    expect(lists()).toBe(2)
    expect(l.prs).toEqual({ at: new Date(1_000_000).toISOString(), error: 'could not connect' })
    expect(paths(l.drafts)).toContain('.agents/specs/79-b.md')
    await r.list()
    expect(lists(), '실패도 1분 쉰다').toBe(2)
    // 커밋이 같은 글은 다시 받지 않는다
    expect(calls.filter((a) => a.some((x) => x.includes('contents/')))).toHaveLength(1)
  })
})

describe('합친 PR의 한 일', () => {
  const body = JSON.stringify({ body: '이유: 가\n\n변경: 목록을 나눠 읽는다.\n\n검증: 나' })
  it('합친 PR의 설명에서 읽고, 한 번 읽은 것은 다시 묻지 않는다. 합치지 않은 번호는 GitHub에 묻지도 않는다', async () => {
    const calls: string[][] = [], r = admin(async (_d, args) => { calls.push(args); return body })
    expect(await r.didOf(2)).toEqual(['목록을 나눠 읽는다.'])
    expect(await r.didOf(2)).toEqual(['목록을 나눠 읽는다.'])
    expect(calls).toEqual([['pr', 'view', '2', '--json', 'body']])
    expect(await r.didOf(99)).toBeNull()
    expect(calls).toHaveLength(1)
  })
  it('읽지 못하면 실패를 알리고, 다음에 다시 읽는다', async () => {
    let down = true
    const r = admin(async () => { if (down) throw new Error('offline'); return body })
    await expect(r.didOf(2)).rejects.toMatchObject({ status: 502 })
    down = false
    expect(await r.didOf(2)).toEqual(['목록을 나눠 읽는다.'])
  })
  it('관리자 앱이 아니거나 GitHub를 쓰지 못하면 주지 않는다', async () => {
    const calls: string[][] = []
    expect(await appDocsReader({ root, admin: false, chats, gh: fakeGh(() => [], calls) }).didOf(2)).toBeNull()
    expect(await admin().didOf(2)).toBeNull()
    expect(calls).toEqual([])
  })
})

describe('관리자 앱이 아닌 앱', () => {
  it('git이 있어도 앱 소개만 준다', async () => {
    const calls: string[][] = [], r = appDocsReader({ root, admin: false, chats, gh: fakeGh(() => [], calls) })
    const l = await r.list()
    expect(l).toMatchObject({ source: 'main', admin: false, locks: [], drafts: [] })
    expect(paths(l.docs)).toEqual(['docs/about/home/a.md'])
    expect(await r.tree()).toBeNull()
    expect(await r.file(SPEC)).toBeNull()
    expect(await r.file(NEW, 'folder:outside')).toBeNull()
    expect(calls).toEqual([])
  })
  it('git이 없으면 앱에 든 소개를 준다. 남의 저장소 안에 풀어 둔 앱도 같다', async () => {
    const inside = path.join(root, 'unpacked')
    write(inside, 'docs/about/home/b.md', '---\ntitle: 묶은 글\n---\n본문'); write(inside, '.agents/specs/1-a.md', spec('x'))
    const r = appDocsReader({ root: inside, admin: true })
    expect(await r.list()).toMatchObject({ source: 'bundle', admin: false, docs: [{ path: 'docs/about/home/b.md', title: { ko: '묶은 글' } }], drafts: [] })
    expect((await r.file('docs/about/home/b.md'))!.text).toContain('본문')
    for (const p of ['.agents/specs/1-a.md', 'docs/about/../../.agents/specs/1-a.md', '../AGENTS.md']) expect(await r.file(p), p).toBeNull()
    expect(await r.tree()).toBeNull()
    fs.rmSync(inside, { recursive: true })
  })
})

describe('서버 길', () => {
  it('목록 · 나무 · 파일이 계약과 맞고, 없는 것은 404, 쓰는 길은 없다', async () => {
    const app = buildApp({ configDir: path.join(tmp, 'config'), aboutRepo: { root, running: 'x' } })
    try {
      const get = (url: string) => app.inject({ method: 'GET', url })
      expect((await get('/api/app-docs')).json()).toMatchObject({ source: 'main', admin: true })
      expect((await get('/api/app-docs/tree')).json().files).toContain('AGENTS.md')
      expect((await get(`/api/app-docs/file?path=${encodeURIComponent(SPEC)}`)).json()).toMatchObject({ path: SPEC, from: null, text: expect.stringContaining('5 main의 명세') })
      for (const p of ['..%2Foutside%2FAGENTS.md', '%2Fetc%2Fhosts', 'secret.txt']) expect((await get(`/api/app-docs/file?path=${p}`)).statusCode, p).toBe(404)
      expect((await get('/api/app-docs/file')).statusCode).toBe(400)
      // PR 번호는 양의 정수만 받고, 합친 PR이 아니면 404다
      for (const n of ['0', '-1', 'x', '1.5', '2%20--web']) expect((await get(`/api/app-docs/pr?number=${n}`)).statusCode, n).toBe(400)
      expect((await get('/api/app-docs/pr?number=99')).statusCode).toBe(404)
      for (const method of ['POST', 'PUT', 'DELETE'] as const) expect((await app.inject({ method, url: '/api/app-docs/file' })).statusCode).toBe(404)
      // 열기: 읽기가 주지 않는 파일은 열지 않는다
      for (const p of ['../outside/AGENTS.md', '/etc/hosts', 'secret.txt']) expect((await app.inject({ method: 'POST', url: '/api/app-docs/open', payload: { path: p } })).statusCode, p).toBe(404)
    } finally { await app.close() }
  })
  it('관리자가 아닌 앱의 나무는 404다', async () => {
    const app = buildApp({ configDir: path.join(tmp, 'config2'), outside: true, aboutRepo: { root, running: 'x' } })
    try {
      expect((await app.inject('/api/app-docs/tree')).statusCode).toBe(404)
      // 도구 dev_status가 그대로 전한다: 글이 없다가 아니라 이 앱에는 없는 화면이라고 말한다
      const status = await app.inject('/api/app-docs/status')
      expect([status.statusCode, status.json<{ error: string }>().error]).toEqual([404, expect.stringContaining('앱을 개발하는 사람이 설치한 앱에서만')])
    } finally { await app.close() }
  })
})
