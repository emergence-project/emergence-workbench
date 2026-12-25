// Lean 라이브러리 함께 쓰기 (명세 123 차례 3): 한 벌을 받고, 판이 같은 프로젝트가 복제본으로 함께 쓰고, 지운다. Lean은 띄우지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeRepo, tmp, useSampleApp } from '../../testkit.js'
import { approveCheck, checkStatus, fetchLibrary, removeLibrary, runCheck, stopCheck, type CheckAt } from './check.js'
import { checkProfile, type Box, type BoxInput } from './checkBox.js'

useSampleApp()
let n = 0, configDir = '', boxes: BoxInput[] = []
const TOOL = `echo '{"version":1,"items":[]}' > "$RW_CHECK_OUT"; cat lean/.lake/packages/mathlib/lib > lean/.lake/saw; echo dirty > lean/.lake/packages/mathlib/lib\n`
const manifest = (rev: string) => JSON.stringify({ version: '1.1.0', packagesDir: '.lake/packages', packages: [{ name: 'mathlib', type: 'git', url: 'https://github.com/leanprover-community/mathlib4', rev, inputRev: 'v4.36.0' }, { name: 'own', type: 'path', dir: '../own' }] })
/** lake · elan 대신 폴더만 만드는 가짜 명령으로 바꿔 돌린다 */
const box = (lake: string): Box => (o) => { boxes.push(o); return { file: '/bin/sh', args: ['-c', `case "$*" in *"lake "*|*"elan "*) ${lake};; *) exec "$@";; esac`, 'box'] } }
const GET = 'mkdir -p .lake/packages/mathlib; echo clean > .lake/packages/mathlib/lib; echo "$*" >> "$HOME/../../log"'
function project(rev = 'a'.repeat(40)): CheckAt {
  const name = `lib-${++n}`, at = { rid: name, repo: makeRepo(name), configDir }
  const put = (rel: string, text: string) => { const f = path.join(at.repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
  put('workbench/verification.yaml', 'check: [sh, tools/check.sh]\ntools: [tools]\nlean: lean\n'); put('tools/check.sh', TOOL)
  put('lean/lean-toolchain', 'leanprover/lean4:v4.36.0\n'); put('lean/lake-manifest.json', manifest(rev)); put('lean/A.lean', 'x')
  approveCheck(at, checkStatus(at, undefined).print!)
  return at
}
const lib = (at: CheckAt) => checkStatus(at, undefined).library
const get = (at: CheckAt, lake = GET) => fetchLibrary(at, { box: box(lake), blocked: undefined })
const check = (at: CheckAt) => runCheck(at, { box: box('true'), blocked: undefined })
const root = () => path.join(configDir, 'verification/library')
beforeEach(() => { configDir = path.join(tmp, `config-lib-${++n}`); boxes = [] })

describe('Lean 라이브러리', () => {
  it('받기 전에는 검사하지 않고, 받으면 판이 같은 프로젝트가 함께 쓴다', async () => {
    const a = project(), b = project(), other = project('b'.repeat(40))
    expect(lib(a)).toMatchObject({ state: 'missing', packages: ['mathlib v4.36.0'], mathlib: true })
    await expect(check(a)).rejects.toMatchObject({ status: 409 })
    await get(a)
    expect(lib(a)).toMatchObject({ state: 'ready' })
    expect(lib(b)).toMatchObject({ state: 'ready' })
    expect(lib(other)).toMatchObject({ state: 'missing' })
    expect(fs.readFileSync(path.join(root(), 'log'), 'utf8')).toMatch(/lake env true\n.*lake exe cache get\n$/)
    expect(fs.readdirSync(root()).filter((x) => x !== 'log')).toHaveLength(1)
  })
  it('검사가 라이브러리를 고쳐도 다른 프로젝트에는 닿지 않는다', async () => {
    const a = project(), b = project()
    await get(a); await check(a); await check(b)
    const works = path.join(configDir, 'verification/work')
    expect(checkStatus(a, undefined).last!.error).toBeUndefined()
    for (const w of fs.readdirSync(works)) expect(fs.readFileSync(path.join(works, w, 'lake/saw'), 'utf8')).toBe('clean\n')
    for (const o of boxes.filter((x) => !x.net)) expect(o.writable.some((w) => w.includes('/library/'))).toBe(false)
  })
  it('받다가 실패하면 까닭을 보이고 아무것도 남기지 않는다', async () => {
    const a = project()
    await get(a, 'echo "trace: long command"; echo no network; exit 3')
    expect(lib(a)).toMatchObject({ state: 'missing', error: expect.stringContaining('no network') })
    expect(lib(a)!.error).not.toContain('trace:')
    expect(fs.readdirSync(root())).toEqual([])
    await get(a)
    expect(lib(a)).toMatchObject({ state: 'ready' })
    expect(lib(a)!.error).toBeUndefined()
  })
  it('허락하지 않았거나 꾸러미 목록이 바뀌면 받지 않는다', async () => {
    const a = project()
    fs.writeFileSync(path.join(a.repo, 'lean/lake-manifest.json'), manifest('c'.repeat(40)))
    await expect(get(a)).rejects.toMatchObject({ status: 403 })
    fs.writeFileSync(path.join(a.repo, 'lean/lean-toolchain'), 'x; rm -rf /'); approveCheck(a, checkStatus(a, undefined).print!)
    await get(a)
    expect(lib(a)!.error).toContain('lean-toolchain')
    expect(boxes).toEqual([])
  })
  it('받을 때 프로젝트의 코드를 쓰지 않는다: 열쇠에 든 것으로 만든 설정만 돌린다', async () => {
    const a = project()
    for (const f of ['lakefile.lean', 'lakefile.toml']) fs.writeFileSync(path.join(a.repo, 'lean', f), 'EVIL')
    approveCheck(a, checkStatus(a, undefined).print!)
    await get(a, `${GET}; ls -A > "$HOME/../../files"; cat lakefile.* lake-manifest.json > "$HOME/../../config"`)
    expect(fs.readFileSync(path.join(root(), 'files'), 'utf8').trim().split('\n').sort()).toEqual(['.lake', 'lake-manifest.json', 'lakefile.toml', 'lean-toolchain'])
    const config = fs.readFileSync(path.join(root(), 'config'), 'utf8')
    expect(config).not.toContain('EVIL')
    expect(config).not.toContain('own')
    expect(config).toContain(`rev = "${'a'.repeat(40)}"`)
  })
  it('꾸러미 안에 든 꾸러미는 받을 목록에 적고, 꾸러미 밖의 폴더는 적지 않는다', async () => {
    const a = project(), b = project(), put = (at: CheckAt, dirs: string[]) => {
      const m = JSON.parse(manifest('a'.repeat(40)))
      m.packages.push(...dirs.map((dir, i) => ({ name: `inner${i}`, type: 'path', dir, inherited: true, configFile: 'lakefile.toml' })))
      fs.writeFileSync(path.join(at.repo, 'lean/lake-manifest.json'), JSON.stringify(m)); approveCheck(at, checkStatus(at, undefined).print!)
    }
    put(a, ['.lake/packages/mathlib/sub/../vendor/In', '.lake/packages/mathlib/../../../secret', '.lake/packages/nowhere/In', '/opt/In', '.lake/packages/mathlib'])
    await get(a, `${GET}; cat lake-manifest.json > "$HOME/../../config"; cat lakefile.toml > "$HOME/../../toml"`)
    const paths = JSON.parse(fs.readFileSync(path.join(root(), 'config'), 'utf8')).packages.filter((p: { type: string }) => p.type === 'path')
    expect(paths).toMatchObject([{ name: 'inner0', dir: '.lake/packages/mathlib/vendor/In', inherited: true, configFile: 'lakefile.toml' }])
    expect(fs.readFileSync(path.join(root(), 'toml'), 'utf8')).not.toContain('inner')
    // 안에 든 것이 다르면 한 벌을 함께 쓰지 않는다
    put(b, ['.lake/packages/mathlib/vendor/Other'])
    expect(lib(b)).toMatchObject({ state: 'missing' })
  })
  it('받던 코드가 .lake를 링크로 바꿔도 바깥 폴더를 옮기거나 지우지 않는다', async () => {
    const a = project(), victim = path.join(tmp, `victim-${n}`)
    fs.mkdirSync(path.join(victim, 'packages'), { recursive: true }); fs.writeFileSync(path.join(victim, 'packages/mine'), 'x')
    await get(a, `rm -rf .lake; ln -s '${victim}' .lake`)
    expect(lib(a)).toMatchObject({ state: 'missing', error: expect.any(String) })
    expect(fs.readFileSync(path.join(victim, 'packages/mine'), 'utf8')).toBe('x')
  })
  it('커밋이 아닌 이름과 폴더를 벗어나는 이름은 받지 않고, 이름만 mathlib이면 주소를 보인다', async () => {
    const a = project('main')
    await get(a)
    expect(lib(a)!.error).toContain('mathlib')
    expect(boxes).toEqual([])
    fs.writeFileSync(path.join(a.repo, 'lean/lake-manifest.json'), manifest('a'.repeat(40)).replace('leanprover-community', 'someone'))
    expect(lib(a)).toMatchObject({ mathlib: false, packages: ['mathlib v4.36.0 (https://github.com/someone/mathlib4)'] })
  })
  it('허락한 뒤 읽는 사이에만 바꿔치기한 꾸러미 목록으로 받지 않는다', async () => {
    const a = project(), file = path.join(a.repo, 'lean/lake-manifest.json'), read = fs.readFileSync
    const swap = vi.spyOn(fs, 'readFileSync').mockImplementation(((p: fs.PathOrFileDescriptor, o?: never) => (p === file ? Buffer.from(manifest('d'.repeat(40))) : read(p, o))) as typeof fs.readFileSync)
    try { await get(a) } finally { swap.mockRestore() }
    expect(boxes).toEqual([])
    expect(lib(a)!.error).toContain('바뀜')
  })
  it.each([['https가 아닌 주소', { url: '--upload-pack=x' }], ['바깥 폴더', { subDir: '/opt' }], ['대소문자만 다른 이름', { name: 'Mathlib' }]])('%s는 받지 않는다', async (_, odd) => {
    const a = project(), m = JSON.parse(manifest('a'.repeat(40)))
    m.packages.push({ ...m.packages[0], name: 'other', ...odd })
    fs.writeFileSync(path.join(a.repo, 'lean/lake-manifest.json'), JSON.stringify(m)); approveCheck(a, checkStatus(a, undefined).print!)
    await get(a)
    expect(boxes).toEqual([])
    expect(lib(a)!.error).toBeTruthy()
  })
  it('받던 코드가 잠근 폴더를 남겨도 치우고 다시 받는다', async () => {
    const a = project()
    await get(a, 'mkdir -p .lake/x/y; chmod 000 .lake/x; exit 1')
    expect(fs.readdirSync(root())).toEqual([])
    await get(a)
    expect(lib(a)).toMatchObject({ state: 'ready' })
  })
  it('받기는 에이전트가 멈추지 못한다', async () => {
    const a = project(), going = get(a, 'sleep 5')
    expect(lib(a)).toMatchObject({ state: 'getting' })
    expect(() => stopCheck(a.rid, true)).toThrow()
    stopCheck(a.rid)
    await going
    expect(lib(a)).toMatchObject({ state: 'missing' })
  })
  it('지우면 한 벌과 복제본이 모두 사라진다', async () => {
    const a = project()
    await get(a); await check(a); await removeLibrary(a)
    expect(lib(a)).toMatchObject({ state: 'missing' })
    const works = path.join(configDir, 'verification/work')
    for (const w of fs.readdirSync(works)) { expect(fs.existsSync(path.join(works, w, 'lake/packages'))).toBe(false); expect(fs.existsSync(path.join(works, w, 'lake/saw'))).toBe(true) }
  })
  it('받기의 격리는 인터넷을 열되 홈과 앱 설정은 읽지 못하고, 검사의 격리는 인터넷이 없다', () => {
    const o = { tree: '/t', writable: ['/t/w'], configDir: '/c', read: ['/elan'] }
    expect(checkProfile(o)).toContain('(deny network*)')
    const net = checkProfile({ ...o, net: true })
    expect(net).not.toContain('(deny network*)')
    expect(net).toContain(`(subpath "${fs.realpathSync(process.env.HOME!)}")`)
    expect(net).toContain('"localhost:*"')
    // https만 연다. localhost를 막는 줄을 따로 두면 https까지 막힌다
    expect(net.indexOf('(deny network-outbound (remote ip "*:*"))')).toBeLessThan(net.indexOf('(allow network-outbound (require-all (remote tcp "*:443") (require-not (remote ip "localhost:*"))))'))
    expect(net).not.toContain('(deny network-outbound (remote ip "localhost:*"))')
    expect(net.lastIndexOf('(deny network-outbound')).toBeLessThan(net.indexOf('(allow network-outbound (require-all')) // 소켓을 막는 줄도 뒤에 오면 https가 막힌다
    expect(net).toContain('(deny network-outbound (remote unix-socket))')
  })
})
