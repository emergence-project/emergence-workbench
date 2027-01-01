import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { claudeRevision } from './ask.js'
import { checkNewModels, updateClaudeCode } from './claudeUpdate.js'

let home: string
const run = vi.fn(async () => {})
const install = () => {
  const bin = path.join(home, '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')
  fs.mkdirSync(path.dirname(bin), { recursive: true })
  fs.writeFileSync(bin, '', { mode: 0o755 })
  return bin
}
const go = (env: NodeJS.ProcessEnv = {}) => updateClaudeCode({ home, env, run })

beforeEach(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-update-')); run.mockReset(); run.mockResolvedValue(undefined) })
afterEach(() => fs.rmSync(home, { recursive: true, force: true }))

describe('Claude Code를 최신으로', () => {
  it('공식 설치의 claude에 update를 돌리고, 고른 계정 폴더는 넘기지 않으며, 모델 목록을 다시 묻게 한다', async () => {
    const bin = install(), before = claudeRevision()
    expect(await go({ CLAUDE_CONFIG_DIR: '/account', PATH: '/bin' })).toBe(true)
    expect(run).toHaveBeenCalledWith(bin, ['update'], { PATH: '/bin' })
    expect(claudeRevision()).toBe(before + 1)
  })
  it('공식 설치가 없으면(Homebrew · npm · 없음) 돌리지 않는다', async () => {
    expect(await go()).toBe(false)
    expect(run).not.toHaveBeenCalled()
  })
  it('사용자가 업데이트를 껐거나 실행 파일을 정해 두었으면 돌리지 않는다', async () => {
    install()
    expect(await go({ DISABLE_AUTOUPDATER: '1' })).toBe(false)
    expect(await go({ RW_CLAUDE_BIN: '/opt/claude' })).toBe(false)
    fs.mkdirSync(path.join(home, '.claude'))
    fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify({ env: { DISABLE_AUTOUPDATER: '1' } }))
    expect(await go()).toBe(false)
    fs.rmSync(path.join(home, '.claude'), { recursive: true })
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ autoUpdates: false }))
    expect(await go()).toBe(false)
    expect(run).not.toHaveBeenCalled()
  })
  it('Claude Code가 스스로 적은 autoUpdates: false(공식 설치로 옮긴 표시)는 끈 것이 아니다', async () => {
    install()
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ autoUpdates: false, autoUpdatesProtectedForNative: true }))
    expect(await go()).toBe(true)
  })
  it('「새 모델 확인」을 누르면 저절로 업데이트를 껐어도 돌리고 바뀐 버전을 알린다', async () => {
    install()
    const seen = ['2.1.291', '2.1.358']
    expect(await checkNewModels({ home, env: { DISABLE_AUTOUPDATER: '1' }, run, version: () => seen.shift() })).toEqual({ state: 'done', version: '2.1.358', changed: true })
    expect(run).toHaveBeenCalledTimes(1)
  })
  it('공식 설치가 없으면 앱에 든 것을 쓴다고 알리고, 실패는 던진다', async () => {
    const version = () => '2.1.358'
    expect(await checkNewModels({ home, env: {}, run, version })).toEqual({ state: 'app', version: '2.1.358', changed: false })
    install()
    run.mockRejectedValue(new Error('offline'))
    await expect(checkNewModels({ home, env: {}, run, version })).rejects.toThrow('offline')
  })
  it('오래 걸리면 받는 중이라고 먼저 답하고, 그동안 다시 눌러도 하나만 돈다', async () => {
    install()
    let finish!: () => void
    run.mockImplementation(() => new Promise<void>((r) => { finish = r }))
    const press = () => checkNewModels({ home, env: {}, run, version: () => '2.1.291', wait: 5 })
    expect((await press()).state).toBe('running')
    expect((await press()).state).toBe('running')
    expect(run).toHaveBeenCalledTimes(1)
    finish()
  })
  it('실패하면 던지고 모델 목록은 그대로 둔다', async () => {
    install()
    const before = claudeRevision()
    run.mockRejectedValue(new Error('offline'))
    await expect(go()).rejects.toThrow('offline')
    expect(claudeRevision()).toBe(before)
  })
})
