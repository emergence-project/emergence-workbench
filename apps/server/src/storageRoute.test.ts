// 저장 공간을 세는 동안에도 서버가 다른 요청에 답한다 (피드백 12/26): 폴더를 훑는 일은 서버의 스레드에서 하지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { StorageRow } from '@rw/core/contract/storage'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { quietRunner } from './testkit.js'

let tmp: string, app: ReturnType<typeof buildApp>
const FOLDERS = 40, FILES = 50
beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-storage-route-'))
  for (let d = 0; d < FOLDERS; d++) {
    const dir = path.join(tmp, 'config/agent-worktrees/c', `${d}`)
    fs.mkdirSync(dir, { recursive: true })
    for (let i = 0; i < FILES; i++) fs.writeFileSync(path.join(dir, `${i}`), 'x')
  }
  vi.stubEnv('RW_AGENT_CACHE_DIR', path.join(tmp, 'cache'))
  app = buildApp({ configDir: path.join(tmp, 'config'), agentHome: path.join(tmp, 'home'), agentRunner: quietRunner })
  await app.ready()
})
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllEnvs(); await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

it('세는 동안 다른 요청에 답하고, 파일이 많은 폴더를 서버의 스레드에서 읽지 않는다', async () => {
  const walked: string[] = [], inside = path.join(tmp, 'config/agent-worktrees/c')
  const watch = (at: object, name: string) => {
    const real = Reflect.get(at, name) as (...a: unknown[]) => unknown
    vi.spyOn(at as Record<string, (...a: unknown[]) => unknown>, name).mockImplementation(function (this: unknown, ...a) { if (String(a[0]).startsWith(inside)) walked.push(`${name} ${String(a[0])}`); return real.apply(this, a) })
  }
  for (const n of ['readdir', 'lstat', 'stat', 'opendir']) watch(fs.promises, n)
  for (const n of ['readdirSync', 'lstatSync', 'statSync', 'opendirSync', 'readdir', 'lstat', 'stat', 'opendir']) watch(fs, n)
  const rows = async () => (await app.inject('/api/storage')).json<{ rows: StorageRow[] }>().rows
  const first = rows()
  expect((await app.inject('/api/researches')).statusCode).toBe(200)
  let now = await first
  while (now.some((r) => !r.counted)) now = await rows()
  expect(now.find((r) => r.kind === 'chat-worktrees')).toMatchObject({ files: FOLDERS * FILES, bytes: FOLDERS * FILES })
  expect(walked).toEqual([])
})
