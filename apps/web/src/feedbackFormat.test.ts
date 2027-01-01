import { describe, expect, it } from 'vitest'
import { feedbackSummary, feedbackWhen, hideSecrets, ISSUE_URL_MAX, issueDraft, issueDraftUrl, issueUrl, shortRoute, whenCell, whenOf, type Hidden } from './feedbackFormat'

describe('feedbackSummary', () => {
  it('separates every list item, including nested and numbered items', () => {
    expect(feedbackSummary('- 첫 항목\n  - 하위 항목\n    * 더 아래\n1. 번호 항목\n2) 다음 번호')).toBe('첫 항목 · 하위 항목 · 더 아래 · 번호 항목 · 다음 번호')
  })

  it('ignores empty lines and normalizes whitespace without removing inline hyphens', () => {
    expect(feedbackSummary(' \r\n-  a - b\r\n\r\n\t* c\t d\r\n')).toBe('a - b · c d')
    expect(feedbackSummary(' -2는 음수, **강조**는 그대로 ')).toBe('-2는 음수, **강조**는 그대로')
    expect(feedbackSummary(' \n\t')).toBe('')
  })
})

describe('feedbackWhen', () => {
  it('omits only the current year and keeps the same month/day and time form', () => {
    expect(feedbackWhen('2026-10-04', '09:30', 2026)).toBe('10/4 09:30')
    expect(feedbackWhen('2025-10-04', '09:30', 2026)).toBe('2025/10/4 09:30')
    expect(feedbackWhen('2027-01-01', '00:00', 2026)).toBe('2027/1/1 00:00')
  })

  it('marks a table cell whose time carries the year, so the column makes room for it', () => {
    expect(whenCell('2026-12-29', '13:44', 2027)).toEqual({ className: 'mono fbp-when fbp-when-year', children: '2026/12/29 13:44' })
    expect(whenCell('2027-01-01', '01:29', 2027)).toEqual({ className: 'mono fbp-when', children: '1/1 01:29' })
  })

  it('shows a stored stamp and a conversation time (ISO) in the same form', () => {
    const y = new Date().getFullYear()
    expect(whenOf(`${y}-10-04T09:05`)).toBe('10/4 09:05')
    expect(whenOf(new Date(y, 9, 4, 9, 5).toISOString())).toBe('10/4 09:05')
  })
})

describe('issueDraftUrl', () => {
  it('prefills the bug form fields by id and leaves the picture out', () => {
    const url = new URL(issueDraftUrl('https://github.com/o/r/issues/new', {
      text: '- 칩이 너무 작다\n- 글자가 겹친다', area: '블록 › 속성 표', snippet: '다른 시도', route: '#/r/x', version: 'abc1234', environment: '1440×900 · 라이트',
    }))
    const q = url.searchParams
    expect(url.origin + url.pathname).toBe('https://github.com/o/r/issues/new')
    expect(q.get('template')).toBe('bug.yml')
    expect(q.get('title')).toBe('칩이 너무 작다')
    expect(q.get('what')).toBe('- 칩이 너무 작다\n- 글자가 겹친다\n\n> 다른 시도')
    expect(q.get('area')).toBe('블록 › 속성 표')
    expect(q.get('route')).toBe('#/r/x')
    expect(q.get('version')).toBe('abc1234')
    expect(q.get('environment')).toBe('1440×900 · 라이트')
    expect([...q.keys()]).not.toContain('image')
  })

  it('shortens a long title and skips a missing version', () => {
    const q = new URL(issueDraftUrl('https://x/issues/new', { text: 'a'.repeat(100), area: 'p', route: '#/', version: null, environment: 'e' })).searchParams
    expect(q.get('title')).toHaveLength(80)
    expect(q.has('version')).toBe(false)
  })
})

describe('issueDraft', () => {
  const base = 'https://github.com/o/r/issues/new'
  const item = (i: number, text = `항목 ${i}`) => ({ date: '2026-10-22', time: `10:0${i}`, kind: '수정', text, area: `부위 ${i}`, route: '#/r/my-project/notes/a.md', version: 'abc1234' })
  it('numbers the picked items in one bug form and keeps the route to the screen kind', () => {
    const { fields, included } = issueDraft(base, [item(1), item(2)], '맥')
    expect(included).toBe(2)
    expect(fields.title).toBe('피드백 2개 (2026-10-22)')
    expect(fields.what).toBe('1. [수정] 항목 1\n   (2026-10-22 10:01 · 부위 1 · #/r/…/notes · v abc1234)\n\n2. [수정] 항목 2\n   (2026-10-22 10:02 · 부위 2 · #/r/…/notes · v abc1234)')
    expect(fields.area).toBe('부위 1, 부위 2')
    expect(fields.version).toBe('abc1234')
    const q = new URL(issueUrl(base, fields)).searchParams
    expect(q.get('template')).toBe('bug.yml')
    expect(q.get('what')).toBe(fields.what)
    expect(q.get('environment')).toBe('맥')
    expect(q.get('what')).not.toContain('my-project')
  })
  it('stops before the address gets too long', () => {
    const long = Array.from({ length: 9 }, (_, i) => item(i, '가'.repeat(300)))
    const { fields, included } = issueDraft(base, long, '맥')
    expect(included).toBeLessThan(9)
    expect(issueUrl(base, fields).length).toBeLessThanOrEqual(ISSUE_URL_MAX)
  })
  it('hides keys, local paths and email addresses and counts them', () => {
    const { fields, hidden } = issueDraft(base, [item(1, '키 sk-ant-abcdefghijklmnop1234 를 넣었더니 /Users/someone/research/draft.tex 가 안 열림. me@example.com')], '맥')
    expect(fields.what).toContain('[hidden: key]')
    expect(fields.what).toContain('[hidden: path]')
    expect(fields.what).toContain('[hidden: email]')
    expect(fields.what).not.toMatch(/sk-ant|someone|example\.com/)
    expect(hidden).toEqual({ key: 1, path: 1, email: 1 })
  })
})

describe('hideSecrets', () => {
  it('hides named key shapes and key-value secrets once each', () => {
    const h: Hidden = {}
    expect(hideSecrets('token: ghp_abcdefghijklmnopqrstuv12 and api_key = "s3cr3tvalue"', h)).toBe('token: [hidden: key] and api_key = [hidden: key]')
    expect(h).toEqual({ key: 2 })
  })
  it('hides home and Windows paths but leaves web addresses and plain words alone', () => {
    const h: Hidden = {}
    expect(hideSecrets('~/Documents/a.md, C:\\Users\\x\\b.md, https://github.com/home/x', h)).toBe('[hidden: path], [hidden: path], https://github.com/home/x')
    expect(h).toEqual({ path: 2 })
    expect(hideSecrets('토큰 낭비가 많다, 경로가 길다')).toBe('토큰 낭비가 많다, 경로가 길다')
  })
})

describe('shortRoute', () => {
  it('keeps only the kind of screen', () => {
    expect(shortRoute('#/r/my-project/notes/a.md')).toBe('#/r/…/notes')
    expect(shortRoute('#/r/my-project')).toBe('#/r/…')
    expect(shortRoute('#/settings/agents/x')).toBe('#/settings/agents')
    expect(shortRoute('#/')).toBe('#/')
  })
})
