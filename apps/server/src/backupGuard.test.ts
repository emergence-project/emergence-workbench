// 끊긴 맞추기 뒤에도 다음 맞추기가 된다 (임시 저장소만 쓴다)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { backupWorkbenches, type BackupOptions } from './backup.js'
import { readServerConfig, writeServerConfig } from './deviceServer.js'

let tmp: string
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-backup-guard-')) })
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

const NOTE = 'workbench/notes/n/note.md'
/** 같은 개인 저장소를 쓰는 두 컴퓨터. 둘 다 프로젝트 p를 한 번 맞춘 상태 */
async function pair(name: string) {
  const remote = path.join(tmp, `${name}.git`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
  const make = (m: string) => {
    const dir = path.join(tmp, `${name}-${m}`), copy = `${dir}-copy`
    fs.mkdirSync(dir); execFileSync('git', ['init', '-q', dir])
    const at = (f: string) => path.join(dir, f)
    return {
      dir, copy, at,
      read: (f: string) => (fs.existsSync(at(f)) ? fs.readFileSync(at(f), 'utf8') : null),
      write: (f: string, text: string) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), text) },
      run: (o: Partial<BackupOptions> = {}) => backupWorkbenches({ dir: copy, remote, targets: [{ id: 'p', path: dir }], machine: m, now: new Date('2026-12-01T08:00:00Z'), ...o }),
    }
  }
  const [a, b] = [make('a'), make('b')]
  a.write('workbench/research.yaml', 'title: T\n'); a.write(NOTE, 'v1\n')
  await a.run(); await b.run()
  expect(b.read(NOTE)).toBe('v1\n')
  return { a, b }
}

describe('맞추기: 끊긴 뒤', () => {
  it('복사하다 끊겨 사본이 어지러워도 다음 맞추기가 된다', async () => {
    const { a, b } = await pair('cut')
    b.write(NOTE, 'v2\n'); b.write('workbench/new.md', 'new\n'); await b.run()
    fs.writeFileSync(path.join(a.copy, 'p', NOTE), '반쪽')
    fs.writeFileSync(path.join(a.copy, 'p/workbench/new.md'), '반쪽') // 추적하지 않는 파일
    fs.rmSync(path.join(a.copy, 'p/workbench/research.yaml'))
    const r = await a.run()
    expect(r.error).toBeUndefined()
    expect([a.read(NOTE), a.read('workbench/new.md'), a.read('workbench/research.yaml')]).toEqual(['v2\n', 'new\n', 'title: T\n'])
  })

  it('끊긴 git이 남긴 오래된 잠금 파일은 치우고, 막 생긴 것은 둔다', async () => {
    const { a, b } = await pair('lock')
    b.write(NOTE, 'v2\n'); await b.run()
    const lock = path.join(a.copy, '.git/index.lock')
    fs.writeFileSync(lock, '')
    expect((await a.run()).error).toBeTruthy()
    expect(fs.existsSync(lock)).toBe(true)
    const old = new Date(Date.now() - 60 * 60_000)
    fs.utimesSync(lock, old, old)
    expect((await a.run()).error).toBeUndefined()
    expect(a.read(NOTE)).toBe('v2\n')
  })

  it('사본에 적어 둔 서버 설정은 어지러운 사본을 치워도 남고, 다른 컴퓨터가 더 늦게 정했으면 그것을 따른다', async () => {
    const { a, b } = await pair('server')
    writeServerConfig(a.copy, { machine: 'a', url: 'https://a.example' }, new Date('2026-12-01T01:00:00Z'))
    b.write(NOTE, 'v2\n'); await b.run()
    fs.writeFileSync(path.join(a.copy, 'p', NOTE), '반쪽')
    expect(await a.run()).toMatchObject({ pushed: true })
    await b.run()
    expect(readServerConfig([b.copy])).toMatchObject({ machine: 'a' })
    writeServerConfig(a.copy, { machine: 'a2', url: 'https://a.example' }, new Date('2026-12-01T02:00:00Z'))
    writeServerConfig(b.copy, { machine: 'b', url: 'https://b.example' }, new Date('2026-12-01T03:00:00Z'))
    await b.run()
    expect((await a.run()).error).toBeUndefined()
    expect(readServerConfig([a.copy])).toMatchObject({ machine: 'b' })
  })
})
