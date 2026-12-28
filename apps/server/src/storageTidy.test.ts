// 저장 공간 정리 (명세 93): 완료 조건 C1 · C3–C8을 라우트로 본다. 모두 임시 폴더에서 한다. C2(다시 만들기)는 storageTidyRemake.test.ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { STORAGE_KINDS, TIDY_WAYS, TidyKind, type AppTrash, type StorageRow, type TidyDone, type TidyGroup } from '@rw/core/contract/storage'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { ConceptIndex } from './conceptIndex.js'
import { gitTest } from './gitSyncTestkit.js'
import { hold } from './inUse.js'
import { StorageTidy } from './storageTidy.js'
import type { TidyPlaces } from './storageUnits.js'
import { quietRunner } from './testkit.js'
import { Workbench } from './workbench.js'

let tmp: string, config: string, repo: string, wb: string, lib: string, cache: string, app: ReturnType<typeof buildApp>
const put = (file: string, text = 'x') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
const has = (file: string) => fs.existsSync(file)
const start = async () => { app = buildApp({ configDir: config, agentHome: path.join(tmp, 'home'), agentRunner: quietRunner }); await app.ready() }
beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-tidy-'))
  config = path.join(tmp, 'config'); repo = path.join(tmp, 'repo'); wb = path.join(repo, 'workbench'); lib = path.join(tmp, 'lib'); cache = path.join(tmp, 'cache')
  vi.stubEnv('RW_AGENT_CACHE_DIR', cache)
  put(path.join(wb, 'research.yaml'), 'title: 시험 연구\n')
  put(path.join(lib, 'references.bib'), '')
  gitTest(repo, 'init', '-q')
  await start()
  expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
  app.registry.setLibrary(lib)
})
afterEach(async () => { await app.close(); vi.unstubAllEnvs(); vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })

const list = async (kind: TidyKind): Promise<TidyGroup> => {
  const res = await app.inject(`/api/storage/tidy?kind=${kind}`)
  expect(res.statusCode, res.body).toBe(200)
  return res.json<{ groups: TidyGroup[] }>().groups[0]!
}
const post = (url: string, payload: object, headers: Record<string, string> = {}) => app.inject({ method: 'POST', url: `/api/storage/${url}`, payload, headers })
/** 화면처럼: 본 목록을 그대로 정리한다 */
const tidy = async (kind: TidyKind, seen?: TidyGroup): Promise<TidyDone> => {
  const g = seen ?? await list(kind)
  const res = await post('tidy', { kind, ids: g.items.map((i) => i.id), baseHash: g.hash })
  expect(res.statusCode, res.body).toBe(200)
  return res.json<TidyDone>()
}
const trash = async () => (await app.inject('/api/storage/trash')).json<AppTrash>().items
/** 노트 휴지통의 목록 (routes/noteTrash.ts) */
const noteTrash = async () => {
  const res = await app.inject(`/api/researches/${app.registry.list()[0]!.id}/notes/trash`)
  expect(res.statusCode, res.body).toBe(200)
  return res.json<unknown>()
}
const rows = async () => { for (;;) { const r = (await app.inject('/api/storage')).json<{ rows: StorageRow[] }>().rows; if (r.every((x) => x.counted)) return r } }

/** 묶음마다 하나씩 만든다 */
const OUT = '2026-01-02-data'
function fill() {
  put(path.join(wb, '.build/manuscript/main.pdf'), 'p'.repeat(100)); put(path.join(wb, '.build/old/a/main.log'), 'l'.repeat(20))
  put(path.join(config, 'figure-cache/a.svg'), 'abc'); put(path.join(config, 'figure-cache/b.err'), 'e')
  put(path.join(config, 'library-build/n/main.pdf'), 'pdf'); put(path.join(config, 'latex-previews/prl/main.pdf'), 'pdf')
  put(path.join(config, 'index/concepts-0123456789ab.sqlite'), 'db'); put(path.join(config, 'index/concepts-0123456789ab.sqlite-wal'), 'w')
  put(path.join(config, 'verification/library/k/packages/f'), 'ff'); put(path.join(config, 'verification/work/w/lake/f'), 'f'); put(path.join(config, 'verification/checks.json'), '{}')
  put(path.join(cache, 'lean/p-0123456789abcdef/mathlib-cache/m.olean'), 'm'.repeat(40))
  put(path.join(wb, 'outputs', OUT, 'output.yaml'), 'format: 1\nname: big.csv\nstate: checked\ncreated: 2026-01-02T00:00\nversions:\n  - { n: 1, at: 2026-01-02T00:00, by: me, size: 3 }\n  - { n: 2, at: 2026-01-03T00:00, by: me, size: 3 }\n')
  put(path.join(wb, 'outputs', OUT, '.gitignore'), 'big.csv\n'); put(path.join(wb, 'outputs', OUT, 'big.csv'), 'now')
  put(path.join(wb, 'outputs', OUT, '.versions/1/big.csv'), 'one'); put(path.join(wb, 'outputs', OUT, '.versions/2/big.csv'), 'two')
  put(path.join(wb, '.trash/n-20261220T000000/note.md'), '지운 글'); put(path.join(wb, '.trash/n-20261220T000000/trash.yaml'), 'name: 지운 노트\nfrom: workbench/notes/n\nat: 2026-12-20T00:00:00.000Z\n')
  put(path.join(wb, 'comments/.migrated/k/old.md'), 'old'); put(path.join(wb, 'comments/.migrated/.gitignore'), '*\n')
  put(path.join(config, 'agent-edits/x.json.broken-1'), '{'); put(path.join(config, 'agent-edits/x.json'), '{}')
}
/** 어떤 묶음에도 들면 안 되는 것 */
const KEEP = () => [
  path.join(wb, 'notes/n1/note.md'), path.join(repo, 'main.tex'), path.join(lib, 'concepts/c.md'), path.join(wb, 'figures/f.png'), path.join(wb, 'log/2026-12.md'), path.join(wb, 'tasks/t1.md'),
  path.join(config, 'agent-worktrees/c1/new.ts'), path.join(config, 'claude-accounts/a/.credentials.json'), path.join(config, 'codex-accounts/a/auth.json'), path.join(config, 'agent-mockups/c/m.png'), path.join(config, 'agent-chats/open.items'),
  // 12/27 뒤에 생긴 앱의 기록
  path.join(config, 'history/activity.jsonl'), path.join(config, 'agent-branches/c1.json'), path.join(config, 'app-docs-writes.json'),
]
const fillKeep = () => { for (const f of KEEP()) put(f, `keep ${path.basename(f)}`) }

const pack = (id: string, over: object = {}) => {
  const dir = path.join(config, 'agent-chats')
  put(path.join(dir, `${id}.json`), JSON.stringify({ id, rid: 'repo', title: `대화 ${id}`, agent: 'claude-code', scope: { kind: 'project' }, write: 'read', state: 'idle', mode: 'edit', model: 'default', effort: 'medium', claims: [], items: [], created: '2026-11-01T00:00:00.000Z', updated: '2026-11-01T00:00:00.000Z', changed: [], todos: [], archived: true, packed: 1, packedConfirm: false, ...over }))
  put(path.join(dir, `${id}.older.jsonl`), 'older')
  fs.writeFileSync(path.join(dir, `${id}.items.json.gz`), zlib.gzipSync(JSON.stringify([{ kind: 'text', at: '2026-11-01T00:00:00.000Z', text: '보관한 말' }])))
  return ['.json', '.older.jsonl', '.items.json.gz'].map((e) => path.join(dir, `${id}${e}`))
}

describe('목록 (C1 · C7)', () => {
  it('묶음마다 개수와 크기가 실제 파일과, 저장 공간 화면이 센 값과 맞는다', async () => {
    fill()
    const all = await rows()
    for (const kind of TidyKind.options) {
      if (kind === 'done-records' || kind === 'archived-chats') continue
      const g = await list(kind), sum = (k: 'files' | 'bytes') => g.items.reduce((n, i) => n + i[k], 0), row = all.find((r) => r.kind === kind)!
      expect(g.items.length, kind).toBeGreaterThan(0)
      // .migrated의 .gitignore는 남긴다
      expect([sum('files'), sum('bytes')], kind).toEqual(kind === 'moved-records' ? [row.files - 1, row.bytes - 2] : [row.files, row.bytes])
      expect(g.way).toBe(TIDY_WAYS[kind])
    }
    expect((await list('latex-build')).items.map((i) => [i.name, i.place, i.files, i.bytes])).toEqual([['manuscript', '시험 연구', 1, 100], ['old', '시험 연구', 1, 20]])
    expect((await list('note-trash')).items[0]).toMatchObject({ name: '지운 노트', files: 2 })
    expect((await list('old-index')).items).toMatchObject([{ files: 2, bytes: 3 }])
  })
  it('다시 만들 수 있는 것만 바로 지우고, 계정 · 작업 폴더 · 열린 대화 · 시안 · 서버 기록은 정리할 묶음이 아니다', () => {
    for (const k of TidyKind.options) if (k !== 'done-records') expect(TIDY_WAYS[k], k).toBe(STORAGE_KINDS[k] === 'cache' ? 'delete' : 'trash')
    // 휴지통 없이 지우는 것은 사용자가 정한 이것뿐이다 (명세 93의 정한 것 3과 Q1, 12/28). 더하려면 사용자에게 먼저 묻는다
    expect(TidyKind.options.filter((k) => TIDY_WAYS[k] === 'delete')).toEqual(['latex-build', 'figure-cache', 'library-build', 'template-previews', 'old-index', 'verification-work', 'agent-packages'])
    for (const k of ['accounts', 'chat-worktrees', 'open-chats', 'chat-mockups', 'server-log', 'app-trash']) expect(TidyKind.options).not.toContain(k)
  })
  it('모두 정리해도 노트 · 원고 · 개념노트 · 그림 · 일지 · 작업, 계정과 작업 폴더의 파일은 그대로다', async () => {
    fill(); fillKeep()
    const before = KEEP().map((f) => fs.readFileSync(f, 'utf8'))
    for (const kind of TidyKind.options) { const g = await list(kind); if (g.items.length) expect((await tidy(kind, g)).failed, kind).toEqual([]) }
    expect(KEEP().map((f) => fs.readFileSync(f, 'utf8'))).toEqual(before)
    for (const f of [path.join(wb, 'research.yaml'), path.join(config, 'verification/checks.json'), path.join(config, 'agent-edits/x.json'), path.join(wb, 'outputs', OUT, 'big.csv'), path.join(wb, 'outputs', OUT, 'output.yaml'), path.join(wb, 'comments/.migrated/.gitignore')]) expect(has(f), f).toBe(true)
    // 가장 새 판의 사본은 지금 판이다
    expect(has(path.join(wb, 'outputs', OUT, '.versions/2/big.csv'))).toBe(true)
    for (const kind of TidyKind.options) expect((await list(kind)).items, kind).toEqual([])
  })
  it('git에 오른 파일이 든 것은 목록에 없다', async () => {
    fill()
    gitTest(repo, 'add', '-f', 'workbench/.build/old', 'workbench/.trash', 'workbench/comments/.migrated', `workbench/outputs/${OUT}/.versions`)
    expect((await list('latex-build')).items.map((i) => i.name)).toEqual(['manuscript'])
    for (const k of ['note-trash', 'moved-records', 'output-versions'] as const) expect((await list(k)).items, k).toEqual([])
  })
  it('git이 답하지 못하는 저장소의 것은 목록에 없다', async () => {
    fill()
    fs.rmSync(path.join(repo, '.git'), { recursive: true }); put(path.join(repo, '.git'), 'gitdir: /nowhere\n')
    for (const k of ['latex-build', 'note-trash', 'moved-records', 'output-versions'] as const) expect((await list(k)).items, k).toEqual([])
  })
  it('링크로 바꿔 놓은 폴더는 따라가지 않는다', async () => {
    const out = path.join(tmp, 'outside'); put(path.join(out, 'mine/thesis.tex'), '내 글')
    fs.symlinkSync(out, path.join(wb, '.build'))
    fs.mkdirSync(path.join(config, 'library-build'), { recursive: true }); fs.symlinkSync(path.join(out, 'mine'), path.join(config, 'library-build/x'))
    fs.symlinkSync(out, path.join(config, 'latex-previews'))
    for (const k of ['latex-build', 'library-build', 'template-previews'] as const) expect((await list(k)).items, k).toEqual([])
    expect(has(path.join(out, 'mine/thesis.tex'))).toBe(true)
  })
  it('지우는 폴더 안의 링크는 링크만 지운다', async () => {
    const mine = path.join(tmp, 'outside/thesis.tex'); put(mine, '내 글')
    put(path.join(wb, '.build/a/main.pdf')); fs.symlinkSync(path.dirname(mine), path.join(wb, '.build/a/link'))
    await tidy('latex-build')
    expect(has(path.join(wb, '.build/a'))).toBe(false)
    expect(fs.readFileSync(mine, 'utf8')).toBe('내 글')
  })
})

describe('쓰는 중인 것 (C4)', () => {
  it('컴파일 · 검사 중인 폴더는 목록에 없고, 지우기도 거절한다', async () => {
    fill()
    const seen = await list('latex-build'), free = hold(path.join(wb, '.build/manuscript'))
    expect((await list('latex-build')).items.map((i) => i.name)).toEqual(['old'])
    expect((await post('tidy', { kind: 'latex-build', ids: seen.items.map((i) => i.id), baseHash: seen.hash })).statusCode).toBe(409)
    // 새 지문으로 쓰는 중인 것의 id를 보내도 거절한다
    expect((await post('tidy', { kind: 'latex-build', ids: seen.items.map((i) => i.id), baseHash: (await list('latex-build')).hash })).statusCode).toBe(409)
    expect(has(path.join(wb, '.build/old/a/main.log'))).toBe(true)
    free()
    const check = hold(path.join(config, 'verification'))
    expect((await list('verification-work')).items).toEqual([])
    check()
    expect((await list('verification-work')).items).toHaveLength(2)
    // 새로 그리는 그림은 다른 파일이라 있던 것을 지워도 된다. 있던 것을 다시 그리는 동안은 안 된다
    const fresh = hold(path.join(config, 'figure-cache/new.svg'))
    expect((await list('figure-cache')).items).toHaveLength(1)
    const again = hold(path.join(config, 'figure-cache/a.svg'))
    expect((await list('figure-cache')).items).toEqual([])
    fresh(); again()
  })
  it('센 뒤 지우기 바로 전에 쓰기 시작한 것은 그대로 두고 알린다', async () => {
    fill()
    const places: TidyPlaces = { configDir: config, workbenches: [], records: [], registry: app.registry }
    const t = new StorageTidy(() => places, { configDir: config })
    let free = () => {}
    // 첫 항목을 지우는 사이에 둘째 항목을 잡는다
    const g = (await t.list('verification-work'))[0]!, second = g.items[1]!
    const dirs = { k: path.join(config, 'verification/library/k'), w: path.join(config, 'verification/work/w') }, target = second.name === 'k' ? dirs.k : dirs.w
    const rename = fs.renameSync
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { free = hold(target); rename(a, b) })
    const done = await t.tidy({ kind: 'verification-work', ids: g.items.map((i) => i.id), baseHash: g.hash })
    vi.restoreAllMocks(); free()
    expect(done).toMatchObject({ items: 1, failed: [{ id: second.id }] })
    expect(has(target)).toBe(true)
  })
  it('지금 라이브러리의 색인과 열어 둔 색인은 목록에 없다', async () => {
    fill()
    const now = ConceptIndex.fileFor(config, lib); put(now, 'now')
    expect((await list('old-index')).items.map((i) => i.name)).toEqual(['concepts-0123456789ab.sqlite'])
    const other = ConceptIndex.fileFor(config, path.join(tmp, 'other')), open = new ConceptIndex(path.join(tmp, 'other'), other)
    expect((await list('old-index')).items).toHaveLength(1)
    await open.close()
    expect((await list('old-index')).items).toHaveLength(2)
  })
  it('근거로 쓰이는 작업물의 옛 판은 목록에 없고, 쓰임을 세지 못해도 없다', async () => {
    fill()
    expect((await list('output-versions')).items.map((i) => i.name)).toEqual([`${OUT} · 판 1`])
    put(path.join(wb, 'problems/p1/problem.yaml'), 'question: 물음\n'); put(path.join(wb, 'problems/p1/a.yaml'), `files:\n  - workbench/outputs/${OUT}/big.csv\n`)
    expect((await list('output-versions')).items).toEqual([])
  })
  it('열린 대화가 쓰는 꾸러미는 목록에 없고, 기록을 읽지 못하면 모두 없다. 지운 뒤 폴더의 틀은 남는다', async () => {
    const mine = 'repo-0123456789abcdef', other = 'other-0123456789abcdef', at = path.join(cache, 'lean')
    for (const d of [mine, other]) { put(path.join(at, d, 'packages/mathlib/f'), 'ff'); put(path.join(at, d, '.keep'), 'keep') }
    const pins = path.join(config, 'lean-repos.json'); put(pins, JSON.stringify({ [repo]: { id: 'x', dir: mine }, [path.join(tmp, 'gone')]: { id: 'y', dir: other } }))
    let busy = [repo]
    const places: TidyPlaces = { configDir: config, home: path.join(tmp, 'home'), workbenches: [], records: [], registry: app.registry, chats: { shelved: () => [], unlist: () => undefined, takeBack: () => false, busyFolders: () => busy } }
    const t = new StorageTidy(() => places, { configDir: config }), items = async () => (await t.list('agent-packages'))[0]!
    expect((await items()).items.map((i) => i.name)).toEqual(['gone'])
    fs.writeFileSync(pins, '{'); expect((await items()).items).toEqual([])
    fs.writeFileSync(pins, JSON.stringify({ [repo]: { id: 'x', dir: mine } })); busy = []
    const g = await items()
    expect(g.items).toHaveLength(2)
    expect((await t.tidy({ kind: 'agent-packages', ids: g.items.map((i) => i.id), baseHash: g.hash })).failed).toEqual([])
    // 저장소의 .lake/packages가 가리키는 폴더는 비운 채 남긴다
    expect(fs.readdirSync(path.join(at, mine)).sort()).toEqual(['.keep', 'packages'])
    expect(fs.readdirSync(path.join(at, mine, 'packages'))).toEqual([])
    expect(has(path.join(at, other))).toBe(false)
    expect((await items()).items).toEqual([])
  })
  it('보관하며 압축한 대화만 목록에 있다: 도는 대화 · 열린 PR · 작업 폴더 · 주 대화 · 보관하지 않은 대화는 없다', async () => {
    await app.close()
    pack('done')
    pack('open', { archived: false }); pack('pr', { pr: { number: 1, url: 'https://example.com' } }); pack('tree', { worktree: path.join(tmp, 'w') }); pack('main', { main: true }); pack('unpacked', { packed: undefined })
    await start()
    const g = await list('archived-chats')
    expect(g.items).toMatchObject([{ name: '대화 done', files: 3 }])
  })
})

describe('앱 휴지통 (C3)', () => {
  it('휴지통에 가고, 되살리면 원래 자리와 원래 글로 돌아온다', async () => {
    fill()
    const files = { 'output-versions': path.join(wb, 'outputs', OUT, '.versions/1/big.csv'), 'note-trash': path.join(wb, '.trash/n-20261220T000000/note.md'), 'moved-records': path.join(wb, 'comments/.migrated/k/old.md'), 'broken-edits': path.join(config, 'agent-edits/x.json.broken-1') } as const
    for (const [kind, file] of Object.entries(files)) {
      const was = fs.readFileSync(file, 'utf8')
      expect(await tidy(TidyKind.parse(kind))).toMatchObject({ items: 1, failed: [] })
      expect(has(file), kind).toBe(false)
      const [item] = await trash()
      expect(item).toMatchObject({ kind })
      const back = await post('trash/restore', { id: item!.id })
      expect(back.statusCode, back.body).toBe(200)
      expect(back.json<AppTrash>().items).toEqual([])
      expect(fs.readFileSync(file, 'utf8'), kind).toBe(was)
    }
    expect((await rows()).find((r) => r.kind === 'app-trash')).toMatchObject({ files: 0 })
  })
  it('노트 휴지통의 것은 되살린 때부터 다시 15일이다: 되살리자마자 비워지지 않는다', async () => {
    fill()
    const dir = path.join(wb, '.trash/n-20261220T000000')
    await tidy('note-trash')
    const [item] = await trash()
    // 노트를 지운 때가 오래전이다
    const info = path.join(config, 'trash', item!.id, 'files/0/trash.yaml')
    fs.writeFileSync(info, fs.readFileSync(info, 'utf8').replace('2026-12-20', '2020-01-01'))
    expect((await post('trash/restore', { id: item!.id })).statusCode).toBe(200)
    // 이 목록을 읽을 때 15일이 지난 노트를 정말 지운다
    expect(await noteTrash()).toMatchObject([{ id: 'n-20261220T000000', name: '지운 노트', from: 'workbench/notes/n' }])
    expect(fs.readFileSync(path.join(dir, 'note.md'), 'utf8')).toBe('지운 글')
    expect(fs.readFileSync(path.join(dir, 'trash.yaml'), 'utf8')).toMatch(/name: 지운 노트[\s\S]*at: 20(2[6-9]|[3-9])/)
  })
  it.each([['문법이 깨진 기록', 'name: "지운 노트\nfrom: [workbench/notes/n\n'], ['칸이 없는 기록', '- 지운 노트\n'], ['빈 기록', '']])('노트의 지운 기록을 읽지 못하면 그 글을 그대로 두고, 되살리자마자 비워지지도 않는다: %s', async (_name, broken) => {
    fill()
    const dir = path.join(wb, '.trash/n-20261220T000000'), old = new Date('2020-01-01T00:00:00Z')
    await tidy('note-trash')
    const [item] = await trash(), kept = path.join(config, 'trash', item!.id, 'files/0')
    // 기록을 읽지 못하는 노트는 폴더의 시각으로 15일을 센다. 그 시각도 오래전이다
    fs.writeFileSync(path.join(kept, 'trash.yaml'), broken); fs.utimesSync(kept, old, old)
    expect((await post('trash/restore', { id: item!.id })).statusCode).toBe(200)
    expect(await noteTrash()).toMatchObject([{ id: 'n-20261220T000000' }])
    expect(fs.readFileSync(path.join(dir, 'trash.yaml'), 'utf8')).toBe(broken)
    expect(fs.readFileSync(path.join(dir, 'note.md'), 'utf8')).toBe('지운 글')
  })
  it('원래 자리에 다른 파일이 있으면 되살리지 않고 알린다. 둘 다 그대로다', async () => {
    fill()
    const file = path.join(config, 'agent-edits/x.json.broken-1')
    await tidy('broken-edits'); put(file, '새 파일')
    const [item] = await trash(), res = await post('trash/restore', { id: item!.id })
    expect(res.statusCode).toBe(409)
    expect(fs.readFileSync(file, 'utf8')).toBe('새 파일')
    expect(await trash()).toHaveLength(1)
  })
  it('바로 비우면 사라진다', async () => {
    fill(); await tidy('moved-records')
    const [item] = await trash(), res = await post('trash/empty', { ids: [item!.id] })
    expect(res.json<AppTrash>().items).toEqual([])
    expect(fs.readdirSync(path.join(config, 'trash'))).toEqual([])
    expect((await post('trash/empty', { ids: ['../agent-chats'] })).statusCode).toBe(400)
  })
  it('대화는 목록에서 빠지고, 되살리면 원문까지 다시 열린다. 다시 켜도 휴지통의 대화는 나오지 않는다', async () => {
    await app.close(); const files = pack('done'); await start()
    const chat = () => app.inject('/api/agent-chats/done')
    expect(await tidy('archived-chats')).toMatchObject({ items: 1, files: 3, failed: [] })
    expect(files.some(has)).toBe(false)
    expect((await chat()).statusCode).toBe(404)
    await app.close(); await start()
    expect((await chat()).statusCode).toBe(404)
    const [item] = await trash()
    expect(item).toMatchObject({ kind: 'archived-chats', name: '대화 done' })
    expect((await post('trash/restore', { id: item!.id })).statusCode).toBe(200)
    expect(files.every(has)).toBe(true)
    expect((await chat()).body).toContain('보관한 말')
  })
})

describe('끝낸 오래된 기록 (C5)', () => {
  it('90일 지난 완료 기록만 보관으로 옮기고, 「꺼내기」로 돌아온다. 끝내지 않은 기록과 그 묶음은 그대로다', async () => {
    const rec = (id: string, state: string, more = '') => `## ${id} · 메모 · 전체\n${more}- 상태: ${state}\n\n본문 ${id}\n\n`
    const file = path.join(wb, 'comments/note-n1.md')
    // 셋째는 끝낸 할 일이지만, 그 할 일에 대해 물은 넷째가 아직 대기라 묶음째 남는다
    const text = `# 기록\n\n${rec('c-20260101-1000', '끝냄')}${rec('c-20260102-1000', '대기')}${rec('c-20260103-1000', '끝냄').replace('메모', '할 일')}${rec('c-20260104-1000', '대기', '<!-- rw: {"todo":"c-20260103-1000"} -->\n').replace('메모', '질문')}`
    put(file, text)
    const g = await list('done-records')
    expect(g.way).toBe('archive')
    expect(g.items).toMatchObject([{ name: '시험 연구', records: 1 }])
    const done = await tidy('done-records', g), id = g.items[0]!.id
    expect(done.moved).toEqual([{ rid: id, moves: [{ target: 'note-n1', ids: ['c-20260101-1000'] }] }])
    expect(fs.readFileSync(path.join(wb, 'comments/archive/note-n1.md'), 'utf8')).toContain('본문 c-20260101-1000')
    for (const id2 of ['c-20260102-1000', 'c-20260103-1000', 'c-20260104-1000']) expect(fs.readFileSync(file, 'utf8')).toContain(`본문 ${id2}`)
    expect(await trash()).toEqual([])
    const back = await app.inject({ method: 'POST', url: `/api/researches/${id}/records/archive/restore`, payload: { moves: done.moved![0]!.moves } })
    expect(back.json()).toEqual({ restored: 1 })
    expect(fs.readFileSync(file, 'utf8')).toContain('본문 c-20260101-1000')
  })
})

describe('거절 (C6 · C8)', () => {
  it('목록을 본 뒤 바뀌었으면 409이고 아무것도 지우지 않는다', async () => {
    fill()
    const seen = await list('latex-build')
    put(path.join(wb, '.build/manuscript/main.log'), 'new')
    const res = await post('tidy', { kind: 'latex-build', ids: [seen.items[1]!.id], baseHash: seen.hash })
    expect(res.statusCode).toBe(409)
    expect(has(path.join(wb, '.build/old/a/main.log'))).toBe(true)
  })
  it('크기가 같아도 고친 때가 다르면 409다', async () => {
    fill()
    const seen = await list('broken-edits'), f = path.join(config, 'agent-edits/x.json.broken-1')
    fs.writeFileSync(f, '['); fs.utimesSync(f, new Date(), new Date(Date.now() + 5000))
    expect((await post('tidy', { kind: 'broken-edits', ids: seen.items.map((i) => i.id), baseHash: seen.hash })).statusCode).toBe(409)
    expect(has(f)).toBe(true)
  })
  it('에이전트의 정리 · 되살리기 · 비우기는 403이다', async () => {
    fill()
    const g = await list('latex-build'), agent = { 'x-rw-agent': 'claude-code' }
    expect((await post('tidy', { kind: 'latex-build', ids: g.items.map((i) => i.id), baseHash: g.hash }, agent)).statusCode).toBe(403)
    await tidy('moved-records')
    const [item] = await trash()
    expect((await post('trash/restore', { id: item!.id }, agent)).statusCode).toBe(403)
    expect((await post('trash/empty', { ids: [item!.id] }, agent)).statusCode).toBe(403)
    expect(await trash()).toHaveLength(1)
    expect(has(path.join(wb, '.build/manuscript/main.pdf'))).toBe(true)
  })
  it('정리할 묶음이 아니면 400이다', async () => {
    for (const kind of ['accounts', 'chat-worktrees', 'open-chats']) {
      expect((await app.inject(`/api/storage/tidy?kind=${kind}`)).statusCode).toBe(400)
      expect((await post('tidy', { kind, ids: ['x'], baseHash: 'x' })).statusCode).toBe(400)
    }
  })
  it('빈 저장소 폴더도 읽는다 (workbench가 없는 프로젝트)', async () => {
    expect(new Workbench(wb).root).toBe(wb)
    expect((await app.inject('/api/storage/tidy')).json<{ groups: TidyGroup[] }>().groups.map((g) => g.kind)).toEqual(TidyKind.options)
  })
})
