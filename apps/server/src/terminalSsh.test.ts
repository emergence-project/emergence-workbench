// 다른 기기의 터미널: 주소 찾기와, 실제 가상 터미널에서 ssh를 부르는 글 (ssh는 흉내 낸 프로그램이라 어디에도 접속하지 않는다)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { peerHost, tailnetHost } from './phone.js'
import { loadPty, openSsh, sshHost } from './terminal.js'
import { canPty } from './testEnv.js'

const pty = await canPty()
let dir: string
beforeEach(() => { dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-ssh-')) })
afterEach(() => { vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }) })
const program = (name: string, body: string) => { const f = path.join(dir, name); fs.writeFileSync(f, `#!/bin/sh\n${body}\n`, { mode: 0o755 }); return f }

const st = { Self: { UserID: 1 }, Peer: {
  a: { HostName: "Kim's MacBook Pro", DNSName: 'kims-macbook-pro-1.tail0000.ts.net.', UserID: 1 },
  b: { HostName: 'studio', DNSName: 'renamed.tail0000.ts.net.', UserID: 1 },
  c: { HostName: 'shared', DNSName: 'shared.tail1111.ts.net.', UserID: 2 },
  d: { HostName: 'twin', DNSName: 'twin.tail0000.ts.net.', UserID: 1 },
  e: { HostName: 'twin', DNSName: 'twin-1.tail0000.ts.net.', UserID: 1 },
} }

describe('기기의 Tailscale 주소', () => {
  it('호스트 이름이나 컴퓨터 이름으로 찾고, 주소의 이름이 달라도 그 주소를 준다', () => {
    expect(peerHost(st, ['laptop', 'Kim’s MacBook Pro'])).toBe('kims-macbook-pro-1.tail0000.ts.net')
    expect(peerHost(st, ['Studio.local'])).toBe('renamed.tail0000.ts.net')
    expect(peerHost(st, ['renamed'])).toBe('renamed.tail0000.ts.net')
  })
  it('다른 계정의 기기 · 둘이 맞는 이름 · 없는 이름은 주지 않는다', () => {
    expect(peerHost(st, ['shared'])).toBeNull()
    expect(peerHost(st, ['twin'])).toBeNull()
    expect(peerHost(st, ['none', ''])).toBeNull()
    expect(peerHost({ Peer: st.Peer }, ['studio'])).toBeNull()
    expect(peerHost({ Self: { UserID: 1 }, Peer: null }, ['studio'])).toBeNull()
  })
  it.skipIf(process.platform === 'win32')('Tailscale에 묻고, 꺼져 있으면 null', async () => {
    fs.writeFileSync(path.join(dir, 'st.json'), JSON.stringify(st))
    expect(await tailnetHost(['studio'], program('ts', `[ "$*" = "status --json" ] && cat "${dir}/st.json"`))).toBe('renamed.tail0000.ts.net')
    expect(await tailnetHost(['studio'], program('off', 'exit 1'))).toBeNull()
  })
  it('서버는 정해 둔 주소, 다른 기기는 찾은 주소, 없으면 짐작한 주소', () => {
    const server = { machine: 'studio', url: 'https://studio.tail0000.ts.net' }
    expect(sshHost('studio', server, 'other.tail0000.ts.net')).toBe('studio.tail0000.ts.net')
    expect(sshHost('laptop', server, 'kims-macbook-pro-1.tail0000.ts.net')).toBe('kims-macbook-pro-1.tail0000.ts.net')
    expect(sshHost('laptop', server, null)).toBe('laptop.tail0000.ts.net')
  })
})

describe.skipIf(process.platform === 'win32' || !pty)('ssh로 들어가는 터미널', () => {
  /** user = ssh -G가 알리는 계정 이름 (~/.ssh/config에 정한 것이 없으면 이 컴퓨터의 이름) */
  const start = async (ssh: string, login?: string, user = os.userInfo().username) => {
    program('ssh', `[ "$1" = -G ] && { echo "user ${user}"; exit 0; }\n${ssh}`)
    vi.stubEnv('PATH', `${dir}:${process.env.PATH ?? ''}`)
    vi.stubEnv('TMPDIR', fs.mkdtempSync(path.join(dir, 'tmp-')))
    const mod = await loadPty()
    if (typeof mod === 'string') throw new Error(mod)
    const { proc } = openSsh(mod, { host: 'laptop.example', ...(login && { login }), failed: 'COULD NOT CONNECT', denied: 'LOGIN REFUSED' }, { cols: 80, rows: 24 })
    const seen = { out: '', code: null as number | null }
    proc.onData((d) => { seen.out += d })
    proc.onExit((e) => { seen.code = e.exitCode })
    return { proc, seen }
  }
  it('고른 기기의 주소로 ssh를 부르고, 친 글자가 그리로 가고, 나오면 끝난다', async () => {
    const { proc, seen } = await start('for a in "$@"; do last=$a; done; echo "to:$last"; read -r x; echo "got:$x"; exit 3')
    await expect.poll(() => seen.out, { timeout: 10_000 }).toContain('to:laptop.example')
    proc.write('hello\r')
    await expect.poll(() => seen.out, { timeout: 10_000 }).toContain('got:hello')
    await expect.poll(() => seen.code, { timeout: 10_000 }).toBe(3)
    expect(seen.out).not.toContain('COULD NOT CONNECT')
  })
  it('접속하지 못하면 까닭을 남기고 Enter를 기다린다', async () => {
    const { proc, seen } = await start('echo "ssh: connection refused"; exit 255')
    await expect.poll(() => seen.out, { timeout: 10_000 }).toContain('COULD NOT CONNECT')
    expect(seen.out).toContain('connection refused')
    expect(seen.code).toBeNull()
    proc.write('\r')
    await expect.poll(() => seen.code, { timeout: 10_000 }).toBe(255)
    await expect.poll(() => fs.readdirSync(os.tmpdir())).toEqual([]) // 오류 글을 적던 임시 폴더
  })
  const args = 'echo "args:$*"; exit 0'
  it('그 기기가 알린 계정 이름으로 들어간다', async () => {
    const { seen } = await start(args, 'far-user')
    await expect.poll(() => seen.code, { timeout: 10_000 }).toBe(0)
    expect(seen.out).toContain('ssh far-user@laptop.example')
    expect(seen.out).toContain('-l far-user -- laptop.example')
  })
  it('~/.ssh/config에 그 기기의 계정을 정해 두었으면 그것을 쓴다', async () => {
    const { seen } = await start(args, 'far-user', 'from-config')
    await expect.poll(() => seen.code, { timeout: 10_000 }).toBe(0)
    expect(seen.out).toContain('-l from-config -- laptop.example')
  })
  it('계정 이름을 모르거나 이름으로 쓸 수 없는 글이면 이 컴퓨터의 이름으로 들어간다', async () => {
    for (const login of [undefined, '-oProxyCommand=x', 'a b']) {
      const { seen } = await start(args, login)
      await expect.poll(() => seen.code, { timeout: 10_000 }).toBe(0)
      expect(seen.out).toContain(`-l ${os.userInfo().username} -- laptop.example`)
    }
  })
  it('로그인이 거절되면 닿지 못한 것과 다르게 알리고, ssh의 글도 그대로 보인다', async () => {
    const { seen } = await start('echo "far-user@laptop.example: Permission denied (publickey)." >&2; exit 255', 'far-user')
    await expect.poll(() => seen.out, { timeout: 10_000 }).toContain('LOGIN REFUSED')
    expect(seen.out).toContain('Permission denied (publickey)')
    expect(seen.out).not.toContain('COULD NOT CONNECT')
  })
  it('암호를 한 번 틀린 뒤 들어갔다가 끊긴 것은 거절이 아니다', async () => {
    const { seen } = await start('echo "Permission denied, please try again." >&2; echo "client_loop: send disconnect: Broken pipe" >&2; exit 255')
    await expect.poll(() => seen.out, { timeout: 10_000 }).toContain('COULD NOT CONNECT')
    expect(seen.out).not.toContain('LOGIN REFUSED')
  })
})
