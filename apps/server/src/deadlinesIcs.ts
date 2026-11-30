import { createHash } from 'node:crypto'
import { stripDue } from '@rw/core'
import { t as tx } from './i18n.js'

/**
 * 할 일 마감을 iCal 파일로 (11/30 사용자 결정: 구글 캘린더에 쓰기는 민감한 권한이 필요해 하지 않고, 파일을 내보내 「가져오기」로 넣는다).
 * 마감마다 종일 일정 하나. UID는 프로젝트 · 기록 대상 · 기록 id에서 만들어 내보낼 때마다 같다(받는 달력이 같은 일정으로 알아볼 수 있게).
 * 일정은 시간을 막지 않는다(TRANSP:TRANSPARENT). 연구 파일 내용은 할 일 한 줄과 프로젝트 이름, 기록이 달린 곳의 이름만 들어간다.
 */
export interface DeadlineItem {
  /** 프로젝트 id */
  rid: string
  /** 프로젝트 이름 */
  project: string
  /** 기록 대상과 기록 id (UID를 만든다) */
  target: string
  id: string
  /** 마감 YYYY-MM-DD */
  due: string
  /** 할 일 글 (앞의 「10/20까지 —」는 뗀다) */
  text: string
  /** 기록이 달린 곳 (노트 이름 등) */
  where?: string
}

/** RFC 5545 글 값: \ ; , 줄바꿈을 막는다 */
const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n')

/** 한 줄을 75바이트(UTF-8)로 접는다. 글자 중간에서 자르지 않는다 */
function fold(line: string): string {
  const out: string[] = []
  let cur = '', bytes = 0
  for (const ch of line) {
    const b = Buffer.byteLength(ch)
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0 }
    cur += ch; bytes += b
  }
  out.push(cur)
  return out.join('\r\n ')
}

const ymd = (iso: string) => iso.replace(/-/g, '')
const nextDay = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) }
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

export function deadlinesIcs(items: DeadlineItem[], now = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Emergence Workbench//Deadlines//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(tx('워크벤치 마감', 'Workbench deadlines'))}`,
  ]
  for (const it of items) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(it.due)) continue
    const uid = createHash('sha256').update(`${it.rid}\n${it.target}\n${it.id}`).digest('hex').slice(0, 24)
    const text = stripDue(it.text).replace(/\s+/g, ' ').trim() || tx('(제목 없음)', '(untitled)')
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}@emergence-workbench`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${ymd(it.due)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(it.due))}`,
      `SUMMARY:${esc(`${text} · ${it.project}`)}`,
      `DESCRIPTION:${esc(`${tx('할 일 마감', 'To-do deadline')} · ${it.project}${it.where ? ` · ${it.where}` : ''}`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return `${lines.map(fold).join('\r\n')}\r\n`
}
