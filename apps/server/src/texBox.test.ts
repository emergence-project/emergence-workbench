// TeX 컴파일이 읽는 곳 (texBox.ts): 프로젝트 · 라이브러리 · TeX의 폴더만. 비밀 파일은 지어낸 글이다
import { execFile, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { runTikz } from './figures.js'
import { runLatexmk } from './latex.js'
import { tmp, useSampleApp } from './testkit.js'
import { texBox, texProfile, withOutside } from './texBox.js'

useSampleApp()

const line = (text: string, start: string, n = 0) => text.split('\n').filter((l) => l.startsWith(start))[n] ?? ''

describe('규칙 글', () => {
  const home = fs.realpathSync(os.homedir())
  it('홈 · 다른 디스크 · 임시 폴더를 닫고, 받은 폴더와 TeX의 폴더를 연다', () => {
    const p = texProfile(['/w/paper'], ['/Users/x/texmf'], '/w/config')
    for (const d of [home, '/Users', '/Volumes', '/private/tmp', '/private/var/tmp', '/private/var/folders']) expect(line(p, '(deny file-read-data')).toContain(`(subpath "${d}")`)
    expect(line(p, '(allow file-read-data')).toBe('(allow file-read-data (subpath "/w/paper") (subpath "/Users/x/texmf"))')
    expect(line(p, '(deny file-read-data', 1)).toContain('(subpath "/w/config")')
  })
  it('홈에서 연 프로젝트여도 열쇠와 앱 설정은 다시 닫히고, 앱 설정 폴더 안의 빌드 폴더는 열린다', () => {
    const build = path.join(home, 'conf/library-build/a')
    const l = texProfile([home, build], [], path.join(home, 'conf')).split('\n')
    expect(l.at(-2)).toContain(`(subpath "${path.join(home, '.ssh')}")`)
    expect(l.at(-1)).toBe(`(allow file-read-data (subpath "${build}"))`)
  })
})

describe('띄우는 법', () => {
  afterEach(() => { vi.unstubAllEnvs() })
  it('없는 명령은 감싸지 않는다: 부르는 쪽이 「TeX가 없음」을 그대로 본다', async () => {
    vi.stubEnv('SANDBOX_RUNTIME', '')
    expect(await texBox('no-such-tex', ['a'], [])).toMatchObject({ file: 'no-such-tex', args: ['a'] })
  })
  it.skipIf(process.platform !== 'darwin')('맥에서는 격리로 감싸고, 이미 격리 안이면 겹치지 않는다', async () => {
    vi.stubEnv('SANDBOX_RUNTIME', '')
    const run = await texBox('sh', ['-c', 'true'], [tmp])
    expect([run.file, run.args[0], ...run.args.slice(3)]).toEqual(['/usr/bin/sandbox-exec', '-p', '-c', 'true'])
    expect(run.args[1]).toContain(`(subpath "${fs.realpathSync(tmp)}")`)
    vi.stubEnv('SANDBOX_RUNTIME', '1')
    expect((await texBox('sh', [], [tmp])).file).toBe('sh')
  })
})

describe('막힌 까닭', () => {
  const said = (name: string) => `LaTeX Error: File \`${name}' not found.`
  let work = ''
  beforeAll(() => { work = path.join(fs.realpathSync(tmp), 'why/paper/sections'); fs.mkdirSync(work, { recursive: true }) })
  // 임시 폴더는 맥에서만 닫힌 곳이다
  it.skipIf(process.platform !== 'darwin')('폴더 밖의 파일이면 까닭을 붙이고, 안의 파일이면 그대로 둔다', () => {
    const roots = [path.dirname(work)]
    for (const name of ['../../else/a.tex', path.join(work, '../../else/a')]) expect(withOutside(said(name), work, roots, true)).toMatch(/not found\. \(.*밖의 파일은 읽지 않습니다/)
    fs.mkdirSync(path.join(work, '../../else'), { recursive: true })
    fs.symlinkSync(path.join(work, '../../else'), path.join(work, 'link'))
    expect(withOutside(said('link/data'), work, roots, true)).toContain('밖의 파일')
    for (const name of ['../a.tex', 'physics.sty', '/usr/local/none.tex']) expect(withOutside(said(name), work, roots, true)).toBe(said(name))
    expect(withOutside(said('../../else/a.tex'), work, roots, false)).toBe(said('../../else/a.tex'))
  })
})

// 진짜 격리 안의 컴파일. 이미 격리 안인 셸에서는 겹쳐 띄울 수 없어 건너뛴다
/** 여기의 문서는 article만 쓴다: 서식의 패키지가 다 없는 작은 TeX에서도 돈다 */
const tex = spawnSync('kpsewhich', ['article.cls']).status === 0 && spawnSync('latexmk', ['-v']).status === 0
const canBox = process.platform === 'darwin' && process.env.SANDBOX_RUNTIME !== '1'
describe.skipIf(!canBox)('격리 안에서', () => {
  let base = ''
  beforeAll(() => { base = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-texbox-')); for (const d of ['paper/sub', 'lib', 'else']) fs.mkdirSync(path.join(base, d), { recursive: true }) })
  afterAll(() => { fs.rmSync(base, { recursive: true, force: true }) })
  it('받은 폴더의 파일은 읽고 밖의 파일은 읽지 못한다 (링크로 가리켜도)', async () => {
    for (const f of ['paper/in.txt', 'lib/in.txt', 'else/out.txt']) fs.writeFileSync(path.join(base, f), `text-of ${f}`)
    fs.symlinkSync(path.join(base, 'else/out.txt'), path.join(base, 'paper/link.txt'))
    const run = await texBox('cat', ['../in.txt', '../../lib/in.txt', '../link.txt', path.join(base, 'else/out.txt')], [path.join(base, 'paper'), path.join(base, 'lib')])
    const out = await new Promise<string>((ok) => { execFile(run.file, run.args, { cwd: path.join(base, 'paper/sub'), env: run.env }, (_e, o) => ok(o)) })
    expect(out).toBe('text-of paper/in.txttext-of lib/in.txt')
  })
  it.skipIf(!tex).each(['xelatex', 'lualatex', 'pdflatex'])('%s: 프로젝트의 상위 폴더와 라이브러리의 파일로 컴파일된다', async (engine) => {
    const dir = path.join(base, 'paper/sub')
    fs.writeFileSync(path.join(base, 'paper/up.tex'), 'up')
    fs.writeFileSync(path.join(base, 'lib/lib.tex'), 'lib')
    fs.writeFileSync(path.join(base, 'lib/refs.bib'), '@article{a, author={A. B.}, title={T}, journal={J}, year={2020}}')
    fs.writeFileSync(path.join(dir, 'main.tex'), `\\documentclass{article}\\begin{document}\\input{../up}\\input{${base}/lib/lib}\\cite{a}\\bibliographystyle{plain}\\bibliography{${base}/lib/refs}\\end{document}`)
    await runLatexmk(dir, [`-${engine}`, '-bibtex', '-interaction=nonstopmode', '-f', 'main.tex'], true, [path.join(base, 'paper'), path.join(base, 'lib')])
    expect(fs.readFileSync(path.join(dir, 'main.log'), 'utf8')).toContain('Output written on main')
    expect(fs.readFileSync(path.join(dir, 'main.bbl'), 'utf8')).toContain('\\bibitem{a}')
  }, 180_000)
  it.skipIf(!tex)('밖의 파일을 부르면 LaTeX가 없는 파일로 알린다', async () => {
    const dir = path.join(base, 'paper/sub')
    fs.writeFileSync(path.join(base, 'else/out.tex'), 'made-up secret')
    fs.writeFileSync(path.join(dir, 'fig.tex'), `\\documentclass{article}\\begin{document}\\input{${base}/else/out}\\end{document}`)
    await expect(runTikz('pdflatex', ['-interaction=nonstopmode', '-halt-on-error', 'fig.tex'], dir)).rejects.toThrow()
    expect(fs.readFileSync(path.join(dir, 'fig.log'), 'utf8')).toContain(`else/out.tex' not found`)
  }, 120_000)
})
