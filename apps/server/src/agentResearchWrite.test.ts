// 프로젝트 대화의 파일 쓰기 도구 (명세 136 C5): 폴더 안의 코드와 자료는 고치고, 노트 · workbench/ · 원자료 · git 내부 · 폴더 밖은 링크를 거쳐도 막는다.
// 판정만 부르고 아무것도 쓰거나 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import { CENTRAL_RID, DEBATE_RID } from '@rw/core/contract/agentChats'
import { FILE_WRITE_TOOLS, judge, type PolicyCtx } from './agentPolicy.js'
import { briefFor } from './agentPrompts.js'
import { closedTop, writesOpen } from './agentResearchWrite.js'
import { FILE_WRITES_BRIEF } from './researchBrief.js'

describe.skipIf(process.platform === 'win32')('프로젝트 대화의 파일 쓰기 도구', () => {
  let tmp = '', repo = '', foldsCase = false
  const yes = () => true
  const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: 'p', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo, readable: [], claimedBy: () => undefined, sandboxed: yes, sandboxUp: yes, ...o })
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

  it('읽기 전용 대화는 아무것도 쓰지 못한다', () => {
    for (const f of ['code-space/pkg/run.py', 'README.md', 'workbench/notes/a/note.md']) for (const tool of FILE_WRITE_TOOLS) expect(write(f, { write: 'read' }, tool).kind).toBe('deny')
    expect(writesOpen(ctx({ write: 'read' }))).toBe(false)
  })

  it('격리가 실제로 걸리지 않은 대화에는 열지 않는다', () => {
    const no = () => false
    for (const o of [{ sandboxed: no }, { sandboxUp: no }, { sandboxed: undefined, sandboxUp: undefined }]) {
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
    const wall = () => ({ open: [repo], write: [], denyWrite: [path.join(repo, 'docs')] })
    expect(kind('docs/plan.md', { wall })).toBe('deny')
    expect(kind('code-space/pkg/run.py', { wall })).toBe('allow')
  })

  it('닫힌 맨 위 폴더는 이름으로 가린다', () => {
    expect(['workbench/a', 'Workbench', '.workbench/x', 'sources', 'archive/x'].map(closedTop)).toEqual(['workbench', 'workbench', '.workbench', 'sources', 'archive'])
    expect(['code-space/workbench/a', 'workbench2/a', 'docs/sources/x', ''].map(closedTop)).toEqual([undefined, undefined, undefined, undefined])
  })

  it('안내: 쓰기 도구가 열린 대화에만 그 줄을 준다', () => {
    const o = { rid: 'p', title: 'P', scope: { kind: 'project' as const }, write: 'notes' as const, others: [] }
    expect(briefFor({ ...o, boxed: true })).toContain(FILE_WRITES_BRIEF)
    for (const b of [briefFor(o), briefFor({ ...o, boxed: true, write: 'read' }), briefFor({ ...o, boxed: true, rid: LIBRARY_RID }), briefFor({ ...o, boxed: true, agent: 'codex' })]) expect(b).not.toContain(FILE_WRITES_BRIEF)
    expect(briefFor(o)).toContain('The file editing tools are blocked.')
  })
})
