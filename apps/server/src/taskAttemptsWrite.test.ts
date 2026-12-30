// 명세 180 PR 2 (C2 · C5): 에이전트가 시도의 시작과 끝을 적고, 사용자가 이름 · 방법 · 근거를 고친다. 있는 줄은 바뀌지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { app, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

const dir = () => path.join(repo, 'workbench/tasks')
const ID = '2026-12-30-spacing'
const task = (front = '') => fs.writeFileSync(path.join(dir(), `${ID}.md`), `---\nformat: 2\ntitle: 간격\nplan-by: user\n${front}---\n\n## 1. 목표\n\n## 2. 결론\n\n## 3. 과정\n\n## 4. 남은 일\n\n## 5. 의견\n`)
const file = () => path.join(dir(), `${ID}.attempts.jsonl`)
const lines = () => (fs.existsSync(file()) ? fs.readFileSync(file(), 'utf8').trimEnd().split('\n') : [])
const post = (url: string, payload: object, agent = true) => app.inject({ method: 'POST', url: `${R}${url}`, headers: agent ? { 'x-rw-agent': 'claude-code' } : {}, payload })
let key = 0
const start = (more: object = {}) => post('/task-attempts', { kind: 'start', taskId: ID, requestId: `s${++key}`, title: '첫 시도', method: '격자', why: '기준을 잡는다', expect: '오차가 준다', ...more })
const end = (more: object = {}) => post('/task-attempts', { kind: 'end', taskId: ID, requestId: `e${++key}`, of: 'A1', outcome: 'against', result: '오차가 늘었다', ...more })
const fix = (aid: string, seen: number, set: object, agent = false) => post(`/tasks/${ID}/attempts/${aid}/fix`, { seen, set }, agent)
const read = async () => (await app.inject({ method: 'GET', url: `${R}/tasks/${ID}/attempts` })).json()
beforeEach(() => { fs.rmSync(dir(), { recursive: true, force: true }); fs.mkdirSync(dir(), { recursive: true }); task() })

describe('시도의 시작과 끝', () => {
  it('번호를 매기고, 끝을 적은 뒤에도 시작 줄이 한 글자도 바뀌지 않는다', async () => {
    expect((await start()).json()).toEqual({ taskId: ID, attemptId: 'A1' })
    const first = lines()[0]
    expect((await start({ title: '둘째', uses: ['A1'] })).json().attemptId).toBe('A2')
    expect((await end()).statusCode).toBe(200)
    expect(lines()[0]).toBe(first)
    const { attempts, skipped } = await read()
    expect(skipped).toBe(0)
    expect(attempts[0]).toMatchObject({ id: 'A1', start: { why: '기준을 잡는다', expect: '오차가 준다', agent: 'claude-code' }, end: { outcome: 'against', result: '오차가 늘었다' } })
    expect(attempts[1]).toMatchObject({ id: 'A2', uses: ['A1'] })
    expect(attempts[1].end).toBeUndefined()
  })
  it('같은 requestId는 줄을 더하지 않고, 다른 내용이면 거절한다', async () => {
    await start({ requestId: 'k' })
    expect((await start({ requestId: 'k' })).json()).toEqual({ taskId: ID, attemptId: 'A1', existing: true })
    expect((await start({ requestId: 'k', why: '다른 까닭' })).statusCode).toBe(409)
    expect((await end({ requestId: 'k' })).statusCode).toBe(409)
    await end({ requestId: 'z' })
    expect((await end({ requestId: 'z' })).json()).toEqual({ taskId: ID, attemptId: 'A1', existing: true })
    expect(lines()).toHaveLength(2)
  })
  it('없는 근거 · 시도 · 실행 · 작업물과 두 번째 끝을 거절한다. correct면 끝을 바로잡는다', async () => {
    expect((await start({ uses: ['A1'] })).statusCode).toBe(400)
    await start()
    expect((await end({ of: 'A9' })).statusCode).toBe(400)
    expect((await end({ runs: ['R1'] })).statusCode).toBe(400)
    expect((await end({ outputs: ['../x'] })).statusCode).toBe(400)
    await post('/task-runs', { taskId: ID, requestId: 'r', cmd: 'true', result: 'ok' })
    expect((await end({ runs: ['R1'] })).statusCode).toBe(200)
    expect((await end()).statusCode).toBe(409)
    expect((await end({ correct: true, outcome: 'support', result: '다시 셈' })).statusCode).toBe(200)
    expect((await read()).attempts[0].end).toMatchObject({ outcome: 'support', result: '다시 셈' })
    expect(lines()).toHaveLength(3)
  })
  it('읽지 못하는 줄의 번호와도 겹치지 않는다', async () => {
    fs.writeFileSync(file(), '{"format":2,"kind":"start","id":"A7"}')
    expect((await start()).json().attemptId).toBe('A8')
    expect(lines()).toHaveLength(2)
  })
  it('함께 온 시작의 번호가 겹치지 않는다', async () => {
    const ids = (await Promise.all([start(), start(), start()])).map((r) => r.json().attemptId)
    expect(new Set(ids).size).toBe(3)
  })
  it('닫았거나 동결한 작업은 거절하고 파일이 그대로다', async () => {
    await start(); await end({ requestId: 'done' })
    const was = lines()
    for (const front of ['closed:\n  at: 2026-12-30 12:00\n  kind: done\n', 'frozen:\n  at: 2026-12-30 12:00\n  conclusion: 넓다\n  why: 충분하다\n  claims: []\n']) {
      task(front)
      expect((await start()).statusCode).toBe(409)
      expect((await end({ correct: true })).statusCode).toBe(409)
      expect((await fix('A1', 0, { title: '새 이름' })).statusCode).toBe(409)
      // 앞서 받은 요청을 다시 보낸 것은 앞의 답을 준다
      expect((await end({ requestId: 'done' })).json().existing).toBe(true)
    }
    expect(lines()).toEqual(was)
  })
  it('앱 밖에서는 taskId가 필요하고, 대화의 첫 시도는 작업을 만든다', async () => {
    expect((await start({ taskId: undefined })).statusCode).toBe(400)
    expect((await end({ taskId: undefined, chat: 'c-new' })).statusCode).toBe(404)
    expect((await start({ taskId: undefined, chat: 'c-bad', uses: ['A1'] })).statusCode).toBe(400)
    expect(fs.readdirSync(dir())).toHaveLength(1)
    const yaml = path.join(repo, 'workbench/research.yaml'), was = fs.readFileSync(yaml, 'utf8')
    fs.writeFileSync(yaml, `${was.trimEnd()}\ntask-format: 2\n`)
    const made = (await start({ taskId: undefined, chat: 'c-new', taskTitle: 'New task' })).json()
    fs.writeFileSync(yaml, was)
    expect(made.attemptId).toBe('A1')
    expect(fs.readdirSync(dir()).sort()).toEqual([`${ID}.md`, `${made.taskId}.attempts.jsonl`, `${made.taskId}.md`].sort())
  })
})

describe('사용자의 고침', () => {
  it('이름 · 방법 · 근거가 바뀌고 이유와 예상은 남는다. 에이전트는 못 한다', async () => {
    await start(); await start({ title: '둘째', uses: ['A1'], change: '간격' })
    const was = lines()
    expect((await fix('A2', 0, { title: '새 이름' }, true)).statusCode).toBe(403)
    expect((await fix('A2', 0, { why: '바꾼 이유' })).statusCode).toBe(400)
    const { attempts } = (await fix('A2', 0, { title: '새 이름', method: '새 방법', uses: [], change: '' })).json()
    expect(attempts[1]).toMatchObject({ title: '새 이름', method: '새 방법', uses: [], start: { title: '둘째', uses: ['A1'], why: '기준을 잡는다' }, fixes: [{ by: 'user' }] })
    expect(attempts[1].change).toBeUndefined()
    expect(lines().slice(0, 2)).toEqual(was)
  })
  it('그새 고친 것 · 뒤의 시도나 자기를 근거로 쓰는 것을 거절하고, 같은 값이면 줄을 더하지 않는다', async () => {
    await start(); await start()
    expect((await fix('A1', 0, { uses: ['A2'] })).statusCode).toBe(400)
    expect((await fix('A1', 0, { uses: ['A1'] })).statusCode).toBe(400)
    expect((await fix('A1', 0, { title: '첫 시도' })).statusCode).toBe(200)
    expect(lines()).toHaveLength(2)
    await fix('A1', 0, { title: '이름' })
    expect((await fix('A1', 0, { title: '다른 이름' })).statusCode).toBe(409)
    expect((await fix('A9', 0, { title: '이름' })).statusCode).toBe(404)
  })
})
