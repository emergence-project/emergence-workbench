// 사용자가 수정 권한을 켠 연구 프로젝트의 검증 코드 (명세 123 C7): 앱 고치기 대화가 그 자리만 고치고, 끄면 고치지 못한다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FILE_WRITE_TOOLS, judge, type PolicyCtx } from './agentPolicy.js'

describe.skipIf(process.platform === 'win32')('수정 권한을 켠 프로젝트의 검증 코드', () => {
  let tmp = '', app = '', repo = ''
  const lent = () => [{ rid: 'demo', repo, dirs: ['verification/lean', 'verification/tools'], files: ['workbench/verification.yaml'] }]
  const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: '_app', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'app' }, repo: app, readable: [], claimedBy: () => undefined, lent, ...o })
  const write = (file: string, o: Partial<PolicyCtx> = {}, tool = 'Write') => judge(ctx(o), tool, { file_path: file })
  beforeAll(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-lent-')))
    app = path.join(tmp, 'app'); repo = path.join(tmp, 'research')
    for (const d of ['app/src', 'research/verification/lean', 'research/verification/tools', 'research/workbench/topics', 'research/.git/hooks', 'out']) fs.mkdirSync(path.join(tmp, d), { recursive: true })
    for (const f of ['research/verification/tools/check.sh', 'research/workbench/verification.yaml', 'out/file']) fs.writeFileSync(path.join(tmp, f), 'x')
    fs.symlinkSync(path.join(tmp, 'out'), path.join(repo, 'verification/lean/away'))
    fs.symlinkSync(path.join(repo, 'workbench'), path.join(repo, 'verification/lean/wb'))
  })
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('켠 자리는 고치고, 프로젝트 이름을 붙여 잡는다', () => {
    for (const tool of FILE_WRITE_TOOLS) for (const f of ['verification/tools/check.sh', 'verification/lean/New/A.lean', 'workbench/verification.yaml'])
      expect(write(path.join(repo, f), {}, tool), `${tool} ${f}`).toEqual({ kind: 'allow', claim: `demo:${f}` })
    expect(write(path.join(repo, 'verification/tools/check.sh'), { mode: 'ask' })).toMatchObject({ kind: 'ask', claim: 'demo:verification/tools/check.sh' })
  })
  it('끄면 막는다', () => {
    for (const o of [{ lent: undefined }, { lent: () => [] }]) expect(write(path.join(repo, 'verification/tools/check.sh'), o).kind).toBe('deny')
  })
  it('그 밖의 자리 · 링크 너머 · git 내부 · 상대 경로는 켜도 막는다', () => {
    for (const f of ['workbench/topics/a.md', 'workbench/verification/lean.json', 'workbench/verification.yaml/x', 'verification/other.md', 'verification/lean', 'verification/tools-2/x', 'verification/lean/away/x', 'verification/lean/wb/topics/a.md', 'verification/lean/../../workbench/topics/a.md', '.git/hooks/x', 'verification/lean/.git/config'])
      expect(write(`${repo}/${f}`).kind, f).toBe('deny')
    for (const f of ['../research/verification/tools/check.sh', 'verification/tools/check.sh']) {
      const v = write(f)
      expect(v.kind === 'allow' && v.claim?.startsWith('demo:'), f).toBe(false)
    }
    expect(judge(ctx(), 'Edit', { file_path: path.join(repo, 'verification/tools/check.sh'), path: path.join(repo, 'workbench/topics/a.md') }).kind).toBe('deny')
  })
  it('빌려준 폴더 안이어도 다른 프로젝트 · 하드 링크는 막고, git 내부는 묻지 않고 읽지 않는다', () => {
    const inner = path.join(repo, 'verification/tools/other'), hard = path.join(repo, 'verification/tools/hard.md'), note = path.join(repo, 'workbench/topics/a.md')
    fs.mkdirSync(path.join(repo, 'verification/lean/.git'), { recursive: true }); fs.writeFileSync(path.join(repo, 'verification/lean/.git/config'), 'x')
    fs.mkdirSync(inner); fs.writeFileSync(note, 'x'); fs.linkSync(note, hard)
    expect(write(path.join(inner, 'a.md')).kind).toBe('allow')
    expect(write(path.join(inner, 'a.md'), { lent: () => lent().map((l) => ({ ...l, others: [inner] })) }).kind).toBe('deny')
    expect(write(hard).kind).toBe('deny')
    expect(judge(ctx(), 'Read', { file_path: path.join(repo, 'verification/lean/.git/config') }).kind).toBe('ask')
  })
  it('읽기만 하는 대화 · 승인 전 계획 · 다른 대화가 잡은 파일은 막는다', () => {
    const f = path.join(repo, 'verification/tools/check.sh')
    expect(write(f, { write: 'read' }).kind).toBe('deny')
    expect(write(f, { mode: 'plan' }).kind).toBe('deny')
    expect(write(f, { claimedBy: (file, rid) => (rid === 'demo' && file === 'verification/tools/check.sh' ? '다른 대화' : undefined) }).kind).toBe('deny')
  })
  it('연구 대화는 켜도 달라지지 않는다', () => {
    expect(write(path.join(repo, 'verification/tools/check.sh'), { rid: 'demo', repo, scope: { kind: 'project' } }).kind).toBe('deny')
  })
  it('켠 자리는 묻지 않고 읽고, 그 폴더가 링크로 바뀌면 묻는다', () => {
    const read = (f: string, o: Partial<PolicyCtx> = {}) => judge(ctx(o), 'Read', { file_path: f }).kind
    expect(read(path.join(repo, 'verification/tools/check.sh'))).toBe('allow')
    expect(read(path.join(repo, 'workbench/verification.yaml'))).toBe('allow')
    expect(read(path.join(repo, 'verification/tools/check.sh'), { lent: undefined })).toBe('ask')
    expect(read(path.join(repo, 'workbench/topics/a.md'))).toBe('ask')
    expect(read(path.join(repo, 'verification/lean/away/file'))).toBe('ask')
    expect(read(path.join(tmp, 'out/file'), { lent: () => [{ rid: 'demo', repo, dirs: ['verification/lean/away'], files: [] }] })).toBe('ask')
  })
})
