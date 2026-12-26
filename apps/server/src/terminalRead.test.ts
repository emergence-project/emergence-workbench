// 대화의 터미널 읽기는 그 프로젝트에서 연 셸만 (안정성 검토 #21). 셸은 흉내다: 가상 터미널을 막는 곳에서도 돈다
import { afterEach, expect, it, vi } from 'vitest'
import { app, useSampleApp } from './testkit.js'

vi.mock('./terminal.js', async (load) => ({
  ...await load<typeof import('./terminal.js')>(),
  loadPty: async () => ({}),
  openShell: () => ({ shell: 'sh', proc: { onData: (f: (d: string) => void) => { f('secret of another folder\r\n') }, onExit: () => {}, write: () => {}, resize: () => {}, kill: () => {} } }),
}))
useSampleApp()
const sockets: WebSocket[] = []
afterEach(() => { for (const s of sockets.splice(0)) s.close() })

it('프로젝트를 모르고 연 셸의 출력은 어느 프로젝트의 대화에도 주지 않고, 그 프로젝트에서 연 셸의 것은 준다', async () => {
  await app.listen({ host: '127.0.0.1', port: 0 })
  const addr = app.server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  const open = async (query: string) => {
    const got: string[] = []
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/terminal/ws${query}`)
    sockets.push(ws)
    ws.onmessage = (e) => got.push(JSON.parse(String(e.data)).t)
    await expect.poll(() => got, { timeout: 10_000 }).toContain('out')
  }
  const made = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'sample-research', text: '터미널 읽기 시험', scope: { kind: 'project' }, mode: 'plan' } })
  const id = made.json().chat.id as string
  const read = async () => (await app.inject({ url: `/api/agent-chats/${id}/terminal-read`, headers: { host: '127.0.0.1:5174' } })).json()
  await open('')
  expect(await read()).toMatchObject({ ok: false, text: '' })
  await open('?rid=sample-research')
  expect(await read()).toMatchObject({ ok: true, text: 'secret of another folder' })
  // 예제 실행기가 차례를 마칠 때까지 기다린다 (시험이 끝난 뒤 대화 파일을 쓰지 않게)
  await expect.poll(async () => (await app.inject({ url: `/api/agent-chats/${id}` })).json().chat.state, { timeout: 10_000 }).not.toMatch(/running|queued/)
})
