// 앱 고치기 대화의 파일 쓰기 자리 (할 일 103): 적힌 글자가 아니라 실제로 써질 자리로 판정한다.
// 글자만 볼 때는 .GIT/hooks/x · 저장소 안의 링크 · 하위 저장소의 .git 이 묻지 않고 지나갔다. 판정만 부르고 아무것도 쓰거나 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, ToolDecision } from './agentChats.js'
import { FILE_WRITE_TOOLS, judge, type PolicyCtx } from './agentPolicy.js'
import { buildApp } from './app.js'
import { sampleAppWork } from './appWorktree.js'

describe.skipIf(process.platform === 'win32')('앱 고치기 대화의 파일 쓰기 자리', () => {
  let tmp = ''
  let repo = ''
  let tree = ''
  let foldsCase = false
  const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: '_app', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'app' }, repo, readable: [], claimedBy: () => undefined, ...o })
  const write = (file: string, o: Partial<PolicyCtx> = {}, tool = 'Write') => judge(ctx(o), tool, { file_path: file })

  beforeAll(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-write-')))
    repo = path.join(tmp, 'repo')
    tree = path.join(tmp, 'tree')
    for (const d of ['repo/.git/hooks', 'repo/.github/workflows', 'repo/src/deep/er', 'repo/scripts/ci', 'repo/sub', 'tree/src', 'out/dir']) fs.mkdirSync(path.join(tmp, d), { recursive: true })
    for (const f of ['repo/.git/config', 'repo/src/a.ts', 'repo/.github/workflows/ci.yml', 'out/file']) fs.writeFileSync(path.join(tmp, f), 'x')
    // 워크트리의 .git 은 폴더가 아니라 파일이다
    fs.writeFileSync(path.join(tree, '.git'), 'gitdir: x')
    const link = (to: string, at: string) => fs.symlinkSync(to, path.join(repo, at))
    link(path.join(tmp, 'out/dir'), 'away')
    link(path.join(tmp, 'out/file'), 'src/outfile')
    link(path.join(repo, '.git'), 'g')
    link('../.git/config', 'src/conf')
    link('../.git/hooks', 'src/hooks')
    link(path.join(tmp, 'nowhere'), 'broken')
    link('src', 'code')
    link('a.ts', 'src/alias.ts')
    link('.github', 'gh')
    link('deep/er', 'src/far')
    fs.symlinkSync(repo, path.join(tmp, 'via'))
    foldsCase = fs.existsSync(path.join(repo, 'SRC/A.TS'))
  })
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

  const GIT = ['.git', '.git/config', '.git/hooks/x', '.GIT/hooks/x', '.Git/config', '.gIt', 'sub/.git/config', 'sub/.GIT/hooks/x', 'new/.git/config', 'src/../.GIT/config',
    './.git/config', '.git/new/deep/x', '.g\u200cit/config', '.\u2060git/config', '\ufeff.git/config', '.g\u00adit/config', '.\uff47it/config', '\u2024git/config']
  const LINKED = ['away/x', 'away/new/deep/x', 'away', 'src/outfile', 'g/config', 'g/hooks/new', 'src/conf', 'src/hooks/pre-commit', 'broken', 'broken/x', 'code/hooks/x', 'code/conf']
  const OUTSIDE = ['', '.', '..', '../out/file', 'src/../../out/file', '~', '~/x', '~/.zshrc', ' ~/.zshrc', '/etc/hosts', ' /etc/hosts', ' .git/config']

  it('git 내부 · 링크 너머 · 폴더 밖은 어느 쓰기 도구 · 맡기는 정도든 막는다', () => {
    for (const p of [...GIT, ...LINKED, ...OUTSIDE]) {
      for (const tool of FILE_WRITE_TOOLS) for (const mode of ['edit', 'auto', 'ask'] as const) expect(write(p, { mode }, tool).kind, `${tool} · ${mode} · ${JSON.stringify(p)}`).toBe('deny')
      expect(write(p, { mode: 'plan', planOk: true }).kind, p).toBe('deny')
      if (p.trim() && !/^[ ~/]/.test(p)) expect(write(`${repo}/${p}`).kind, `절대 경로 · ${p}`).toBe('deny')
    }
  })

  it('노트북은 notebook_path 로 보고, 경로 칸이 서로 다른 곳을 가리키면 막는다', () => {
    for (const p of ['.GIT/hooks/x', 'away/x.ipynb', 'src/conf']) expect(judge(ctx(), 'NotebookEdit', { notebook_path: p }).kind, p).toBe('deny')
    expect(judge(ctx(), 'NotebookEdit', { notebook_path: 'src/n.ipynb' })).toEqual({ kind: 'allow', claim: 'src/n.ipynb' })
    expect(judge(ctx(), 'NotebookEdit', { file_path: 'src/a.ts', notebook_path: '.git/hooks/x' }).kind).toBe('deny')
    expect(judge(ctx(), 'Write', { file_path: 'src/a.ts', path: 'away/x' }).kind).toBe('deny')
  })

  it('워크트리의 .git 파일도 막는다', () => {
    for (const p of ['.git', '.GIT', '.git/x']) expect(write(p, { repo: tree }).kind, p).toBe('deny')
    expect(write('src/a.ts', { repo: tree })).toEqual({ kind: 'allow', claim: 'src/a.ts' })
  })

  it('링크 뒤의 .. 는 글자로 푼 자리와 파일 시스템이 여는 자리를 둘 다 본다', () => {
    // 글자로는 src/hooks/x (= .git/hooks/x), 파일 시스템으로는 src/deep/hooks/x
    expect(write('src/far/../hooks/x').kind).toBe('deny')
    expect(write(`${repo}/src/far/../hooks/x`).kind).toBe('deny')
    // 글자로는 x, 파일 시스템으로는 저장소 밖
    expect(write(`${repo}/away/../x`).kind).toBe('deny')
  })

  it('이름에 git 이 든 보통 파일과 새 폴더의 파일은 전처럼 고친다', () => {
    for (const p of ['.gitignore', '.gitattributes', '.github/workflows/ci.yml', '.github/new/x.yml', 'src/git.ts', 'src/git/x.ts', 'sub/.gitkeep', 'sub/.gitmodules', 'x.git/config', 'git', 'new/deep/a.ts', '...git', 'a b.ts', '한글/노트.md', '[slug]/page.tsx', '(.)photo/page.tsx', '~x', 'src/~/x']) {
      expect(write(p), p).toEqual({ kind: 'allow', claim: p })
      expect(write(`${repo}/${p}`), p).toEqual({ kind: 'allow', claim: p })
      expect(write(p, { mode: 'ask' }), p).toMatchObject({ kind: 'ask', key: `edit:${p}`, claim: p })
    }
  })

  it('저장소 자리가 링크를 거쳐도(/tmp 와 /private/tmp) 판정이 같다', () => {
    const via = path.join(tmp, 'via')
    expect(write(`${via}/src/a.ts`, { repo: via })).toEqual({ kind: 'allow', claim: 'src/a.ts' })
    expect(write('src/new.ts', { repo: via })).toEqual({ kind: 'allow', claim: 'src/new.ts' })
    expect(write(`${via}/.GIT/config`, { repo: via }).kind).toBe('deny')
    // 적힌 뿌리가 다르면 전처럼 막는다 (가벼워지지 않는다)
    expect(write(`${repo}/src/a.ts`, { repo: via }).kind).toBe('deny')
  })

  it('다른 대화가 고친 파일은 링크 · 대소문자를 바꿔 적어도 막고, 실제 파일 이름으로 잡는다', () => {
    const claimedBy = (f: string) => (f === 'src/a.ts' ? '다른 대화' : undefined)
    for (const p of ['src/a.ts', 'code/a.ts', 'src/alias.ts', ...(foldsCase ? ['SRC/A.TS', 'Code/a.ts'] : [])]) {
      expect(write(p, { claimedBy }).kind, p).toBe('deny')
      expect(write(p), p).toEqual({ kind: 'allow', claim: 'src/a.ts' })
    }
    // 링크 이름 그대로 잡은 것도 본다
    expect(write('code/a.ts', { claimedBy: (f) => (f === 'code/a.ts' ? '다른 대화' : undefined) }).kind).toBe('deny')
  })

  it('보호 경로는 대소문자 · 링크 · 링크 뒤의 .. 로 비켜 가지 못한다', () => {
    const protectedPaths = () => ['.github/', 'scripts/ci/', 'code/']
    // 대소문자를 가리는 디스크(리눅스)에서 GH는 링크 gh가 아니라 다른 새 폴더다
    for (const p of ['.Github/workflows/ci.yml', 'Scripts/CI/x.mjs', 'gh/workflows/new.yml', ...(foldsCase ? ['GH/x'] : []), 'code/a.ts', `${repo}/gh/workflows/../x.yml`]) {
      for (const mode of ['edit', 'auto', 'ask'] as const) expect(write(p, { protectedPaths, mode }), `${mode} · ${p}`).toMatchObject({ kind: 'ask', once: true, critical: 'delete' })
    }
    expect(write('gh/workflows/ci.yml', { protectedPaths })).toMatchObject({ key: 'protected:.github/workflows/ci.yml' })
    expect(write('src/a.ts', { protectedPaths })).toEqual({ kind: 'allow', claim: 'src/a.ts' })
  })
})

describe('앱 고치기 대화가 잡은 파일', () => {
  it('PR이 열린 다른 대화가 고친 파일은 대소문자만 바꿔 적어도 막는다', async () => {
    const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-write-chat-'))
    const got: ToolDecision[] = []
    const files = ['src/New.ts', 'SRC/new.ts']
    const runner: AgentRunner = async function* (input) {
      yield { type: 'session', id: 's1' }
      got.push(await input.canUseTool('Edit', { file_path: `${input.cwd}/${files[got.length]}`, old_string: 'a', new_string: 'b' }))
      if (got.length === 1) await app.inject({ method: 'POST', url: `/api/agent-chats/${input.appChat}/app/submit`, payload: { title: '고침', body: 'x' } })
      yield { type: 'result', ok: true }
    }
    const app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
    try {
      for (const n of [1, 2]) {
        const id = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: '_app', text: `고친다 ${n}` } })).json().chat.id as string
        await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.state).toBe('idle'), { timeout: 10_000 })
      }
      expect(got[0]).toEqual({ allow: true })
      expect(got[1]).toMatchObject({ allow: false, message: expect.stringContaining('Another app conversation') })
    } finally { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) }
  })
})
