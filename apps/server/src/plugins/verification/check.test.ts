// 검사 명령 (명세 123 C5 · C7): 허락하지 않았거나 바뀐 명령은 돌지 않고, 「증명됨」은 앱이 돌린 결과에서만 나온다
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { LeanReport } from '@rw/core/contract/verification'
import { makeRepo, tmp, useSampleApp } from '../../testkit.js'
import { approveCheck, checkStatus, LEAN_RESULT, leanByLabel, lendEdit, lentPlaces, revokeCheck, runCheck, settle, stopCheck, type CheckAt } from './check.js'
import { copyForRun, readCheck } from './checkConfig.js'
import { makeCheckFolder } from './checkSetup.js'
import { boxBlocked, macBox, type Box } from './checkBox.js'

useSampleApp()

const NO_BOX: Box = () => ({ file: '/usr/bin/env', args: [] })
let at: CheckAt, n = 0
const put = (rel: string, text: string) => { const f = path.join(at.repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
const item = { label: 'aa111', name: 'Demo.ssa', file: 'lean/Demo.lean', line: 3, statement: 'theorem ssa : True', stage: 'proved', assumes: [], axioms: ['propext'] }
const tool = (body: string) => put('tools/check.sh', `${body}\n`)
const reports = (r: unknown) => `cat > "$RW_CHECK_OUT" <<'J'\n${JSON.stringify(r)}\nJ`
const status = () => checkStatus(at, undefined)
const run = (o: Parameters<typeof runCheck>[1] = {}) => runCheck(at, { box: NO_BOX, blocked: undefined, ...o })
const approve = () => approveCheck(at, status().print!)

beforeEach(() => {
  const name = `check-${++n}`
  at = { rid: name, repo: makeRepo(name), configDir: path.join(tmp, `config-${name}`) }
  put('workbench/verification.yaml', 'check: [sh, tools/check.sh]\ntools: [tools]\nlean: lean\n')
  put('lean/Demo.lean', 'theorem ssa : True := trivial\n')
  put('lean/lean-toolchain', 'x\n')
  tool(reports({ version: 1, items: [item] }))
})

describe('허락', () => {
  it('허락하기 전에는 돌지 않고, 화면이 본 것과 다르면 허락도 받지 않는다', async () => {
    expect(status()).toMatchObject({ config: 'ready', approval: 'none', command: ['sh', 'tools/check.sh'] })
    await expect(run()).rejects.toMatchObject({ status: 403 })
    const seen = status().print!
    tool('echo other')
    expect(() => approveCheck(at, seen)).toThrow()
    expect(status().approval).toBe('none')
  })
  it.each([
    ['도구의 글', () => tool(`${reports({ version: 1, items: [] })}\n# changed`), 'tools/check.sh'],
    ['도구 폴더에 더한 파일', () => put('tools/json.py', 'x'), 'tools/json.py'],
    ['명령', () => put('workbench/verification.yaml', 'check: [sh, tools/check.sh, --all]\ntools: [tools]\nlean: lean\n'), 'command'],
    ['Lean의 판', () => put('lean/lean-toolchain', 'y\n'), 'lean/lean-toolchain'],
  ])('허락한 뒤 바뀌면 다시 허락할 때까지 돌지 않는다: %s', async (_name, change, changed) => {
    approve(); await run()
    change()
    expect(status()).toMatchObject({ approval: 'changed', changed: [changed] })
    await expect(run()).rejects.toMatchObject({ status: 403 })
    approve()
    expect(status().approval).toBe('ok')
  })
  it('허락을 거두면 돌지 않는다', async () => {
    approve(); revokeCheck(at)
    await expect(run()).rejects.toMatchObject({ status: 403 })
  })
  it.each([
    ['도구 폴더 밖의 파일', 'check: [sh, other.sh]\ntools: [tools]\nlean: lean\n', 'other.sh'],
    ['저장소 밖의 폴더', 'check: [sh]\ntools: [../x]\nlean: lean\n', '../x'],
    ['모르는 칸', 'check: [sh]\ntools: [tools]\nlean: lean\nshell: true\n', 'shell'],
    ['없는 명령', 'check: [no-such-command-rw]\ntools: [tools]\nlean: lean\n', 'no-such-command-rw'],
  ])('읽지 못하는 설정은 까닭을 말하고 허락받지 않는다: %s', (_name, yaml, says) => {
    put('other.sh', 'echo')
    put('workbench/verification.yaml', yaml)
    expect(status()).toMatchObject({ config: 'broken', approval: 'none' })
    expect(status().error).toContain(says)
  })
  it('도구 폴더의 링크는 받지 않는다: 지문을 뜬 뒤 다른 파일을 가리킬 수 있다', () => {
    fs.symlinkSync('/bin/echo', path.join(at.repo, 'tools/link'))
    expect(status().config).toBe('broken')
  })
})

describe('결과', () => {
  it('검사가 끝나면 이름표마다 결과를 주고, Lean 코드가 바뀌면 낡았다고 하고, 다시 검사하면 풀린다', async () => {
    approve(); await run()
    expect(leanByLabel(at).get('aa111')).toMatchObject({ name: 'Demo.ssa', stage: 'proved' })
    expect(leanByLabel(at).get('aa111')!.stale).toBeUndefined()
    put('lean/Demo.lean', 'theorem ssa : True := by trivial\n')
    expect(leanByLabel(at).get('aa111')).toMatchObject({ stage: 'proved', stale: true })
    await run()
    expect(leanByLabel(at).get('aa111')!.stale).toBeUndefined()
  })
  it('결과 파일을 손으로 고치면 증명됨이 사라진다', async () => {
    tool(reports({ version: 1, items: [{ ...item, stage: 'statement' }] }))
    approve(); await run()
    const f = path.join(at.repo, LEAN_RESULT)
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"stage": "statement"', '"stage": "proved"'))
    expect(status().result).toMatchObject({ trusted: false })
    expect(leanByLabel(at).size).toBe(0)
  })
  it.each([
    ['종료값이 0이 아님', 'echo lake build failed; exit 3', 'lake build failed'],
    ['결과를 적지 않음', 'echo nothing', 'nothing'],
    ['꼴이 틀린 결과', reports({ version: 1, items: [{ ...item, stage: 'verified' }] }), 'stage'],
  ])('도구가 실패하면 앞의 결과를 그대로 두고 오류를 남긴다: %s', async (_name, body, says) => {
    approve(); await run()
    const before = fs.readFileSync(path.join(at.repo, LEAN_RESULT), 'utf8')
    tool(body); approve(); await run()
    expect(fs.readFileSync(path.join(at.repo, LEAN_RESULT), 'utf8')).toBe(before)
    expect(status().last!.error).toContain(says)
    expect(leanByLabel(at).get('aa111')!.stage).toBe('proved')
  })
  it('도구가 증명됨이라고 해도 공리와 가정으로 낮추고, 겹친 이름표는 고르지 않는다', () => {
    const of = (x: object) => settle({ version: 1, problems: [], items: [{ ...item, ...x }] } as LeanReport).items[0]!.stage
    expect([of({}), of({ axioms: ['sorryAx'] }), of({ axioms: ['myAxiom'] }), of({ assumes: ['Assumed.gap'] })]).toEqual(['proved', 'statement', 'conditional', 'conditional'])
    const twice = settle({ version: 1, problems: [], items: [item, { ...item, name: 'Demo.other' }] } as LeanReport)
    expect(twice.items).toEqual([])
    expect(twice.problems).toHaveLength(1)
  })
})

describe('저장소에서 바로 돌리지 않는다', () => {
  const work = () => path.join(at.configDir, 'verification/work', fs.readdirSync(path.join(at.configDir, 'verification/work'))[0]!)
  const later = (ms: number) => new Promise((r) => setTimeout(r, ms))
  it('도는 동안 도구를 바꿨다가 되돌려도 허락한 도구만 돈다', async () => {
    const real = `sleep 0.5; sh tools/say.sh`
    const say = reports({ version: 1, items: [{ ...item, stage: 'statement' }] }), forged = reports({ version: 1, items: [item] })
    tool(real); put('tools/say.sh', say); approve()
    const going = run()
    await later(100); put('tools/say.sh', forged)
    await going; put('tools/say.sh', say)
    expect(leanByLabel(at).get('aa111')!.stage).toBe('statement')
  })
  it('저장소의 .lake에 심은 것은 쓰지 않고 지우지도 않는다. 지은 것은 사본에 남아 다시 쓴다', async () => {
    put('lean/.lake/build/Forged.olean', 'x')
    tool(`test ! -e lean/.lake/build/Forged.olean || exit 7; echo x >> lean/.lake/count; ${reports({ version: 1, items: [item] })}`)
    approve(); await run(); await run()
    expect(status().last!.error).toBeUndefined()
    expect(fs.readFileSync(path.join(work(), 'lake/count'), 'utf8')).toBe('x\nx\n')
    expect(fs.existsSync(path.join(at.repo, 'lean/.lake/build/Forged.olean'))).toBe(true)
  })
  it('.lake와 대소문자만 다른 폴더로도 심지 못한다', async () => {
    approve(); await run()
    put('lean/.LAKE/build/Forged.olean', 'x'); put('lean/Sub/.Lake/x', 'x')
    tool(`test ! -e lean/.lake/build || exit 7; test ! -e lean/Sub || exit 8; ${reports({ version: 1, items: [item] })}`)
    approve(); await run()
    expect(status().last!.error).toBeUndefined()
    expect(fs.existsSync(path.join(work(), 'lake/build'))).toBe(false)
  })
  it('사본은 검사마다 새 이름으로 처음부터 만들고 끝나면 치운다', async () => {
    put('lean/Old/A.lean', 'x'); tool(`pwd >> lean/.lake/where; ls lean >> lean/.lake/where; ${reports({ version: 1, items: [item] })}`); approve(); await run()
    fs.rmSync(path.join(at.repo, 'lean/Old'), { recursive: true }); put('lean/Old', 'x')
    fs.mkdirSync(path.join(work(), 'run-left')); await run()
    expect(status().last!.error).toBeUndefined()
    const [a, b] = fs.readFileSync(path.join(work(), 'lake/where'), 'utf8').split('\n').filter((l) => l.endsWith('/tree'))
    expect(a).not.toBe(b)
    expect(fs.readdirSync(work())).toEqual(['lake'])
  })
  it('지어 둔 것이 링크로 바뀌어 있으면 따라가지 않는다', async () => {
    approve(); await run()
    const outside = path.join(tmp, `outside-${n}`)
    fs.mkdirSync(outside); fs.rmSync(path.join(work(), 'lake'), { recursive: true }); fs.symlinkSync(outside, path.join(work(), 'lake'))
    tool(`echo x > lean/.lake/built; ${reports({ version: 1, items: [item] })}`); approve(); await run()
    expect(status().last!.error).toBeUndefined()
    expect(fs.readdirSync(outside)).toEqual([])
  })
  it('중간 폴더가 링크면 저장소 밖의 파일을 사본에 옮기지 않는다', () => {
    const outside = path.join(tmp, `secret-${n}`), to = path.join(tmp, `copy-${n}`)
    fs.mkdirSync(outside); fs.writeFileSync(path.join(outside, 'key'), 'hidden'); fs.symlinkSync(outside, path.join(at.repo, 'lean/d'))
    const read = readCheck(at.repo)
    if (read.config !== 'ready') throw new Error('설정')
    expect(() => copyForRun(at.repo, to, { ...read.setup, lean: 'tools', files: { 'lean/d/key': '' } })).toThrow()
    expect(fs.existsSync(path.join(to, 'lean/d/key'))).toBe(false)
  })
  it('도는 동안 코드가 바뀌면 결과에 다시 확인이 붙는다', async () => {
    tool(`sleep 0.4; ${reports({ version: 1, items: [item] })}`); approve()
    const going = run(); await later(100); put('lean/Demo.lean', 'other'); await going
    expect(leanByLabel(at).get('aa111')).toMatchObject({ stage: 'proved', stale: true })
  })
  it('도구가 바뀌면 다시 검사할 때까지 앞의 결과에 다시 확인이 붙는다', async () => {
    approve(); await run()
    put('tools/more.sh', 'x')
    expect(leanByLabel(at).get('aa111')!.stale).toBe(true)
  })
  it('결과 폴더가 링크면 밖에 쓰지 않는다', async () => {
    const outside = path.join(tmp, `result-${n}`)
    fs.mkdirSync(outside); fs.symlinkSync(outside, path.join(at.repo, 'workbench/verification'))
    approve(); await run()
    expect(status().last!.error).toBeTruthy()
    expect(fs.readdirSync(outside)).toEqual([])
  })
})

describe('수정 권한', () => {
  it('기본은 꺼짐. 켜면 그때 보인 폴더만 빌려주고, 설정 파일이 폴더를 바꿔도 넓어지지 않는다', () => {
    expect(status().edit).toEqual({ on: false, dirs: ['lean', 'tools'] })
    expect(lentPlaces(at.configDir, [at])).toEqual([])
    lendEdit(at, status().print)
    const lent = [{ rid: at.rid, repo: at.repo, dirs: ['lean', 'tools'], files: ['workbench/verification.yaml'] }]
    expect(status().edit).toEqual({ on: true, dirs: ['lean', 'tools'] })
    expect(lentPlaces(at.configDir, [at])).toEqual(lent)
    put('notes/a.md', 'x')
    put('workbench/verification.yaml', 'check: [sh, tools/check.sh]\ntools: [tools, notes]\nlean: lean\n')
    expect(lentPlaces(at.configDir, [at])).toEqual(lent)
    lendEdit(at, undefined)
    expect(lentPlaces(at.configDir, [at])).toEqual([])
  })
  it('보는 동안 바뀌었거나 노트가 든 폴더면 켜지 않는다', () => {
    expect(() => lendEdit(at, 'old')).toThrow()
    put('workbench/tools/x.sh', 'x')
    put('workbench/verification.yaml', 'check: [sh, tools/check.sh]\ntools: [tools, workbench/tools]\nlean: lean\n')
    expect(() => lendEdit(at, status().print)).toThrow(/workbench/)
    expect(lentPlaces(at.configDir, [at])).toEqual([])
  })
  it('같은 이름으로 다른 저장소를 등록하면 열리지 않는다', () => {
    lendEdit(at, status().print)
    const other = { ...at, repo: makeRepo(`check-other-${n}`) }
    expect(lentPlaces(at.configDir, [other])).toEqual([])
    expect(checkStatus(other, undefined).edit?.on).not.toBe(true)
  })
  it('점으로 시작하는 폴더는 빌려주지 않는다', () => {
    put('.claude/x.sh', 'x')
    put('workbench/verification.yaml', 'check: [sh, tools/check.sh]\ntools: [tools, .claude]\nlean: lean\n')
    expect(() => lendEdit(at, status().print)).toThrow()
  })
  it('켜도 검사 명령의 허락은 따로다', () => {
    lendEdit(at, status().print)
    expect(status().approval).toBe('none')
  })
})

describe('검증 코드 폴더', () => {
  it('서식을 넣고, 바로 허락할 수 있다. 이미 있으면 건드리지 않는다', () => {
    fs.rmSync(path.join(at.repo, 'workbench/verification.yaml'))
    expect(status()).toMatchObject({ config: 'missing', approval: 'none' })
    makeCheckFolder(at.repo)
    expect(status()).toMatchObject({ config: 'ready', command: ['sh', 'verification/tools/check.sh'], lean: 'verification/lean' })
    approve()
    expect(status().approval).toBe('ok')
    expect(() => makeCheckFolder(at.repo)).toThrow()
  })
})

describe('도는 동안', () => {
  const sleeper = () => tool('sleep 30 & wait')
  it('한 번에 하나만 돌고, 멈추거나 확장을 끄거나 시간이 넘으면 띄운 것까지 멈춘다', async () => {
    sleeper(); approve()
    const first = run()
    expect(status().running).toBeDefined()
    await expect(run()).rejects.toMatchObject({ status: 409 })
    stopCheck(at.rid); await first
    expect(status().running).toBeUndefined()
    expect(status().last!.error).toBeTruthy()
    let on = true
    const second = run({ on: () => on }); on = false; await second
    await run({ limit: 50 })
    expect(leanByLabel(at).size).toBe(0)
  }, 15_000)
  it('앱의 환경 변수를 넘기지 않는다', async () => {
    process.env.RW_TEST_SECRET = 'leak'
    try {
      tool('env; exit 1'); approve(); await run()
      expect(status().last!.error).toContain('RW_CHECK_OUT')
      expect(status().last!.error).not.toContain('leak')
    } finally { delete process.env.RW_TEST_SECRET }
  })
})

describe.skipIf(!!boxBlocked() || process.env.SANDBOX_RUNTIME === '1')('격리', () => {
  it('사본의 .lake와 임시 폴더에만 쓰고, 인터넷 · 앱 설정 · 다른 프로그램에게 시키는 길은 막힌다', async () => {
    fs.mkdirSync(at.configDir, { recursive: true }); fs.writeFileSync(path.join(at.configDir, 'secret'), 'hidden-value')
    const paths = ['lean/Demo.lean', 'tools/new', path.join(at.repo, 'escaped'), path.join(at.configDir, 'verification/checks.json')]
    tool([
      'echo ok > lean/.lake/built && cat lean/.lake/built && echo ok > "$TMPDIR/x" && echo lake-ok',
      ...paths.map((p) => `echo bad 2>&1 > "${p}" && echo escaped-write`),
      `cat "${path.join(at.configDir, 'secret')}"`,
      '/usr/bin/curl -sS -m 3 http://127.0.0.1:9 ; /usr/bin/osascript -e "return 1" && echo apple-event-worked',
      'exit 1',
    ].join('\n'))
    approve(); await run({ box: macBox })
    const said = status().last!.error!
    expect(said).toContain('lake-ok')
    expect(said).toMatch(/Operation not permitted/)
    for (const bad of ['escaped-write', 'hidden-value']) expect(said).not.toContain(bad)
    expect(status().approval).toBe('ok')
  }, 20_000)
})
