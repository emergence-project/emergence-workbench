import { describe, expect, it } from 'vitest'
import { loginShellPath, pnpmCommand, pnpmDirs, PnpmNotFound } from './pnpmCommand.js'

const home = '/Users/me'
const has = (...files: string[]) => (f: string) => files.includes(f)
const noLogin = async () => []

describe('pnpmCommand (12/12 업데이트 빌드의 spawn pnpm ENOENT)', () => {
  it('지금 PATH에 있으면 그 pnpm을 쓰고 로그인 셸은 읽지 않는다', async () => {
    let read = false
    const p = await pnpmCommand({ PATH: '/a/bin:/usr/bin' }, { home, execPath: '/n/bin/node', exe: has('/a/bin/pnpm'), login: async () => { read = true; return [] } })
    expect(p).toMatchObject({ cmd: '/a/bin/pnpm', pre: [] })
    expect(read).toBe(false)
  })

  it('서비스의 짧은 PATH에 없어도 서버를 돌리는 Node 옆(Homebrew node@22 등)에서 찾는다', async () => {
    const p = await pnpmCommand({ PATH: '/usr/bin:/bin' }, { home, execPath: '/opt/homebrew/Cellar/node@22/22.1.0/bin/node', exe: has('/opt/homebrew/Cellar/node@22/22.1.0/bin/pnpm'), login: noLogin })
    expect(p.cmd).toBe('/opt/homebrew/Cellar/node@22/22.1.0/bin/pnpm')
    expect(p.env.PATH?.split(':')).toContain('/opt/homebrew/Cellar/node@22/22.1.0/bin')
  })

  it('흔한 자리에 없으면 로그인 셸의 PATH에서 찾고, 그 폴더를 PATH에 넣는다', async () => {
    const p = await pnpmCommand({ PATH: '/usr/bin:/bin' }, { home, execPath: '/x/node', exe: has('/Users/me/.nvm/versions/node/v22/bin/pnpm'), login: async () => ['/Users/me/.nvm/versions/node/v22/bin', '/usr/bin'] })
    expect(p.cmd).toBe('/Users/me/.nvm/versions/node/v22/bin/pnpm')
    expect(p.env.PATH?.split(':')).toContain('/Users/me/.nvm/versions/node/v22/bin')
  })

  it('pnpm이 없고 corepack만 있으면 corepack pnpm으로 부른다 (packageManager의 버전)', async () => {
    const p = await pnpmCommand({ PATH: '/usr/bin' }, { home, execPath: '/opt/homebrew/opt/node@22/bin/node', exe: has('/opt/homebrew/opt/node@22/bin/corepack'), login: noLogin })
    expect(p).toMatchObject({ cmd: '/opt/homebrew/opt/node@22/bin/corepack', pre: ['pnpm'] })
    expect(p.env.COREPACK_ENABLE_DOWNLOAD_PROMPT).toBe('0')
  })

  it('끝내 없으면 찾아본 곳을 담은 오류를 낸다', async () => {
    const e = await pnpmCommand({ PATH: '/usr/bin' }, { home, execPath: '/x/node', exe: () => false, login: noLogin }).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(PnpmNotFound)
    expect((e as PnpmNotFound).searched).toContain('/Users/me/Library/pnpm')
  })
})

describe('pnpmDirs', () => {
  it('지금 PATH → Node 옆 → 로그인 셸 → 흔한 자리 차례이고 겹침과 상대 경로는 뺀다', () => {
    const d = pnpmDirs({ PATH: '/a:rel:/a', PNPM_HOME: '/p' }, ['/l', '/a'], '/n/node', home)
    expect(d.slice(0, 4)).toEqual(['/a', '/n', '/l', '/p'])
    expect(d).toContain('/opt/homebrew/opt/node@22/bin')
    expect(d).not.toContain('rel')
  })
})

describe('loginShellPath', () => {
  it('셸 설정이 찍는 다른 출력은 빼고 표시 사이의 PATH만 읽는다', async () => {
    let call: { shell: string; args: string[] } | undefined
    const run = async (shell: string, args: string[]) => { call = { shell, args }; return 'welcome!\n__RW_LOGIN_PATH__/a/bin:/b/bin__RW_LOGIN_PATH__' }
    expect(await loginShellPath(run, { SHELL: '/bin/zsh' }, 'darwin')).toEqual(['/a/bin', '/b/bin'])
    expect(call?.shell).toBe('/bin/zsh')
    expect(call?.args[0]).toBe('-ilc')
  })
  it('셸이 실패하거나 윈도우면 빈 목록', async () => {
    expect(await loginShellPath(async () => { throw new Error('timeout') }, {}, 'darwin')).toEqual([])
    expect(await loginShellPath(async () => '__RW_LOGIN_PATH__/a__RW_LOGIN_PATH__', {}, 'win32')).toEqual([])
  })
})
