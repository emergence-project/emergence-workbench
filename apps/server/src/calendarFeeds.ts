import { randomBytes } from 'node:crypto'
import path from 'node:path'
import type { CalendarFeed, GoogleEvent as CalendarEvent } from '@rw/core/contract/google'
import { localDate, localTime } from './fsutil.js'
import { expandIcs, parseIcs, type IcsOccurrence } from './ical.js'
import type { SecretStore } from './secretStore.js'
import { WorkbenchError } from './workbench.js'
import { readYaml, writeYaml } from './yamlFile.js'
import { t as tx } from './i18n.js'

/**
 * 달력 주소 (11/30 사용자 결정: 구글 캘린더는 OAuth의 calendar.readonly 대신 사용자가 붙여 넣는 「iCal 형식의 비공개 주소」로 받는다).
 * - 주소는 비밀값이라(아는 사람은 누구나 일정을 본다) OS 보안 저장소(secretStore.ts)에 달력마다 한 칸
 *   `calendar-feed-<id>`로 두고, 화면에 보일 이름 · 호스트만 설정 폴더의 calendars.yaml에 둔다. 주소 전체는 화면 · 로그 · 오류 글에 내지 않는다.
 * - 구글에 연결한 컴퓨터끼리는 드라이브의 앱 전용 공간으로 맞춘다 (2027-01-01 사용자 결정, calendarSync.ts). 여기서는 받은 것을 합치기만 한다(merge).
 * - 받은 달력 글은 5분 기억한다. 받지 못하면 전에 받은 것을 보이고 그 달력 이름과 까닭을 함께 돌려준다.
 * - 읽기만 한다. 구글 계정 연결(google.ts)과 따로다: 구글에 로그인하지 않아도 주소만 넣으면 된다.
 */

const FILE = 'calendars.yaml'
const secretKey = (id: string) => `calendar-feed-${id}`
const FRESH_MS = 5 * 60_000
/** 받지 못한 달력은 이만큼 다시 묻지 않는다: 주간 달력을 넘길 때마다 20초씩 기다리지 않게 */
const RETRY_MS = 60_000
const MAX_BYTES = 10 * 1024 * 1024
const TIMEOUT_MS = 20_000

/** at: 이름을 마지막으로 고친 때 (없으면 넣은 때). 두 컴퓨터가 고쳤으면 늦은 쪽을 따른다 */
interface Stored { id: string; label: string; host: string; added: string; at?: string }

export const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export const isFeedId =(id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}$/.test(id)

/** 다른 컴퓨터와 주고받는 달력 하나 (calendarSync.ts). 주소가 들었으니 로그 · 화면에 내지 않는다 */
export interface SharedCalendar { id: string; label: string; url: string; added: string; at: string }
/** 드라이브에서 읽은 것. removed = 제거 표시가 있는 달력, unknown = 읽지 못한 파일이 있는 달력(새 버전의 앱이 쓴 것 등): 고쳐 쓰지 않는다. 제거한 달력의 것만 지운다(주소가 들었을 수 있다) */
export interface SharedCalendars { live: SharedCalendar[]; removed: string[]; unknown: string[] }

export type FetchLike = typeof fetch

export class CalendarFeeds {
  private readonly file: string
  private readonly cache = new Map<string, { at: number; text: string }>()
  private readonly failures = new Map<string, { at: number; error: Error }>()
  /** 넣기 · 빼기는 하나씩: 동시에 넣으면 목록 파일을 서로 덮는다 */
  private queue: Promise<unknown> = Promise.resolve()

  /** now: 시험에서 시각을 옮긴다 */
  constructor(configDir: string, private readonly secrets: SecretStore, private readonly fetchImpl: FetchLike = fetch, private readonly now: () => number = Date.now) {
    this.file = path.join(configDir, FILE)
  }

  private read(key: 'calendars' | 'removed'): unknown[] {
    let raw: unknown
    try { raw = readYaml(this.file) } catch { return [] }
    const list = isRecord(raw) ? raw[key] : undefined
    return Array.isArray(list) ? list : []
  }

  private stored(): Stored[] {
    return this.read('calendars').flatMap((c) => isRecord(c) && isFeedId(c.id)
      ? [{ id: c.id, label: String(c.label ?? ''), host: String(c.host ?? ''), added: String(c.added ?? ''), ...(c.at ? { at: String(c.at) } : {}) }] : [])
  }

  /** 제거한 달력의 id. 꺼져 있던 컴퓨터가 옛 달력을 다시 올려도 되살아나지 않게 남긴다 (주소 · 이름은 남기지 않는다) */
  private removedIds(): string[] { return this.read('removed').filter(isFeedId) }

  private save(list: Stored[], removed: readonly string[] = this.removedIds()): void {
    writeYaml(this.file, { calendars: list, ...(removed.length && { removed: [...removed] }) }, { header: '# 달력 주소의 이름 (주소는 OS 보안 저장소에). removed는 제거한 달력의 번호.\n' })
  }

  /** 넣은 달력들. 주소는 보내지 않는다. missing: 이 컴퓨터의 보안 저장소에 주소가 없음 (설정 폴더만 옮겨 온 경우 등) */
  async list(): Promise<CalendarFeed[]> {
    return Promise.all(this.stored().map(async ({ at: _at, ...c }) => ({ ...c, ...(!(await this.secrets.get(secretKey(c.id))) && { missing: true as const }) })))
  }

  get count(): number { return this.stored().length }

  /** 주소를 한 번 받아 iCal 달력인지 확인하고 넣는다. 이름이 없으면 달력의 이름(X-WR-CALNAME), 그것도 없으면 호스트 */
  add(input: string, label?: string): Promise<CalendarFeed[]> {
    return this.serial(() => this.addNow(input, label))
  }

  /** everywhere: 구글에 연결되어 있어 내 컴퓨터 모두에서 뺀다. 아니면 이 컴퓨터에서만 */
  remove(id: string, everywhere = false): Promise<CalendarFeed[]> {
    return this.serial(() => this.removeNow(id, everywhere))
  }

  /**
   * 드라이브에서 읽은 달력들을 이 컴퓨터의 것과 합치고, 드라이브에 적을 것을 돌려준다.
   * - 제거는 늘 이긴다: 한 번 제거한 id는 다시 살아나지 않는다 (다시 넣으면 새 id).
   * - 이름은 늦게 고친 쪽. 드라이브에 없다는 것만으로는 지우지 않는다: 이 컴퓨터의 것을 다시 올린다.
   * - 두 컴퓨터가 따로 넣은 같은 주소는 먼저 넣은 것만 남긴다 (어느 컴퓨터에서 해도 같은 것이 남는다).
   */
  merge(remote: SharedCalendars): Promise<{ put: SharedCalendar[]; removed: string[] }> {
    return this.serial(async () => {
      let list = this.stored()
      const before = JSON.stringify(list)
      const removed = new Set([...this.removedIds(), ...remote.removed])
      const live = new Map(remote.live.filter((r) => !removed.has(r.id)).map((r) => [r.id, r]))
      for (const r of live.values()) {
        if ((await this.secrets.get(secretKey(r.id))) === null) { await this.secrets.set(secretKey(r.id), r.url); this.failures.delete(r.id) }
        const mine = list.find((c) => c.id === r.id)
        if (!mine) list.push({ id: r.id, label: cleanLabel(r.label), host: new URL(r.url).hostname, added: r.added, at: r.at })
        else if (r.at > (mine.at ?? mine.added)) { mine.label = cleanLabel(r.label); mine.at = r.at }
      }
      const urls = new Map<string, string>()
      for (const c of [...list].sort((a, b) => a.added.localeCompare(b.added) || a.id.localeCompare(b.id))) {
        const url = await this.secrets.get(secretKey(c.id))
        if (!url || removed.has(c.id)) continue
        if ([...urls.values()].includes(url)) removed.add(c.id)
        else urls.set(c.id, url)
      }
      for (const c of list) if (removed.has(c.id)) await this.forget(c.id)
      list = list.filter((c) => !removed.has(c.id))
      if (JSON.stringify(list) !== before || removed.size !== this.removedIds().length) this.save(list, [...removed])
      const put = list.flatMap((c) => {
        const url = urls.get(c.id), at = c.at ?? c.added
        if (!url || remote.unknown.includes(c.id) || (live.get(c.id)?.at ?? '') >= at) return []
        return [{ id: c.id, label: c.label, url, added: c.added, at }]
      })
      return { put, removed: [...removed] }
    })
  }

  /** 화면에 보일 이름만 바꾼다 (주소는 그대로) */
  rename(id: string, label: string): Promise<CalendarFeed[]> {
    return this.serial(async () => {
      const list = this.stored()
      const c = list.find((x) => x.id === id)
      if (!c) throw new WorkbenchError(404, tx('그 달력이 없습니다.', 'No such calendar.'))
      const name = cleanLabel(label)
      if (!name) throw new WorkbenchError(400, tx('이름을 적어 주세요.', 'Enter a name.'))
      c.label = name
      // 시계가 늦은 컴퓨터에서 고쳐도 방금 본 이름보다 늦은 때로 적는다
      c.at = new Date(Math.max(this.now(), (Date.parse(c.at ?? c.added) || 0) + 1)).toISOString()
      this.save(list)
      return this.list()
    })
  }

  private serial<T>(f: () => Promise<T>): Promise<T> {
    const run = this.queue.then(f, f)
    this.queue = run.catch(() => undefined)
    return run
  }

  private async addNow(input: string, label?: string): Promise<CalendarFeed[]> {
    const url = normalizeFeedUrl(input)
    const list = this.stored()
    for (const c of list) if ((await this.secrets.get(secretKey(c.id))) === url) throw new WorkbenchError(409, tx('이미 넣은 달력 주소입니다.', 'This calendar address is already added.'))
    const text = await this.download(url)
    const cal = parseIcs(text)
    const host = new URL(url).hostname
    // 제거한 달력의 번호는 다시 쓰지 않는다: 제거가 늘 이겨 새 달력이 지워진다
    const used = new Set([...list.map((c) => c.id), ...this.removedIds()])
    let id = randomBytes(4).toString('hex')
    while (used.has(id)) id = randomBytes(4).toString('hex')
    await this.secrets.set(secretKey(id), url)
    const name = cleanLabel(label ?? '') || cal.name?.slice(0, 80) || host
    this.save([...list, { id, label: name, host, added: new Date(this.now()).toISOString() }])
    this.cache.set(id, { at: this.now(), text })
    return this.list()
  }

  private async removeNow(id: string, everywhere: boolean): Promise<CalendarFeed[]> {
    const list = this.stored()
    if (!list.some((c) => c.id === id)) throw new WorkbenchError(404, tx('그 달력이 없습니다.', 'No such calendar.'))
    await this.forget(id)
    this.save(list.filter((c) => c.id !== id), everywhere ? [...new Set([...this.removedIds(), id])] : undefined)
    return this.list()
  }

  /** 이 컴퓨터에 둔 주소와 받은 일정을 지운다 */
  private async forget(id: string): Promise<void> {
    await this.secrets.remove(secretKey(id))
    this.cache.delete(id)
    this.failures.delete(id)
  }

  /** from~to(포함, YYYY-MM-DD)의 일정. 달력마다 따로 받고, 받지 못한 달력은 failed에 이름과 까닭 */
  async events(from: string, to: string): Promise<{ feeds: number; events: CalendarEvent[]; failed: { label: string; error: string }[] }> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw new WorkbenchError(400, tx('날짜는 YYYY-MM-DD', 'Dates must be YYYY-MM-DD'))
    const list = this.stored()
    const failed: { label: string; error: string }[] = []
    const all = await Promise.all(list.map(async (c) => {
      let text: string | undefined
      try { text = await this.text(c.id) } catch (e) {
        failed.push({ label: c.label, error: e instanceof Error ? e.message : String(e) })
        text = this.cache.get(c.id)?.text
      }
      if (!text) return []
      try { return expandIcs(parseIcs(text), from, to).map((o) => toEvent(o, c.id, c.label)) } catch {
        failed.push({ label: c.label, error: tx('달력을 읽지 못했습니다.', 'Could not read the calendar.') }); return []
      }
    }))
    const seen = new Set<string>()
    const events = all.flat().filter((e) => !seen.has(e.id) && !!seen.add(e.id))
    events.sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
    return { feeds: list.length, events, failed }
  }

  private async text(id: string): Promise<string> {
    const hit = this.cache.get(id)
    if (hit && this.now() - hit.at < FRESH_MS) return hit.text
    const failed = this.failures.get(id)
    if (failed && this.now() - failed.at < RETRY_MS) throw failed.error
    try {
      const url = await this.secrets.get(secretKey(id))
      if (!url) throw new WorkbenchError(409, tx('이 컴퓨터에 이 달력의 주소가 없습니다. 제거하고 다시 넣어 주세요.', 'This computer has no address for this calendar. Remove it and add it again.'))
      const text = await this.download(url)
      this.cache.set(id, { at: this.now(), text })
      this.failures.delete(id)
      return text
    } catch (e) {
      this.failures.set(id, { at: this.now(), error: e instanceof Error ? e : new Error(String(e)) })
      throw e
    }
  }

  /** 주소에서 달력 글을 받는다. 오류 글에 주소를 넣지 않는다 */
  private async download(url: string): Promise<string> {
    let res: Response
    try {
      res = await this.fetchImpl(url, { headers: { accept: 'text/calendar, */*;q=0.5' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    } catch {
      throw new WorkbenchError(502, tx('달력 주소에 닿지 못했습니다. 인터넷 연결을 확인해 주세요.', 'Could not reach the calendar address. Check the internet connection.'))
    }
    if (!res.ok) throw new WorkbenchError(502, tx(
      `달력 주소가 열리지 않습니다 (HTTP ${res.status}). 주소를 다시 복사해 주세요. 학교 · 회사 계정이면 관리자가 비공개 주소를 막았을 수 있습니다.`,
      `The calendar address did not open (HTTP ${res.status}). Copy the address again. For a school or work account, an administrator may have turned off secret addresses.`))
    if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new WorkbenchError(502, tx('달력이 너무 큽니다 (10MB 넘음).', 'The calendar is too large (over 10 MB).'))
    const text = await res.text()
    if (text.length > MAX_BYTES) throw new WorkbenchError(502, tx('달력이 너무 큽니다 (10MB 넘음).', 'The calendar is too large (over 10 MB).'))
    if (!/^\s*BEGIN:VCALENDAR/i.test(text)) throw new WorkbenchError(400, tx('iCal 달력이 아닙니다. 구글 캘린더 설정의 「iCal 형식의 비공개 주소」를 복사해 넣어 주세요.', 'This is not an iCal calendar. Copy the "Secret address in iCal format" from Google Calendar settings.'))
    return text
  }
}

/** 달력 이름: 빈칸을 하나로, 80자까지 */
const cleanLabel = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 80)

/** webcal:// → https://, https만 받는다 (주소가 비밀값이라 평문 http로 보내지 않는다) */
export function normalizeFeedUrl(input: string): string {
  const s = input.trim().replace(/^webcals?:\/\//i, 'https://')
  let u: URL
  try { u = new URL(s) } catch { throw new WorkbenchError(400, tx('주소 모양이 아닙니다. https://로 시작하는 iCal 주소를 넣어 주세요.', 'Not an address. Enter an iCal address that starts with https://.')) }
  // 길이는 고친 주소로 잰다: 한글 등은 %XX로 늘어난다 (키체인 한 줄에 넣는다)
  if (u.protocol !== 'https:' || !u.hostname || u.href.length > 2000) throw new WorkbenchError(400, tx('https://로 시작하는 iCal 주소만 넣을 수 있습니다.', 'Only iCal addresses that start with https:// can be added.'))
  return u.href
}

/** 회차 하나 → 화면의 일정. 시각은 이 컴퓨터 시간대로 적는다 */
export function toEvent(o: IcsOccurrence, feedId: string, calendar: string): CalendarEvent {
  const base = { id: `${feedId}:${o.uid}:${o.key}`, calendar, title: o.title || tx('(제목 없음)', '(untitled)'), ...(o.location && { location: o.location }), ...(o.url && { link: o.url }) }
  if (o.allDay) {
    // 끝 날은 포함하지 않는다
    const last = new Date(`${o.allDay.end}T00:00:00`); last.setDate(last.getDate() - 1)
    const endDate = localDate(last)
    return { ...base, date: o.allDay.start, endDate: endDate < o.allDay.start ? o.allDay.start : endDate }
  }
  const s = new Date(o.timed!.start)
  const en = new Date(o.timed!.end)
  // 자정에 끝나는 일정(23:00–00:00)은 다음 날에 걸치지 않는다
  const last = en > s && en.getHours() === 0 && en.getMinutes() === 0 ? new Date(en.getTime() - 1) : en
  return { ...base, date: localDate(s), endDate: localDate(last), time: localTime(s), endTime: localTime(en) }
}

/** 예제 모드에 미리 넣어 두는 달력 주소 (가짜 fetch가 답한다) */
export const SAMPLE_FEED_URL = 'https://calendar.google.com/calendar/ical/sample%40example.com/private-0123456789abcdef/basic.ics'

/**
 * 예제 모드 · 시험용 가짜 달력: 이번 주(일요일 시작)를 기준으로 iCal 글을 만든다.
 * 매주 반복(그룹 미팅), 하루 일정 둘, 종일 일정(하루 · 여러 날)을 담는다. 시각은 이 컴퓨터 시각(시간대 없음)
 */
export function mockIcalFetch(now = () => new Date()): FetchLike {
  return fetchLike(async (input) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    if (url.href !== SAMPLE_FEED_URL) return new Response('Not Found', { status: 404 })
    const d = now()
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay() + 1)
    const day = (offset: number) => { const x = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + offset); return `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}` }
    const ev = (uid: string, summary: string, lines: string[]) => ['BEGIN:VEVENT', `UID:${uid}@example.com`, `SUMMARY:${summary}`, ...lines, 'END:VEVENT']
    const text = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sample//Calendar//EN', `X-WR-CALNAME:${tx('내 달력', 'My calendar')}`,
      ...ev('m1', tx('그룹 미팅', 'Group meeting'), [`LOCATION:${tx('수학관 512', 'Math 512')}`, `DTSTART:${day(-28)}T100000`, `DTEND:${day(-28)}T110000`, 'RRULE:FREQ=WEEKLY;BYDAY=MO']),
      ...ev('m2', tx('세미나: 그래프 마이너', 'Seminar: graph minors'), [`DTSTART:${day(2)}T160000`, `DTEND:${day(2)}T173000`]),
      ...ev('m3', tx('지도교수 면담', 'Meeting with advisor'), [`DTSTART:${day(3)}T140000`, 'DURATION:PT30M']),
      ...ev('m4', tx('학회 초록 마감', 'Conference abstract deadline'), [`DTSTART;VALUE=DATE:${day(4)}`, `DTEND;VALUE=DATE:${day(5)}`]),
      ...ev('m5', tx('겨울 학교', 'Winter school'), [`DTSTART;VALUE=DATE:${day(1)}`, `DTEND;VALUE=DATE:${day(3)}`]),
      'END:VCALENDAR', '',
    ].join('\r\n')
    return new Response(text, { status: 200, headers: { 'content-type': 'text/calendar; charset=utf-8' } })
  })
}

/** 주소 하나만 받는 가짜 fetch (예제 · 시험) */
export const fetchLike = (f: (input: string | URL | Request) => Promise<Response>): FetchLike => f
