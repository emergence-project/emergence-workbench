import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'

// 앱 고치기 대화의 파일 경로 (12/23): 작업 폴더에서 먼저, 없으면 앱 저장소에서. git이 빼는 것 · 비밀 · 폴더 밖은 내주지 않는다
describe('앱 고치기 대화의 파일 (/api/researches/_app:<대화>/file)', () => {
  let tmp: string, work: string
  let app: ReturnType<typeof buildApp>
  const put = (root: string, rel: string, text: string) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text) }
  const repo = (root: string) => {
    const g = (...a: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'pipe' })
    g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'start')
  }
  beforeAll(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-appfiles-')))
    const configDir = path.join(tmp, 'config'), main = path.join(tmp, 'main')
    work = path.join(configDir, 'agent-worktrees', 'chat-1')
    put(main, 'src/a.tsx', 'main a\n'); put(main, 'src/only-main.ts', 'main only\n'); repo(main)
    put(work, 'src/a.tsx', 'work a\n'); put(work, '.gitignore', 'dist/\n'); put(work, 'pic/p.png', 'PNG'); put(work, 'conf/.env', 'KEY=1\n'); repo(work)
    put(work, 'src/new.css', 'new\n'); put(work, 'dist/out.js', 'ignored\n')
    put(tmp, 'secret.md', 'SECRET\n'); fs.symlinkSync(path.join(tmp, 'secret.md'), path.join(work, 'src/leak.md'))
    app = buildApp({ configDir, aboutRepo: { root: main, running: 'x' } })
  })
  afterAll(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })
  const get = (rid: string, rest: string) => app.inject({ method: 'GET', url: `/api/researches/${encodeURIComponent(rid)}/${rest}` })
  const file = async (p: string, rid = '_app:chat-1') => (await get(rid, `file?body=1&path=${encodeURIComponent(p)}`)).json()

  it('작업 폴더의 파일을 먼저, 새 파일도, 복사한 절대 경로도 연다', async () => {
    expect(await file('src/a.tsx')).toMatchObject({ status: 'here', kind: 'text', text: 'work a\n' })
    expect(await file('src/new.css')).toMatchObject({ status: 'here', text: 'new\n' })
    expect(await file(path.join(work, 'src/a.tsx'))).toMatchObject({ status: 'here', path: 'src/a.tsx', text: 'work a\n' })
    expect((await get('_app:chat-1', 'file/raw?path=pic%2Fp.png')).body).toBe('PNG')
  })
  it('작업 폴더에 없거나 치웠으면 앱 저장소에서, 다른 앱의 대화는 작업 폴더에서만', async () => {
    expect(await file('src/only-main.ts')).toMatchObject({ status: 'here', text: 'main only\n' })
    expect(await file('src/a.tsx', '_app:gone')).toMatchObject({ status: 'here', text: 'main a\n' })
    expect(await file('src/only-main.ts', '_app:chat-1:own')).toMatchObject({ status: 'missing' })
    expect(await file('src/a.tsx', '_app:gone:own')).toMatchObject({ status: 'missing' })
  })
  it('git이 빼는 파일 · 비밀 · 폴더 밖 · 밖을 가리키는 링크는 없음으로 답하고 원본도 내주지 않는다', async () => {
    for (const p of ['dist/out.js', 'conf/.env', 'src/leak.md', path.join(tmp, 'secret.md')]) {
      const r = await file(p)
      expect(r, p).toMatchObject({ status: 'missing' }); expect(r.text, p).toBeUndefined()
      expect((await get('_app:chat-1', `file/raw?path=${encodeURIComponent(p)}`)).statusCode, p).toBe(404)
    }
    for (const p of ['../secret.md', '.git/config']) expect((await get('_app:chat-1', `file?path=${encodeURIComponent(p)}`)).statusCode, p).toBe(400)
    expect((await get('_app:../x', 'file?path=src%2Fa.tsx')).statusCode).toBe(400)
  })
  const save = (p: string, text: string, baseHash: string, rid = '_app:chat-1', headers: Record<string, string> = {}) =>
    app.inject({ method: 'PUT', url: `/api/researches/${encodeURIComponent(rid)}/file`, payload: { path: p, text, baseHash }, headers })
  const onDisk = (p: string) => fs.readFileSync(path.join(work, p), 'utf8')

  it('크게 보기에서 고친 글을 작업 폴더에 저장한다. 실행 표시는 그대로다', async () => {
    put(work, 'src/run.mjs', 'one\n'); fs.chmodSync(path.join(work, 'src/run.mjs'), 0o755)
    const r = await save('src/run.mjs', 'two\n', (await file('src/run.mjs')).hash)
    expect(r.statusCode).toBe(200)
    expect(onDisk('src/run.mjs')).toBe('two\n')
    expect((await file('src/run.mjs')).hash).toBe(r.json().hash)
    if (process.platform !== 'win32') expect(fs.statSync(path.join(work, 'src/run.mjs')).mode & 0o111).toBe(0o111)
  })
  it('그새 바뀐 파일은 덮지 않고, 에이전트의 저장은 거절한다', async () => {
    put(work, 'src/busy.ts', 'one\n')
    const { hash } = await file('src/busy.ts')
    expect((await save('src/busy.ts', 'mine\n', hash, '_app:chat-1', { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    put(work, 'src/busy.ts', 'agent\n')
    expect((await save('src/busy.ts', 'mine\n', hash)).statusCode).toBe(409)
    expect(onDisk('src/busy.ts')).toBe('agent\n')
  })
  it('앱 저장소의 파일은 고치지 않는다: 폴더를 치운 대화, 작업 폴더에 없는 파일', async () => {
    for (const [p, rid] of [['src/a.tsx', '_app:gone'], ['src/only-main.ts', '_app:chat-1']] as const) {
      const d = await file(p, rid)
      expect(d, p).toMatchObject({ status: 'here' }); expect(d.hash, p).toBeUndefined()
      expect((await save(p, 'x\n', 'x', rid)).statusCode, p).toBe(404)
    }
    expect(fs.readFileSync(path.join(tmp, 'main/src/a.tsx'), 'utf8')).toBe('main a\n')
  })
  it('잠긴 글 · 링크 · git이 빼는 것 · 비밀 · 그림은 고치지 않는다', async () => {
    put(work, 'AGENTS.md', '# Rules\n'); put(work, '.agents/rules/x.md', '# x\n')
    fs.symlinkSync(path.join(work, '.git/config'), path.join(work, 'src/conf.txt')); fs.symlinkSync(path.join(work, 'AGENTS.md'), path.join(work, 'src/rules.md'))
    const config = onDisk('.git/config')
    for (const p of ['AGENTS.md', '.agents/rules/x.md', 'src/conf.txt', 'src/rules.md', 'src/leak.md', 'dist/out.js', 'conf/.env', 'pic/p.png', '.git/config', '../secret.md']) {
      expect((await file(p)).hash, p).toBeUndefined()
      const { statusCode } = await save(p, 'x\n', 'x')
      expect(statusCode, p).toBeGreaterThanOrEqual(400); expect(statusCode, p).not.toBe(409)
    }
    expect(onDisk('.git/config')).toBe(config); expect(onDisk('AGENTS.md')).toBe('# Rules\n')
  })
  it('다른 앱의 대화에는 이 앱의 잠긴 글 목록을 대지 않는다', async () => {
    put(work, 'AGENTS.md', '# Rules\n')
    expect((await save('AGENTS.md', '# New\n', (await file('AGENTS.md', '_app:chat-1:own')).hash, '_app:chat-1:own')).statusCode).toBe(200)
  })
  it('@ 목록은 작업 폴더의 파일이고 git이 빼는 것과 비밀은 없다. 기본 앱으로 여는 길은 없다', async () => {
    const names = ((await get('_app:chat-1', 'files')).json() as { files: { path: string }[] }).files.map((f) => f.path)
    expect(names).toEqual(expect.arrayContaining(['src/a.tsx', 'src/new.css']))
    expect(names).not.toContain('dist/out.js'); expect(names).not.toContain('conf/.env')
    expect((await app.inject({ method: 'POST', url: '/api/researches/_app%3Achat-1/file/open', payload: { path: 'src/a.tsx' } })).statusCode).toBe(404)
  })
})
