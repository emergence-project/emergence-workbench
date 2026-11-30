// 시각은 이 컴퓨터 시간대로 적으므로 시험은 서울 시각으로 고정한다 (일광 절약이 없는 곳: 다른 시간대의 일광 절약을 따로 본다)
process.env.TZ = 'Asia/Seoul'
import { describe, expect, it } from 'vitest'
import { toEvent } from './calendarFeeds.js'
import { expandIcs, parseIcs } from './ical.js'

const cal = (...events: string[][]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flat(), 'END:VCALENDAR'].join('\r\n')
const ev = (uid: string, ...lines: string[]) => ['BEGIN:VEVENT', `UID:${uid}`, ...lines, 'END:VEVENT']
const read = (ics: string, from: string, to: string) => expandIcs(parseIcs(ics), from, to).map((o) => toEvent(o, 'f', 'c'))
  .map((e) => `${e.date}${e.time ? ` ${e.time}-${e.endTime}` : ''}${e.endDate !== e.date ? ` ~${e.endDate}` : ''} ${e.title}`)
  .sort()

describe('iCal 읽기', () => {
  it('UTC · TZID · 시간대 없는 시각을 이 컴퓨터 시각으로 적는다', () => {
    const ics = cal(
      ev('a', 'SUMMARY:UTC', 'DTSTART:20261130T010000Z', 'DTEND:20261130T020000Z'),
      ev('b', 'SUMMARY:뉴욕', 'DTSTART;TZID=America/New_York:20261130T090000', 'DTEND;TZID=America/New_York:20261130T100000'),
      ev('c', 'SUMMARY:그대로', 'DTSTART:20261201T150000', 'DURATION:PT45M'),
    )
    expect(read(ics, '2026-11-29', '2026-12-05')).toEqual(['2026-11-30 10:00-11:00 UTC', '2026-11-30 23:00-00:00 뉴욕', '2026-12-01 15:00-15:45 그대로'])
  })

  it('종일 일정: 끝 날은 포함하지 않고, 여러 날이면 마지막 날까지', () => {
    const ics = cal(
      ev('a', 'SUMMARY:하루', 'DTSTART;VALUE=DATE:20261201'),
      ev('b', 'SUMMARY:학회', 'DTSTART;VALUE=DATE:20261202', 'DTEND;VALUE=DATE:20261205'),
      ev('c', 'SUMMARY:지난주부터', 'DTSTART;VALUE=DATE:20261125', 'DTEND;VALUE=DATE:20261201'),
    )
    expect(read(ics, '2026-11-29', '2026-12-05')).toEqual(['2026-11-25 ~2026-11-30 지난주부터', '2026-12-01 하루', '2026-12-02 ~2026-12-04 학회'])
  })

  it('매주 반복은 그 시간대의 벽시계를 따라 일광 절약이 끝나도 같은 시각에 (서울에서는 한 시간 밀린다)', () => {
    const ics = cal(ev('a', 'SUMMARY:주간 회의', 'DTSTART;TZID=America/New_York:20261019T090000', 'DTEND;TZID=America/New_York:20261019T100000', 'RRULE:FREQ=WEEKLY'))
    expect(read(ics, '2026-10-25', '2026-11-08')).toEqual(['2026-10-26 22:00-23:00 주간 회의', '2026-11-02 23:00-00:00 주간 회의'])
  })

  it('반복: INTERVAL · BYDAY · COUNT · UNTIL', () => {
    const ics = cal(
      ev('a', 'SUMMARY:격주', 'DTSTART:20261103T090000', 'DTEND:20261103T100000', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH'),
      ev('b', 'SUMMARY:세 번', 'DTSTART;VALUE=DATE:20261130', 'RRULE:FREQ=DAILY;COUNT=3'),
      ev('c', 'SUMMARY:12월 1일까지', 'DTSTART:20261129T080000Z', 'DTEND:20261129T083000Z', 'RRULE:FREQ=DAILY;UNTIL=20261201T235959Z'),
    )
    expect(read(ics, '2026-11-29', '2026-12-05')).toEqual([
      '2026-11-29 17:00-17:30 12월 1일까지', '2026-11-30 17:00-17:30 12월 1일까지', '2026-11-30 세 번',
      '2026-12-01 09:00-10:00 격주', '2026-12-01 17:00-17:30 12월 1일까지', '2026-12-01 세 번', '2026-12-02 세 번', '2026-12-03 09:00-10:00 격주',
    ])
  })

  it('매달 마지막 금요일 · 31일 (31일이 없는 달은 건너뜀) · 둘째 화요일(BYSETPOS)', () => {
    const ics = cal(
      ev('a', 'SUMMARY:마지막 금요일', 'DTSTART;VALUE=DATE:20260130', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR'),
      ev('b', 'SUMMARY:31일', 'DTSTART;VALUE=DATE:20260131', 'RRULE:FREQ=MONTHLY'),
      ev('c', 'SUMMARY:둘째 화요일', 'DTSTART;VALUE=DATE:20260113', 'RRULE:FREQ=MONTHLY;BYDAY=TU;BYSETPOS=2'),
    )
    expect(read(ics, '2026-11-01', '2027-01-31')).toEqual([
      '2026-11-10 둘째 화요일', '2026-11-27 마지막 금요일', '2026-12-08 둘째 화요일', '2026-12-25 마지막 금요일', '2026-12-31 31일',
      '2027-01-12 둘째 화요일', '2027-01-29 마지막 금요일', '2027-01-31 31일',
    ])
  })

  it('해마다 반복은 오래전에 시작했어도 이 해에 보인다 (2월 29일은 윤년에만)', () => {
    const ics = cal(
      ev('a', 'SUMMARY:생일', 'DTSTART;VALUE=DATE:19901202', 'RRULE:FREQ=YEARLY'),
      ev('b', 'SUMMARY:윤일', 'DTSTART;VALUE=DATE:20000229', 'RRULE:FREQ=YEARLY'),
      ev('c', 'SUMMARY:매일', 'DTSTART:19900101T070000', 'DTEND:19900101T071000', 'RRULE:FREQ=DAILY'),
    )
    expect(read(ics, '2026-12-01', '2026-12-02')).toEqual(['2026-12-01 07:00-07:10 매일', '2026-12-02 07:00-07:10 매일', '2026-12-02 생일'])
    expect(read(ics, '2028-02-28', '2028-03-01').filter((e) => e.includes('윤일'))).toEqual(['2028-02-29 윤일'])
    expect(read(ics, '2027-02-28', '2027-03-01').filter((e) => e.includes('윤일'))).toEqual([])
  })

  it('뺀 날(EXDATE) · 바꾼 회차(RECURRENCE-ID) · 취소한 회차 · 더한 날(RDATE)', () => {
    const ics = cal(
      ev('a', 'SUMMARY:아침', 'DTSTART;TZID=Asia/Seoul:20261130T090000', 'DTEND;TZID=Asia/Seoul:20261130T093000', 'RRULE:FREQ=DAILY;COUNT=5',
        'EXDATE;TZID=Asia/Seoul:20261201T090000', 'RDATE;TZID=Asia/Seoul:20261206T090000'),
      ev('a', 'SUMMARY:아침 (옮김)', 'RECURRENCE-ID;TZID=Asia/Seoul:20261202T090000', 'DTSTART;TZID=Asia/Seoul:20261202T140000', 'DTEND;TZID=Asia/Seoul:20261202T143000'),
      ev('a', 'SUMMARY:아침', 'STATUS:CANCELLED', 'RECURRENCE-ID;TZID=Asia/Seoul:20261203T090000', 'DTSTART;TZID=Asia/Seoul:20261203T090000'),
    )
    expect(read(ics, '2026-11-29', '2026-12-06')).toEqual(['2026-11-30 09:00-09:30 아침', '2026-12-02 14:00-14:30 아침 (옮김)', '2026-12-04 09:00-09:30 아침', '2026-12-06 09:00-09:30 아침'])
  })

  it('접힌 줄 · 이스케이프 · 따옴표 매개변수 · IANA가 아닌 시간대 이름(VTIMEZONE의 시차)', () => {
    const ics = [
      'BEGIN:VCALENDAR', 'X-WR-CALNAME:연구\\, 개인', 'BEGIN:VTIMEZONE', 'TZID:Korea Standard Time', 'BEGIN:STANDARD', 'DTSTART:16010101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'END:STANDARD', 'END:VTIMEZONE',
      'BEGIN:VEVENT', 'UID:x', 'SUMMARY:긴 제목이 접혀\\, 다음', ' 줄로 이어짐\\nnew', 'LOCATION;ALTREP="http://a;b:c":수학관', 'DTSTART;TZID="Korea Standard Time":20261201T100000', 'DTEND;TZID="Korea Standard Time":20261201T110000', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:y', 'SUMMARY:모질라 경로', 'DTSTART;TZID=/mozilla.org/20050126_1/Europe/Berlin:20261201T100000', 'DTEND;TZID=/mozilla.org/20050126_1/Europe/Berlin:20261201T110000', 'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    const parsed = parseIcs(ics)
    expect(parsed.name).toBe('연구, 개인')
    const [a, b] = expandIcs(parsed, '2026-12-01', '2026-12-01').map((o) => toEvent(o, 'f', 'c'))
    expect(a).toMatchObject({ title: '긴 제목이 접혀, 다음줄로 이어짐 new', location: '수학관', time: '10:00', endTime: '11:00' })
    expect(b).toMatchObject({ time: '18:00', endTime: '19:00' })
  })

  it('시간대 없는 시각은 달력의 X-WR-TIMEZONE으로 본다', () => {
    const ics = ['BEGIN:VCALENDAR', 'X-WR-TIMEZONE:Europe/London', ...ev('a', 'SUMMARY:런던', 'DTSTART:20261201T090000', 'DTEND:20261201T100000'), 'END:VCALENDAR'].join('\r\n')
    expect(read(ics, '2026-12-01', '2026-12-01')).toEqual(['2026-12-01 18:00-19:00 런던'])
  })

  it('범위 앞날에 시작해 범위 안으로 넘어오는 일정도 들고, 범위 끝 0시에 시작하는 것은 들지 않는다', () => {
    const ics = cal(
      ev('a', 'SUMMARY:밤샘', 'DTSTART:20261128T230000', 'DTEND:20261129T020000'),
      ev('b', 'SUMMARY:다음 주', 'DTSTART:20261206T000000', 'DTEND:20261206T010000'),
      ev('c', 'SUMMARY:매주 밤샘', 'DTSTART:20261031T230000', 'DTEND:20261101T010000', 'RRULE:FREQ=WEEKLY'),
    )
    expect(read(ics, '2026-11-29', '2026-12-05')).toEqual(['2026-11-28 23:00-01:00 ~2026-11-29 매주 밤샘', '2026-11-28 23:00-02:00 ~2026-11-29 밤샘', '2026-12-05 23:00-01:00 ~2026-12-06 매주 밤샘'])
  })

  it('자정에 끝나는 일정은 다음 날에 걸치지 않는다', () => {
    expect(read(cal(ev('a', 'SUMMARY:늦은 회의', 'DTSTART:20261026T230000', 'DTEND:20261027T000000')), '2026-10-26', '2026-10-27')).toEqual(['2026-10-26 23:00-00:00 늦은 회의'])
  })

  it('모르는 반복(HOURLY)과 깨진 줄은 첫 회만 보이거나 건너뛴다', () => {
    const ics = cal(ev('a', 'SUMMARY:매시', 'DTSTART:20261201T090000', 'RRULE:FREQ=HOURLY'), ['garbage line'], ev('b', 'SUMMARY:날짜 없음', 'DTSTART:oops'))
    expect(read(ics, '2026-12-01', '2026-12-02')).toEqual(['2026-12-01 09:00-09:00 매시'])
  })

  it('일광 절약으로 건너뛴 없는 시각(02:30)은 건너뛰기 전의 시차로 03:30이 된다', () => {
    const ics = cal(ev('a', 'SUMMARY:없는 시각', 'DTSTART;TZID=America/New_York:20260308T023000', 'DTEND;TZID=America/New_York:20260308T033000'))
    // 03:30 EDT = 07:30Z = 서울 16:30
    expect(read(ics, '2026-03-08', '2026-03-08')).toEqual(['2026-03-08 16:30-16:30 없는 시각'])
  })

  it('시작 날은 반복 규칙에 맞지 않아도 첫 회로 센다 (COUNT에 든다)', () => {
    const ics = cal(ev('a', 'SUMMARY:월요일', 'DTSTART;VALUE=DATE:20261202', 'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=2'))
    expect(read(ics, '2026-11-29', '2026-12-20')).toEqual(['2026-12-02 월요일', '2026-12-07 월요일'])
  })

  it('깨진 일정 하나(엄청난 길이)는 건너뛰거나 잘라도 같은 달력의 다른 일정은 보인다', () => {
    const ics = cal(
      ev('a', 'SUMMARY:깨짐', 'DTSTART;VALUE=DATE:20240101', 'DURATION:P99999999W'),
      ev('b', 'SUMMARY:멀쩡', 'DTSTART:20261201T090000', 'DTEND:20261201T100000'),
    )
    expect(read(ics, '2026-12-01', '2026-12-01')).toContain('2026-12-01 09:00-10:00 멀쩡')
  })

  it('COUNT가 있는 오래된 매일 · 매주 반복도 회차를 세어 건너뛰어 이 해에 보이고, COUNT가 끝나면 멈춘다', () => {
    const ics = cal(
      ev('a', 'SUMMARY:300년 매일', 'DTSTART:17000101T100000Z', 'DTEND:17000101T110000Z', 'RRULE:FREQ=DAILY;COUNT=10000000'),
      ev('b', 'SUMMARY:끝난 매일', 'DTSTART;VALUE=DATE:17000101', 'RRULE:FREQ=DAILY;COUNT=100000'),
      ev('c', 'SUMMARY:격주 화목', 'DTSTART;VALUE=DATE:16000104', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;COUNT=50000'),
    )
    expect(read(ics, '2026-12-01', '2026-12-01')).toEqual(['2026-12-01 19:00-20:00 300년 매일'])
    expect(read(ics, '2026-12-08', '2026-12-10').filter((e) => e.includes('격주'))).toEqual(['2026-12-08 격주 화목', '2026-12-10 격주 화목'])
    // 건너뛴 결과는 COUNT 없이 끝까지 센 것과 같다
    const noCount = cal(ev('c', 'SUMMARY:격주 화목', 'DTSTART;VALUE=DATE:16000104', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH'))
    expect(read(ics, '2026-11-01', '2027-01-31').filter((e) => e.includes('격주'))).toEqual(read(noCount, '2026-11-01', '2027-01-31'))
    // COUNT가 끝나는 곳도 건너뛰지 않고 센 것(BYSETPOS=1,2는 같은 날들이지만 건너뛰지 않는다)과 같다
    const slow = cal(ev('c', 'SUMMARY:격주 화목', 'DTSTART;VALUE=DATE:16000104', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;BYSETPOS=1,2;COUNT=50000'))
    const fast = read(ics, '2557-01-01', '2559-12-31').filter((e) => e.includes('격주'))
    expect(fast.length).toBeGreaterThan(0)
    expect(fast.length).toBeLessThan(150)
    expect(fast).toEqual(read(slow, '2557-01-01', '2559-12-31'))
    // 1700-01-01부터 100000일째는 1973-10-16: 그날까지 있고 다음 날은 없다
    expect(read(ics, '1973-10-16', '1973-10-17').filter((e) => e.includes('끝난'))).toEqual(['1973-10-16 끝난 매일'])
  })
})
