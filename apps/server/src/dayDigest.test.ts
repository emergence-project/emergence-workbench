import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { localDate } from '@rw/core'
import type { RuleEntry } from '@rw/core/contract/rules'
import type { DayDigests } from '@rw/core/contract/days'
import { buildApp } from './app.js'
import { daysBetween, digestDays, mergedUpdates, recordWhen, reviewItems, workItems } from './dayDigest.js'
import { makeRepo, tmp, useSampleApp } from './testkit.js'

// 홈 「한 일 달력」의 날짜별 모아 보기 (12/1)
describe('날짜별 모아 보기 계산', () => {
  it('daysBetween: 두 날 사이 (둘 다 넣고, 여섯 주까지, 거꾸로 · 날짜 아님은 빈 목록)', () => {
    expect(daysBetween('2026-11-29', '2026-12-05')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'])
    expect(daysBetween('2026-11-01', '2026-12-31')).toHaveLength(42)
    expect(daysBetween('2026-12-05', '2026-11-29')).toEqual([])
    expect(daysBetween('어제', '2026-11-29')).toEqual([])
  })

  it('기록 id의 날짜 · 시각', () => {
    expect(recordWhen('c-20261201-0907')).toEqual({ date: '2026-12-01', time: '09:07' })
    expect(recordWhen('c-20261201-090730-2')).toEqual({ date: '2026-12-01', time: '09:07' })
    expect(recordWhen('note-1')).toBeNull()
  })

  it('한 일은 일지의 완료 · 메모 · 상태 (할 일 줄은 뺀다)', () => {
    const items = workItems([
      { date: '2026-12-01', time: '09:00', kind: 'todo', target: '연구', text: '할 일', index: 0 },
      { date: '2026-12-01', time: '10:00', kind: 'done', target: '연구', text: '12/3까지 — 그림 고치기\n둘째 줄', index: 1 },
    ], 'p', '예제')
    expect(items).toEqual([{ type: 'work', time: '10:00', rid: 'p', project: '예제', kind: 'done', text: '그림 고치기' }])
  })

  it('다시 볼 것은 다시 볼 날이 그날인 줄', () => {
    const rule = (id: string, review: string): RuleEntry => ({ id, rule: `규칙 ${id}`, where: 'CLAUDE.md', kind: 'experiment', since: '2026-11-01', why: '왜', measure: null, gauge: '잴 것', review, verdict: 'watch', note: '메모' })
    const got = reviewItems([rule('a', '2026-12-02'), rule('b', '2026-12-20')], new Set(['2026-12-01', '2026-12-02']))
    expect([...got.keys()]).toEqual(['2026-12-02'])
    expect(got.get('2026-12-02')).toEqual([{ type: 'review', time: '', id: 'a', rule: '규칙 a', kind: 'experiment' }])
  })

  it('종류별 수 (한 일 = 일지 + 업데이트)와 시각 차례, 다시 볼 것은 맨 앞', () => {
    const [d] = digestDays(['2026-12-01'], {
      work: new Map([['2026-12-01', [{ type: 'work', time: '15:00', rid: 'p', project: '예제', kind: 'memo', text: '메모' }]]]),
      updates: [{ commit: 'abc1234', date: '2026-12-01', time: '11:00', title: '고침', pr: 7 }, { commit: 'def5678', date: '2026-11-30', time: '11:00', title: '전날' }],
      feedback: new Map([['2026-12-01', [{ type: 'feedback', time: '12:07', key: '2026-12-01 12:07 홈', kind: '제안', target: '홈', text: '글' }]]]),
      records: new Map(),
      review: new Map([['2026-12-01', [{ type: 'review', time: '', id: 'a', rule: '규칙', kind: 'experiment' }]]]),
    })
    expect(d!.counts).toEqual({ work: 2, feedback: 1, records: 0, memos: 0, review: 1 })
    expect(d!.items.map((i) => i.type)).toEqual(['review', 'update', 'feedback', 'work'])
  })

  it('합쳐진 업데이트: 그 기간의 첫 부모 커밋만, PR 번호를 떼고 피드백 올리기는 뺀다', async () => {
    const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-days-git-'))
    const g = (args: string[], date: string) => execFileSync('git', ['-C', root, ...args], { env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' } })
    g(['init', '-q'], '2026-11-28T10:00:00')
    g(['commit', '-q', '--allow-empty', '-m', '지난 주 (#1)'], '2026-11-28T10:00:00')
    g(['commit', '-q', '--allow-empty', '-m', '달력에 모아 보기 (#2)'], '2026-12-01T09:30:00')
    g(['commit', '-q', '--allow-empty', '-m', 'Add app feedback 2026-12-01'], '2026-12-01T10:00:00')
    const got = await mergedUpdates(root, 'HEAD', '2026-11-29', '2026-12-05')
    fs.rmSync(root, { recursive: true, force: true })
    expect(got.map(({ date, time, title, pr }) => ({ date, time, title, pr }))).toEqual([{ date: '2026-12-01', time: '09:30', title: '달력에 모아 보기', pr: 2 }])
  })
})

describe('GET /api/days', () => {
  useSampleApp()

  it('보이는 주의 날마다 한 일 · 피드백 · 기록 · 다시 볼 것을 모은다 (읽기만)', async () => {
    const today = localDate()
    const feedbackDir = path.join(tmp, 'days-feedback')
    fs.mkdirSync(feedbackDir, { recursive: true })
    fs.writeFileSync(path.join(feedbackDir, `${today}.md`), `# ${today}\n\n## 12:07 · 제안 · 홈 › 한 일 달력\n\n날짜별로 모아 보고 싶다\n`)
    const rulesRoot = path.join(tmp, 'days-rules')
    fs.mkdirSync(path.join(rulesRoot, 'docs/rules'), { recursive: true })
    const rule = { id: 'calendar-try', rule: '달력 모아 보기', where: 'apps/web', kind: 'experiment', since: '2026-11-01', why: '왜', measure: null, gauge: '쓰는지', review: today, verdict: 'watch', note: '메모' }
    fs.writeFileSync(path.join(rulesRoot, 'docs/rules/registry.json'), JSON.stringify({ about: '', rules: [rule] }))
    const fb = buildApp({ configDir: path.join(tmp, 'config-days'), feedbackDir, aboutRepo: { root: rulesRoot, running: 'HEAD' } })
    try {
      const repo = makeRepo('days-research')
      const reg = await fb.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })
      expect(reg.statusCode).toBe(200)
      const rid = reg.json().id as string
      const R = `/api/researches/${rid}`
      expect((await fb.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '메모', title: '프로젝트', text: '오늘 쓴 메모\n둘째 줄', src: 'user' } })).statusCode).toBe(200)
      expect((await fb.inject({ method: 'POST', url: `${R}/journal`, payload: { kind: 'memo', text: '일지 메모' } })).statusCode).toBe(200)
      expect((await fb.inject({ method: 'POST', url: '/api/memos', payload: { text: '어디에도 속하지 않는 메모' } })).statusCode).toBe(200)

      const res = await fb.inject({ url: `/api/days?from=${today}&to=${today}&rids=${rid}` })
      expect(res.statusCode).toBe(200)
      const { days } = res.json() as DayDigests
      expect(days).toHaveLength(1)
      expect(days[0]!.counts).toEqual({ work: 1, feedback: 1, records: 1, memos: 1, review: 1 })
      const byType = Object.fromEntries(days[0]!.items.map((i) => [i.type, i]))
      expect(byType.record).toMatchObject({ hit: { rid, target: 'project', kind: '메모', text: '오늘 쓴 메모' } })
      expect(byType.feedback).toMatchObject({ key: `${today} 12:07 홈 › 한 일 달력`, kind: '제안', text: '날짜별로 모아 보고 싶다' })
      expect(byType.work).toMatchObject({ rid, kind: 'memo', text: '일지 메모' })
      expect(byType.review).toMatchObject({ id: 'calendar-try', rule: '달력 모아 보기' })
      expect(byType.memo).toMatchObject({ text: '어디에도 속하지 않는 메모', done: false })

      // 고르지 않은 프로젝트의 한 일 · 기록은 빠지고, 피드백 · 다시 볼 것은 남는다
      const other = (await fb.inject({ url: `/api/days?from=${today}&to=${today}&rids=none` })).json() as DayDigests
      expect(other.days[0]!.counts).toEqual({ work: 0, feedback: 1, records: 0, memos: 1, review: 1 })
      // 날짜가 아니면 빈 목록
      expect((await fb.inject({ url: '/api/days?from=x&to=y' })).json()).toEqual({ days: [] })
    } finally {
      await fb.close()
    }
  })
})
