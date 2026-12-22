// 기계 검증 확장의 목록 (명세 123): 노트의 블록과 작업의 주장에서 읽을 때마다 만든다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { VerificationBlock } from '@rw/core/contract/verification'
import { buildApp } from '../../app.js'
import { makeRepo, tmp, useSampleApp } from '../../testkit.js'
import { Workbench } from '../../workbench.js'
import { blameTimes, verificationList } from './index.js'

useSampleApp()

const NOTE = 'workbench/notes/facts/note.md', TASK = 'workbench/tasks/2026-12-20-ssa.md'
let a: ReturnType<typeof buildApp>, R = '', proj = ''
const put = (rel: string, text: string) => { const f = path.join(proj, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
const get = () => a.inject({ method: 'GET', url: `${R}/verification` })
const list = async () => (await get()).json().blocks as VerificationBlock[]
const task = (claim: string) => put(TASK, `---\nformat: 2\ntitle: SSA\nagent: claude-code\ncreated: 2026-12-20\nplan-by: user\nresult-at: "2026-12-21 10:00"\nclaims:\n  - id: C-01\n    statement: SSA holds\n${claim}---\n\n## 1. 목표 · 끝낼 조건 · 계획\n\n## 2. 결론\n\n## 3. 과정\n\n## 4. 남은 문제 · 다음 일\n\n## 5. 사용자 의견\n`)
const install = (installed: boolean) => a.inject({ method: 'PUT', url: '/api/plugins/verification', payload: { installed } })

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
