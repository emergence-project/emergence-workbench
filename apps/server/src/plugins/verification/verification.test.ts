// 기계 검증 확장의 목록 (명세 123): 노트의 블록과 작업의 주장에서 읽을 때마다 만든다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ClaimMarks } from '@rw/core/contract/tasks'
import type { VerificationBlock } from '@rw/core/contract/verification'
import { buildApp } from '../../app.js'
import { invalidateProjects } from '../../projectReadCache.js'
import { makeRepo, tmp, useSampleApp } from '../../testkit.js'
import { Workbench } from '../../workbench.js'
import { createMcpServer } from '../../mcp.js'
import { registeredTools } from '../../mcpResearchWrites.js'
import { verificationPlugin } from './index.js'
import { blameTimes, verificationList } from './list.js'
import { CHECK_INSTRUCTIONS } from './mcp.js'

useSampleApp()

const NOTE = 'workbench/notes/facts/note.md', TASK = 'workbench/tasks/2026-12-20-ssa.md'
let a: ReturnType<typeof buildApp>, R = '', proj = ''
const put = (rel: string, text: string) => { const f = path.join(proj, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
const get = () => a.inject({ method: 'GET', url: `${R}/verification` })
const list = async () => (await get()).json().blocks as VerificationBlock[]
const task = (claim: string) => put(TASK, `---\nformat: 2\ntitle: SSA\nagent: claude-code\ncreated: 2026-12-20\nplan-by: user\nresult-at: "2026-12-21 10:00"\nclaims:\n  - id: C-01\n    statement: SSA holds\n${claim}---\n\n## 1. 목표 · 완료 조건 · 계획\n\n## 2. 결론\n\n## 3. 과정\n\n## 4. 남은 문제 · 다음 일\n\n## 5. 사용자 의견\n`)
const install = (installed: boolean) => a.inject({ method: 'PUT', url: '/api/plugins/verification', headers: { 'x-rw-screen': '1' }, payload: { installed } })

beforeAll(async () => {
  proj = makeRepo('verification')
  put(NOTE, '# Facts\n\n> [!theorem] SSA\n> $S(AB) \\ge S(B)$\n> #entropy\n<!-- rw-claim: aa111 -->\n\n> [!lemma] Local\n> No label.\n')
  put('workbench/research.yaml', 'title: Verification\n')
  a = buildApp({ configDir: path.join(tmp, 'config-verification') })
  R = `/api/researches/${(await a.inject({ method: 'POST', url: '/api/researches', payload: { path: proj } })).json().id}`
  await install(true)
})

describe('기계 검증 목록', () => {
  it('맡긴 적이 없는 블록도 빠짐없이 검증 전으로 준다', async () => {
    expect((await list()).map((b) => [b.title, b.state, b.claim, b.at > 0])).toEqual([['SSA', 'none', undefined, true], ['Local', 'none', undefined, true]])
  })

  it('이름표로 가리킨 주장에서 상태를 읽고, 다른 블록은 그대로 둔다', async () => {
    task('    block: aa111\n    evidence: [{ kind: run, ref: R1 }]\n')
    expect((await list()).map((b) => [b.state, b.claim])).toEqual([['judge', { task: '2026-12-20-ssa', id: 'C-01' }], ['none', undefined]])
    task('    block: aa111\n    negative: true\n    evidence: [{ kind: run, ref: R1 }]\n')
    expect((await list())[0]!.state).toBe('counterexample')
    task('    block: aa111\n    evidence: []\n')
    expect((await list())[0]!.state).toBe('checking')
  })

  it('확장을 끄면 막히고, 다시 켜면 앞의 상태가 그대로다. 파일은 바뀌지 않는다', async () => {
    const files = () => [NOTE, TASK].map((f) => fs.readFileSync(path.join(proj, f), 'utf8'))
    const before = files()
    await install(false)
    expect((await get()).statusCode).toBe(404)
    await install(true)
    expect((await list())[0]!.state).toBe('checking')
    expect(files()).toEqual(before)
  })

  it('새 주장으로 바꾸면 블록이 새 주장을 따라간다', async () => {
    const hash = (await a.inject({ method: 'GET', url: `${R}/tasks/2026-12-20-ssa` })).json().hash
    const r = await a.inject({ method: 'POST', url: `${R}/task-reports`, headers: { 'x-rw-agent': 'claude-code' }, payload: { taskId: '2026-12-20-ssa', baseHash: hash, claims: { add: [{ statement: 'SSA, again', replaces: 'C-01', evidence: [{ kind: 'reason', note: 'step 1' }] }] } } })
    expect(r.statusCode, r.body).toBe(200)
    expect((await list())[0]).toMatchObject({ state: 'judge', claim: { id: 'C-02' } })
  })
})

it('태그와 이름이 같은 개념노트가 있으면 그 제목과 다른 이름을 함께 준다', async () => {
  const concepts = { resolve: (name: string) => (name === 'entropy' ? { title: 'Entropy', aliases: ['엔트로피'] } : null) }
  expect((await verificationList(new Workbench(path.join(proj, 'workbench')), undefined, concepts)).tagNames).toEqual({ entropy: ['Entropy', '엔트로피'] })
  expect((await get()).json().tagNames).toEqual({})
})

it('바뀐 날은 그 블록의 줄만 본다. 커밋하지 않은 줄은 파일을 고친 때다', async () => {
  const git = (...args: string[]) => execFileSync('git', ['-C', proj, '-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { env: { ...process.env, GIT_AUTHOR_DATE: '2026-12-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-12-01T00:00:00Z' } })
  fs.rmSync(path.join(proj, '.git'), { recursive: true, force: true })
  git('init', '-q'); git('add', NOTE); git('commit', '-qm', 'note')
  const text = fs.readFileSync(path.join(proj, NOTE), 'utf8')
  put(NOTE, text.replace('No label.', 'Edited.'))
  const [ssa, local] = await list()
  expect(local!.at).toBeGreaterThan(Date.parse('2026-12-02'))
  // SSA의 글은 12/1, 상태는 보고한 때다: 옆 블록을 고쳐도 오늘로 바뀌지 않는다
  expect(ssa!.at).not.toBe(local!.at)
  expect(blameTimes(`${'a'.repeat(40)} 1 1 1\nauthor-time 100\n\tx\n${'0'.repeat(40)} 2 2 1\nauthor-time 200\n\ty\n`, 7)).toEqual([undefined, 100000, 7])
})

describe('승인한 뒤 블록이 바뀌면 다시 확인 (C6)', () => {
  const T2 = 'workbench/tasks/2026-12-21-chain.md', id = '2026-12-21-chain', N2 = 'workbench/notes/chain/note.md'
  /** 화면의 목록은 노트를 잠깐 캐시한다: 앱에서는 파일 알림이 비운다 */
  const fresh = () => invalidateProjects(a.registry)
  const write = (o: { lemma?: string; def?: string; base?: string; uses?: string; title?: string } = {}) => put(N2, `# Chain

> [!lemma] ${o.title ?? 'Main'}
> ${o.lemma ?? 'Main text.'}
> Uses: ${o.uses ?? '[[#^dd222]], [[#^ll333]]'}
<!-- rw-claim: mm111 -->

> [!definition] Middle
> ${o.def ?? 'Middle text.'}
> Uses: [[#^bb444]]
<!-- rw-claim: dd222 -->

> [!lemma] Helper
> Helper text.
> Uses: [[#^hh555]]
<!-- rw-claim: ll333 -->

> [!definition] Base
> ${o.base ?? 'Base text.'}
<!-- rw-claim: bb444 -->

> [!lemma] Far
> Far text.
<!-- rw-claim: hh555 -->
`)
  const marks = async () => (fresh(), await a.inject({ method: 'GET', url: `${R}/tasks/${id}/marks` })).json().claims[0] as ClaimMarks
  const main = async () => (fresh(), await list()).find((b) => b.label === 'mm111')!.state
  const changed = async () => (await marks()).items.filter((i) => i.now === 'changed').map((i) => i.text)
  const approve = async () => {
    const r = await a.inject({ method: 'POST', url: `${R}/tasks/${id}/claims/C-01/verdict`, payload: { verdict: 'approve', seen: (await marks()).seen } })
    expect(r.statusCode, r.body).toBe(200)
  }
  beforeAll(async () => {
    put('workbench/research.yaml', 'title: Verification\ntask-format: 2\n')
    write()
    put(T2, `---\nformat: 2\ntitle: Chain\nagent: claude-code\ncreated: 2026-12-21\nplan-by: user\nresult-at: "2026-12-21 10:00"\nclaims:\n  - { id: C-01, statement: Main text., block: mm111, evidence: [{ kind: reason, note: step }] }\n---\n\n## 1. 목표 · 완료 조건 · 계획\n\n## 2. 결론\n\n## 3. 과정\n\n## 4. 남은 문제 · 다음 일\n\n## 5. 사용자 의견\n`)
    await approve()
  })

  it('그대로면 승인이고, 블록의 글을 고치면 다시 확인이다. 되돌리면 승인으로 돌아온다', async () => {
    expect(await main()).toBe('approved')
    write({ lemma: 'Main text, but stronger.' })
    expect(await main()).toBe('recheck')
    expect(await changed()).toEqual(['블록의 글이 바뀜'])
    write()
    expect(await main()).toBe('approved')
  })
  it('제목 · 빈칸 · 참조 줄만 고친 것은 바뀐 것이 아니다', async () => {
    write({ title: 'Renamed', lemma: 'Main   text.', uses: '[[#^dd222]]' })
    expect(await main()).toBe('approved')
  })
  it('참조한 블록과, 거기서 정의로 이어지는 블록이 바뀌면 다시 확인이다', async () => {
    write({ def: 'Another middle.' })
    expect(await main()).toBe('recheck')
    expect(await changed()).toEqual(['참조한 Definition (Middle)가 바뀜'])
    write({ base: 'Another base.' })
    expect(await changed()).toEqual(['참조한 Definition (Base)가 바뀜'])
  })
  it('참조한 정리가 증명에만 쓰는 정리는 보지 않는다', async () => {
    write()
    put(N2, fs.readFileSync(path.join(proj, N2), 'utf8').replace('Far text.', 'Changed far text.'))
    expect(await main()).toBe('approved')
  })
  it('참조한 블록을 지우면 다시 확인이고, 다시 승인하면 풀린다', async () => {
    write()
    put(N2, fs.readFileSync(path.join(proj, N2), 'utf8').replace('<!-- rw-claim: ll333 -->\n', ''))
    expect(await main()).toBe('recheck')
    await approve()
    expect(await main()).toBe('approved')
  })
  it('승인한 때의 글을 노트의 git 이력에서 찾아 준다. 커밋한 적이 없으면 못 찾았다고 한다', async () => {
    const git = (...args: string[]) => execFileSync('git', ['-C', proj, '-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args])
    const approved = async () => (fresh(), await a.inject({ method: 'GET', url: `${R}/verification/approved?task=${id}&claim=C-01` })).json().blocks
    write({ lemma: 'Approved,  text $x$.' })
    git('add', N2); git('commit', '-qm', 'approved')
    await approve()
    expect(await approved()).toEqual([])
    write({ lemma: 'In between.' })
    git('commit', '-qam', 'later')
    write({ lemma: 'Now.', base: 'New base.' })
    // 고친 것만: 바로 참조하지 않은 정의도 넣고, 그 블록의 이름표로 가른다
    expect(await approved()).toEqual([{ label: 'mm111', body: 'Approved,  text $x$.' }, { label: 'bb444', body: 'Base text.' }])
    write({ lemma: 'Never committed.' })
    await approve()
    write({ lemma: 'Now.' })
    expect(await approved()).toEqual([{ label: 'mm111' }])
    write()
    await approve()
  })
  it('없는 작업이나 주장이면 404', async () => {
    for (const q of ['task=2026-12-21-none&claim=C-01', `task=${id}&claim=C-09`]) expect((await a.inject({ method: 'GET', url: `${R}/verification/approved?${q}` })).statusCode).toBe(404)
    expect((await a.inject({ method: 'GET', url: `${R}/verification/approved` })).statusCode).toBe(400)
  })
  it('판정은 캐시가 아니라 지금 노트를 본다: 화면이 본 글과 다르면 거절한다', async () => {
    write()
    const seen = (await marks()).seen
    write({ lemma: 'Changed under the cache.' })
    const r = await a.inject({ method: 'POST', url: `${R}/tasks/${id}/claims/C-01/verdict`, payload: { verdict: 'approve', seen } })
    expect(r.statusCode).toBe(409)
    write()
  })
  it('블록을 적지 않은 옛 지문은 바뀜이 아니라 비교 못 함이다', async () => {
    const f = path.join(proj, T2)
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/^( *)more:\n(?:\1  .*\n)+/m, '$1more: []\n'))
    expect(await main()).toBe('approved')
    expect((await marks()).result).toBe('unable')
  })
})

describe('검사 명령의 API (C5 · C7)', () => {
  const at = (what = '') => `${R}/verification/check${what}`
  const post = (what: string, payload: object = {}, agent?: string) => a.inject({ method: 'POST', url: at(what), payload, headers: agent ? { 'x-rw-agent': agent } : {} })
  it('에이전트는 허락하거나 폴더를 만들지 못하고, 허락 전에는 검사를 시작하지 못한다', async () => {
    expect((await post('/folder', {}, 'claude-code')).statusCode).toBe(403)
    const made = await post('/folder')
    expect(made.statusCode, made.body).toBe(200)
    const { print } = made.json()
    for (const what of ['/approve', '/revoke', '/lend', '/unlend']) expect((await post(what, { print }, 'claude-code')).statusCode).toBe(403)
    expect((await post('/run', {}, 'claude-code')).statusCode).not.toBe(200)
    expect((await post('/approve', { print: 'other' })).statusCode).toBe(409)
    expect((await post('/approve', { print })).json().approval).toBe('ok')
    expect((await post('/revoke')).json().approval).toBe('none')
  })
  it('확장을 끄면 막힌다', async () => {
    await install(false)
    expect((await a.inject({ method: 'GET', url: at() })).statusCode).toBe(404)
    await install(true)
  })
})

it('에이전트 안내에 적은 도구는 켰을 때 모두 있고, 허락하는 도구는 없다', () => {
  const names = registeredTools(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', plugins: [verificationPlugin] })).map((x) => x.name)
  for (const w of [...CHECK_INSTRUCTIONS.matchAll(/verification_[a-z]+/g)]) expect(names).toContain(w[0])
  expect(names.filter((x) => x.startsWith('verification_')).sort()).toEqual(['verification_check', 'verification_find', 'verification_material', 'verification_meaning', 'verification_result'])
})
