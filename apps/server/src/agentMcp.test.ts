// 대화가 쓰는 바깥 MCP 서버 (12/2, agentMcp.ts): 쓰는 대화 판정 · 화면에 보낼 줄 · claude mcp add 인자 · 이 컴퓨터 설정 읽고 쓰기
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addArgs, claudeMcpStore, connectorAllowed, mcpUseOf, serverRow, splitCommand } from './agentMcp.js'

let home: string
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-mcp-'))
  process.env.RW_CLAUDE_HOME = home
})
afterEach(() => {
  delete process.env.RW_CLAUDE_HOME
  fs.rmSync(home, { recursive: true, force: true })
})

describe('대화가 쓰는 MCP 서버', () => {
  it('쓰는 대화: 고르지 않으면 모든 대화, 하위는 맡은 일 · 기록은 프로젝트 대화로 고른 것도 쓴다', () => {
    const use = { a: 'app', p: 'project', off: 'off', c: 'central' } as const
    expect(connectorAllowed(use, 'none', { rid: 'r' })).toBe(true)
    expect(connectorAllowed(use, 'off', { rid: 'r' })).toBe(false)
    expect(connectorAllowed(use, 'a', { rid: '_app' })).toBe(true)
    expect(connectorAllowed(use, 'a', { rid: 'r' })).toBe(false)
    expect(connectorAllowed(use, 'a', { rid: '_app', parent: 'x' })).toBe(true)
    expect(connectorAllowed(use, 'p', { rid: 'r', record: { id: 'q' } })).toBe(true)
    expect(connectorAllowed(use, 'p', { rid: '_central' })).toBe(false)
    expect(connectorAllowed(use, 'c', { rid: '_central' })).toBe(true)
  })
  it('화면에는 명령의 첫 낱말 · 주소의 호스트 · 열쇠 이름만', () => {
    const row = serverRow('gh', { command: '/opt/bin/npx', args: ['-y', 'secret-arg'], env: { GITHUB_TOKEN: 'ghp_secret' } }, 'all')
    expect(row).toEqual({ name: 'gh', type: 'stdio', where: 'npx', keys: ['GITHUB_TOKEN'], use: 'all' })
    expect(serverRow('n', { type: 'http', url: 'https://mcp.example.com/x?k=secret', headers: { Authorization: 'Bearer y' } }, 'app')).toEqual({ name: 'n', type: 'http', where: 'mcp.example.com', keys: ['Authorization'], use: 'app' })
    expect(JSON.stringify(row)).not.toContain('secret')
  })
  it('claude mcp add 인자: 명령은 -e와 -- 뒤 낱말, 주소는 --header (셸을 거치지 않음)', () => {
    expect(splitCommand(`npx -y "@scope/pkg name" '$HOME'`)).toEqual(['npx', '-y', '@scope/pkg name', '$HOME'])
    expect(addArgs({ name: 'gh', command: 'npx -y pkg', keys: [{ name: 'T', value: 'v; rm -rf /' }] })).toEqual(['mcp', 'add', '--scope', 'user', 'gh', '-e', 'T=v; rm -rf /', '--', 'npx', '-y', 'pkg'])
    expect(addArgs({ name: 'n', url: 'https://x.example/mcp', keys: [{ name: 'Authorization', value: 'Bearer z' }] })).toEqual(['mcp', 'add', '--scope', 'user', '--transport', 'http', 'n', 'https://x.example/mcp', '--header', 'Authorization: Bearer z'])
  })
  it('이 컴퓨터: ~/.claude.json을 읽고, 쓰는 대화는 앱 설정 폴더에, Claude Code가 없으면 더하지 못함', () => {
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { zotero: { command: 'npx', env: { KEY: 's' } }, workbench: { type: 'http', url: 'http://127.0.0.1/mcp' } } }))
    const config = path.join(home, 'config')
    const store = claudeMcpStore(config, 'workbench', () => undefined)
    expect(store.list().map((s) => s.name)).toEqual(['zotero'])
    expect(store.canEdit()).toBe(false)
    store.setUse('zotero', 'project')
    expect(mcpUseOf(config)).toEqual({ zotero: 'project' })
    expect(store.allowed('zotero', { rid: '_app' })).toBe(false)
    store.setUse('zotero', 'all')
    expect(mcpUseOf(config)).toEqual({})
    expect(() => store.setUse('nope', 'all')).toThrow()
    expect(() => store.add({ name: 'x', command: 'npx x', keys: [], use: 'all' })).toThrow(/Claude Code/)
    expect(() => store.add({ name: 'zotero', command: 'npx x', keys: [], use: 'all' })).toThrow()
  })
})
