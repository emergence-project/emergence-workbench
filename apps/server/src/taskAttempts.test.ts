// 명세 180 PR 1 (C1 · C2): 시도 기록과 작업의 새 칸을 읽는다. 없는 옛 작업은 그대로다.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { taskIdFor } from './taskId.js'
import { classify } from './watcher.js'
import { app, R, repo, useSampleApp } from './testkit.js'
import { Workbench } from './workbench.js'

useSampleApp()

const dir = () => path.join(repo, 'workbench/tasks')
const ID = '2026-12-30-spacing'
const BODY = ['', '## 1. 목표', '', '간격을 정한다.', '', '## 2. 결론', '', '## 3. 과정', '', '## 4. 남은 일', '', '## 5. 의견', ''].join('\n')
const write = (front: string) => { const s = `---\nformat: 2\ntitle: 간격\nplan-by: user\n${front}---\n${BODY}`; fs.writeFileSync(path.join(dir(), `${ID}.md`), s); return s }
const log = (...lines: unknown[]) => fs.writeFileSync(path.join(dir(), `${ID}.attempts.jsonl`), lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n')
const get = async (url: string) => (await app.inject({ method: 'GET', url: `${R}${url}` }))
const task = async () => { const all = (await get('/tasks')).json().tasks as { id: string; readOnly?: unknown; v2?: Record<string, unknown> }[]; return all.find((t) => t.id === ID)! }
const start = (id: string, more: object = {}) => ({ format: 1, kind: 'start', at: '2026-12-30 10:00', id, title: `시도 ${id}`, method: '고른 격자', why: '기준을 잡는다', expect: '오차가 준다', ...more })
beforeEach(() => { fs.rmSync(dir(), { recursive: true, force: true }); fs.mkdirSync(dir(), { recursive: true }) })

describe('작업의 새 칸', () => {
  it('C1 · 새 칸이 없는 작업은 새 값이 없고 파일도 그대로다', async () => {
    const before = write('')
    const t = await task()
    for (const key of ['types', 'goalResult', 'questions', 'frozen', 'follows']) expect(t.v2).not.toHaveProperty(key)
    expect((await get(`/tasks/${ID}/attempts`)).json()).toEqual({ attempts: [], duplicates: [], skipped: 0 })
    expect(fs.readFileSync(path.join(dir(), `${ID}.md`), 'utf8')).toBe(before)
    expect(fs.readdirSync(dir())).toEqual([`${ID}.md`])
  })

  it('유형 · 목표 · 물음 · 동결 · 연결 · 기각 · 폐기 이유를 읽는다', async () => {
    write(['types: [verify, explain]', 'goal-result: unmet', 'questions:', '  - { id: Q1, text: 완료할까요?, options: [예, 아니요] }', '  - { id: Q2, text: 더 잴까요?, state: later }',
      'frozen: { at: 2026-12-30 12:00, conclusion: 320점으로 충분하다, why: 다른 자료 없이 전달된다, claims: [C-01], later-key: 1 }', 'follows: { task: 2026-12-01-old, why: correct }',
      'claims:', '  - { id: C-01, statement: 가, evidence: [], verdict: reject }', '  - { id: C-02, statement: 나, evidence: [], verdict: discard, discard-why: bad-data }', '  - { id: C-03, statement: 다, evidence: [], verdict: approve, discard-why: bad-data }', ''].join('\n'))
    const t = await task()
    expect(t.readOnly).toBeUndefined()
    expect(t.v2).toMatchObject({
      types: ['verify', 'explain'], goalResult: 'unmet', questions: [{ id: 'Q1', options: ['예', '아니요'] }, { id: 'Q2', state: 'later' }],
      frozen: { conclusion: '320점으로 충분하다', claims: ['C-01'] }, follows: { task: '2026-12-01-old', why: 'correct' },
      claims: [{ verdict: 'reject' }, { verdict: 'discard', discardWhy: 'bad-data' }, { verdict: 'approve' }],
    })
    expect((t.v2!.questions as object[])[0]).not.toHaveProperty('state')
    expect((t.v2!.claims as object[])[2]).not.toHaveProperty('discardWhy')
  })

  it.each(['types: [other]', 'goal-result: maybe', 'questions: [{ id: Q1 }]', 'questions: [{ id: Q1, text: 가 }, { id: Q1, text: 나 }]', 'frozen: { at: 2026-12-30 }', 'follows: { task: a, why: x }'])('모양이 틀리면 읽기 전용이다: %s', async (line) => {
    write(`${line}\n`)
    expect((await task()).readOnly).toBeDefined()
  })
})

describe('시도 기록', () => {
  it('C2 · 결과를 적고 근거를 고쳐도 시작할 때의 이유와 예상이 남는다', async () => {
    write('')
    log(start('A1'), start('A2', { uses: ['A1'], change: '간격을 넓힘' }),
      { format: 1, kind: 'end', at: '2026-12-30 11:00', of: 'A2', outcome: 'against', result: '오차가 늘었다', runs: ['R1'] },
      { format: 1, kind: 'fix', at: '2026-12-30 11:10', of: 'A2', by: 'user', set: { uses: [], method: '간격 바꾸기', why: '지어낸 이유' } })
    const { attempts, skipped } = (await get(`/tasks/${ID}/attempts`)).json()
    expect(skipped).toBe(0)
    expect(attempts.map((a: { id: string }) => a.id)).toEqual(['A1', 'A2'])
    expect(attempts[1]).toMatchObject({ method: '간격 바꾸기', uses: [], change: '간격을 넓힘', start: { why: '기준을 잡는다', expect: '오차가 준다', uses: ['A1'], method: '고른 격자' }, end: { outcome: 'against', runs: ['R1'], outputs: [] } })
    expect(attempts[1].fixes[0].set).not.toHaveProperty('why')
    expect(attempts[0].end).toBeUndefined()
  })

  it('깨진 줄 · 모르는 판 · 시작이 없는 끝은 세기만 하고, 겹친 시작은 알린다. 끝이 시작보다 앞에 있어도 잇는다', async () => {
    write('')
    log({ format: 1, kind: 'end', at: '2026-12-30 11:00', of: 'A1', outcome: 'support', result: '됨' }, start('A1'), start('A1', { title: '다른 기기' }), '{깨짐', { ...start('A2'), format: 2 },
      { format: 1, kind: 'end', at: '2026-12-30 11:00', of: 'A9', outcome: 'support', result: '됨' })
    const got = (await get(`/tasks/${ID}/attempts`)).json()
    expect(got).toMatchObject({ duplicates: ['A1'], skipped: 3 })
    expect(got.attempts[0]).toMatchObject({ id: 'A1', title: '시도 A1', end: { outcome: 'support' } })
    expect(got.attempts[1]).toMatchObject({ id: 'A1b', title: '다른 기기' })
    expect(got.attempts[1].end).toBeUndefined()
  })

  it('두 기기가 같은 번호로 시작하면 둘 다 보이고, 끝과 근거는 그 대화가 시작한 것에 붙는다', async () => {
    write('')
    const end = (chat: string, result: string) => ({ format: 1, kind: 'end', at: '2026-12-30 11:00', chat, of: 'A2', outcome: 'support', result })
    log(start('A1'), start('A2', { chat: 'c1' }), start('A2', { chat: 'c2', title: '다른 기기' }), end('c2', '둘째 결과'), end('c1', '첫째 결과'), start('A3', { chat: 'c2', uses: ['A2'] }))
    const got = (await get(`/tasks/${ID}/attempts`)).json()
    expect(got.attempts.map((a: { id: string; end?: { result: string } }) => [a.id, a.end?.result])).toEqual([['A1', undefined], ['A2', '첫째 결과'], ['A2b', '둘째 결과'], ['A3', undefined]])
    expect(got.attempts[3].uses).toEqual(['A2b'])
    expect(got).toMatchObject({ duplicates: ['A2'], skipped: 0 })
  })

  it('링크인 파일은 읽지 않고, 없는 작업은 404다', async () => {
    write('')
    fs.symlinkSync(path.join(repo, 'workbench/research.yaml'), path.join(dir(), `${ID}.attempts.jsonl`))
    expect((await get(`/tasks/${ID}/attempts`)).statusCode).toBe(409)
    expect((await get('/tasks/2026-12-30-none/attempts')).statusCode).toBe(404)
  })

  it('시도 기록만 남은 id는 다시 쓰지 않고, 바뀌면 그 작업의 알림이 된다', () => {
    log(start('A1'))
    const root = path.join(repo, 'workbench')
    expect(taskIdFor(new Workbench(root), 'spacing', '2026-12-30')).toBe(`${ID}-2`)
    expect(classify(root, path.join(dir(), `${ID}.attempts.jsonl`))).toEqual({ type: 'tasks', id: ID })
  })
})
