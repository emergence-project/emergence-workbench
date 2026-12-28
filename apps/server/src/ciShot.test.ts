// feedback_answer의 after가 CI 그림을 받는 길 (12/28 피드백): 묶음 전체가 아니라 그림 한 장만 받고, 받지 못한 까닭을 나눠 알린다
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appWorktrees, THIS_APP } from './appWorktree.js'
import { ciShot, SHOTS_TIMEOUT, type ReadArtifact } from './ciShot.js'
import { crc32, makeZip } from './zip.js'
import { NotPickable, pickFromZip } from './zipPick.js'

/** upload-artifact처럼 흘려 쓴 zip: 눌러 담고, 로컬 머리말의 크기는 0이고 뒤에 적으며, 덧붙임 칸이 있다 */
function streamedZip(files: Record<string, Buffer>, comment = ''): Buffer {
  const locals: Buffer[] = [], dirs: Buffer[] = []
  let at = 0
  for (const [n, data] of Object.entries(files)) {
    const name = Buffer.from(n), packed = deflateRawSync(data), extra = Buffer.alloc(9)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 6); local.writeUInt16LE(8, 8)
    local.writeUInt16LE(name.length, 26); local.writeUInt16LE(extra.length, 28)
    const after = Buffer.alloc(16)
    after.writeUInt32LE(0x08074b50, 0); after.writeUInt32LE(crc32(data), 4); after.writeUInt32LE(packed.length, 8); after.writeUInt32LE(data.length, 12)
    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 8); dir.writeUInt16LE(8, 10)
    dir.writeUInt32LE(crc32(data), 16); dir.writeUInt32LE(packed.length, 20); dir.writeUInt32LE(data.length, 24)
    dir.writeUInt16LE(name.length, 28); dir.writeUInt32LE(at, 42)
    const whole = Buffer.concat([local, name, extra, packed, after])
    locals.push(whole); dirs.push(dir, name)
    at += whole.length
  }
  const dir = Buffer.concat(dirs), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16); end.writeUInt16LE(comment.length, 20)
  return Buffer.concat([...locals, dir, end, Buffer.from(comment)])
}
/** 눌리지 않는 바이트 (그림처럼) */
const noise = (n: number) => randomBytes(n)

describe('zip에서 파일 하나만 꺼내기', () => {
  const reader = (zip: Buffer) => {
    let got = 0
    return { read: async (s: number, e: number) => { got += e - s; return zip.subarray(s, e) }, got: () => got }
  }

  it('큰 묶음에서 그 그림의 자리만 읽는다', async () => {
    const files = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`s${i}.png`, noise(200_000)]))
    const zip = streamedZip(files), r = reader(zip)
    expect((await pickFromZip(r.read, zip.length, 's7.png'))!.equals(files['s7.png']!)).toBe(true)
    expect(zip.length).toBeGreaterThan(7_900_000)
    expect(r.got()).toBeLessThan(600_000)
  })

  it('목차가 끝 조각보다 길면 목차를 따로 읽는다', async () => {
    const zip = streamedZip({ ...Object.fromEntries(Array.from({ length: 4000 }, (_, i) => [`screen-with-a-long-name-${i}.png`, Buffer.from('x')])), 'home.png': Buffer.from('HOME') })
    expect(String(await pickFromZip(reader(zip).read, zip.length, 'home.png'))).toBe('HOME')
    expect(String(await pickFromZip(reader(zip).read, zip.length, 'screen-with-a-long-name-0.png'))).toBe('x')
  })

  it('누르지 않은 zip · 주석이 있는 zip도 읽고, 없는 이름은 undefined', async () => {
    const plain = makeZip([{ name: 'a.png', data: 'A' }, { name: 'b.png', data: 'B' }])
    expect(String(await pickFromZip(reader(plain).read, plain.length, 'b.png'))).toBe('B')
    expect(await pickFromZip(reader(plain).read, plain.length, 'c.png')).toBeUndefined()
    const noted = streamedZip({ 'a.png': Buffer.from('A') }, 'PK\x05\x06 note that is longer than an end record')
    expect(String(await pickFromZip(reader(noted).read, noted.length, 'a.png'))).toBe('A')
  })

  it('zip이 아니거나, 달란 만큼 오지 않거나, 내용이 깨졌으면 NotPickable', async () => {
    const zip = makeZip([{ name: 'a.png', data: 'AAAA' }])
    await expect(pickFromZip(reader(Buffer.alloc(500)).read, 500, 'a.png')).rejects.toBeInstanceOf(NotPickable)
    await expect(pickFromZip(async () => zip, zip.length - 1, 'a.png')).rejects.toBeInstanceOf(NotPickable)
    const bad = Buffer.from(zip); bad[36] = 0
    await expect(pickFromZip(reader(bad).read, bad.length, 'a.png')).rejects.toBeInstanceOf(NotPickable)
  })
})

describe('CI가 찍은 화면 그림 받기', () => {
  let base: string
  beforeAll(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cishot-')) })
  afterAll(() => fs.rmSync(base, { recursive: true, force: true }))

  const zip = streamedZip({ 'home.png': Buffer.from('PNG') })
  const artifact = (id: number, o: object = {}) => ({ id, name: 'shots', size_in_bytes: zip.length, expired: false, ...o })
  /** 가짜 gh: 마지막 실행의 상태, 산출물 목록, 조각 읽기, 통째 받기 */
  const shot = (name: string, o: { runs?: string; artifacts?: object[] | (() => never); part?: ReadArtifact; download?: (to: string, timeout?: number) => void } = {}) =>
    ciShot(async (_dir, args, timeout) => {
      if (args[1] === 'list') return o.runs ?? '[{"databaseId":5,"status":"completed"}]'
      if (args[0] === 'api') return JSON.stringify({ artifacts: typeof o.artifacts === 'function' ? o.artifacts() : o.artifacts ?? [artifact(9)] })
      if (!o.download) throw new Error('묶음을 통째로 받으면 안 된다')
      o.download(args[args.indexOf('--dir') + 1]!, timeout)
      return ''
    }, base, base, { branch: 'claude/x', workflow: 'ci.yml', name }, o.part ?? (async (_dir, _id, start, end) => zip.subarray(start, end)))
  const fail = (stderr: string, more: object = {}) => { throw Object.assign(new Error('Command failed: gh'), { stderr, ...more }) }

  it('묶음을 통째로 받지 않고 그 그림만 준다. 폴더에 아무것도 남기지 않는다', async () => {
    expect(String(await shot('home'))).toBe('PNG')
    expect(fs.readdirSync(base)).toEqual([])
  })

  it('다시 돌린 실행이면 가장 새 묶음을 읽고, 지워진 묶음은 뺀다', async () => {
    const ids: number[] = []
    await shot('home', { artifacts: [artifact(7), artifact(9), artifact(8), artifact(10, { expired: true })], part: async (_d, id, s, e) => { ids.push(id); return zip.subarray(s, e) } })
    expect(new Set(ids)).toEqual(new Set([9]))
    await expect(shot('home', { artifacts: [artifact(10, { expired: true })] })).rejects.toThrow(/그림 묶음이 없습니다/)
  })

  it('묶음에 그 이름이 없으면 이름을 확인하라고 한다', async () => {
    await expect(shot('hoem')).rejects.toThrow(/CI 실행 5의 그림 묶음은 읽었지만.*screens\.mjs/)
  })

  it('조각으로 읽을 수 없으면 통째로 받고, 임시 폴더는 남기지 않는다', async () => {
    let limit: number | undefined
    const part: ReadArtifact = async () => { throw new NotPickable('whole') }
    const png = (to: string, timeout?: number) => { limit = timeout; fs.writeFileSync(path.join(to, 'home.png'), 'WHOLE') }
    expect(String(await shot('home', { part, download: png }))).toBe('WHOLE')
    expect(limit).toBe(SHOTS_TIMEOUT)
    await expect(shot('hoem', { part, download: png })).rejects.toThrow(/이 이름의 그림이 없습니다/)
    await expect(shot('home', { part, download: () => fail('', { killed: true }) })).rejects.toThrow(/300초 안에 끝나지 않아/)
    expect(fs.readdirSync(base)).toEqual([])
  })

  it('받기가 실패하면 통째로 다시 받지 않고 gh의 오류를 싣고, 주소의 서명은 지운다', async () => {
    await expect(shot('home', { artifacts: () => fail('HTTP 502: Bad Gateway\n') })).rejects.toThrow(/내려받지 못했습니다.*gh: HTTP 502: Bad Gateway/)
    const e = await shot('home', { part: async () => fail('Get "https://blob.example/a.zip?sig=SECRET&se=1": connection reset') }).catch((x: Error) => x.message)
    expect(e).toContain('connection reset')
    expect(e).not.toContain('SECRET')
    await expect(shot('home', { part: async () => fail('', { killed: true }) })).rejects.toThrow(/60초 안에 끝나지 않아/)
  })

  it('CI가 끝나지 않았거나 없으면 그렇게 알린다', async () => {
    await expect(shot('home', { runs: '[{"databaseId":5,"status":"in_progress"}]' })).rejects.toThrow(/아직 끝나지 않았습니다/)
    await expect(shot('home', { runs: '[]' })).rejects.toThrow(/CI 실행이 없습니다/)
  })

  it('CI 실행 목록을 읽지 못하면 gh의 오류를 싣고 내려받지 않는다', async () => {
    const calls: string[] = []
    const work = appWorktrees(base, base, undefined, THIS_APP, async (_dir, args) => {
      calls.push(args[1]!)
      throw Object.assign(new Error('Command failed: gh'), { stderr: 'HTTP 502: Bad Gateway\n' })
    })
    await expect(work.shot(base, 'claude/x', 'home')).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/CI 실행을 읽지 못했습니다.*gh: HTTP 502: Bad Gateway/) })
    expect(calls).toEqual(['list'])
  })

  it('CI가 화면 그림을 찍지 않는 앱은 gh를 부르지 않고 after 없이 보내라고 한다', async () => {
    let called = false
    const work = appWorktrees(base, base, undefined, { ...THIS_APP, shotsWorkflow: undefined }, async () => { called = true; return '[]' })
    await expect(work.shot(base, 'claude/x', 'home')).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/화면 그림을 찍지 않습니다\. after 없이/) })
    expect(called).toBe(false)
  })
})

describe('진짜 gh로 조각 받기', () => {
  // gh가 옮겨 간 주소에 Range를 보내지 않게 되면 180MB를 통째로 받게 된다: 가짜 GitHub(HTTP 대리 서버)으로 본다. gh가 없는 곳에서는 건너뛴다
  const has = (process.env.PATH ?? '').split(path.delimiter).some((d) => fs.existsSync(path.join(d, 'gh')))
  it.skipIf(!has)('옮겨 간 주소에 Range를 보내고 로그인은 보내지 않으며, 바이트를 그대로 준다', async () => {
    const http = await import('node:http')
    const png = noise(50_000), zip = streamedZip({ 'other.png': noise(900_000), 'home.png': png })
    const auth: boolean[] = []
    let sent = 0
    const server = http.createServer((q, r) => {
      if (q.url!.endsWith('/zip')) { r.writeHead(302, { location: 'http://blob.example.test/a.zip?sig=S' }); r.end(); return }
      auth.push(!!q.headers.authorization)
      const m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range ?? '')
      const body = m ? zip.subarray(Number(m[1]), Number(m[2]) + 1) : zip
      sent += body.length
      r.writeHead(m ? 206 : 200, { 'content-type': 'application/zip' }); r.end(body)
    })
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no port')
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-gh-'))
    const proxy = `http://127.0.0.1:${address.port}`
    const env: Record<string, string> = { GH_CONFIG_DIR: home, GH_HOST: 'github.localhost', GH_REPO: 'github.localhost/o/r', GH_TOKEN: 'dummy', GH_ENTERPRISE_TOKEN: 'dummy', HTTP_PROXY: proxy, http_proxy: proxy, NO_PROXY: '', no_proxy: '' }
    const before = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]))
    Object.assign(process.env, env)
    try {
      const got = await ciShot(async (_dir, args) => args[1] === 'list' ? '[{"databaseId":5,"status":"completed"}]' : JSON.stringify({ artifacts: [{ id: 9, name: 'shots', size_in_bytes: zip.length, expired: false }] }),
        home, home, { branch: 'claude/x', workflow: 'ci.yml', name: 'home' })
      expect(got.equals(png)).toBe(true)
      expect(auth).toEqual([false, false])
      expect(sent).toBeLessThan(zip.length / 2)
    } finally {
      for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
      server.close()
      fs.rmSync(home, { recursive: true, force: true })
    }
  })
})
