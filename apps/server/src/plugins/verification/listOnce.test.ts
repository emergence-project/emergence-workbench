// The verification list does each piece of work once per request: it hashes an evidence file once, and reads the library once however many projects use it
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { VerificationBlock } from '@rw/core/contract/verification'
import { buildApp } from '../../app.js'
import { scanConceptFiles } from '../../conceptFiles.js'
import { fullPrint } from '../../filePrint.js'
import { lineFinder, sharedUses } from '../../noteBlocks.js'
import { makeRepo, tmp, useSampleApp } from '../../testkit.js'

vi.mock('../../filePrint.js', async (orig) => { const m = await orig<typeof import('../../filePrint.js')>(); return { ...m, fullPrint: vi.fn(m.fullPrint) } })
vi.mock('../../conceptFiles.js', async (orig) => { const m = await orig<typeof import('../../conceptFiles.js')>(); return { ...m, scanConceptFiles: vi.fn(m.scanConceptFiles) } })

useSampleApp()

const put = (at: string, text: string) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text) }
const CONCEPT = '---\ntitle: Strong Subadditivity\nsubject: Physics\n---\n# Strong Subadditivity\n\n> [!theorem] SSA\n> $S(AB) + S(BC) \\ge S(B) + S(ABC)$\n<!-- rw-claim: aa111 -->\n'
const USER = '# Facts\n\n![[Strong Subadditivity#^aa111]]\n\n> [!corollary] Mine\n> A corollary.\n> Uses: [[Strong Subadditivity#^aa111]]\n<!-- rw-claim: cc333 -->\n'
const OWN = '# Own\n\n> [!definition] State\n> A density matrix.\n<!-- rw-claim: dd444 -->\n\n> [!lemma] Mine\n> Uses: [[#^dd444]]\n<!-- rw-claim: ee555 -->\n'
const TASK = 'workbench/tasks/2026-12-20-ssa.md'
const task = `---\nformat: 2\ntitle: SSA\nagent: claude-code\ncreated: 2026-12-20\nplan-by: user\nresult-at: "2026-12-21 10:00"\nclaims:\n  - id: C-01\n    statement: The lemma holds\n    block: ee555\n    evidence: [{ kind: run, ref: R1 }]\n---\n\n## 1. 요청과 계획\n\n## 2. 요약\n\n## 3. 과정\n\n## 4. 문제\n\n## 5. 의견\n`

let a: ReturnType<typeof buildApp>, lib = '', own = '', ownRid = ''
const users: string[] = []
const list = async (rid: string) => (await a.inject({ method: 'GET', url: `/api/researches/${rid}/verification` })).json().blocks as VerificationBlock[]

beforeAll(async () => {
  lib = path.join(tmp, 'once-lib')
  const configDir = path.join(tmp, 'config-once')
  put(path.join(lib, 'concepts/strong-subadditivity.md'), CONCEPT)
  put(path.join(configDir, 'config.yaml'), `library: ${lib}\n`)
  a = buildApp({ configDir, agentCommits: false })
  const add = async (p: string) => (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: p } })).json().id as string
  for (const name of ['once-a', 'once-b', 'once-c']) {
    const repo = makeRepo(name)
    put(path.join(repo, 'workbench/notes/facts/note.md'), USER)
    users.push(await add(repo))
  }
  own = makeRepo('once-own')
  put(path.join(own, 'workbench/notes/own/note.md'), OWN)
  put(path.join(own, 'workbench/research.yaml'), 'title: Own\ntask-format: 2\n')
  put(path.join(own, 'code/check.py'), 'print(1)\n')
  put(path.join(own, 'workbench/tasks/2026-12-20-ssa.runs.jsonl'), `${JSON.stringify({ format: 1, id: 'R1', at: '2026-12-21 09:00', agent: 'claude-code', requestId: 'r1', cmd: 'python code/check.py', result: 'ok', in: ['code/check.py'], env: { host: 'mac', locks: [] } })}\n`)
  put(path.join(own, TASK), task)
  ownRid = await add(own)
  await a.inject({ method: 'PUT', url: '/api/plugins/verification', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
})
afterAll(() => a.close())

describe('근거 파일의 해시', () => {
  const hashed = () => vi.mocked(fullPrint).mock.calls.filter(([abs]) => abs === path.join(fs.realpathSync(own), 'code/check.py') || abs === path.join(own, 'code/check.py')).length
  const mine = async () => (await list(ownRid)).find((b) => b.label === 'ee555')!

  it('한 요청에서 근거 파일 하나를 한 번만 해시하고, 파일이 바뀌면 다음 요청이 새 값을 본다', async () => {
    const at = `/api/researches/${ownRid}/tasks/2026-12-20-ssa`
    const marks = (await a.inject({ method: 'GET', url: `${at}/marks` })).json()
    const judged = await a.inject({ method: 'POST', url: `${at}/claims/C-01/verdict`, payload: { verdict: 'approve', seen: marks.claims[0].seen } })
    expect(judged.statusCode, judged.body).toBe(200)
    // A meaning check on record: the list then needs the same file for the verdict's fingerprint and for the meaning check's
    put(path.join(own, 'workbench/verification/meaning/ee555.json'), JSON.stringify({ format: 1, at: '2026-12-22T00:00:00.000Z', agent: 'claude-code', result: 'same', statement: 'S', differences: [], seen: { block: 'old', runs: 'old' } }))

    vi.mocked(fullPrint).mockClear()
    expect(await mine()).toMatchObject({ state: 'approved', meaning: { result: 'same', stale: ['block', 'runs'] } })
    expect(hashed()).toBe(1)

    // Nothing is kept between requests: the next request hashes the file again and sees the change
    put(path.join(own, 'code/check.py'), 'print(2)\n')
    expect((await mine()).state).toBe('recheck')
    expect(hashed()).toBe(2)
    put(path.join(own, 'code/check.py'), 'print(1)\n')
    expect((await mine()).state).toBe('approved')
    expect(hashed()).toBe(3)
  })
})

describe('라이브러리의 목록', () => {
  it('프로젝트 여럿이 라이브러리의 블록을 써도 라이브러리를 한 번만 훑는다', async () => {
    await list('_library')
    vi.mocked(scanConceptFiles).mockClear()
    const [ssa] = await list('_library')
    expect(ssa).toMatchObject({ label: 'aa111', uses: 6 })
    expect(ssa!.usedIn!.map((x) => x.rid).sort()).toEqual([...users].sort())
    expect(vi.mocked(scanConceptFiles).mock.calls.filter(([at]) => at === lib)).toHaveLength(1)
  })

  it('자기 블록만 참조한 프로젝트는 라이브러리를 읽지 않는다', () => {
    const shared = a.registry.library()!, all = vi.fn(() => [])
    expect(sharedUses(shared, a.registry.get(ownRid), all).size).toBe(0)
    expect(all).not.toHaveBeenCalled()
    vi.mocked(scanConceptFiles).mockClear()
    expect(sharedUses(shared, a.registry.get(ownRid)).size).toBe(0)
    expect(vi.mocked(scanConceptFiles)).not.toHaveBeenCalled()
    // A project that uses a library block reads the library, once
    expect([...sharedUses(shared, a.registry.get(users[0]!))]).toEqual([['strong-subadditivity:0', [{ doc: 'workbench/notes/facts/note.md', note: 'facts' }, { doc: 'workbench/notes/facts/note.md', note: 'facts' }]]])
    expect(vi.mocked(scanConceptFiles).mock.calls.filter(([at]) => at === lib)).toHaveLength(1)
  })
})

it('글자 자리의 줄 번호는 앞의 글을 잘라 센 것과 같다', () => {
  for (const body of ['', 'one line', '\n', 'a\nb\n\nc', '\n\nlast\n', 'x\r\ny\n']) {
    const lineAt = lineFinder(body)
    for (let i = 0; i <= body.length + 1; i++) expect([body, i, lineAt(i)]).toEqual([body, i, body.slice(0, i).split('\n').length])
  }
})
