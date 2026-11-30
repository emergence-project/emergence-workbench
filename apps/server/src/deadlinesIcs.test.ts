import { describe, expect, it } from 'vitest'
import { deadlinesIcs } from './deadlinesIcs.js'
import { expandIcs, parseIcs } from './ical.js'
import { app, R, useSampleApp } from './testkit.js'

// 할 일 마감 내보내기 (11/30): 만든 파일을 앱의 iCal 읽기로 다시 읽어 견준다
describe('마감 내보내기 파일', () => {
  const item = { rid: 'p', project: '예제; 연구, 하나', target: 'project', id: 'c-20261120-0900', due: '2026-12-04', text: '12/4까지 — 초록 \\ 보내기' }

  it('마감마다 종일 일정 하나, 글의 ; , \\는 막고 앞의 날짜는 뗀다', () => {
    const ics = deadlinesIcs([item, { ...item, id: 'c-2', due: 'nope' }], new Date('2026-11-30T10:00:00Z'))
    expect(ics).toContain('DTSTART;VALUE=DATE:20261204\r\nDTEND;VALUE=DATE:20261205')
    expect(ics).toContain('DTSTAMP:20261130T100000Z')
    expect(ics).toContain('SUMMARY:초록 \\\\ 보내기 · 예제\\; 연구\\, 하나')
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    const [o] = expandIcs(parseIcs(ics), '2026-12-01', '2026-12-07')
    expect(o).toMatchObject({ title: '초록 \\ 보내기 · 예제; 연구, 하나', allDay: { start: '2026-12-04', end: '2026-12-05' } })
  })

  it('UID는 내보낼 때마다 같고 할 일마다 다르다', () => {
    const uid = (s: string) => /UID:(\S+)/.exec(s)![1]
    expect(uid(deadlinesIcs([item]))).toBe(uid(deadlinesIcs([{ ...item, text: '글을 고쳐도' }])))
    expect(uid(deadlinesIcs([item]))).not.toBe(uid(deadlinesIcs([{ ...item, id: 'c-other' }])))
  })

  it('긴 줄은 75바이트로 접고 한글 글자 중간에서 자르지 않는다', () => {
    const ics = deadlinesIcs([{ ...item, text: '가'.repeat(80) }])
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
    expect(ics).not.toContain('�')
    expect(expandIcs(parseIcs(ics), '2026-12-04', '2026-12-04')[0]!.title.startsWith('가'.repeat(80))).toBe(true)
  })
})

describe('GET /api/deadlines.ics', () => {
  useSampleApp()

  it('마감이 있는 할 일만 담아 파일로 주고, rids로 프로젝트를 고른다', async () => {
    expect((await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '할 일', title: '프로젝트', text: '2027-01-15까지 — 그림 다시 그리기' } })).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '할 일', title: '프로젝트', text: '마감 없는 일' } })).statusCode).toBe(200)
    const res = await app.inject({ url: '/api/deadlines.ics?rids=sample-research' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('text/calendar')
    expect(String(res.headers['content-disposition'])).toMatch(/attachment; filename="workbench-deadlines-\d{4}-\d{2}-\d{2}\.ics"/)
    const titles = expandIcs(parseIcs(res.body), '2027-01-15', '2027-01-15').map((o) => o.title)
    expect(titles.some((x) => x.startsWith('그림 다시 그리기 · '))).toBe(true)
    expect(res.body).not.toContain('마감 없는 일')
    expect((await app.inject({ url: '/api/deadlines.ics?rids=other' })).body).not.toContain('BEGIN:VEVENT')
  })
})
