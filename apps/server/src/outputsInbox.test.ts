// 에이전트 › 작업물 받은편지함 (12/8): 모든 프로젝트의 기다림 작업물과 곳마다의 수 · 크기 (GET /api/outputs/inbox)
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { OutputInbox } from '@rw/core/contract/outputs'
import { app, makeRepo, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

const AGENT = { 'x-rw-agent': 'claude-code' }
const inbox = async () => OutputInbox.parse((await app.inject({ method: 'GET', url: '/api/outputs/inbox' })).json())

describe('작업물 받은편지함', () => {
  it('작업물이 없으면 비어 있다', async () => {
    expect(await inbox()).toEqual({ waiting: [], places: [] })
  })

  it('모든 프로젝트의 기다림만 최근 판부터 모으고, 작업물이 있는 곳마다 수 · 크기를 센다', async () => {
    const second = makeRepo('second-project')
    const reg = await app.inject({ method: 'POST', url: '/api/researches', payload: { path: second } })
    expect(reg.statusCode).toBe(200)
    const rid2: string = reg.json().id
    // 첫 프로젝트: 둘을 건네고 하나는 확인함으로
    fs.writeFileSync(path.join(repo, 'a.md'), '# 보고\n')
    const a = (await app.inject({ method: 'POST', url: `${R}/outputs`, headers: AGENT, payload: { path: 'a.md', chat: 'chat-a' } })).json().output
    fs.writeFileSync(path.join(repo, 'b.csv'), 'x,y\n1,2\n')
    const b = (await app.inject({ method: 'POST', url: `${R}/outputs`, headers: AGENT, payload: { path: 'b.csv', chat: 'chat-a' } })).json().output
    expect((await app.inject({ method: 'PATCH', url: `${R}/outputs/${a.id}`, payload: { baseHash: a.hash, state: 'checked' } })).statusCode).toBe(200)
    // 둘째 프로젝트: 하나, 더 나중에 건넴 (같은 분이면 판 시각이 같아 id로 차례를 정한다)
    fs.writeFileSync(path.join(second, 'c.txt'), 'c')
    const c = (await app.inject({ method: 'POST', url: `/api/researches/${rid2}/outputs`, headers: AGENT, payload: { path: 'c.txt', chat: 'chat-c' } })).json().output

    const got = await inbox()
    expect(got.waiting.map((w) => [w.rid, w.output.id]).sort()).toEqual([['sample-research', b.id], [rid2, c.id]].sort())
    expect(got.waiting.every((w) => w.output.state === 'waiting')).toBe(true)
    // 최근 판부터
    const times = got.waiting.map((w) => w.output.updated)
    expect([...times].sort().reverse()).toEqual(times)
    expect(got.places).toEqual([
      { rid: 'sample-research', title: expect.any(String), waiting: 1, count: 2, size: a.total + b.total },
      { rid: rid2, title: expect.any(String), waiting: 1, count: 1, size: c.total },
    ])
  })

  it('읽지 못하는 프로젝트(폴더가 사라짐)는 건너뛴다', async () => {
    fs.rmSync(path.join(path.dirname(repo), 'second-project'), { recursive: true, force: true })
    const got = await inbox()
    expect(got.places.map((p) => p.rid)).toEqual(['sample-research'])
    expect(got.waiting.map((w) => w.rid)).toEqual(['sample-research'])
  })
})
