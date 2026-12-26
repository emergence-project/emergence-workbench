// 잠긴 지침을 셸과 쓰기 도구가 고치지 못한다 (명세 126 C6): 격리가 걸린 대화는 OS 격리의 목록으로, 격리가 없는 대화는 명령 판정으로
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, expect, it, describe, vi } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { shutAt } from './agentResearchWrite.js'
import { sandboxFor } from './agentSandbox.js'
import { codexProfile, accessAt } from './codexProfile.js'
import { routeFor } from './envBlocked.js'
import { wallFor } from './envFolders.js'
import { lockedGuides, lockedNames } from './guideLocks.js'

const made: string[] = []
let tmp = '', repo = ''
const RULE = 'workbench/rules/notation.md'
const put = (f: string, s: string) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), s) }
const lock = (f: string, on = true) => put(f, on ? '---\nlocked: true\n---\n# A\n' : '# A\n')
beforeEach(() => {
  // 임시 폴더 안의 저장소는 「임시 폴더의 사본」으로 읽힐 수 있어, 폴더 이름에 빈칸을 넣은 것도 함께 본다
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-lock-'))); made.push(tmp)
  repo = path.join(tmp, 'my work'); fs.mkdirSync(repo)
  put('code/AGENTS.md', '# other\n'); put('workbench/rules/style.md', '# open\n')
  lock('AGENTS.md'); lock(RULE); fs.symlinkSync('AGENTS.md', path.join(repo, 'CLAUDE.md'))
})
afterAll(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }) })

const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: 'p', write: 'notes', mode: 'auto', planOk: false, scope: { kind: 'project' }, repo, readable: [], claimedBy: () => undefined, always: () => true, ...o })
const bash = (command: string, o: Partial<PolicyCtx> = {}) => judge(ctx(o), 'Bash', { command })
const locks = (command: string, o: Partial<PolicyCtx> = {}) => { const v = bash(command, o); return v.kind === 'deny' && v.message.includes('locked guidance') }

const WRITES = [
  'echo x > AGENTS.md', 'echo x >> ./AGENTS.md', 'cp new.md AGENTS.md', 'mv new.md AGENTS.md', 'rm AGENTS.md', 'sed -i "" s/a/b/ AGENTS.md', 'echo x | tee CLAUDE.md', 'git checkout -- AGENTS.md',
  `echo x > ${RULE}`, 'cd workbench/rules && echo x > notation.md', 'echo x > notation.md', 'cd .. && echo x > AGENTS.md', 'cd rules && echo x > notation.md', 'rm workbench/rules/*.md', 'rm -rf workbench/rules', 'find . -name "*.md" -delete', 'find . -type d -name rules -exec rm -rf {} +', 'find . -name "*.pyc" -o -name "A*" -delete', 'mv workbench/rules old', 'git reset --hard && echo x > AGENTS.md',
  `python3 -c "open('AGENTS.md','w').write('x')"`, 'cat > AGENTS.md <<\'EOF\'\nx\nEOF', 'pnpm test; echo x > "$PWD/AGENTS.md"',
]
const READS = [
  'cat AGENTS.md', 'cat AGENTS.md > notes.txt', 'cp AGENTS.md /tmp/a.md', 'grep -n x workbench/rules/*.md', 'git add AGENTS.md', 'git commit -m "update AGENTS.md"', 'echo x > code/AGENTS.md', 'cd code && echo x > AGENTS.md',
  'cp new.md workbench/rules/', 'mkdir -p workbench/rules', 'echo x > workbench/rules/style.md', 'cat > note.txt <<\'EOF\'\nrm AGENTS.md\nEOF', 'rm -rf build', 'ls workbench && rm a.txt',
  'find . -name "*.pyc" -delete', 'find . -type d -name __pycache__ -exec rm -rf {} +',
]

describe('격리가 없는 대화', () => {
  it('잠긴 지침을 쓰는 명령은 어느 권한에서도, 「늘」이 있어도 거절하고 맞는 길을 알린다', () => {
    for (const mode of ['ask', 'edit', 'auto'] as const) for (const c of [...WRITES, `echo x > "${path.join(repo, 'AGENTS.md')}"`]) expect(locks(c, { mode }), `${mode}: ${c}`).toBe(true)
    expect(bash('echo x > AGENTS.md')).toMatchObject({ kind: 'deny', reason: expect.stringContaining('AGENTS.md'), message: expect.stringMatching(/Do not write it another way.*Project info › Rules/) })
  })
  it('읽기와 다른 파일은 막지 않는다', () => { for (const c of READS) expect(locks(c), c).toBe(false) })
  it('잠금을 풀면 바로 풀린다', () => {
    const before = WRITES.filter((c) => locks(c)).length
    lock('AGENTS.md', false); lock(RULE, false)
    expect([before, WRITES.filter((c) => locks(c)).length, lockedGuides(repo)]).toEqual([WRITES.length, 0, []])
  })
  it('셸이 읽은 낱말로 본다', () => {
    for (const c of ['echo x > AG"EN"TS.md', 'echo x > AGENTS\\.md', 'rm {AGENTS,b}.md', 'dd if=a of=AGENTS.md', 'pushd workbench && echo x > rules/notation.md', 'cd workbench; cd rules; echo x > ./notation.md', 'chmod 000 workbench/rules']) expect(locks(c), c).toBe(true)
    for (const c of ['echo x > "AGENTS copy.md"', 'dd if=AGENTS.md of=b.md', 'cp {AGENTS,b}.md out/', 'pushd code && echo x > a.md', 'chmod +x code/run.sh']) expect(locks(c), c).toBe(false)
  })
  it('없으면 잠긴 것이 없고, 있는데 읽지 못하면 잠긴 것으로 본다', () => {
    const real = { dir: fs.readdirSync, file: fs.readFileSync }, fail = (code: string) => { throw Object.assign(new Error(code), { code }) }
    const rules = path.join(repo, 'workbench/rules'), top = path.join(repo, 'AGENTS.md')
    let code = 'EACCES'
    const dir = vi.spyOn(fs, 'readdirSync').mockImplementation(((p: string, ...a: []) => (p === rules ? fail(code) : real.dir(p, ...a))) as never)
    const file = vi.spyOn(fs, 'readFileSync').mockImplementation(((p: string, ...a: []) => (p === top ? fail(code) : real.file(p, ...a))) as never)
    try {
      for (code of ['EACCES', 'EIO']) {
        expect(lockedGuides(repo), code).toEqual(expect.arrayContaining([rules, top]))
        for (const c of ['echo x > workbench/rules/new.md', 'chmod 755 workbench/rules', 'echo x > AGENTS.md']) expect(locks(c), c).toBe(true)
      }
      for (code of ['ENOENT', 'ENOTDIR']) expect(lockedNames(repo), code).toEqual(['AGENTS.md']) // 남은 하나는 CLAUDE.md 링크로 읽은 것
    } finally { dir.mockRestore(); file.mockRestore() }
  })
  it('저장소 밖을 가리키는 링크와 머리말이 없는 파일은 잠긴 지침이 아니다', () => {
    const out = path.join(tmp, 'out.md'); fs.writeFileSync(out, '---\nlocked: true\n---\n'); fs.rmSync(path.join(repo, 'AGENTS.md')); fs.symlinkSync(out, path.join(repo, 'AGENTS.md'))
    expect(lockedNames(repo)).toEqual([RULE])
  })
})

describe('격리가 걸린 대화', () => {
  const cfg = () => path.join(tmp, 'cfg')
  const plan = (o: { app?: boolean } = {}) => sandboxFor({ cwd: repo, readable: [], app: !!o.app, central: false, readOnly: false, configDir: cfg(), home: path.join(tmp, 'home'), env: {}, ready: true })!
  it('격리의 쓰기 금지 목록에 잠긴 파일만 넣고, 풀면 빠진다', () => {
    const shut = plan().filesystem.denyWrite, at = (f: string) => shutAt(shut, path.join(repo, f))
    expect(shut).toEqual(expect.arrayContaining([path.join(repo, 'AGENTS.md'), path.join(repo, 'CLAUDE.md'), path.join(repo, RULE)]))
    expect([at('AGENTS.md'), at('CLAUDE.md'), at(RULE), at('code/AGENTS.md'), at('workbench/rules/style.md'), at('workbench/rules/new.md')]).toEqual([true, true, true, false, false, false])
    if (process.platform === 'darwin') expect(shut).toContain(path.join(repo, '[aA][gG][eE][nN][tT][sS].[mM][dD]'))
    lock('AGENTS.md', false); lock(RULE, false)
    expect(plan().filesystem.denyWrite.filter((p) => p.startsWith(repo) && !p.includes('.git'))).toEqual([])
  })
  it('쓰기 도구도 같은 까닭으로 거절한다. 셸은 판정이 아니라 격리가 막는다', () => {
    const up = { sandboxed: () => true, sandboxUp: () => true, shut: () => [] }
    for (const f of ['AGENTS.md', 'CLAUDE.md', RULE]) expect(judge(ctx(up), 'Edit', { file_path: f }), f).toMatchObject({ kind: 'deny', message: expect.stringContaining('locked guidance') })
    expect(judge(ctx(up), 'Edit', { file_path: 'code/AGENTS.md' })).toMatchObject({ kind: 'allow' })
    expect(bash('echo x > AGENTS.md', up)).toEqual({ kind: 'allow' })
  })
  it('격리가 막은 답에 맞는 길을 붙인다', () => {
    const say = (command: string, text: string) => routeFor({ kind: 'project', command, text, inWork: () => true, inOpen: () => true, locked: lockedGuides(repo) })?.say ?? ''
    expect(say('echo x > AGENTS.md', 'zsh: operation not permitted: AGENTS.md')).toContain('locked guidance')
    expect(say('python3 a.py', `PermissionError: [Errno 1] Operation not permitted: '${path.join(repo, RULE)}'`)).toContain('locked guidance')
    expect(say('python3 a.py', `Operation not permitted: '${path.join(repo, '.git/hooks/x')}'`)).not.toContain('locked guidance')
    // 명령에 이름이 있을 뿐이거나 다른 폴더의 같은 이름이면 아니다
    expect(say('cat AGENTS.md > /x/out.txt', 'zsh: operation not permitted: /x/out.txt')).not.toContain('locked guidance')
    expect(say('cp AGENTS.md code/', 'cp: code/AGENTS.md: Operation not permitted')).not.toContain('locked guidance')
  })
  /** 맥의 격리 설정과 Codex 묶음. 추가한 「읽기와 수정」 폴더와 Lean 캐시도 함께 */
  const codexOf = (readOnly = false) => {
    const was = Object.getOwnPropertyDescriptor(process, 'platform')!
    Object.defineProperty(process, 'platform', { ...was, value: 'darwin' })
    try {
      const home = path.join(tmp, 'home'), temp = path.join(home, 't'), side = path.join(home, 'side'), leanDir = path.join(home, 'lean')
      for (const d of [temp, leanDir, path.join(side, '.git/hooks')]) fs.mkdirSync(d, { recursive: true })
      fs.writeFileSync(path.join(side, '.git/config'), ''); fs.writeFileSync(path.join(side, '.git/HEAD'), 'ref: refs/heads/main\n'); for (const d of ['objects', 'refs']) fs.mkdirSync(path.join(side, '.git', d), { recursive: true })
      const wall = wallFor({ cwd: repo, configDir: cfg(), folders: { read: [], write: [side], files: [] }, tools: [], readOnly, gits: [], temp, home, env: {}, cache: leanDir })!
      const p = sandboxFor({ cwd: repo, readable: [], app: false, central: false, readOnly, configDir: cfg(), home, env: {}, ready: true, wall, leanDir })!
      return { side, plan: p, f: codexProfile(p, wall, { cwd: repo, readOnly, app: false, sites: [] })!.filesystem }
    } finally { Object.defineProperty(process, 'platform', was) }
  }
  it('격리된 Codex도 잠긴 지침을 읽기만 한다', () => {
    const { f } = codexOf()
    expect(['AGENTS.md', 'CLAUDE.md', RULE, 'code/AGENTS.md'].map((x) => accessAt(f, path.join(repo, x)))).toEqual(['read', 'read', 'read', 'write'])
    for (const g of [f, codexOf(true).f]) expect(Object.entries(g).filter(([k, v]) => v === 'deny' && /\[aA\]\[gG\]\[eE\]\[nN\]/.test(k))).toEqual([]) // 무늬로 막으면 읽지도 못한다
  })
  it('Codex 묶음에서 빼는 무늬는 잠긴 지침의 것뿐이다: Lean 캐시와 추가한 폴더의 git 무늬는 그대로 막는다', () => {
    const lost = () => { const { f, plan: p, side } = codexOf(); return { side, all: p.filesystem.denyWrite.filter((g) => g.includes('[')), lost: p.filesystem.denyWrite.filter((g) => g.includes('[') && !g.includes('.[gG][iI][tT]') && f[g] !== 'deny') } }
    const on = lost(); expect(on.lost.length).toBeGreaterThan(0); expect(on.lost.every((g) => g.startsWith(repo))).toBe(true)
    lock('AGENTS.md', false); lock(RULE, false)
    const off = lost()
    expect(off.lost).toEqual([])
    expect(off.all.some((g) => g.startsWith(path.join(off.side, '.git')))).toBe(true); expect(off.all.some((g) => /\/lean\//.test(g))).toBe(true)
  })
})
