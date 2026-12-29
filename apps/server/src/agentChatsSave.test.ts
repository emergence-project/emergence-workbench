// 대화 파일을 쓰지 못할 때 (12/26 피드백 「대화 저장」): 서버 · 다른 대화는 살아 있고, 대화는 목록에 남고, 쓸 수 있게 되면 저장된다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentChats, type AgentRunner } from './agentChats.js'
import { SAVE_RETRY_MS } from './agentChatsStored.js'

const at = '2026-12-26T10:00:00.000Z'
let dir: string
let all: AgentChats[]
const crashes: unknown[] = []
const onCrash = (e: unknown) => { crashes.push(e) }

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-save-'))
  all = []; crashes.length = 0
  process.on('unhandledRejection', onCrash)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  fs.chmodSync(dir, 0o755)
  for (const c of all) c.stopAll()
  vi.useRealTimers(); vi.restoreAllMocks()
  process.off('unhandledRejection', onCrash)
  fs.rmSync(dir, { recursive: true, force: true })
})

const open = (runner: AgentRunner, notify: () => void = () => {}) => {
  const c = new AgentChats({ dir, runner, limit: 3, project: () => ({ repo: os.tmpdir(), title: 'p' }), readable: () => [], extraDirs: () => [], notify })
  all.push(c)
  return c
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => { setImmediate(r) }) }
const onDisk = (id: string) => fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')
const seen = (c: AgentChats, id: string) => JSON.stringify(c.get(id).items)
const readOnly = () => fs.chmodSync(dir, 0o555), writable = () => fs.chmodSync(dir, 0o755)
/** go를 부를 때마다 글 하나를 내고 차례를 끝낸다 */
function stepped() {
  const waits: (() => void)[] = []
  const runner: AgentRunner = async function* () {
    await new Promise<void>((r) => { waits.push(r) })
    yield { type: 'text', text: '계산한 답' }
    yield { type: 'result', ok: true }
  }
  return { runner, go: () => { for (const w of waits.splice(0)) w() } }
}

describe('대화 저장', () => {
  it('도는 중 폴더가 읽기 전용이 되어도 서버와 다른 대화가 살아 있고, 쓸 수 있게 되면 저장된다', async () => {
    const s = stepped(), notify = vi.fn(), chats = open(s.runner, notify)
    const a = chats.create({ rid: 'p', text: '하나' }).id, b = chats.create({ rid: 'p', text: '둘' }).id
    await settle()
    readOnly()
    s.go(); await settle()
    expect(crashes).toEqual([])
    for (const id of [a, b]) {
      expect(chats.get(id).state).toBe('idle')
      expect(seen(chats, id)).toContain('계산한 답')
      expect(seen(chats, id)).toContain('저장하지 못했습니다')
      expect(onDisk(id)).not.toContain('계산한 답')
    }
    // 아직 쓰지 못하면 계속 다시 한다
    vi.advanceTimersByTime(SAVE_RETRY_MS * 3)
    expect(seen(chats, a)).toContain('저장하지 못했습니다')
    writable(); notify.mockClear()
    vi.advanceTimersByTime(SAVE_RETRY_MS)
    for (const id of [a, b]) {
      expect(onDisk(id)).toContain('계산한 답')
      expect(onDisk(id)).not.toContain('unsaved')
      expect(seen(chats, id)).not.toContain('저장하지 못했습니다')
    }
    expect(notify).toHaveBeenCalledTimes(2)
  })

  it('디스크가 차서(ENOSPC) 쓰지 못해도 같다', async () => {
    const s = stepped(), chats = open(s.runner), id = chats.create({ rid: 'p', text: '하나' }).id
    await settle()
    const full = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => { throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }) })
    s.go(); await settle()
    expect(crashes).toEqual([])
    expect(chats.get(id).state).toBe('idle')
    expect(seen(chats, id)).toContain('ENOSPC')
    full.mockRestore()
    vi.advanceTimersByTime(SAVE_RETRY_MS)
    expect(onDisk(id)).toContain('계산한 답')
  })

  it('쓰지 못하는 채로 다시 켜도 돌던 대화가 목록에 있고 이어 가며, 쓸 수 있게 되면 저장된다', async () => {
    fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify({ id: 'c', rid: 'p', title: 'c', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'running', sessionId: 's', claims: [], created: at, updated: at, items: [{ kind: 'user', at, text: '계산해 줘' }] }))
    readOnly()
    const s = stepped(), chats = open(s.runner)
    expect(chats.list('p').map((c) => c.id)).toEqual(['c'])
    expect(chats.resumeRestarted()).toBe(1)
    await settle(); s.go(); await settle()
    expect(crashes).toEqual([])
    expect(chats.get('c').state).toBe('idle')
    writable()
    vi.advanceTimersByTime(SAVE_RETRY_MS)
    expect(onDisk('c')).toContain('계산한 답')
  })

  it('지운 대화는 다시 쓰지 않고, 닫을 때는 한 번 더 쓴다', async () => {
    const s = stepped(), chats = open(s.runner)
    const a = chats.create({ rid: 'p', text: '하나' }).id, b = chats.create({ rid: 'p', text: '둘' }).id
    await settle(); readOnly(); s.go(); await settle(); writable()
    chats.remove(a)
    chats.stopAll()
    expect(fs.existsSync(path.join(dir, `${a}.json`))).toBe(false)
    expect(onDisk(b)).toContain('계산한 답')
  })

  it('차례를 여는 중에 난 다른 오류도 그 대화만 오류로 끝내고, 다음 말을 받는다', async () => {
    let bad = false
    const s = stepped(), chats = open(s.runner, () => { if (bad) { bad = false; throw new Error('알림 실패') } })
    const other = chats.create({ rid: 'p', text: '둘' }).id
    await settle()
    bad = true
    const c = chats.create({ rid: 'p', text: '셋' }).id
    await settle()
    expect(crashes).toEqual([])
    expect(chats.get(c).state).toBe('error')
    expect(seen(chats, c)).toContain('알림 실패')
    expect(chats.get(other).state).toBe('running')
    chats.send(c, { text: '다시' })
    await settle(); s.go(); await settle()
    expect(chats.get(c).state).toBe('idle')
  })
})
