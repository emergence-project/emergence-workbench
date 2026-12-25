// 명세 109: 승인한 주장을 노트에 반영한다. 저장소는 진짜 git 저장소이고(옛 판의 주장 글을 이력에서 찾는다) 에이전트는 부르지 않는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { claimLinks, claimParagraph, markHash, noteSections } from '@rw/core'
import type { EditReview, EditReviewRow } from '@rw/core/contract/agentEdits'
import type { ClaimLinkStates, ClaimNotes, NoteSections } from '@rw/core/contract/claimNotes'
import type { Task, TaskMarks } from '@rw/core/contract/tasks'
import { buildApp } from './app.js'
import { insertParagraphs } from './claimToNote.js'
import { hashOf } from './fsutil.js'
import { fixture } from './testkit.js'

const RID = 'sample-research'; const R = `/api/researches/${RID}`
const AGENT = { 'x-rw-agent': 'claude-code' }
const NOTE = 'workbench/notes/target/note.md'
const BODY = '# 정본\n\n머리 글.\n\n## 결과\n\n결과 글.\n\n### 오차\n\n오차 글.\n\n## 논의\n\n### 오차\n\n논의의 오차.\n'
let tmp: string; let repo: string; let app: ReturnType<typeof buildApp>

const at = (p: string) => path.join(repo, p)
const put = (p: string, text: string) => { fs.mkdirSync(path.dirname(at(p)), { recursive: true }); fs.writeFileSync(at(p), text) }
const note = (file = NOTE) => fs.readFileSync(at(file), 'utf8')
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=R', '-c', 'user.email=r@example.com', ...args], { cwd: repo, stdio: 'pipe' }).toString()
const commit = () => { git('add', '-A', 'workbench/tasks'); git('commit', '-qm', 'tasks') }
const call = (method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>, headers = {}) => app.inject({ method, url, headers, ...(payload ? { payload } : {}) })
const good = async <T>(p: ReturnType<typeof call>): Promise<T> => { const r = await p; expect(r.statusCode, r.body).toBe(200); return r.json() as T }
const report = async (payload: Record<string, unknown>) => (await good<{ taskId: string }>(call('POST', `${R}/task-reports`, payload, AGENT))).taskId
const run = (taskId: string, more = {}) => good(call('POST', `${R}/task-runs`, { taskId, requestId: String(Math.random()), cmd: 'python run.py', result: '0.23', ...more }, AGENT))
const read = async (id: string) => (await good<{ task: Task }>(call('GET', `${R}/tasks/${id}`))).task
const claimOf = async (id: string, cid = 'C-01') => (await read(id)).v2!.claims.find((c) => c.id === cid)!
const markOf = async (id: string, cid = 'C-01') => markHash((await claimOf(id, cid)).mark!)
const judge = async (id: string, verdict = 'approve', cid = 'C-01') => {
  const { seen } = (await good<TaskMarks>(call('GET', `${R}/tasks/${id}/marks`))).claims.find((c) => c.id === cid)!
  await good(call('POST', `${R}/tasks/${id}/claims/${cid}/verdict`, { verdict, seen, ...(verdict === 'send-back' && { reason: '다시' }) }))
}
const update = async (id: string, change: Record<string, unknown>, cid = 'C-01') => report({ taskId: id, baseHash: (await read(id)).v2!.reportHash, claims: { update: [{ id: cid, ...change }] } })
const S1 = 'L=32에서 지수가 0.23이다'
/** 실행 R1이 낸 파일이 근거인 승인한 주장 하나 */
const approved = async (o: { out?: string[]; title?: string } = {}) => {
  const id = await report({ title: o.title ?? '지수 맞춤', slug: 'fit', summary: '결론', claims: { add: [{ statement: S1, condition: 'L ≤ 32', evidence: [] }] } })
  await run(id, { out: o.out ?? ['results/tracked.csv'] })
  await update(id, { evidence: [{ kind: 'run', ref: 'R1' }] })
  await judge(id)
  return id
}
const toNote = async (id: string, more: Record<string, unknown> = {}, headers = {}) => call('POST', `${R}/tasks/${id}/to-note`, { file: NOTE, baseHash: hashOf(note()), claims: more.claims ?? [{ id: 'C-01', mark: await markOf(id) }], ...more }, headers)
const again = async (id: string, more: Record<string, unknown> = {}) => call('POST', `${R}/tasks/${id}/to-note-again`, { file: NOTE, baseHash: hashOf(note()), claim: { id: 'C-01', mark: await markOf(id) }, ...more })
const states = async (file = NOTE) => (await good<ClaimLinkStates>(call('GET', `${R}/note-claims?file=${encodeURIComponent(file)}`))).links
const notesOf = async (id: string) => (await good<ClaimNotes>(call('GET', `${R}/tasks/${id}/notes`))).notes
const reviews = async () => (await good<{ reviews: EditReviewRow[] }>(call('GET', `/api/agent-edits?scope=${RID}`))).reviews
const review = async (key: string) => (await good<{ review: EditReview | null }>(call('GET', `/api/agent-edits/review?key=${encodeURIComponent(key)}`))).review
const first = async (id: string) => claimParagraph('지수 맞춤', await claimOf(id), { task: id, claim: 'C-01', mark: await markOf(id) }, 'ko')

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-claim-note-'))
  repo = path.join(tmp, RID)
  fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
  put('workbench/research.yaml', `${fs.readFileSync(at('workbench/research.yaml'), 'utf8').trimEnd()}\ntask-format: 2\n`)
  put('.gitignore', 'data-space/\n')
  put('results/tracked.csv', 'L,eta\n32,0.23\n')
  put(NOTE, BODY)
  execFileSync('git', ['init', '-q', '-b', 'main', repo])
  git('add', '.'); git('commit', '-qm', 'init')
  app = buildApp({ configDir: path.join(tmp, 'config'), agentCommits: false })
  await good(call('POST', '/api/researches', { path: repo }))
})
afterAll(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })
beforeEach(() => {
  for (const d of ['workbench/tasks', 'data-space', 'workbench/notes/other', 'workbench/notes/moved']) fs.rmSync(at(d), { recursive: true, force: true })
  for (const f of fs.readdirSync(path.join(tmp, 'config'))) if (/agent-edits/.test(f)) fs.rmSync(path.join(tmp, 'config', f), { recursive: true, force: true })
  fs.rmSync(at('workbench/notes/target'), { recursive: true, force: true })
  put('results/tracked.csv', 'L,eta\n32,0.23\n'); put(NOTE, BODY)
})

describe('절과 넣는 자리 (C2)', () => {
  const put1 = (text: string, section?: number) => insertParagraphs(text, section, ['새 문단 [t · C-01](../tasks/2026-12-22-a.md#claim=C-01&mark=' + 'a'.repeat(64) + ')'])
  it('같은 제목은 상위 절 경로로 가르고 코드 안의 # 줄은 제목이 아니다', () => {
    expect(noteSections(BODY).map((s) => s.path)).toEqual(['정본', '정본 › 결과', '정본 › 결과 › 오차', '정본 › 논의', '정본 › 논의 › 오차'])
    expect(noteSections('```\n# x\n```\n\n# `y`\n').map((s) => s.path)).toEqual(['`y`'])
  })
  it('고른 절의 끝(다음 같은 단계 또는 상위 제목 바로 앞)에 넣고 있던 글은 바이트까지 그대로다', () => {
    for (const [section, next] of [[1, '## 논의'], [2, '## 논의'], [4, undefined], [undefined, undefined]] as const) for (const text of [BODY, BODY.trimEnd(), BODY.replaceAll('\n', '\r\n')]) {
      const got = put1(text, section)
      const from = got.indexOf('새 문단'), pos = next ? text.indexOf(next) : text.length
      expect(got.startsWith(text.slice(0, pos))).toBe(true)
      expect(got.endsWith(text.slice(pos))).toBe(true)
      expect(got.slice(pos, from)).toMatch(/^[\r\n]*$/)
      if (next) expect(got.slice(from)).toMatch(/^새 문단[^\n]*\r?\n\r?\n## 논의/)
    }
  })
  it('없는 절은 404, 닫지 않은 코드 울타리 안이면 거절한다', () => {
    expect(() => put1(BODY, 9)).toThrow('절')
    expect(() => put1('글\n\n```\n코드\n')).toThrow('코드')
  })
})

describe('넣기 (C1 · C2 · C5 · C6)', () => {
  it('주장마다 문단 하나를 고른 절 끝에 넣고 수정 검토에 올린다. 출처는 이번 검토에 걸린 문단의 링크만이다', async () => {
    const id = await approved()
    put(NOTE, `${BODY}\n손으로 쓴 글 [다른 작업 · C-09](../tasks/2026-01-01-old.md#claim=C-09&mark=${'b'.repeat(64)})\n`)
    const kept = note()
    const s = await good<NoteSections>(call('GET', `${R}/note-sections?file=${encodeURIComponent(NOTE)}`))
    expect(s.hash).toBe(hashOf(kept))
    const { key } = await good<{ key: string }>(toNote(id, { section: s.sections.find((x) => x.path === '정본 › 결과')!.at }))
    const text = await first(id)
    expect(text).toMatch(/^L=32에서 지수가 0\.23이다 \(조건: L ≤ 32\) \[지수 맞춤 · C-01\]\(\.\.\/tasks\//)
    expect(note()).toBe(kept.replace('## 논의', `${text}\n\n## 논의`))
    const [row] = await reviews()
    expect(row).toMatchObject({ key, changes: 1, sources: [{ task: id, claim: 'C-01', mark: await markOf(id) }] })
    expect((await review(key))!.hunks).toMatchObject([{ base: '', current: text }])
    expect(await notesOf(id)).toEqual([{ claim: 'C-01', file: NOTE, title: expect.any(String), mark: await markOf(id), hash: hashOf(note()), line: note().slice(0, note().indexOf(text)).split('\n').length, reviewing: true }])
  })
  it('승인한 주장 여럿을 한 번에 넣는다', async () => {
    const id = await report({ title: '여럿', slug: 'many', summary: 's', claims: { add: ['가', '나'].map((statement) => ({ statement, evidence: [{ kind: 'reason', note: 'n' }] })) } })
    await judge(id); await judge(id, 'approve', 'C-02')
    await good(toNote(id, { claims: [{ id: 'C-01', mark: await markOf(id) }, { id: 'C-02', mark: await markOf(id, 'C-02') }] }))
    expect(claimLinks(note()).map((l) => l.claim)).toEqual(['C-01', 'C-02'])
    expect((await reviews())[0]).toMatchObject({ changes: 2 })
  })
  it('사용자만 한다: 에이전트 연결의 요청은 403이고 아무것도 쓰지 않는다', async () => {
    const id = await approved()
    expect((await toNote(id, {}, AGENT)).statusCode).toBe(403)
    expect((await call('POST', `${R}/tasks/${id}/to-note-again`, { file: NOTE, baseHash: hashOf(note()), claim: { id: 'C-01', mark: await markOf(id) } }, AGENT)).statusCode).toBe(403)
    expect(note()).toBe(BODY)
  })
  it('확인된 노트에도 넣고, 잠근 노트 · LaTeX 노트 · 없는 노트에는 넣지 않는다', async () => {
    const id = await approved()
    put('workbench/notes/target/note.yaml', 'state: done\n')
    await good(toNote(id))
    put(NOTE, BODY); put('workbench/notes/target/note.yaml', 'locked: true\n')
    expect((await toNote(id)).statusCode).toBe(423)
    const tex = 'workbench/notes/kempe-chains/main.tex'
    expect((await toNote(id, { file: tex, baseHash: hashOf(note(tex)) })).statusCode).toBe(400)
    expect((await toNote(id, { file: 'workbench/tasks/x.md' })).statusCode).toBe(404)
    expect(note()).toBe(BODY)
  })
  it('노트가 그사이 바뀌었으면 409이고, 주장 하나라도 어긋나면 아무것도 쓰지 않는다', async () => {
    const id = await approved()
    const old = hashOf(note()); put(NOTE, `${BODY}\n그사이 쓴 글\n`); const kept = note()
    expect((await toNote(id, { baseHash: old })).statusCode).toBe(409)
    await report({ taskId: id, baseHash: (await read(id)).v2!.reportHash, claims: { add: [{ statement: '승인 전', evidence: [] }] } })
    const both = [{ id: 'C-01', mark: await markOf(id) }, { id: 'C-02', mark: 'c'.repeat(64) }]
    expect((await toNote(id, { claims: both })).statusCode).toBe(409)
    expect((await toNote(id, { claims: [{ id: 'C-01', mark: 'c'.repeat(64) }] })).statusCode).toBe(409)
    expect(note()).toBe(kept)
    expect(await reviews()).toEqual([])
  })
  it('같은 노트에 같은 판은 다시 넣지 않고, 다른 노트에는 넣는다', async () => {
    const id = await approved()
    await good(toNote(id)); const kept = note()
    expect((await toNote(id)).statusCode).toBe(409)
    expect(note()).toBe(kept)
    const other = 'workbench/notes/other/note.md'; put(other, '# 다른 노트\n')
    await good(toNote(id, { file: other, baseHash: hashOf(note(other)) }))
    expect((await notesOf(id)).map((n) => n.file).sort()).toEqual([other, NOTE])
  })
})

describe('막는 경우 (C4)', () => {
  const refuses = async (id: string, why: string | RegExp, mark?: string) => {
    const r = await toNote(id, mark ? { claims: [{ id: 'C-01', mark }] } : {})
    expect([r.statusCode, r.json().error]).toEqual([409, expect.stringMatching(why)])
    expect(note()).toBe(BODY)
  }
  it('승인 전 · 멈춤 · 폐기 · 의견을 보낸 주장', async () => {
    const id = await approved()
    for (const [v, why] of [['pause', '승인한 주장이 아닙니다'], ['discard', '폐기한'], ['send-back', '승인한 주장이 아닙니다']] as const) { await judge(id, v); await refuses(id, why) }
    const fresh = await report({ title: '새 작업', slug: 'fresh', summary: 's', claims: { add: [{ statement: 'x', evidence: [] }] } })
    await refuses(fresh, '승인한 주장이 아닙니다', 'c'.repeat(64))
  })
  it('재확인 필요: 근거 파일이 바뀜', async () => {
    const id = await approved(); put('results/tracked.csv', 'other\n')
    await refuses(id, '재확인이 필요')
  })
  it('검산 불일치(명세 110): 다시 판정하기 전까지 막고, 뒤의 일치가 풀지 않는다', async () => {
    const id = await approved(), check = (result: string) => run(id, { checks: { taskId: id, runId: 'R1', result, criterion: 'atol 0.01', diff: '0.2' } })
    await check('mismatch')
    await refuses(id, '재확인이 필요')
    await check('match')
    await refuses(id, '재확인이 필요')
    await judge(id)
    expect((await toNote(id)).statusCode).toBe(200)
  })
  it('비교 못 함: 이 기기에 파일 없음', async () => {
    put('data-space/raw.bin', 'raw')
    const id = await approved({ out: ['data-space/raw.bin'] }); fs.rmSync(at('data-space/raw.bin'))
    await refuses(id, '비교하지 못')
  })
  it('닫은 작업에서 근거가 바뀜', async () => {
    const id = await approved()
    await good(call('POST', `${R}/tasks/${id}/close`, { kind: 'pause' }))
    put('results/tracked.csv', 'other\n')
    await refuses(id, '재확인이 필요')
  })
  it('다른 주장으로 바뀐 주장', async () => {
    const id = await approved(); const file = at(`workbench/tasks/${id}.md`)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('    statement:', '    replaced-by: C-02\n    statement:'))
    await refuses(id, '다른 주장으로 바뀌')
  })
  it('막지 않는 경우: 근거의 사실 태그(실행 뒤 파일이 바뀜)가 있어도 그 파일로 승인했으면 넣는다', async () => {
    const id = await report({ title: '지수 맞춤', slug: 'fit', summary: 's', claims: { add: [{ statement: S1, evidence: [] }] } })
    await run(id, { out: ['results/tracked.csv'] }); put('results/tracked.csv', 'after run\n')
    await update(id, { evidence: [{ kind: 'run', ref: 'R1' }] }); await judge(id)
    await good(toNote(id))
  })
})

describe('다시 반영 (C7)', () => {
  it('넣은 그대로인 문단은 새 판의 문단으로 바꾸고 수정 검토에 올린다 (옛 글은 git 이력에서 찾는다)', async () => {
    const id = await approved(); await good(toNote(id)); const old = await first(id)
    commit()
    await update(id, { statement: 'L=64에서 지수가 0.25이다' }); await judge(id)
    expect((await notesOf(id))[0]).toMatchObject({ again: 'paragraph' })
    await good(again(id))
    expect(note()).toBe(`${BODY}\n${await first(id)}\n`)
    expect(note()).toContain('L=64'); expect(note()).not.toContain(old)
    expect((await notesOf(id))[0]).toEqual(expect.not.objectContaining({ again: expect.anything() }))
    expect((await reviews())[0]!.sources).toEqual([{ task: id, claim: 'C-01', mark: await markOf(id) }])
  })
  it('근거만 바뀌어 다시 승인했으면 커밋한 이력이 없어도 넣은 그대로인 것을 안다', async () => {
    const id = await approved(); await good(toNote(id)); const old = await markOf(id)
    put('results/tracked.csv', 'new\n'); await judge(id)
    expect(await markOf(id)).not.toBe(old)
    expect((await notesOf(id))[0]).toMatchObject({ again: 'paragraph' })
    await good(again(id))
    expect(note()).toBe(`${BODY}\n${await first(id)}\n`)
  })
  it('사용자가 다듬은 글은 그대로 두고 링크의 지문만 바꾼다', async () => {
    const id = await approved(); await good(toNote(id)); const old = await markOf(id)
    put(NOTE, note().replace('L=32에서', '우리는 L=32에서')); const kept = note()
    commit(); await update(id, { statement: 'L=64에서 지수가 0.25이다' }); await judge(id)
    expect((await notesOf(id))[0]).toMatchObject({ again: 'link' })
    await good(again(id))
    expect(note()).toBe(kept.replace(old, await markOf(id)))
  })
  it('옛 글을 이력에서 찾지 못하면 손댄 글로 보고 문장을 바꾸지 않는다', async () => {
    const id = await approved(); await good(toNote(id)); const kept = note(); const old = await markOf(id)
    await update(id, { statement: '커밋 전에 바뀐 문장' }); await judge(id)
    expect((await notesOf(id))[0]).toMatchObject({ again: 'link' })
    await good(again(id))
    expect(note()).toBe(kept.replace(old, await markOf(id)))
  })
  it('손으로 쓴 여러 문단 · 목록의 링크는 지문만 바꾸고, 코드 안의 것은 건드리지 않는다', async () => {
    const id = await approved(); const old = await markOf(id)
    const link = `[지수 맞춤 · C-01](../tasks/${id}.md#claim=C-01&mark=${old})`
    put(NOTE, `${BODY}\n첫 문단.\n\n둘째 문단 ${link}.\n\n- 하나 ${link}\n- 둘\n\n\`\`\`\n${link}\n\`\`\`\n`); const kept = note()
    put('results/tracked.csv', 'new\n'); await judge(id)
    await good(again(id))
    const [head, code] = kept.split('```')
    expect(note()).toBe(`${head!.replaceAll(old, await markOf(id))}\`\`\`${code}\`\`\`\n`)
  })
  it('쓰기 직전 확인(C5)도 같다: 노트가 바뀌었거나 재확인이 필요하면 쓰지 않고, 바꿀 링크가 없으면 409', async () => {
    const id = await approved(); await good(toNote(id)); const kept = note()
    expect((await again(id)).statusCode).toBe(409)
    put('results/tracked.csv', 'new\n'); expect((await again(id)).statusCode).toBe(409)
    await judge(id)
    expect((await again(id, { baseHash: hashOf(BODY) })).statusCode).toBe(409)
    expect(note()).toBe(kept)
  })
})

describe('노트의 출처 상태 (C8)와 표시의 계산 (C3 · C9)', () => {
  it('같음 · 재확인 필요 · 앞 판 · 폐기됨 · 출처 확인 불가 · 비교 못 함을 가르고 노트 글을 바꾸지 않는다', async () => {
    put('data-space/raw.bin', 'raw')
    const id = await approved({ out: ['data-space/raw.bin', 'results/tracked.csv'] }); await good(toNote(id)); const kept = note()
    const one = async () => (await states())[0]!.state
    expect(await one()).toBe('ok')
    fs.rmSync(at('data-space/raw.bin')); expect(await one()).toBe('unable'); put('data-space/raw.bin', 'raw')
    put('results/tracked.csv', 'new\n'); expect(await one()).toBe('recheck')
    await judge(id); expect(await one()).toBe('old')
    await judge(id, 'discard'); expect(await one()).toBe('dropped')
    fs.rmSync(at('workbench/tasks'), { recursive: true }); expect(await one()).toBe('gone')
    expect(note()).toBe(kept)
  })
  it('바뀐 주장이면 새 주장의 id를 알린다', async () => {
    const id = await approved(); await good(toNote(id)); const file = at(`workbench/tasks/${id}.md`)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('    statement:', '    replaced-by: C-05\n    statement:'))
    expect(await states()).toMatchObject([{ state: 'replaced', by: 'C-05' }])
  })
  it('손으로 붙인 링크도 반영으로 세고, 링크를 지우거나 되돌리면 표시만 사라진다', async () => {
    const id = await approved()
    put(NOTE, `${BODY}\n손으로 쓴 글 [지수 맞춤 · C-01](../tasks/${id}.md#claim=C-01&mark=${await markOf(id)})\n`)
    expect(await notesOf(id)).toMatchObject([{ claim: 'C-01', reviewing: false }])
    put(NOTE, BODY); expect(await notesOf(id)).toEqual([])
    const { key } = await good<{ key: string }>(toNote(id))
    const rv = (await review(key))!
    await good(call('POST', '/api/agent-edits/review', { key, hash: rv.hash, hunk: rv.hunks[0]!.id, action: 'revert' }))
    expect(note().trimEnd()).toBe(BODY.trimEnd())
    expect(await notesOf(id)).toEqual([])
    expect((await claimOf(id)).verdict).toBe('approve')
  })
  it('노트의 자리가 바뀌어도 다시 계산한다', async () => {
    const id = await approved(); await good(toNote(id))
    fs.renameSync(at('workbench/notes/target'), at('workbench/notes/moved'))
    expect((await notesOf(id)).map((n) => n.file)).toEqual(['workbench/notes/moved/note.md'])
  })
})
