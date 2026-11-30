// 막힘 알림의 글 (12/1): 얼마나 됐는지 · 무엇이 막는지
import { describe, expect, it } from 'vitest'
import type { AppStatus } from './api'
import { stuckFor, stuckSinceLine, stuckUpdate, stuckWhy } from './updateStuck'

const since = '2026-12-01T00:00:00.000Z'
const at = Date.parse(since)
const HOUR = 3600_000
const status = (o: Partial<AppStatus> = {}): AppStatus => ({
  running: 'a', head: 'a', branch: 'main', upstream: 'origin/main', behind: 3, incoming: [], resolved: [], prepared: false,
  blocked: '이 맥에서 고친 파일이 있어 자동으로 받지 않습니다: docs/a.md, docs/b.md, docs/c.md 외 1개',
  blockedBy: { kind: 'edited', files: ['docs/a.md', 'docs/b.md', 'docs/c.md', 'docs/d.md'], total: 4 }, blockedSince: since, blockedLong: true, ...o,
})

describe('막힌 자동 업데이트의 글', () => {
  it('얼마나 됐는지: 하루가 안 되면 시간, 넘으면 날', () => {
    expect(stuckFor(since, at + 3 * HOUR + 60_000)).toBe('3시간째')
    expect(stuckFor(since, at + 23.9 * HOUR)).toBe('23시간째')
    expect(stuckFor(since, at + 24 * HOUR)).toBe('1일째')
    expect(stuckFor(since, at + 50 * HOUR)).toBe('2일째')
  })
  it('무엇이 막는지: 파일 이름 둘(폴더 없이)과 「외 n개」, 커밋이면 그렇게, 파일이 아니면 서버의 문장', () => {
    expect(stuckWhy(status())).toBe('고친 파일 a.md, b.md 외 2개')
    expect(stuckWhy(status({ blockedBy: { kind: 'edited', files: ['docs/a.md'], total: 1 } }))).toBe('고친 파일 a.md')
    expect(stuckWhy(status({ blockedBy: { kind: 'commits', files: ['apps/x.ts'], total: 1 } }))).toBe('올리지 않은 커밋이 바꾼 파일 x.ts')
    expect(stuckWhy(status({ blockedBy: undefined, blocked: '다른 까닭' }))).toBe('다른 까닭')
  })
  it('알림 줄: 서버가 알릴 만큼 지났다고 했을 때만, 받을 것이 있을 때만', () => {
    expect(stuckUpdate(status(), at + 50 * HOUR)).toEqual({ since, text: '자동 업데이트가 2일째 멈춰 있습니다 · 고친 파일 a.md, b.md 외 2개' })
    expect(stuckUpdate(status({ blockedLong: false }), at + HOUR)).toBeNull()
    expect(stuckUpdate(status({ blockedSince: undefined, blockedLong: undefined }), at)).toBeNull()
    expect(stuckUpdate(status({ blocked: null, blockedBy: undefined }), at + 50 * HOUR)).toBeNull()
    expect(stuckUpdate(status({ behind: 0 }), at + 50 * HOUR)).toBeNull()
    expect(stuckUpdate(null)).toBeNull()
  })
  it('설정의 한 줄: 세는 중이면 알리기 전에도 언제부터인지 보인다', () => {
    expect(stuckSinceLine(status({ blockedLong: false }), at + HOUR)).toMatch(/^1시간째 받지 못하고 있습니다 \(\d+\/\d+ \d\d:\d\d부터\)$/)
    expect(stuckSinceLine(status({ blockedSince: undefined }))).toBeNull()
  })
})
