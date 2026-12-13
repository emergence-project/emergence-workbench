// TeX 찾기 · 설치 (명세 84): 가짜 kpsewhich · tlmgr로 세 상태, 설치된 꾸러미 목록, 묻는 자리마다의 설치 일(성공 · 실패 · tlmgr 먼저 업데이트 · 시간 한도)을 본다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BUILTIN_TEMPLATES, texFilesUsed, texPackageOf } from '@rw/core'
import { TexPackages, TexStatus } from '@rw/core/contract/tex'
import { describe, expect, it } from 'vitest'
import { canWrite, packageFromSearch, TexInstaller, texPackages, texStatus, texUses, withTinyTex, type TexEnv } from './texTools.js'
import { app, useSampleApp } from './testkit.js'

useSampleApp()

const STY = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../templates/latex/rw-research-note.sty'), 'utf8')
const USES = [
  { key: 'note', label: '노트 PDF', files: ['multirow.sty', 'fancyhdr.sty', 'geometry.sty'], programs: ['latexmk'] },
  { key: 'template:prl', label: 'PRL', files: ['revtex4-1.cls', 'amssymb.sty'], programs: [] },
  { key: 'tikz', label: 'tikz 미리 보기', files: ['standalone.cls', 'tikz.sty'], programs: ['dvisvgm'] },
]

/** 셸 내장 명령만 쓰는 가짜 프로그램 (PATH에 이 폴더 하나만 둔다) */
function script(file: string, body: string): void {
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`)
  fs.chmodSync(file, 0o755)
}

/**
 * 가짜 TeX: bin/(kpsewhich · tlmgr · 프로그램) 과 have/(있는 파일). tlmgr install은 꾸러미에 딸린 파일을 have/에 만든다.
 * mode: ok · selfupdate(처음 한 번 「tlmgr itself needs to be updated」) · fail(첫 꾸러미만 설치하고 받는 곳에 못 닿음) · slow(멈춤) · old(지난해 판)
 */
function fakeTex(o: { have: string[]; programs?: string[]; mode?: 'ok' | 'selfupdate' | 'fail' | 'slow' | 'old'; tlmgr?: boolean }): { env: TexEnv; dir: string; args: () => string[] } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tex-'))
  const bin = path.join(dir, 'bin')
  const have = path.join(dir, 'have')
  fs.mkdirSync(bin)
  fs.mkdirSync(have)
  for (const f of o.have) fs.writeFileSync(path.join(have, f), '')
  script(path.join(bin, 'kpsewhich'), [
    `if [ "$1" = "-var-value=SELFAUTOPARENT" ]; then echo "${dir}"; exit 0; fi`,
    'code=0',
    `for f in "$@"; do if [ -e "${have}/$f" ]; then echo "${have}/$f"; else code=1; fi; done`,
    'exit $code',
  ].join('\n'))
  for (const p of o.programs ?? []) script(path.join(bin, p), 'exit 0')
  // 꾸러미 → 만들 파일 (앱의 표 texPackageOf를 거꾸로)
  const files = [...new Set(USES.flatMap((u) => [...u.files, ...u.programs]))]
  const make = files.map((f) => `${texPackageOf(f)}) : > "${have}/${f}"; ${USES.some((u) => u.programs.includes(f)) ? `printf '#!/bin/sh\\nexit 0\\n' > "${bin}/${f}"; /bin/chmod +x "${bin}/${f}"` : ''};;`).join('\n      ')
  if (o.tlmgr !== false) {
    script(path.join(bin, 'tlmgr'), [
      `echo "$@" >> "${dir}/args"`,
      'if [ "$1" = "--version" ]; then echo "TeX Live (https://tug.org/texlive) version 2025"; exit 0; fi',
      // 설치된 꾸러미: 기계별 실행 파일 꾸러미와 묶음도 섞어 적는다 (앱이 뺀다)
      'if [ "$1" = "info" ]; then printf "amsfonts\\npgf\\nlatex-bin.x86_64-linux\\ncollection-basic\\ngeometry\\n"; exit 0; fi',
      `if [ "$1" = "update" ]; then : > "${dir}/updated"; echo "tlmgr: updated self"; exit 0; fi`,
      'if [ "$1" != "install" ]; then exit 1; fi',
      'shift',
      ...(o.mode === 'selfupdate' ? [`if [ ! -e "${dir}/updated" ]; then echo "tlmgr itself needs to be updated."; exit 1; fi`] : []),
      ...(o.mode === 'old' ? ['echo "tlmgr: Local TeX Live (2024) is older than remote repository (2025)."; exit 1'] : []),
      ...(o.mode === 'slow' ? ['exec /bin/sleep 30'] : []),
      'n=0; total=$#',
      'for p in "$@"; do',
      '  n=$((n+1))',
      ...(o.mode === 'fail' ? ['  if [ $n -gt 1 ]; then echo "tlmgr: cannot connect to the package repository"; exit 1; fi'] : []),
      '  echo "[$n/$total, ??:??/??:??] install: $p [3k]"',
      '  case "$p" in',
      `      ${make}`,
      '  esac',
      'done',
      'exit 0',
    ].join('\n'))
  }
  const env: TexEnv = { path: bin, home: dir, platform: 'linux' }
  return { env, dir, args: () => (fs.existsSync(path.join(dir, 'args')) ? fs.readFileSync(path.join(dir, 'args'), 'utf8').trim().split('\n') : []) }
}

async function settle(inst: TexInstaller): Promise<void> {
  for (let i = 0; i < 200 && inst.running; i++) await new Promise((r) => setTimeout(r, 25))
}

describe('필요한 것 읽기 (packages/core texFilesUsed)', () => {
  it('클래스 · 패키지를 모으고 주석 · pdfTeX 갈래 · rw- 스타일은 뺀다', () => {
    const tex = ['\\documentclass[11pt]{revtex4-1}', '% \\usepackage{nope}', '\\usepackage{amsmath, bm}', '\\ifPDFTeX\\RequirePackage{lmodern}\\else', '\\RequirePackage[x]{fontspec}', '\\usepackage{rw-research-note}'].join('\n')
    expect(texFilesUsed(tex)).toEqual(['amsmath.sty', 'bm.sty', 'fontspec.sty', 'revtex4-1.cls'])
  })
  it('쓰는 곳: 노트 PDF는 연구노트 스타일, 서식마다 클래스와 패키지, tikz는 standalone · tikz · dvisvgm', () => {
    const uses = texUses({ templates: BUILTIN_TEMPLATES, readFile: (n) => (n === 'rw-research-note.sty' ? STY : null), noteStyle: STY })
    const by = Object.fromEntries(uses.map((u) => [u.key, u]))
    expect(by.note!.files).toEqual(expect.arrayContaining(['multirow.sty', 'fancyhdr.sty', 'titlesec.sty']))
    expect(by.note!.files).not.toContain('lmodern.sty')
    expect(by.note!.programs).toEqual(['latexmk', 'xelatex'])
    expect(by['template:prl']!.files).toEqual(expect.arrayContaining(['revtex4-1.cls', 'amssymb.sty', 'dcolumn.sty']))
    expect(by['template:research-note']!.files).toEqual(expect.arrayContaining(['article.cls', 'multirow.sty']))
    expect(by.tikz).toMatchObject({ files: expect.arrayContaining(['standalone.cls', 'tikz.sty', 'amsmath.sty']), programs: ['latex', 'dvisvgm'] })
  })
  it('파일 → tlmgr 꾸러미 이름: 표에 있으면 표, 없으면 확장자를 뗀 이름', () => {
    expect(texPackageOf('amssymb.sty')).toBe('amsfonts')
    expect(texPackageOf('tikz.sty')).toBe('pgf')
    expect(texPackageOf('kotex.sty')).toBe('kotex-utf')
    expect(texPackageOf('multirow.sty')).toBe('multirow')
    expect(texPackageOf('revtex4-1.cls')).toBe('revtex4-1')
    expect(texPackageOf('dvisvgm')).toBe('dvisvgm')
  })
  it('tlmgr search --file 의 답에서 꾸러미 이름', () => {
    expect(packageFromSearch('tlmgr: package repository https://mirror (verified)\nfoo-bundle:\n\ttexmf-dist/tex/latex/foo/foo.sty\n', 'foo.sty')).toBe('foo-bundle')
    expect(packageFromSearch('other:\n\ttexmf-dist/tex/latex/x/x.sty\n', 'foo.sty')).toBeNull()
  })
})

describe('상태 셋 (가짜 TeX)', () => {
  it('TeX 없음: 리눅스 · 맥은 앱이 TinyTeX를 받는다, 윈도우는 안내만', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tex-home-'))
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tex-empty-'))
    const s = await texStatus({ path: empty, home, platform: 'linux' }, USES, null)
    expect(s).toMatchObject({ found: false, dist: null, root: null, install: 'tinytex' })
    expect(s.uses.find((u) => u.key === 'note')!.missing).toEqual(['multirow.sty', 'fancyhdr.sty', 'geometry.sty', 'latexmk'])
    expect((await texStatus({ path: empty, home, platform: 'win32' }, USES, null)).install).toBe('manual')
  })
  it('빠진 것 있음: 쓰는 곳마다 빠진 이름과 꾸러미 이름', async () => {
    const { env } = fakeTex({ have: ['geometry.sty', 'amssymb.sty', 'standalone.cls'], programs: ['latexmk'] })
    const s = await texStatus(env, USES, null)
    expect(s).toMatchObject({ found: true, dist: 'texlive', year: 2025, install: 'app' })
    expect(s.uses.map((u) => u.missing)).toEqual([['multirow.sty', 'fancyhdr.sty'], ['revtex4-1.cls'], ['tikz.sty', 'dvisvgm']])
    expect(s.uses.map((u) => u.packages)).toEqual([['fancyhdr', 'multirow'], ['revtex4-1'], ['dvisvgm', 'pgf']])
    expect(s.packages).toEqual(['dvisvgm', 'fancyhdr', 'multirow', 'pgf', 'revtex4-1'])
    expect(TexStatus.parse(s)).toBeTruthy()
  })
  it('다 있음', async () => {
    const all = [...new Set(USES.flatMap((u) => u.files))]
    const { env } = fakeTex({ have: all, programs: ['latexmk', 'dvisvgm'] })
    const s = await texStatus(env, USES, null)
    expect(s.uses.every((u) => u.missing.length === 0)).toBe(true)
    expect(s.packages).toEqual([])
  })
  it('tlmgr가 없으면 안내만, 뿌리 폴더에 쓸 수 없으면 관리자 권한', async () => {
    const { env } = fakeTex({ have: [], tlmgr: false })
    expect((await texStatus(env, USES, null)).install).toBe('manual')
    const fake = fakeTex({ have: [] })
    fs.chmodSync(fake.dir, 0o555)
    try {
      // root는 어디에나 쓸 수 있어 이 판정을 볼 수 없다 (CI는 root가 아니다)
      if (canWrite(fake.dir)) return
      const s = await texStatus(fake.env, USES, null)
      expect(s.install).toBe('admin')
      await expect(new TexInstaller({ env: () => fake.env, uses: () => USES }).start({ use: 'note' })).rejects.toMatchObject({ status: 400 })
    } finally { fs.chmodSync(fake.dir, 0o755) }
  })
  it('TinyTeX 폴더가 있으면 PATH에 그 bin을 더한다', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tex-home-'))
    expect(withTinyTex({ path: '/usr/bin', home, platform: 'darwin' })).toBe('/usr/bin')
    fs.mkdirSync(path.join(home, 'Library/TinyTeX/bin/universal-darwin'), { recursive: true })
    expect(withTinyTex({ path: '/usr/bin', home, platform: 'darwin' })).toBe(`/usr/bin${path.delimiter}${home}/Library/TinyTeX/bin/universal-darwin`)
  })
})

describe('설치된 꾸러미 목록 (가짜 tlmgr)', () => {
  it('설치된 꾸러미와 쓰는 곳 이름. 기계별 · 묶음 꾸러미는 뺀다', async () => {
    const { env } = fakeTex({ have: [] })
    const list = await texPackages(env, USES)
    expect(TexPackages.parse(list)).toBeTruthy()
    expect(list).toEqual({ available: true, packages: [
      { name: 'amsfonts', uses: ['PRL'] }, { name: 'geometry', uses: ['노트 PDF'] }, { name: 'pgf', uses: ['tikz 미리 보기'] },
    ] })
  })
  it('tlmgr가 없으면 목록이 없다', async () => {
    const { env } = fakeTex({ have: [], tlmgr: false })
    expect(await texPackages(env, USES)).toEqual({ available: false, packages: [] })
  })
})

describe('설치하는 일 (가짜 tlmgr, 묻는 자리마다)', () => {
  it('쓰는 곳 하나: 그 곳의 누락만 넘기고, 끝나면 그 곳을 다시 찾는다', async () => {
    const fake = fakeTex({ have: ['geometry.sty', 'amssymb.sty', 'standalone.cls'], programs: ['latexmk'] })
    const inst = new TexInstaller({ env: () => fake.env, uses: () => USES })
    const job = await inst.start({ use: 'note' })
    expect(job).toMatchObject({ target: 'use:note', state: 'running', stage: 'install', packages: ['fancyhdr', 'multirow'] })
    await expect(inst.start({ use: 'tikz' })).rejects.toMatchObject({ status: 409 })
    await settle(inst)
    expect(inst.job).toMatchObject({ state: 'done', stage: 'check', done: 2, total: 2 })
    expect(inst.job!.message).toMatch(/2개를 설치했습니다/)
    expect(fake.args()).toContain('install fancyhdr multirow')
    const after = await inst.status()
    expect(after.uses.find((u) => u.key === 'note')!.packages).toEqual([])
    expect(after.packages).toEqual(['dvisvgm', 'pgf', 'revtex4-1'])
    await expect(inst.start({ use: 'note' })).rejects.toMatchObject({ status: 400 })
    await expect(inst.start({ use: 'template:nope' })).rejects.toMatchObject({ status: 404 })
    // TeX가 있으면 무엇을 설치할지 정해야 한다 (전부 설치는 없다)
    await expect(inst.start()).rejects.toMatchObject({ status: 400 })
  })
  it('오류 줄의 파일: 꾸러미 이름으로 바꿔 설치한다', async () => {
    const fake = fakeTex({ have: [], programs: ['latexmk', 'dvisvgm'] })
    const inst = new TexInstaller({ env: () => fake.env, uses: () => USES })
    expect(await inst.start({ files: ['revtex4-1.cls', 'amssymb.sty'] })).toMatchObject({ target: 'files', packages: ['amsfonts', 'revtex4-1'] })
    await settle(inst)
    expect(inst.job).toMatchObject({ state: 'done' })
    expect(fake.args()).toContain('install amsfonts revtex4-1')
  })
  it('「tlmgr itself needs to be updated」면 update --self 한 번 뒤 다시 설치', async () => {
    const fake = fakeTex({ have: [], mode: 'selfupdate', programs: ['latexmk', 'dvisvgm'] })
    const inst = new TexInstaller({ env: () => fake.env, uses: () => USES })
    await inst.start({ use: 'note' })
    await settle(inst)
    expect(inst.job!.state).toBe('done')
    expect(fake.args().filter((a) => a.startsWith('install') || a.startsWith('update'))).toEqual([
      expect.stringMatching(/^install /), 'update --self', expect.stringMatching(/^install /),
    ])
  })
  it('실패: 설치한 수와 남은 수, 이유를 적는다', async () => {
    const fake = fakeTex({ have: [], mode: 'fail', programs: ['latexmk', 'dvisvgm'] })
    const inst = new TexInstaller({ env: () => fake.env, uses: () => USES })
    await inst.start({ use: 'note' })
    await settle(inst)
    expect(inst.job!.state).toBe('failed')
    expect(inst.job!.message).toMatch(/^1개를 설치하고 멈췄습니다: tlmgr: cannot connect .*남은 2개/)
    expect(inst.job!.log).toContain('tlmgr: cannot connect to the package repository')
  })
  it('지난해 판이면 설치하지 않고 다시 설치하라고 적는다', async () => {
    const fake = fakeTex({ have: [], mode: 'old', programs: ['latexmk', 'dvisvgm'] })
    const inst = new TexInstaller({ env: () => fake.env, uses: () => USES })
    await inst.start({ use: 'note' })
    await settle(inst)
    expect(inst.job).toMatchObject({ state: 'failed' })
    expect(inst.job!.message).toMatch(/2025년 판.*다시 설치/)
  })
  it('시간 한도를 넘으면 멈추고 남은 것을 적는다', async () => {
    const fake = fakeTex({ have: [], mode: 'slow', programs: ['latexmk', 'dvisvgm'] })
    const inst = new TexInstaller({ env: () => fake.env, uses: () => USES, timeoutMs: 300 })
    await inst.start({ use: 'note' })
    await settle(inst)
    expect(inst.job).toMatchObject({ state: 'failed' })
    expect(inst.job!.message).toMatch(/15분이 넘어 멈췄습니다\. 0개를 설치했고 3개가 남았습니다/)
  })
  it('TeX가 없으면 TinyTeX 스크립트만 돌린다 (첫 인자는 빈 폴더, sudo 없이 --no-path). 서식의 꾸러미는 쓸 때 묻는다', async () => {
    const stage = fakeTex({ have: [], programs: ['latexmk', 'dvisvgm'] })
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tex-home-'))
    const target = path.join(home, '.TinyTeX', 'bin', 'x86_64-linux')
    const sh = path.join(home, 'install.sh')
    // 공식 스크립트처럼: 첫 인자가 있으면 그 폴더로 묶음을 옮기고(없는 폴더면 실패), --no-path는 뒤 인자 어디서나 읽는다
    script(sh, [
      `echo "args: $*"`,
      `[ -z "$1" ] || [ -d "$1" ] || { echo "mv: rename TinyTeX.tar.xz to $1/: No such file or directory" >&2; exit 1; }`,
      `/bin/mkdir -p "${target}"`, `/bin/cp "${stage.env.path}"/* "${target}/"`,
      `NO_PATH=0; for a in "$@"; do case "$a" in --no-path) NO_PATH=1 ;; esac; done`,
      `[ $NO_PATH -eq 1 ] || { echo "sudo가 필요" >&2; exit 1; }`,
    ].join('\n'))
    const env: TexEnv = { path: fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tex-empty-')), home, platform: 'linux' }
    const inst = new TexInstaller({ env: () => env, uses: () => USES, tinytexScript: async () => sh })
    await expect(inst.start({ use: 'note' })).rejects.toMatchObject({ status: 400 })
    expect(await inst.start()).toMatchObject({ target: 'tinytex', stage: 'tinytex', packages: [] })
    await settle(inst)
    expect(inst.job!.log).toContain('args:  --no-path')
    expect(inst.job).toMatchObject({ state: 'done' })
    expect(inst.job!.message).toMatch(/TinyTeX를 설치했습니다/)
    expect(stage.args().filter((a) => a.startsWith('install'))).toEqual([])
  })
  it('TinyTeX 폴더가 이미 있는데 TeX를 못 찾으면 지우지 않고 멈춘다', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tex-home-'))
    fs.mkdirSync(path.join(home, '.TinyTeX'))
    const env: TexEnv = { path: fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tex-empty-')), home, platform: 'linux' }
    const inst = new TexInstaller({ env: () => env, uses: () => USES, tinytexScript: async () => { throw new Error('부르면 안 됨') } })
    await inst.start()
    await settle(inst)
    expect(inst.job).toMatchObject({ state: 'failed' })
    expect(inst.job!.message).toMatch(/TinyTeX 폴더가 이미 있지만/)
    expect(fs.existsSync(path.join(home, '.TinyTeX'))).toBe(true)
  })
})

describe('API 계약', () => {
  it('GET /api/tex는 계약 모양을 돌려준다', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/tex' })
    expect(r.statusCode).toBe(200)
    const s = TexStatus.parse(r.json())
    expect(s.uses.map((u) => u.key)).toEqual(['note', 'template:article', 'template:prl', 'template:beamer', 'template:prb', 'template:research-note', 'tikz'])
    expect(s.job).toBeNull()
  })
  it('GET /api/tex/packages는 계약 모양, 설치 요청은 꾸러미 이름이나 이상한 파일 이름을 받지 않는다', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/tex/packages' })
    expect(r.statusCode).toBe(200)
    expect(TexPackages.parse(r.json())).toBeTruthy()
    for (const payload of [{ packages: ['multirow'] }, { files: ['../evil.sty'] }, { files: ['multirow'] }]) {
      expect((await app.inject({ method: 'POST', url: '/api/tex/install', payload })).statusCode).toBe(400)
    }
  })
})
