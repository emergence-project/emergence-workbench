// 대화 파일은 옆에 다 쓴 뒤 이름을 바꿔 놓는다: 저장하다 끊겨도 앞 대화가 반쪽이 되지 않는다. 읽지 못하는 파일은 지우지 않고 옆에 둔다
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { tmp, useSampleApp } from './testkit.js'

useSampleApp()
afterEach(() => { vi.restoreAllMocks() })

const runner: AgentRunner = async function* () { yield { type: 'session', id: 's' }; yield { type: 'text', text: '답' }; yield { type: 'result', ok: true } }
const jsonUnder = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true, recursive: true }).filter((d) => d.isFile() && d.name.endsWith('.json')).map((d) => path.join(d.parentPath, d.name))

describe('대화 파일 저장', () => {
  it('대화 파일 자리에 바로 쓰지 않고, 깨진 파일은 옆에 둔다', async () => {
    const configDir = path.join(tmp, 'config-chat-save')
    const direct: string[] = []
    const write = fs.writeFileSync.bind(fs)
    vi.spyOn(fs, 'writeFileSync').mockImplementation((f, data, o) => { direct.push(String(f)); write(f, data, o) })
    const a = buildApp({ configDir, agentRunner: runner })
    const say = (text: string) => a.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text } })
    expect((await say('첫 지시')).statusCode).toBe(200)
    const chat = await vi.waitFor(() => {
      const f = jsonUnder(configDir).find((x) => { const t = fs.readFileSync(x, 'utf8'); return t.includes('첫 지시') && t.includes('"답"') && t.includes('"idle"') })
      expect(f).toBeTruthy()
      return f!
    }, { timeout: 15_000 })
    expect(direct.some((f) => path.dirname(f) === path.dirname(chat) && f.endsWith('.tmp'))).toBe(true)
    expect(direct).not.toContain(chat)
    await a.close()
    vi.restoreAllMocks()

    // 반쪽으로 끊긴 파일: 앱은 켜지고 파일은 옆에 남는다
    const half = fs.readFileSync(chat, 'utf8').slice(0, 40)
    fs.writeFileSync(chat, half)
    const b = buildApp({ configDir, agentRunner: runner })
    await b.ready()
    const kept = fs.readdirSync(path.dirname(chat)).filter((n) => n.startsWith(`${path.basename(chat)}.corrupt-`))
    expect(kept).toHaveLength(1)
    expect(fs.readFileSync(path.join(path.dirname(chat), kept[0]!), 'utf8')).toBe(half)
    await b.close()
  }, 40_000)
})
