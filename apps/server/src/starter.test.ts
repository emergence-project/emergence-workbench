import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { isLatexSafePath } from './fsutil.js'
import { Registry } from './registry.js'
import { execFileSync } from 'node:child_process'
import { getFallbackIdentity, gitUsable, setFallbackIdentity } from './git.js'
import { createStarterLibrary, prepareStarter, starterFolder, starterLibraryPath, startLibraryRepo } from './starter.js'
import { onPath } from './routes/setup.js'

const tmps: string[] = []
// 맥의 임시 폴더는 /var → /private/var 링크라, 실제 경로로 풀어 두지 않으면 앱이 돌려주는 경로와 글자가 다르다
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-starter-'))); tmps.push(d); return d }
afterEach(() => { for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
const template = path.resolve(import.meta.dirname, '../../../templates/shared-library')

describe('처음 켠 내려받은 앱', () => {
  it('문서 폴더에 라이브러리와 PDF 폴더를 만들고 설정에 적는다', async () => {
    const home = tmp()
    fs.mkdirSync(path.join(home, 'Documents'))
    const reg = new Registry(path.join(home, 'config'))
    const lib = await prepareStarter(reg, template, home)
    const base = path.join(home, 'Documents', 'EmergenceWorkbench')
    expect(lib).toBe(path.join(base, 'library'))
    expect(fs.existsSync(path.join(base, 'library/preamble/base.tex'))).toBe(true)
    expect(reg.libraryPath).toBe(fs.realpathSync(path.join(base, 'library')))
    expect(reg.pdfFolders).toEqual([path.join(base, 'papers')])
    expect(starterFolder(home)).toBe(base)
  })
  it('라이브러리를 이미 정했거나 프로젝트가 있으면 건드리지 않는다', async () => {
    const home = tmp()
    const reg = new Registry(path.join(home, 'config'))
    const mine = path.join(home, 'mine'); fs.mkdirSync(mine)
    reg.setLibrary(mine)
    expect(await prepareStarter(reg, template, home)).toBeNull()
    expect(fs.existsSync(path.join(home, 'EmergenceWorkbench'))).toBe(false)
  })
  it('공백이 든 경로에는 만들지 않는다 (LaTeX가 읽지 못함)', async () => {
    const home = path.join(tmp(), 'John Smith'); fs.mkdirSync(home)
    expect(await prepareStarter(new Registry(path.join(home, 'config')), template, home, 'darwin')).toBeNull()
  })
  it('윈도우에서 사용자 이름에 공백이 있으면 드라이브 바로 아래에 만든다', async () => {
    const home = path.join(tmp(), 'John Smith'); fs.mkdirSync(path.join(home, 'Documents'), { recursive: true })
    const drive = tmp()
    const reg = new Registry(path.join(home, 'config'))
    expect(starterFolder(home, 'win32', drive)).toBe(path.join(drive, 'EmergenceWorkbench'))
    expect(await prepareStarter(reg, template, home, 'win32', drive)).toBe(path.join(drive, 'EmergenceWorkbench', 'library'))
    expect(reg.pdfFolders).toEqual([path.join(drive, 'EmergenceWorkbench', 'papers')])
  })
})

describe('처음 만드는 라이브러리는 git 저장소로 (12/1)', () => {
  const git = (dir: string, ...a: string[]) => execFileSync('git', ['-C', dir, ...a]).toString().trim()
  // git 전체 설정에 이름이 없는 컴퓨터(CI)에서도 커밋되게: 설치판이 켤 때 정하는 이름과 같은 길 (git.ts setFallbackIdentity)
  const asApp = async <T>(fn: () => Promise<T>): Promise<T> => {
    const was = getFallbackIdentity()
    setFallbackIdentity({ name: 'workbench', email: 'workbench@localhost' })
    try { return await fn() } finally { setFallbackIdentity(was) }
  }
  it('새로 만든 라이브러리는 git 저장소이고 첫 커밋에 틀의 파일이 있다', async () => {
    const home = tmp()
    const lib = (await asApp(() => prepareStarter(new Registry(path.join(home, 'config')), template, home)))!
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(true)
    expect(git(lib, 'rev-list', '--count', 'HEAD')).toBe('1')
    expect(git(lib, 'ls-files').split('\n')).toContain('preamble/base.tex')
    expect(git(lib, 'status', '--porcelain')).toBe('')
    expect(git(lib, 'log', '-1', '--format=%an <%ae>')).toBe('workbench <workbench@localhost>')
  })
  it('git을 찾지 못하면 git 없이 만든다 (실패하지 않는다)', async () => {
    const home = tmp()
    const lib = path.join(home, 'library')
    fs.cpSync(template, lib, { recursive: true })
    const empty = path.join(home, 'bin'); fs.mkdirSync(empty)
    expect(await gitUsable(empty)).toBe(false)
    expect(await startLibraryRepo(lib, empty)).toBe(false)
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
    expect(fs.existsSync(path.join(lib, 'preamble/base.tex'))).toBe(true)
  })
  it('이미 있는 라이브러리 폴더는 git 저장소로 바꾸지 않는다', async () => {
    const home = tmp()
    const lib = path.join(home, 'EmergenceWorkbench', 'library')
    fs.mkdirSync(lib, { recursive: true }); fs.writeFileSync(path.join(lib, 'mine.md'), 'x\n')
    expect(await asApp(() => prepareStarter(new Registry(path.join(home, 'config')), template, home))).toBe(lib)
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
  })
  it('다른 저장소 안에 만든 폴더에는 저장소를 또 만들지 않는다', async () => {
    const outer = tmp()
    git(outer, 'init', '-q')
    const lib = path.join(outer, 'library'); fs.cpSync(template, lib, { recursive: true })
    expect(await startLibraryRepo(lib)).toBe(false)
    expect(fs.existsSync(path.join(lib, '.git'))).toBe(false)
  })
  it('맥의 껍데기 git(/usr/bin/git)은 명령줄 도구가 있을 때만 쓴다', async () => {
    const bin = tmp(); fs.writeFileSync(path.join(bin, 'git'), '', { mode: 0o755 })
    expect(await gitUsable(bin, 'darwin')).toBe(true)
    expect(await gitUsable('', 'darwin')).toBe(false)
  })
})

// 「라이브러리 만들기」 (12/12 STATUS 85 ①, 사용자 「이대로 만들기」): 처음 켤 때 만들지 않은 설치도 단추 하나로
describe('라이브러리 만들기', () => {
  it('프로젝트가 있어 처음 켤 때 만들지 않았어도 같은 자리에 만들고 정한다', async () => {
    const home = tmp()
    fs.mkdirSync(path.join(home, 'Documents'))
    const reg = new Registry(path.join(home, 'config'))
    const proj = path.join(home, 'proj'); fs.mkdirSync(path.join(proj, 'workbench'), { recursive: true })
    reg.register(proj)
    expect(await prepareStarter(reg, template, home)).toBeNull()
    const lib = await createStarterLibrary(reg, template, home)
    expect(lib).toBe(starterLibraryPath(home))
    expect(lib).toBe(path.join(home, 'Documents', 'EmergenceWorkbench', 'library'))
    expect(fs.existsSync(path.join(lib, 'preamble/base.tex'))).toBe(true)
    expect(reg.libraryPath).toBe(fs.realpathSync(lib))
  })
  it('그 자리에 폴더가 있으면 고치지 않고 연결만 한다', async () => {
    const home = tmp()
    const lib = path.join(home, 'EmergenceWorkbench', 'library')
    fs.mkdirSync(lib, { recursive: true }); fs.writeFileSync(path.join(lib, 'mine.md'), 'x\n')
    const reg = new Registry(path.join(home, 'config'))
    expect(await createStarterLibrary(reg, template, home)).toBe(lib)
    expect(fs.readdirSync(lib)).toEqual(['mine.md'])
    expect(reg.libraryPath).toBe(lib)
  })
  it('공백이 든 경로면 만들지 않고 까닭을 알린다', async () => {
    const home = path.join(tmp(), 'John Smith'); fs.mkdirSync(home)
    expect(starterLibraryPath(home, 'darwin')).toBeNull()
    await expect(createStarterLibrary(new Registry(path.join(home, 'config')), template, home, 'darwin')).rejects.toThrow(/공백|spaces/)
    expect(fs.existsSync(path.join(home, 'EmergenceWorkbench'))).toBe(false)
  })
})

describe('윈도우 경로', () => {
  it('\\는 경로 구분자로 본다', () => {
    expect(isLatexSafePath('C:\\Users\\kim\\Documents\\EmergenceWorkbench\\library', 'win32')).toBe(true)
    expect(isLatexSafePath('C:\\Users\\John Smith\\library', 'win32')).toBe(false)
    expect(isLatexSafePath('/a\\b', 'darwin')).toBe(false)
  })
  it('명령은 .exe · .cmd도 찾는다', () => {
    const d = tmp()
    fs.writeFileSync(path.join(d, 'latexmk.exe'), '', { mode: 0o755 })
    expect(onPath('latexmk', `C:\\nowhere;${d}`, 'win32')).toBe(true)
    expect(onPath('claude', d, 'win32')).toBe(false)
  })
})
