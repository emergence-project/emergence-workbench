import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { CalendarFeeds, fetchLike, mockIcalFetch, normalizeFeedUrl, SAMPLE_FEED_URL } from './calendarFeeds.js'
import { localDate } from './fsutil.js'
import { memorySecretStore, type SecretStore } from './secretStore.js'
import { SCREEN, passedPassword } from './testPassword.js'

// 달력 주소 (11/30): 주소는 보안 저장소에만, 화면 · 파일 · 오류 글에는 이름 · 호스트만. 주소는 모두 지어낸 시험 값
const GOOD = 'https://calendar.google.com/calendar/ical/test%40example.com/private-secret-token-1234/basic.ics'
const ICS = ['BEGIN:VCALENDAR', 'X-WR-CALNAME:연구 일정', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:세미나', 'DTSTART:20261201T100000', 'DTEND:20261201T110000', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
/** 구글에 연결하지 않은 컴퓨터의 맞추기 상태 (맞추는 시험은 calendarSync.test.ts) */
const OFF = { connected: false, at: null, error: null, running: expect.any(Boolean) }

let tmp: string
let app: ReturnType<typeof buildApp>
let secrets: SecretStore
let calls: string[]
let answer: () => Response | Promise<Response>

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-calendars-'))
  secrets = memorySecretStore()
  calls = []
  answer = () => new Response(ICS, { status: 200 })
  const fake = fetchLike(async (input) => { calls.push(String(input)); return answer() })
  const configDir = path.join(tmp, 'config')
  app = buildApp({ configDir, appPassword: passedPassword(configDir), calendars: new CalendarFeeds(configDir, secrets, fake) })
})
afterAll(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

const add = (url: string, label?: string) => app.inject({ method: 'POST', url: '/api/google/calendars', headers: SCREEN, payload: { url, ...(label && { label }) } })

describe('달력 주소', () => {
  it('https · webcal 주소만 받는다', () => {
    expect(normalizeFeedUrl(' webcal://calendar.google.com/a/basic.ics ')).toBe('https://calendar.google.com/a/basic.ics')
    expect(() => normalizeFeedUrl('http://calendar.google.com/a.ics')).toThrow(/https/)
    expect(() => normalizeFeedUrl('not a url')).toThrow()
    // 길이는 %XX로 늘어난 주소로 잰다
    expect(() => normalizeFeedUrl(`https://calendar.google.com/${'가'.repeat(300)}.ics`)).toThrow(/https/)
  })

  it('넣기 전에는 일정이 없고 「연결」 안내만', async () => {
    expect((await app.inject({ url: '/api/google/events?from=2026-11-29&to=2026-12-05' })).json()).toEqual({ feeds: 0, events: [] })
    expect((await app.inject({ url: '/api/google/calendars' })).json()).toEqual({ calendars: [], sync: OFF })
  })

  it('달력이 아니거나 열리지 않는 주소는 넣지 않고, 오류 글에 주소를 넣지 않는다', async () => {
    answer = () => new Response('<html>로그인</html>', { status: 200 })
    const html = await add(GOOD)
    expect(html.statusCode).toBe(400)
    answer = () => new Response('', { status: 404 })
    const missing = await add(GOOD)
    expect(missing.statusCode).toBe(502)
    expect(missing.json().error).toContain('404')
    answer = () => { throw new TypeError(`fetch failed ${GOOD}`) }
    const offline = await add(GOOD)
    expect(offline.statusCode).toBe(502)
    for (const r of [html, missing, offline]) expect(r.body).not.toContain('private-secret-token')
    expect((await app.inject({ url: '/api/google/calendars' })).json()).toEqual({ calendars: [], sync: OFF })
    answer = () => new Response(ICS, { status: 200 })
  })

  it('넣으면 주소는 보안 저장소에만 두고, 화면과 설정 파일에는 이름 · 호스트만', async () => {
    const res = await add(GOOD.replace('https://', 'webcal://'))
    expect(res.statusCode).toBe(200)
    const [c] = res.json().calendars
    expect(c).toMatchObject({ label: '연구 일정', host: 'calendar.google.com' })
    expect(c.missing).toBeUndefined()
    expect(await secrets.get(`calendar-feed-${c.id}`)).toBe(GOOD)
    for (const body of [res.body, (await app.inject({ url: '/api/google/calendars' })).body, fs.readFileSync(path.join(tmp, 'config/calendars.yaml'), 'utf8'), (await app.inject({ url: '/api/google/events?from=2026-11-29&to=2026-12-05' })).body])
      expect(body).not.toContain('private-secret-token')
    // 같은 주소는 두 번 넣지 않는다
    expect((await add(GOOD)).statusCode).toBe(409)
  })

  it('일정을 보이고, 받은 달력은 잠시 기억한다', async () => {
    calls.length = 0
    const r = (await app.inject({ url: '/api/google/events?from=2026-11-29&to=2026-12-05' })).json()
    expect(r).toMatchObject({ feeds: 1, events: [{ title: '세미나', calendar: '연구 일정', date: '2026-12-01' }] })
    expect(r.failed).toBeUndefined()
    expect(calls).toEqual([])
  })

  it('받지 못하면 전에 받은 일정을 보이고 그 달력 이름과 까닭을 알린다', async () => {
    const configDir = path.join(tmp, 'stale')
    let up = true, asked = 0
    let now = Date.now()
    const s = memorySecretStore()
    const feeds = new CalendarFeeds(configDir, s, fetchLike(async () => { asked++; return up ? new Response(ICS) : new Response('', { status: 404 }) }), () => now)
    await feeds.add(GOOD, '  내   달력  ')
    expect((await feeds.list())[0]!.label).toBe('내 달력')
    up = false
    // 5분 기억을 지나게
    now += 6 * 60_000
    const r = await feeds.events('2026-11-29', '2026-12-05')
    expect(r.events.map((e) => e.title)).toEqual(['세미나'])
    expect(r.failed).toEqual([{ label: '내 달력', error: expect.stringContaining('404') }])
    // 받지 못한 달력은 1분 동안 다시 묻지 않는다 (주간 달력을 넘길 때마다 기다리지 않게)
    asked = 0
    expect((await feeds.events('2026-11-29', '2026-12-05')).failed).toHaveLength(1)
    expect(asked).toBe(0)
    now += 2 * 60_000
    await feeds.events('2026-11-29', '2026-12-05')
    expect(asked).toBe(1)
  })

  it('이 컴퓨터의 보안 저장소에 주소가 없으면 missing으로 보이고 다시 넣으라고 알린다', async () => {
    const configDir = path.join(tmp, 'moved')
    const s = memorySecretStore()
    const feeds = new CalendarFeeds(configDir, s, fetchLike(async () => new Response(ICS)))
    const [c] = await feeds.add(GOOD)
    await s.remove(`calendar-feed-${c!.id}`)
    const fresh = new CalendarFeeds(configDir, s, fetchLike(async () => new Response(ICS)))
    expect((await fresh.list())[0]).toMatchObject({ id: c!.id, missing: true })
    expect((await fresh.events('2026-11-29', '2026-12-05')).failed[0]!.error).toContain('다시 넣어')
  })

  it('이름만 바꾸고 주소는 그대로이며, 빈 이름 · 없는 달력은 거절한다', async () => {
    const [c] = (await app.inject({ url: '/api/google/calendars' })).json().calendars
    const res = await app.inject({ method: 'PATCH', url: `/api/google/calendars/${c.id}`, payload: { label: '  연구   세미나 ' } })
    expect(res.json().calendars[0]).toMatchObject({ id: c.id, label: '연구 세미나' })
    expect(await secrets.get(`calendar-feed-${c.id}`)).toBe(GOOD)
    expect((await app.inject({ url: '/api/google/events?from=2026-11-29&to=2026-12-05' })).json().events[0].calendar).toBe('연구 세미나')
    expect((await app.inject({ method: 'PATCH', url: `/api/google/calendars/${c.id}`, payload: { label: '   ' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PATCH', url: '/api/google/calendars/00000000', payload: { label: 'x' } })).statusCode).toBe(404)
  })

  it('제거하면 보안 저장소의 주소도 지운다', async () => {
    const [c] = (await app.inject({ url: '/api/google/calendars' })).json().calendars
    const res = await app.inject({ method: 'DELETE', url: `/api/google/calendars/${c.id}`, headers: SCREEN })
    expect(res.json()).toEqual({ calendars: [], sync: OFF })
    expect(await secrets.get(`calendar-feed-${c.id}`)).toBeNull()
    expect((await app.inject({ method: 'DELETE', url: `/api/google/calendars/${c.id}`, headers: SCREEN })).statusCode).toBe(404)
  })

  it('예제 모드의 가짜 달력: 이번 주의 매주 회의 · 종일 일정', async () => {
    const feeds = new CalendarFeeds(path.join(tmp, 'sample'), memorySecretStore(), mockIcalFetch())
    await feeds.add(SAMPLE_FEED_URL)
    const now = new Date()
    const sun = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay())
    const mon = new Date(sun.getFullYear(), sun.getMonth(), sun.getDate() + 1)
    const sat = new Date(sun.getFullYear(), sun.getMonth(), sun.getDate() + 6)
    const { events } = await feeds.events(localDate(sun), localDate(sat))
    expect(events.map((e) => e.title)).toEqual(['그룹 미팅', '겨울 학교', '세미나: 그래프 마이너', '지도교수 면담', '학회 초록 마감'])
    expect(events[0]).toMatchObject({ date: localDate(mon), time: '10:00', location: '수학관 512' })
    expect(events[1]!.endDate > events[1]!.date).toBe(true)
    expect(events[4]).toMatchObject({ date: events[4]!.endDate })
    expect(events[4]!.time).toBeUndefined()
  })
})
