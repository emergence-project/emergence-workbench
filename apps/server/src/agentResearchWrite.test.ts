// 프로젝트 대화의 파일 쓰기 도구 (명세 136 C5): 폴더 안의 코드와 자료는 고치고, 노트 · workbench/ · 원자료 · git 내부 · 폴더 밖은 링크를 거쳐도 막는다.
// 판정만 부르고 아무것도 쓰거나 돌리지 않는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import { CENTRAL_RID, DEBATE_RID } from '@rw/core/contract/agentChats'
import { FILE_WRITE_TOOLS, judge, type PolicyCtx } from './agentPolicy.js'
import { briefFor } from './agentPrompts.js'
import { closedTop, shutAt, writesOpen } from './agentResearchWrite.js'
import { sandboxForRun } from './agentSandbox.js'
import { FILE_WRITES_BRIEF, PIP_CERT_BRIEF } from './researchBrief.js'

describe.skipIf(process.platform === 'win32')('프로젝트 대화의 파일 쓰기 도구', () => {
  let tmp = '', repo = '', foldsCase = false
  const yes = () => true
  const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: 'p', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo, readable: [], claimedBy: () => undefined, sandboxed: yes, sandboxUp: yes, shut: () => [], ...o })
  const write = (file: string, o: Partial<PolicyCtx> = {}, tool = 'Write') => judge(ctx(o), tool, tool === 'NotebookEdit' ? { notebook_path: file } : { file_path: file })
  const kind = (file: string, o: Partial<PolicyCtx> = {}) => write(file, o).kind

  beforeAll(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-rwrite-')))
    repo = path.join(tmp, 'repo')
    for (const d of ['repo/.git/hooks', 'repo/workbench/notes/a', 'repo/workbench/tasks', 'repo/sources/raw', 'repo/archive/2026-01-01-old', 'repo/code-space/pkg', 'repo/data-space', 'repo/docs', 'repo/sub', 'out/dir', 'read']) fs.mkdirSync(path.join(tmp, d), { recursive: true })
    for (const f of ['repo/.git/config', 'repo/workbench/notes/a/note.md', 'repo/sources/raw/table.csv', 'repo/archive/2026-01-01-old/a.md', 'repo/code-space/pkg/run.py', 'repo/data-space/out.csv', 'out/file', 'read/f']) fs.writeFileSync(path.join(tmp, f), 'x')
    const link = (to: string, at: string) => fs.symlinkSync(to, path.join(repo, at))
    link(path.join(tmp, 'out/dir'), 'away')
    link(path.join(tmp, 'out/file'), 'code-space/outfile')
    link('workbench', 'wb')
    link('../workbench/notes/a/note.md', 'code-space/note-link.md')
    link('../sources', 'code-space/raw')
    link('../.git/hooks', 'code-space/hooks')
    link('pkg', 'code-space/alias')
    fs.linkSync(path.join(repo, 'workbench/notes/a/note.md'), path.join(repo, 'code-space/hard.md'))
    foldsCase = fs.existsSync(path.join(repo, 'CODE-SPACE/PKG/RUN.PY'))
  })
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('폴더 안의 코드와 자료는 묻지 않고 고치고, 그 파일을 잡는다', () => {
    for (const f of ['code-space/pkg/run.py', 'code-space/pkg/new.py', 'data-space/out.csv', 'docs/plan.md', 'README.md', 'new-folder/deep/a.jl', path.join(repo, 'code-space/pkg/run.py')]) {
      const rel = path.isAbsolute(f) ? path.relative(repo, f) : f
      for (const tool of FILE_WRITE_TOOLS) expect(write(f, {}, tool), `${tool} ${f}`).toEqual({ kind: 'allow', claim: rel })
    }
    // 폴더 안을 가리키는 링크는 실제 파일로 잡는다
    expect(write('code-space/alias/run.py')).toEqual({ kind: 'allow', claim: 'code-space/pkg/run.py' })
  })

  it('「묻기」 권한에서는 파일마다 묻는다', () => {
    expect(write('code-space/pkg/run.py', { mode: 'ask' })).toMatchObject({ kind: 'ask', key: 'edit:code-space/pkg/run.py', claim: 'code-space/pkg/run.py' })
  })

  it('노트 · workbench/ · 원자료 · 보존본은 막고, 대신 쓸 길을 알린다', () => {
    for (const f of ['workbench/notes/a/note.md', 'workbench/notes/a/new.md', 'workbench/tasks/t.md', 'workbench/research.yaml', '.workbench/x.md', 'sources/raw/table.csv', 'sources/new.csv', 'archive/2026-01-01-old/a.md', path.join(repo, 'workbench/notes/a/note.md')]) expect(kind(f), f).toBe('deny')
    const note = write('workbench/notes/a/note.md'), raw = write('sources/raw/table.csv')
    expect(note.kind === 'deny' && note.message).toContain('workbench MCP')
    expect(raw.kind === 'deny' && raw.message).toContain('never changed')
  })

  it('링크나 다른 이름을 거쳐도 막는다', () => {
    for (const f of ['wb/notes/a/note.md', 'wb/new.md', 'code-space/note-link.md', 'code-space/raw/raw/table.csv', 'code-space/raw/new.csv', 'code-space/../workbench/notes/a/note.md', 'code-space/hard.md']) expect(kind(f), f).toBe('deny')
    if (foldsCase) for (const f of ['WORKBENCH/notes/a/note.md', 'Sources/new.csv', 'ARCHIVE/x.md']) expect(kind(f), f).toBe('deny')
  })

  it('git 내부와 폴더 밖은 막는다', () => {
    for (const f of ['.git/config', '.git/hooks/pre-commit', 'code-space/hooks/pre-commit', 'sub/.git/config', 'away/x', 'code-space/outfile', '../out/file', path.join(tmp, 'out/file'), '/etc/hosts', '~/x', '']) expect(kind(f), f).toBe('deny')
    if (foldsCase) expect(kind('.GIT/config')).toBe('deny')
  })

  describe('주제나 노트로 좁힌 대화 (12/26)', () => {
    const narrow = [{ kind: 'topic', target: 't' }, { kind: 'note', target: 'workbench/notes/a/note.md' }] as const
    const files = ['code-space/pkg/run.py', 'code-space/pkg/new.py', 'data-space/out.csv', 'README.md', 'workbench/notes/a/note.md', 'workbench/research.yaml', 'sources/raw/table.csv', 'archive/2026-01-01-old/a.md',
      '.git/config', '.claude/settings.json', '.mcp.json', 'code-space/note-link.md', 'code-space/hard.md', 'code-space/raw/new.csv', 'away/x', '../out/file', '/etc/hosts', 'data-space/shut.csv', 'docs/held.md']
    const ways: Partial<PolicyCtx>[] = [{}, { mode: 'auto' }, { mode: 'ask' }, { mode: 'plan' }, { write: 'read' }, { sandboxed: () => false }, { sandboxUp: () => false }, { shut: undefined }]
    const more: Partial<PolicyCtx> = { claimedBy: (f) => (f === 'docs/held.md' ? '다른 대화' : undefined) }

    it('프로젝트 저장소 안의 코드와 자료를 고친다. 파일 쓰기와 명령의 판정은 프로젝트 전체 대화와 모두 같다', () => {
      const shut = () => [path.join(repo, 'data-space/shut.csv')]
      for (const scope of narrow) {
        for (const f of files.slice(0, 4)) expect(kind(f, { scope }), f).toBe('allow')
        for (const f of files.slice(4)) expect(kind(f, { scope, ...more, shut }), f).toBe('deny')
        for (const o of ways) {
          for (const f of files) for (const tool of FILE_WRITE_TOOLS) expect(write(f, { ...more, shut, ...o, scope }, tool), `${f} · ${JSON.stringify(o)}`).toEqual(write(f, { ...more, shut, ...o }, tool))
          for (const command of ['cat code-space/pkg/run.py', 'python3 code-space/pkg/run.py', 'touch code-space/pkg/new.py', 'touch ../out/file', 'git push']) expect(judge(ctx({ ...o, scope }), 'Bash', { command }), command).toEqual(judge(ctx(o), 'Bash', { command }))
        }
      }
    })

    it('범위 밖 노트 · 다른 프로젝트 · 개념노트는 전처럼 고치지 못한다', () => {
      const tool = (name: string, input: object, scope: PolicyCtx['scope']) => judge(ctx({ scope }), `mcp__workbench__${name}`, { ...input }).kind
      for (const scope of narrow) {
        expect(tool('edit_note', { file: 'workbench/notes/b/note.md' }, scope)).toBe('deny')
        expect(tool('edit_note', { project: 'q', file: 'workbench/notes/b/note.md' }, scope)).toBe('deny')
        expect(tool('add_record', { project: 'q' }, scope)).toBe('deny')
        expect(tool('edit_concept', { id: 'x' }, scope)).toBe('deny')
      }
      expect(tool('edit_note', { file: 'workbench/notes/a/note.md' }, narrow[1])).toBe('allow')
    })

    it('안내가 판정과 같은 말을 한다: 노트는 그 범위만, 코드와 자료는 저장소 어디나. 읽기 전용이면 그 말이 없다', () => {
      const o = { rid: 'p', title: 'P', write: 'notes' as const, others: [], boxed: true }, open = 'code and data may be changed anywhere in this repository'
      for (const scope of narrow) {
        const b = briefFor({ ...o, scope })
        expect(b).toContain(open)
        expect(b).toContain('Other projects and concept notes are read-only')
        expect(b).not.toContain('Everything outside it is read-only')
        expect(briefFor({ ...o, scope, write: 'read' })).not.toContain(open)
      }
      expect(briefFor({ ...o, scope: { kind: 'project' } })).not.toContain(open)
    })
  })

  it('읽기 전용 대화는 아무것도 쓰지 못한다', () => {
    for (const f of ['code-space/pkg/run.py', 'README.md', 'workbench/notes/a/note.md']) for (const tool of FILE_WRITE_TOOLS) expect(write(f, { write: 'read' }, tool).kind).toBe('deny')
    expect(writesOpen(ctx({ write: 'read' }))).toBe(false)
  })

  it('격리가 실제로 걸리지 않은 대화에는 열지 않는다', () => {
    const no = () => false
    for (const o of [{ sandboxed: no }, { sandboxUp: no }, { sandboxed: undefined, sandboxUp: undefined }, { shut: undefined }]) {
      const v = write('code-space/pkg/run.py', o as Partial<PolicyCtx>)
      expect(v.kind === 'deny' && v.message).toContain('Editing files directly is disabled')
    }
  })

  it('중앙 · 토론 · 지식 라이브러리 대화에는 열지 않는다', () => {
    for (const rid of [CENTRAL_RID, DEBATE_RID, LIBRARY_RID]) expect(kind('code-space/pkg/run.py', { rid }), rid).toBe('deny')
  })

  it('계획을 승인하기 전에는 막고, 승인하면 고친다', () => {
    expect(kind('code-space/pkg/run.py', { mode: 'plan' })).toBe('deny')
    expect(kind('code-space/pkg/run.py', { mode: 'plan', planOk: true })).toBe('allow')
  })

  it('다른 대화가 잡은 파일과, 격리가 읽기만 하게 둔 자리는 막는다', () => {
    expect(kind('code-space/pkg/run.py', { claimedBy: (f) => (f === 'code-space/pkg/run.py' ? '다른 대화' : undefined) })).toBe('deny')
    const shut = () => [path.join(repo, 'docs')]
    expect(kind('docs/plan.md', { shut })).toBe('deny')
    expect(kind('code-space/pkg/run.py', { shut })).toBe('allow')
  })

  it('닫힌 맨 위 폴더는 이름으로 가린다', () => {
    expect(['workbench/a', 'Workbench', '.workbench/x', 'sources', 'archive/x'].map(closedTop)).toEqual(['workbench', 'workbench', '.workbench', 'sources', 'archive'])
    expect(['code-space/workbench/a', 'workbench2/a', 'docs/sources/x', ''].map(closedTop)).toEqual([undefined, undefined, undefined, undefined])
  })

  // 다시 한 검토 (12/25): Claude Code의 셸 격리는 앱의 목록 밖에서도 이 이름들의 쓰기를 스스로 막는다. 쓰기 도구가 셸보다 넓게 열리지 않게 같은 이름을 막는다
  it('다음 대화나 사용자의 편집기가 읽어 실행하는 설정은 깊이와 대소문자를 가리지 않고 막는다', () => {
    for (const f of ['.claude/settings.json', '.claude/skills/x/SKILL.md', '.claude/commands/x.md', '.agents/skills/x/SKILL.md', '.mcp.json', '.gitmodules', '.gitconfig', '.vscode/tasks.json', '.idea/x.xml', '.bashrc', '.zshrc', 'code-space/.claude/settings.json', 'code-space/pkg/.vscode/tasks.json', 'code-space/.mcp.json', '.Claude/settings.json', '.MCP.json']) {
      for (const tool of FILE_WRITE_TOOLS) expect(write(f, {}, tool).kind, `${tool} ${f}`).toBe('deny')
    }
    for (const f of ['.gitignore', '.agents/notes/a.md', 'claude/x.md', 'code-space/vscode/tasks.json', 'mcp.json', 'code-space/skills/a.md']) expect(kind(f), f).toBe('allow')
  })

  it('안내: 쓰기 도구가 열린 대화에만 그 줄을 준다', () => {
    const o = { rid: 'p', title: 'P', scope: { kind: 'project' as const }, write: 'notes' as const, others: [] }
    expect(briefFor({ ...o, boxed: true })).toContain(FILE_WRITES_BRIEF)
    for (const b of [briefFor(o), briefFor({ ...o, boxed: true, write: 'read' }), briefFor({ ...o, boxed: true, rid: LIBRARY_RID }), briefFor({ ...o, boxed: true, agent: 'codex' })]) expect(b).not.toContain(FILE_WRITES_BRIEF)
    expect(briefFor(o)).toContain('The file editing tools are blocked.')
  })

  // 검토 (12/25): 맥의 격리 안에서 pip 24.2 이상은 인증서를 확인하지 못한다. 첫 설치부터 되게, 파이썬을 쓰는 프로젝트의 쓰는 대화에 미리 한 줄을 준다
  it('안내: 맥에서 파이썬을 쓰는 프로젝트의 격리된 쓰는 대화에만 pip의 인증서 줄을 준다', () => {
    const o = { rid: 'p', title: 'P', scope: { kind: 'project' as const }, write: 'notes' as const, others: [], boxed: true, python: true }
    const real = process.platform, on = (platform: string) => Object.defineProperty(process, 'platform', { value: platform })
    try {
      on('darwin')
      expect(briefFor(o)).toContain(`${FILE_WRITES_BRIEF} ${PIP_CERT_BRIEF}`)
      for (const b of [briefFor({ ...o, python: false }), briefFor({ ...o, boxed: false }), briefFor({ ...o, write: 'read' }), briefFor({ ...o, agent: 'codex' })]) expect(b).not.toContain('legacy-certs')
      on('linux')
      expect(briefFor(o)).not.toContain('legacy-certs')
    } finally { on(real) }
    // 인증서 확인을 끄는 길을 알리지 않고, 짧다
    expect(PIP_CERT_BRIEF).toMatch(/--use-deprecated=legacy-certs.*\buv\b/)
    expect(PIP_CERT_BRIEF).not.toMatch(/trusted-host|--no-verify|PYTHONHTTPSVERIFY|verify=False/i)
    expect(PIP_CERT_BRIEF.length).toBeLessThanOrEqual(130)
  })
})

// 검토의 높음 (12/25): 판정은 그 대화에 실제로 건 격리(agentSandbox.ts sandboxFor)가 쓰기를 막는 자리와 같아야 한다.
// 환경의 벽이 없는 대화(맥이 아닌 컴퓨터)에서도 git이 쓰는 훅 폴더는 격리가 막는다: 판정은 벽의 목록이 아니라 격리의 목록을 본다
describe.skipIf(process.platform === 'win32')('쓰기 도구의 판정과 격리가 막는 자리', () => {
  let tmp = ''
  const yes = () => true
  const made = (hooksPath: string) => {
    const repo = fs.mkdtempSync(path.join(tmp, 'repo-'))
    execFileSync('git', ['-C', repo, 'init', '-q'])
    execFileSync('git', ['-C', repo, 'config', 'core.hooksPath', hooksPath])
    for (const d of [hooksPath, 'code']) fs.mkdirSync(path.join(repo, d), { recursive: true })
    return repo
  }
  /** 실행기가 부르는 그 함수로 만든 격리의 막는 자리. 벽은 넘기지 않는다 */
  const shutOf = async (repo: string) => (await sandboxForRun({ cwd: repo, extraDirs: [], write: 'notes' }, path.join(tmp, 'config')))!.filesystem.denyWrite
  const kind = (repo: string, file: string, o: Partial<PolicyCtx>) => judge({ rid: 'p', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo, readable: [], claimedBy: () => undefined, sandboxed: yes, sandboxUp: yes, ...o }, 'Write', { file_path: file }).kind

  beforeAll(() => { tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-rshut-'))); fs.mkdirSync(path.join(tmp, 'config')); vi.stubEnv('RW_AGENT_SANDBOX', undefined) })
  afterAll(() => { vi.unstubAllEnvs(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('벽이 없는 대화: 저장소 안의 훅 폴더는 격리가 막으므로 쓰기 도구도 막는다', async () => {
    const repo = made('.githooks'), shut = await shutOf(repo)
    expect(shut).toContain(path.join(repo, '.githooks'))
    for (const mode of ['edit', 'auto', 'ask'] as const) {
      expect(kind(repo, '.githooks/pre-commit', { shut: () => shut, mode }), mode).toBe('deny')
      expect(kind(repo, path.join(repo, '.githooks/new/deep'), { shut: () => shut, mode }), mode).toBe('deny')
    }
    expect(kind(repo, 'code/run.py', { shut: () => shut })).toBe('allow')
    expect(kind(repo, '.githooks-notes.md', { shut: () => shut })).toBe('allow')
  })

  it('벽이 없는 대화: husky의 훅 폴더는 그 위 폴더까지 막는다', async () => {
    const repo = made('.husky/_'), shut = await shutOf(repo)
    for (const f of ['.husky/_/pre-commit', '.husky/pre-commit']) expect(kind(repo, f, { shut: () => shut }), f).toBe('deny')
    expect(kind(repo, 'code/run.py', { shut: () => shut })).toBe('allow')
  })

  it('격리가 막는 자리 가운데 저장소 안의 것은 모두 판정도 막는다', async () => {
    const repo = made('tools/hooks'), shut = await shutOf(repo)
    const inside = shut.filter((d) => !/[*?[\]]/.test(d) && d.startsWith(`${repo}${path.sep}`))
    expect(inside.length).toBeGreaterThan(0)
    for (const d of inside) expect(kind(repo, path.join(d, 'x'), { shut: () => shut }), d).toBe('deny')
  })

  it('막는 자리를 받지 못한 대화에는 쓰기 도구를 열지 않는다', () => {
    const repo = made('.githooks')
    expect(writesOpen({ rid: 'p', write: 'notes', sandboxed: yes, sandboxUp: yes })).toBe(false)
    for (const f of ['code/run.py', '.githooks/pre-commit']) expect(kind(repo, f, {}), f).toBe('deny')
    expect(kind(repo, 'code/run.py', { shut: () => undefined })).toBe('deny')
  })

  it('무늬로 적힌 자리도 같은 뜻으로 읽는다', () => {
    const shut = ['/r/keep', '/r/a/[kK][eE][eE][pP]', '/r/b/*/**/lock', '/r/c/?.txt']
    for (const f of ['/r/keep', '/r/keep/x/y', '/r/a/keep', '/r/a/KeeP/in', '/r/b/x/lock', '/r/b/x/y/z/lock/in', '/r/c/a.txt']) expect(shutAt(shut, f), f).toBe(true)
    for (const f of ['/r/keeper', '/r/a/keeps', '/r/b/lock', '/r/c/ab.txt', '/r/c/a.txt.bak', '/r/other']) expect(shutAt(shut, f), f).toBe(false)
  })
})
