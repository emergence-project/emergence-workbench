/**
 * iCal(.ics) 달력 읽기 (11/30 사용자 결정: 구글 캘린더는 OAuth 대신 「iCal 형식의 비공개 주소」로 받는다).
 * 새 의존성 없이 한 주 달력에 필요한 만큼만: VEVENT의 시작 · 끝 · 기간, 종일 일정, 시간대(TZID),
 * 반복(RRULE: DAILY · WEEKLY · MONTHLY · YEARLY, INTERVAL · COUNT · UNTIL · BYDAY · BYMONTHDAY · BYMONTH · BYSETPOS · WKST),
 * 더한 날(RDATE) · 뺀 날(EXDATE) · 바꾼 회차(RECURRENCE-ID), 취소(STATUS:CANCELLED).
 * 시간대는 IANA 이름(Asia/Seoul)을 Intl로 바꾸고, 모르는 이름은 VTIMEZONE의 표준 시차로, 없으면 달력의 X-WR-TIMEZONE · 이 컴퓨터 시각으로 본다.
 * 돌려주는 시각은 절대 시각(ms)이고, 화면의 날짜 · 시각은 부르는 쪽이 이 컴퓨터 시간대로 적는다.
 */

const DAY_MS = 86_400_000

/** 시간대: IANA 이름, 'UTC', 'local'(이 컴퓨터), 'fixed:<분>'(고정 시차) */
type Zone = string

interface Prop { name: string; params: Record<string, string>; value: string }
interface Comp { type: string; props: Prop[]; children: Comp[] }

/** 날짜 하나: day는 1970-01-01부터의 날 수, secs는 그날의 초(종일이면 null) */
interface When { day: number; secs: number | null; zone: Zone }

export interface IcsOccurrence {
  uid: string
  /** 같은 일정의 회차를 가르는 열쇠 (종일 D:<날>, 시각 T:<ms>) */
  key: string
  title: string
  location?: string
  url?: string
  /** 종일: 시작 날과 끝 날(포함하지 않음) YYYY-MM-DD */
  allDay?: { start: string; end: string }
  /** 시각 있는 일정: 절대 시각 ms */
  timed?: { start: number; end: number }
}

export interface IcsCalendar { name?: string; comps: Comp[]; zone: Zone; zones: Map<string, Zone> }

// ---------- 읽기 ----------

/** 접힌 줄(CRLF 뒤 공백 · 탭)을 펴고 속성 · 묶음으로 나눈다 */
export function parseIcs(text: string): IcsCalendar {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n')
  const root: Comp = { type: 'ROOT', props: [], children: [] }
  const stack: Comp[] = [root]
  for (const line of lines) {
    if (!line.trim()) continue
    const p = parseLine(line)
    if (!p) continue
    if (p.name === 'BEGIN') { const c: Comp = { type: p.value.toUpperCase(), props: [], children: [] }; stack.at(-1)!.children.push(c); stack.push(c); continue }
    if (p.name === 'END') { if (stack.length > 1) stack.pop(); continue }
    stack.at(-1)!.props.push(p)
  }
  const cal = root.children.find((c) => c.type === 'VCALENDAR') ?? root
  const zones = new Map<string, Zone>()
  for (const tz of cal.children.filter((c) => c.type === 'VTIMEZONE')) {
    const id = prop(tz, 'TZID')?.value
    if (id) zones.set(id, zoneFromVtimezone(id, tz))
  }
  const wr = prop(cal, 'X-WR-TIMEZONE')?.value
  const name = prop(cal, 'X-WR-CALNAME')?.value
  return { ...(name && { name: unescapeText(name).trim() }), comps: cal.children, zone: (wr && validZone(wr)) ? wr : 'local', zones }
}

function parseLine(line: string): Prop | null {
  // 이름;매개변수=값;…:값 — 따옴표 안의 ; : 는 나누지 않는다
  let i = 0, quoted = false
  const parts: string[] = []
  let cur = ''
  for (; i < line.length; i++) {
    const ch = line[i]!
    if (ch === '"') { quoted = !quoted; cur += ch; continue }
    if (!quoted && ch === ':') break
    if (!quoted && ch === ';') { parts.push(cur); cur = ''; continue }
    cur += ch
  }
  if (i >= line.length) return null
  parts.push(cur)
  const name = parts[0]!.trim().toUpperCase()
  if (!name) return null
  const params: Record<string, string> = {}
  for (const kv of parts.slice(1)) {
    const eq = kv.indexOf('=')
    if (eq > 0) params[kv.slice(0, eq).trim().toUpperCase()] = kv.slice(eq + 1).replace(/^"|"$/g, '')
  }
  return { name, params, value: line.slice(i + 1) }
}

const prop = (c: Comp, name: string) => c.props.find((p) => p.name === name)
const props = (c: Comp, name: string) => c.props.filter((p) => p.name === name)

export const unescapeText = (s: string) => s.replace(/\\([nN,;\\])/g, (_m, c: string) => (c === 'n' || c === 'N' ? '\n' : c))

// ---------- 시간대 ----------

const fmts = new Map<string, Intl.DateTimeFormat>()
function validZone(z: string): boolean {
  if (fmts.has(z)) return true
  try { fmts.set(z, new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })); return true } catch { return false }
}

/** VTIMEZONE: 이름이 IANA면 그것, 경로 꼴(/mozilla.org/…/Europe/Berlin)이면 끝 두 마디, 아니면 표준 시차 */
function zoneFromVtimezone(id: string, tz: Comp): Zone {
  const iana = ianaOf(id)
  if (iana) return iana
  const std = tz.children.find((c) => c.type === 'STANDARD') ?? tz.children[0]
  const off = std && prop(std, 'TZOFFSETTO')?.value.match(/^([+-])(\d{2})(\d{2})/)
  return off ? `fixed:${(off[1] === '-' ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3]))}` : 'local'
}

function ianaOf(id: string): Zone | null {
  const clean = id.trim()
  if (validZone(clean)) return clean
  const tail = clean.split('/').filter(Boolean).slice(-2).join('/')
  return tail && validZone(tail) ? tail : null
}

function zoneOf(cal: IcsCalendar, tzid: string | undefined): Zone {
  if (!tzid) return cal.zone
  return cal.zones.get(tzid) ?? ianaOf(tzid) ?? cal.zone
}

/** 그 시각에 그 시간대가 UTC보다 앞선 ms */
function offsetMs(zone: string, ms: number): number {
  validZone(zone)
  const p: Record<string, number> = {}
  for (const x of fmts.get(zone)!.formatToParts(new Date(ms))) if (x.type !== 'literal') p[x.type] = Number(x.value)
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour! % 24, p.minute!, p.second!) - Math.floor(ms / 1000) * 1000
}

/** 그 시간대의 벽시계 시각 → 절대 시각 ms */
function wallToMs(day: number, secs: number, zone: Zone): number {
  const naive = day * DAY_MS + secs * 1000
  if (zone === 'UTC') return naive
  if (zone === 'local') {
    const d = new Date(naive)
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime()
  }
  if (zone.startsWith('fixed:')) return naive - Number(zone.slice(6)) * 60_000
  const o = offsetMs(zone, naive - offsetMs(zone, naive))
  const ms = naive - o
  // 일광 절약으로 건너뛴 시각(02:30 같은 없는 시각)은 건너뛰기 전의 시차로 본다 (RFC 5545 3.3.5: 03:30이 된다)
  const after = offsetMs(zone, ms)
  return after === o ? ms : naive - after
}

// ---------- 날짜 ----------

const dayOf = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m - 1, d) / DAY_MS)
const dayOfIso = (iso: string) => { const [y = 0, m = 1, d = 1] = iso.split('-').map(Number); return dayOf(y, m, d) }
function ymd(day: number): { y: number; m: number; d: number } {
  const t = new Date(day * DAY_MS)
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }
}
export const isoOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10)
/** 0 일요일 … 6 토요일 */
const weekday = (day: number) => (((day + 4) % 7) + 7) % 7
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** DTSTART 같은 값 하나 (VALUE=DATE면 종일). 틀린 모양이면 null */
function parseWhen(value: string, params: Record<string, string>, cal: IcsCalendar): When | null {
  const m = value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/)
  if (!m) return null
  const day = dayOf(Number(m[1]), Number(m[2]), Number(m[3]))
  if (m[4] === undefined || params.VALUE === 'DATE') return { day, secs: null, zone: cal.zone }
  return { day, secs: Number(m[4]) * 3600 + Number(m[5]) * 60 + Number(m[6] ?? 0), zone: m[7] ? 'UTC' : zoneOf(cal, params.TZID) }
}

/** 절대 시각 (종일이면 그날 0시, 그 일정의 시간대) */
const msOf = (w: When) => wallToMs(w.day, w.secs ?? 0, w.zone)
const keyOf = (w: When) => (w.secs === null ? `D:${w.day}` : `T:${msOf(w)}`)

/** RFC 5545 기간 (P1D, PT1H30M, P1W) → 초. 모양이 틀리면 null */
function parseDuration(v: string): number | null {
  const m = v.trim().match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/)
  if (!m || v.trim() === 'P' || v.trim().endsWith('T')) return null
  const s = Number(m[2] ?? 0) * 604800 + Number(m[3] ?? 0) * 86400 + Number(m[4] ?? 0) * 3600 + Number(m[5] ?? 0) * 60 + Number(m[6] ?? 0)
  return m[1] === '-' ? -s : s
}

// ---------- 반복 ----------

interface Rule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  interval: number
  count?: number
  until?: When
  byDay?: { n: number; wd: number }[]
  byMonthDay?: number[]
  byMonth?: number[]
  bySetPos?: number[]
  wkst: number
}

const WD: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }
const ints = (s: string | undefined) => s?.split(',').map(Number).filter((n) => Number.isInteger(n) && n !== 0)

/** 모르는 반복(HOURLY 등, BYWEEKNO · BYYEARDAY)은 null: 첫 회만 보인다 */
function parseRule(v: string, cal: IcsCalendar, zone: Zone): Rule | null {
  const kv = Object.fromEntries(v.split(';').map((x) => { const i = x.indexOf('='); return [x.slice(0, i).trim().toUpperCase(), x.slice(i + 1).trim()] }))
  const freq = kv.FREQ?.toUpperCase()
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY' && freq !== 'YEARLY') return null
  if (kv.BYWEEKNO || kv.BYYEARDAY || kv.BYHOUR || kv.BYMINUTE || kv.BYSECOND) return null
  const byDay = kv.BYDAY?.split(',').map((x) => x.trim().toUpperCase().match(/^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/)).filter((x) => !!x).map((x) => ({ n: Number(x[1] ?? 0), wd: WD[x[2]!]! }))
  // Z가 없는 UNTIL은 시작 시각의 시간대로 (RFC 5545 3.3.10)
  const until = kv.UNTIL ? parseWhen(kv.UNTIL, {}, { ...cal, zone }) ?? undefined : undefined
  const count = kv.COUNT ? Number(kv.COUNT) : undefined
  return {
    freq, interval: Math.max(1, Number(kv.INTERVAL) || 1), wkst: WD[kv.WKST?.toUpperCase() ?? 'MO'] ?? 1,
    ...(count && count > 0 && { count }), ...(until && { until }),
    ...(byDay?.length && { byDay }),
    ...(ints(kv.BYMONTHDAY)?.length && { byMonthDay: ints(kv.BYMONTHDAY) }),
    ...(ints(kv.BYMONTH)?.length && { byMonth: ints(kv.BYMONTH)!.filter((m) => m >= 1 && m <= 12) }),
    ...(ints(kv.BYSETPOS)?.length && { bySetPos: ints(kv.BYSETPOS) }),
  }
}

/** a~b(포함) 안에서 BYDAY에 맞는 날. n>0이면 그 안의 n번째, n<0이면 뒤에서 n번째 */
function byDayIn(a: number, b: number, byDay: { n: number; wd: number }[]): number[] {
  const out: number[] = []
  for (const { n, wd } of byDay) {
    const first = a + ((wd - weekday(a) + 7) % 7)
    const all: number[] = []
    for (let d = first; d <= b; d += 7) all.push(d)
    if (n === 0) out.push(...all)
    else { const pick = n > 0 ? all[n - 1] : all[all.length + n]; if (pick !== undefined) out.push(pick) }
  }
  return out
}

/** 한 달 안의 날들 (BYMONTHDAY · BYDAY, 둘 다 있으면 둘 다 맞는 날, 없으면 시작한 날짜) */
function monthDays(y: number, m: number, r: Rule, startD: number): number[] {
  const n = daysIn(y, m), first = dayOf(y, m, 1)
  let days: number[] | undefined
  if (r.byMonthDay) days = r.byMonthDay.map((md) => (md > 0 ? md : n + md + 1)).filter((d) => d >= 1 && d <= n).map((d) => first + d - 1)
  if (r.byDay) { const bd = byDayIn(first, first + n - 1, r.byDay); days = days ? days.filter((d) => bd.includes(d)) : bd }
  return days ?? (startD <= n ? [first + startD - 1] : [])
}

/** 한 주기(k번째)의 후보 날들 */
function periodDays(r: Rule, start: number, k: number): number[] {
  const s = ymd(start)
  const inMonth = (d: number) => !r.byMonth || r.byMonth.includes(ymd(d).m)
  let days: number[]
  if (r.freq === 'DAILY') {
    const d = start + k * r.interval, t = ymd(d)
    const md = !r.byMonthDay || r.byMonthDay.some((x) => (x > 0 ? x : daysIn(t.y, t.m) + x + 1) === t.d)
    days = inMonth(d) && md && (!r.byDay || r.byDay.some((b) => b.wd === weekday(d))) ? [d] : []
  } else if (r.freq === 'WEEKLY') {
    const ws = start - ((weekday(start) - r.wkst + 7) % 7) + k * 7 * r.interval
    days = (r.byDay ? r.byDay.map((b) => ws + ((b.wd - r.wkst + 7) % 7)) : [ws + ((weekday(start) - r.wkst + 7) % 7)]).filter(inMonth)
  } else if (r.freq === 'MONTHLY') {
    const idx = s.y * 12 + (s.m - 1) + k * r.interval
    const y = Math.floor(idx / 12), m = (idx % 12) + 1
    days = inMonth(dayOf(y, m, 1)) ? monthDays(y, m, r, s.d) : []
  } else {
    const y = s.y + k * r.interval
    if (r.byMonth) days = r.byMonth.flatMap((m) => (r.byDay || r.byMonthDay ? monthDays(y, m, r, s.d) : s.d <= daysIn(y, m) ? [dayOf(y, m, s.d)] : []))
    else if (r.byDay && !r.byMonthDay) days = byDayIn(dayOf(y, 1, 1), dayOf(y, 12, 31), r.byDay)
    else if (r.byMonthDay) days = Array.from({ length: 12 }, (_, i) => monthDays(y, i + 1, r, s.d)).flat()
    else days = s.d <= daysIn(y, s.m) ? [dayOf(y, s.m, s.d)] : []
  }
  days = [...new Set(days)].sort((a, b) => a - b)
  if (r.bySetPos) days = [...new Set(r.bySetPos.map((p) => (p > 0 ? days[p - 1] : days[days.length + p])).filter((d): d is number => d !== undefined))].sort((a, b) => a - b)
  return days
}

/** 주기를 이만큼 넘게 돌지 않는다 (하루마다 반복이 300년) */
const MAX_PERIODS = 110_000

/** k번째 주기의 첫날 */
function periodStart(r: Rule, start: number, k: number): number {
  const s = ymd(start)
  if (r.freq === 'DAILY') return start + k * r.interval
  if (r.freq === 'WEEKLY') return start - ((weekday(start) - r.wkst + 7) % 7) + k * 7 * r.interval
  if (r.freq === 'MONTHLY') { const idx = s.y * 12 + (s.m - 1) + k * r.interval; return dayOf(Math.floor(idx / 12), (idx % 12) + 1, 1) }
  return dayOf(s.y + k * r.interval, 1, 1)
}

/** 첫 주기 뒤 주기마다 회차 수가 늘 같으면 그 수, 아니면 0 (BYMONTH · BYSETPOS 등이 끼면 달마다 다르다) */
function perPeriod(r: Rule): number {
  if (r.byMonth || r.byMonthDay || r.bySetPos) return 0
  if (r.freq === 'DAILY') return r.byDay ? 0 : 1
  if (r.freq === 'WEEKLY') return r.byDay ? new Set(r.byDay.map((b) => b.wd)).size : 1
  return 0
}

/** 주기 하나의 가장 긴 날 수 (건너뛸 때 덜 건너뛰게) */
const periodLen = (r: Rule) => r.interval * (r.freq === 'DAILY' ? 1 : r.freq === 'WEEKLY' ? 7 : r.freq === 'MONTHLY' ? 31 : 366)

/**
 * 반복의 회차 시작 날들 (시작 날부터 차례로). 주기의 첫날이 endDay를 넘거나 COUNT · UNTIL에 닿으면 멈춘다.
 * COUNT가 없으면 skipTo보다 앞선 주기는 건너뛴다 (오래전에 시작한 매주 일정)
 */
function* ruleDays(r: Rule, dtstart: When, endDay: number, skipTo: number): Generator<number> {
  const u = r.until
  const pastUntil = (d: number): boolean => !!u && (
    u.secs === null ? d > u.day
      // 종일 일정에 시각 있는 UNTIL: 그날 0시(일정의 시간대)로 견준다
      : wallToMs(d, dtstart.secs ?? 0, dtstart.zone) > msOf(u))
  // 시작 날은 반복 규칙에 맞지 않아도 첫 회다 (RFC 5545 3.8.5.3)
  if (dtstart.day > endDay || pastUntil(dtstart.day)) return
  yield dtstart.day
  let n = 1
  const skip = Math.max(0, Math.floor((skipTo - dtstart.day) / periodLen(r)) - 1)
  // COUNT가 있으면 회차를 세며 가야 한다: 주기마다 회차 수가 같은 규칙(매일 · 매주)만 둘째 주기부터 세어 건너뛴다
  const per = r.count ? perPeriod(r) : 0
  const k0 = r.count ? 0 : skip
  for (let k = k0, i = 0; i < MAX_PERIODS; k++, i++) {
    if (per && k === 1) {
      const jump = Math.min(skip - 1, Math.floor((r.count! - n) / per) - 1)
      if (jump > 0) { k += jump; n += jump * per }
    }
    if (periodStart(r, dtstart.day, k) > endDay) return
    for (const d of periodDays(r, dtstart.day, k)) {
      if (d <= dtstart.day) continue
      if (d > endDay || pastUntil(d) || (r.count && n >= r.count)) return
      n++
      yield d
    }
  }
}

// ---------- 펼치기 ----------

/**
 * from~to(포함, 이 컴퓨터의 날짜 YYYY-MM-DD)에 걸치는 회차들.
 * 시각 있는 일정은 [시작, 끝)이 그 범위와 겹치면, 종일 일정은 날이 겹치면 든다.
 */
export function expandIcs(cal: IcsCalendar, from: string, to: string, limit = 2000): IcsOccurrence[] {
  const rangeStart = new Date(`${from}T00:00:00`).getTime()
  const end = new Date(`${to}T00:00:00`); end.setDate(end.getDate() + 1)
  const rangeEnd = end.getTime()
  const fromDay = dayOfIso(from), toDay = dayOfIso(to)
  const events = cal.comps.filter((c) => c.type === 'VEVENT')
  const out: IcsOccurrence[] = []

  // 바꾼 회차 (RECURRENCE-ID): 원래 회차를 감추고 따로 보인다
  const moved = new Map<string, Set<string>>()
  for (const e of events) {
    const rid = prop(e, 'RECURRENCE-ID'), uid = prop(e, 'UID')?.value ?? ''
    const w = rid && parseWhen(rid.value, rid.params, cal)
    if (w) { if (!moved.has(uid)) moved.set(uid, new Set()); moved.get(uid)!.add(keyOf(w)) }
  }

  for (const e of events) {
    try {
      if (prop(e, 'STATUS')?.value.toUpperCase() === 'CANCELLED') continue
      const ds = prop(e, 'DTSTART')
      const start = ds && parseWhen(ds.value, ds.params, cal)
      if (!start) continue
      const uid = prop(e, 'UID')?.value ?? `${ds!.value}-${prop(e, 'SUMMARY')?.value ?? ''}`
      const de = prop(e, 'DTEND'), du = prop(e, 'DURATION')
      const endW = de && parseWhen(de.value, de.params, cal)
      const allDay = start.secs === null
      // 길이: 종일은 날 수, 시각 있는 일정은 ms
      const durDays = allDay ? Math.min(3660, Math.max(1, endW ? endW.day - start.day : du ? Math.round((parseDuration(du.value) ?? DAY_MS / 1000) / 86400) : 1)) : 0
      const durMs = allDay ? 0 : Math.min(3660 * DAY_MS, Math.max(0, endW ? msOf(endW) - msOf(start) : du ? (parseDuration(du.value) ?? 0) * 1000 : 0))
      const base = {
        uid, title: unescapeText(prop(e, 'SUMMARY')?.value ?? '').replace(/\s+/g, ' ').trim(),
        ...(prop(e, 'LOCATION')?.value && { location: unescapeText(prop(e, 'LOCATION')!.value).replace(/\s+/g, ' ').trim() }),
        ...(/^https:\/\//i.test(prop(e, 'URL')?.value ?? '') && { url: prop(e, 'URL')!.value.trim() }),
      }
      const push = (w: When) => {
        if (out.length >= limit) return
        if (allDay) {
          if (w.day <= toDay && w.day + durDays - 1 >= fromDay) out.push({ ...base, key: keyOf(w), allDay: { start: isoOf(w.day), end: isoOf(w.day + durDays) } })
        } else {
          const s = msOf(w), en = s + durMs
          if (s < rangeEnd && (en > rangeStart || s >= rangeStart)) out.push({ ...base, key: keyOf(w), timed: { start: s, end: en } })
        }
      }

      const rrule = prop(e, 'RRULE')
      const isOverride = !!prop(e, 'RECURRENCE-ID')
      if (isOverride || (!rrule && !props(e, 'RDATE').length)) { push(start); continue }

      const skip = new Set(moved.get(uid) ?? [])
      for (const ex of props(e, 'EXDATE')) for (const v of ex.value.split(',')) {
        const w = parseWhen(v, ex.params, cal)
        if (w) skip.add(allDay ? `D:${w.day}` : w.secs === null ? `T:${wallToMs(w.day, start.secs!, start.zone)}` : keyOf(w))
      }
      // 일정의 시간대 날짜로 센다: 이 컴퓨터와 하루 넘게 어긋날 수 있어(UTC+14 ↔ UTC−11) 이틀 더 본다
      const lastDay = toDay + 2
      const seen = new Set<string>()
      const emit = (w: When) => { const k = keyOf(w); if (!skip.has(k) && !seen.has(k)) { seen.add(k); push(w) } }
      const rule = rrule ? parseRule(rrule.value, cal, start.zone) : null
      const margin = (allDay ? durDays : Math.ceil(durMs / DAY_MS)) + 2
      if (rule) { for (const d of ruleDays(rule, start, lastDay, fromDay - margin)) emit({ ...start, day: d }) } else emit(start)
      for (const rd of props(e, 'RDATE')) {
        if (rd.params.VALUE === 'PERIOD') continue
        for (const v of rd.value.split(',')) {
          const w = parseWhen(v, rd.params, cal)
          if (w) emit(allDay ? { ...w, secs: null } : w.secs === null ? { ...start, day: w.day } : w)
        }
      }
    } catch { /* 깨진 일정 하나는 건너뛰고 나머지를 보인다 */ }
  }
  return out
}
