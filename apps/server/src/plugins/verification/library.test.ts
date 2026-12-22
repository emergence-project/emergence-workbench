// Lean 라이브러리 함께 쓰기 (명세 123 차례 3): 한 벌을 받고, 판이 같은 프로젝트가 복제본으로 함께 쓰고, 지운다. Lean은 띄우지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { makeRepo, tmp, useSampleApp } from '../../testkit.js'
import { approveCheck, checkStatus, fetchLibrary, removeLibrary, runCheck, type CheckAt } from './check.js'
import { checkProfile, type Box, type BoxInput } from './checkBox.js'

useSampleApp()
let n = 0, configDir = '', boxes: BoxInput[] = []
const TOOL = `echo '{"version":1,"items":[]}' > "$RW_CHECK_OUT"; cat lean/.lake/packages/mathlib/lib > lean/.lake/saw; echo dirty > lean/.lake/packages/mathlib/lib\n`
const manifest = (rev: string) => JSON.stringify({ version: '1.1.0', packagesDir: '.lake/packages', packages: [{ name: 'mathlib', type: 'git', url: 'https://example.org/m', rev, inputRev: 'v4.36.0' }, { name: 'own', type: 'path', dir: '../own' }] })
/** lake · elan 대신 폴더만 만드는 가짜 명령으로 바꿔 돌린다 */
const box = (lake: string): Box => (o) => { boxes.push(o); return { file: '/bin/sh', args: ['-c', `case "$*" in *"lake "*|*"elan "*) ${lake};; *) exec "$@";; esac`, 'box'] } }
const GET = 'mkdir -p .lake/packages/mathlib; echo clean > .lake/packages/mathlib/lib; echo "$*" >> "$HOME/../../log"'
function project(rev = 'r1'): CheckAt {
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
    const a = project(), b = project(), other = project('r2')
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
    fs.writeFileSync(path.join(a.repo, 'lean/lake-manifest.json'), manifest('evil'))
    await expect(get(a)).rejects.toMatchObject({ status: 403 })
    fs.writeFileSync(path.join(a.repo, 'lean/lean-toolchain'), 'x; rm -rf /'); approveCheck(a, checkStatus(a, undefined).print!)
    await get(a)
    expect(lib(a)!.error).toContain('lean-toolchain')
    expect(boxes).toEqual([])
  })
  it('지우면 한 벌과 복제본이 모두 사라진다', async () => {
    const a = project()
    await get(a); await check(a); await removeLibrary(a)
    expect(lib(a)).toMatchObject({ state: 'missing' })
    const works = path.join(configDir, 'verification/work')
    for (const w of fs.readdirSync(works)) { expect(fs.existsSync(path.join(works, w, 'lake/packages'))).toBe(false); expect(fs.existsSync(path.join(works, w, 'lake/saw'))).toBe(true) }
  })
  it('받기의 격리는 인터넷을 열되 홈과 앱 설정은 읽지 못하고, 검사의 격리는 인터넷이 없다', () => {
    const o = { tree: '/t', writable: ['/t/w'], configDir: '/c' }
    expect(checkProfile(o)).toContain('(deny network*)')
    const net = checkProfile({ ...o, net: { read: ['/elan'] } })
    expect(net).not.toContain('(deny network*)')
    expect(net).toContain(`(subpath "${fs.realpathSync(process.env.HOME!)}")`)
    expect(net).toContain('"localhost:*"')
  })
})
