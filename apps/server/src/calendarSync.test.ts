import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { CalendarFeeds, fetchLike } from './calendarFeeds.js'
import { CalendarSync, parseShared } from './calendarSync.js'
import { Google, mockGoogleFetch } from './google.js'
import { memorySecretStore, type SecretStore } from './secretStore.js'
import { SCREEN, passedPassword } from './testPassword.js'

// 달력 주소를 내 컴퓨터끼리 맞추기 (2027-01-01): 드라이브의 앱 전용 공간 하나를 여러 컴퓨터가 함께 쓴다. 주소는 모두 지어낸 시험 값
const url = (n: string) => `https://calendar.google.com/calendar/ical/${n}%40example.com/private-secret-${n}/basic.ics`
const ICS = ['BEGIN:VCALENDAR', 'X-WR-CALNAME:연구 일정', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:세미나', 'DTSTART:20261201T100000', 'DTEND:20261201T110000', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')

let tmp: string
let drive: ReturnType<typeof mockGoogleFetch>
let clock: number
beforeEach(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-calsync-')); drive = mockGoogleFetch(); clock = Date.parse('2027-01-01T00:00:00Z') })
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const signIn = (g: Google) => g.finish('code', new URL(g.authUrl('http://127.0.0.1/api/google/callback', '/')).searchParams.get('state')!)

interface Computer { dir: string; secrets: SecretStore; google: Google; feeds: CalendarFeeds; sync: CalendarSync; names(): Promise<string[]> }
async function computer(name: string, o: { connected?: boolean; fetch?: typeof fetch } = {}): Promise<Computer> {
  const dir = path.join(tmp, name)
  fs.mkdirSync(dir, { recursive: true })
  const google = new Google(dir, o.fetch ?? drive, true)
  if (o.connected !== false) await signIn(google)
  const secrets = memorySecretStore()
  const feeds = new CalendarFeeds(dir, secrets, fetchLike(async () => new Response(ICS)), () => (clock += 1000))
  return { dir, secrets, google, feeds, sync: new CalendarSync(google, feeds), names: async () => (await feeds.list()).map((c) => c.label) }
}
const inDrive = () => [...drive.files.values()].join('\n')

describe('달력 주소를 내 컴퓨터끼리 맞추기', () => {
  it('한 컴퓨터에서 넣으면, 구글에 연결한 새 컴퓨터가 옛 컴퓨터 없이 주소를 받아 일정을 보인다', async () => {
    const a = await computer('a')
    const [c] = await a.feeds.add(url('one'))
    await a.sync.run()
    const b = await computer('b')
    await b.sync.run()
    expect(await b.feeds.list()).toEqual([{ id: c!.id, label: '연구 일정', host: 'calendar.google.com', added: c!.added }])
    expect(await b.secrets.get(`calendar-feed-${c!.id}`)).toBe(url('one'))
    expect((await b.feeds.events('2026-11-29', '2026-12-05')).events).toHaveLength(1)
    // 주소는 설정 파일에 남지 않는다
    expect(fs.readFileSync(path.join(b.dir, 'calendars.yaml'), 'utf8')).not.toContain('private-secret')
    expect(b.sync.view()).toMatchObject({ connected: true, error: null, at: expect.any(String) })
  })

  it('바뀐 것이 없으면 드라이브에 다시 쓰지 않는다', async () => {
    const a = await computer('a'), b = await computer('b')
    await a.feeds.add(url('one'))
    for (const x of [a, b, a, b]) await x.sync.run()
    expect([...drive.files.keys()]).toEqual(['mock-file-1'])
  })

  it('제거하면 모두에서 빠지고 드라이브에서 주소가 지워지며, 꺼져 있던 컴퓨터가 되살리지 않는다', async () => {
    const a = await computer('a'), b = await computer('b')
    const [c] = await a.feeds.add(url('one'))
    await a.sync.run(); await b.sync.run()
    await a.feeds.remove(c!.id, true)
    await a.sync.run()
    expect(inDrive()).not.toContain('private-secret')
    // b는 그 사이 이름을 고쳤어도 제거가 이긴다
    await b.feeds.rename(c!.id, '고친 이름')
    await b.sync.run(); await a.sync.run()
    expect(await b.names()).toEqual([])
    expect(await b.secrets.get(`calendar-feed-${c!.id}`)).toBeNull()
    expect(await a.names()).toEqual([])
    expect(inDrive()).not.toContain('private-secret')
    // 같은 주소를 다시 넣으면 다시 보인다
    await a.feeds.add(url('one')); await a.sync.run(); await b.sync.run()
    expect(await b.names()).toEqual(['연구 일정'])
  })

  it('이름은 늦게 고친 쪽을 따르고, 시계가 늦은 컴퓨터에서 고쳐도 방금 본 이름을 이긴다', async () => {
    const a = await computer('a'), b = await computer('b')
    const [c] = await a.feeds.add(url('one'))
    await a.sync.run(); await b.sync.run()
    await a.feeds.rename(c!.id, '먼저'); await b.feeds.rename(c!.id, '나중')
    await b.sync.run(); await a.sync.run(); await b.sync.run()
    expect([await a.names(), await b.names()]).toEqual([['나중'], ['나중']])
    clock -= 86_400_000
    await a.feeds.rename(c!.id, '시계가 늦은 곳')
    await a.sync.run(); await b.sync.run()
    expect(await b.names()).toEqual(['시계가 늦은 곳'])
  })

  it('두 컴퓨터가 따로 넣은 같은 주소는 하나만 남고, 다른 주소는 모두 남는다', async () => {
    const a = await computer('a'), b = await computer('b')
    const [first] = await a.feeds.add(url('one'), '가')
    await b.feeds.add(url('one'), '나'); await b.feeds.add(url('two'), '다')
    for (const x of [b, a, b, a]) await x.sync.run()
    for (const x of [a, b]) expect((await x.names()).sort()).toEqual(['가', '다'])
    expect((await b.feeds.list()).some((c) => c.id === first!.id)).toBe(true)
  })

  it('드라이브에서 파일이 사라진 것만으로는 지우지 않고 다시 올린다', async () => {
    const a = await computer('a')
    await a.feeds.add(url('one')); await a.sync.run()
    drive.files.clear()
    await a.sync.run()
    expect(await a.names()).toEqual(['연구 일정'])
    expect(inDrive()).toContain('private-secret-one')
  })

  it('읽지 못하는 파일(새 버전의 앱 등)은 건드리지 않는다', async () => {
    const a = await computer('a')
    await a.feeds.add(url('one')); await a.sync.run()
    const id = [...drive.files.keys()][0]!
    drive.files.set(id, '{"version":2}')
    const again = new CalendarSync(a.google, a.feeds)
    await again.run()
    expect(drive.files.get(id)).toBe('{"version":2}')
    expect(await a.names()).toEqual(['연구 일정'])
    // https가 아닌 주소 · 깨진 글도 받지 않는다
    expect(parseShared('00000000', JSON.stringify({ version: 1, label: 'x', url: 'http://a/b.ics', added: '2027-01-01', at: '2027-01-01' }))).toBe('unknown')
    expect(parseShared('00000000', 'nope')).toBe('unknown')
  })

  it('제거한 달력의 파일은 읽지 못해도 지워 주소를 남기지 않고, 다른 달력의 읽지 못하는 파일은 남긴다', async () => {
    const a = await computer('a')
    await a.feeds.add(url('one')); await a.feeds.add(url('two'))
    await a.sync.run()
    // 새 버전의 앱이 두 파일을 모두 이 앱이 모르는 모양으로 바꿨다
    const [one, two] = ['one', 'two'].map((n) => [...drive.files].find(([, text]) => text.includes(`private-secret-${n}`))![0])
    drive.files.set(one!, JSON.stringify({ version: 2, address: url('one') }))
    drive.files.set(two!, JSON.stringify({ version: 2, address: url('two') }))
    const c = (await a.feeds.list())[0]!
    await a.feeds.remove(c.id, true)
    await new CalendarSync(a.google, a.feeds).run()
    expect(inDrive()).not.toContain('private-secret-one')
    expect(inDrive()).toContain('"removed":true')
    expect(drive.files.get(two!)).toBe(JSON.stringify({ version: 2, address: url('two') }))
  })

  it('구글에 연결하지 않았으면 올리지 않고, 그때의 제거는 이 컴퓨터에서만', async () => {
    const a = await computer('a'), b = await computer('b')
    const [c] = await a.feeds.add(url('one')); await a.sync.run(); await b.sync.run()
    await b.google.disconnect()
    await b.feeds.add(url('two')); await b.sync.run()
    expect(inDrive()).not.toContain('private-secret-two')
    expect(b.sync.view()).toEqual({ connected: false, running: false, at: null, error: null })
    await b.feeds.remove(c!.id, b.sync.on)
    await a.sync.run()
    expect(await a.names()).toEqual(['연구 일정'])
  })

  it('닿지 못하면 그대로 두고 까닭만 남기며(주소 없이), 다시 되면 맞춘다', async () => {
    let up = true
    const flaky: typeof fetch = async (i, init) => { if (!up) throw new TypeError(`fetch failed ${url('one')}`); return drive(i, init) }
    const a = await computer('a', { fetch: flaky })
    up = false
    await a.feeds.add(url('one')); await a.sync.run()
    expect(a.sync.view().error).toBeTruthy()
    expect(JSON.stringify(a.sync.view())).not.toContain('private-secret')
    expect(await a.names()).toEqual(['연구 일정'])
    up = true
    await a.sync.run()
    expect(a.sync.view().error).toBeNull()
    expect(inDrive()).toContain('private-secret-one')
  })

  it('맞추는 중에 제거해도 이어서 한 번 더 맞춰 드라이브에 주소가 남지 않는다', async () => {
    let hold: (() => void) | null = null
    const slow: typeof fetch = async (i, init) => {
      if (init?.method === 'POST' && String(i).includes('/upload/') && !hold) await new Promise<void>((r) => { hold = r })
      return drive(i, init)
    }
    const a = await computer('a', { fetch: slow })
    const [c] = await a.feeds.add(url('one'))
    const first = a.sync.run()
    while (!hold) await new Promise((r) => setTimeout(r, 1))
    await a.feeds.remove(c!.id, true)
    void a.sync.run()
    ;(hold as () => void)()
    await first
    expect(inDrive()).not.toContain('private-secret')
  })

  it('화면의 답: 상태를 함께 보내고, 주소는 보내지 않으며, 제거에는 앱 비밀번호를 묻는다', async () => {
    const a = await computer('a')
    const app = buildApp({ configDir: a.dir, appPassword: passedPassword(a.dir), google: a.google, calendars: a.feeds })
    const added = await app.inject({ method: 'POST', url: '/api/google/calendars', headers: SCREEN, payload: { url: url('one') } })
    const done = await app.inject({ method: 'POST', url: '/api/google/calendars/sync' })
    expect(done.json()).toMatchObject({ calendars: [{ label: '연구 일정' }], sync: { connected: true, running: false, error: null } })
    for (const r of [added, done]) expect(r.body).not.toContain('private-secret')
    const id = done.json().calendars[0].id
    expect((await app.inject({ method: 'DELETE', url: `/api/google/calendars/${id}` })).statusCode).toBeGreaterThanOrEqual(400)
    expect((await app.inject({ method: 'DELETE', url: `/api/google/calendars/${id}`, headers: SCREEN })).json().calendars).toEqual([])
    await app.inject({ method: 'POST', url: '/api/google/calendars/sync' })
    expect(inDrive()).not.toContain('private-secret')
    await app.close()
  })
})
