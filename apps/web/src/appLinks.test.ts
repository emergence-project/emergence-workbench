import { describe, expect, it } from 'vitest'
import { appLinkIndex, appLinks, repoOfPr } from './appLinks'

const ix = appLinkIndex({
  chats: ['2026-11-19-10ac153f', '2026-11-18-0badcafe'],
  feedback: ['2026-11-19 12:14 에이전트', '2026-11-19 12:14 에이전트 › 대화', '2026-11-18 09:00 홈', '2026-11-18 09:00 노트'],
  repo: 'https://github.com/o/r/',
})

describe('appLinks', () => {
  it('대화 id: 전체 꼴과 아는 짧은 꼴', () => {
    expect(appLinks('하위 대화 10ac153f에서', ix)).toEqual([
      { kind: 'text', text: '하위 대화 ' }, { kind: 'agent', id: '2026-11-19-10ac153f', text: '10ac153f' }, { kind: 'text', text: '에서' },
    ])
    expect(appLinks('2026-11-17-deadbeef 끝남', ix)[0]).toEqual({ kind: 'agent', id: '2026-11-17-deadbeef', text: '2026-11-17-deadbeef' })
    // 모르는 짧은 꼴 · 더 긴 hex(커밋)는 그대로
    expect(appLinks('커밋 deadbeef · 7185126abc', ix)).toEqual([{ kind: 'text', text: '커밋 deadbeef · 7185126abc' }])
  })
  it('파일 경로 속 대화 id는 링크가 아니다: 경로가 쪼개지지 않는다 (12/26 피드백 01:12)', () => {
    for (const s of [
      '/home/u/.config/agent-worktrees/2026-11-19-10ac153f/mockups/a.png',
      '~/x/agent-worktrees/10ac153f/mockups/a.html',
      '…/agent-worktrees/2026-11-19-10ac153f',
      '2026-11-19-10ac153f/mockups/a.png',
    ]) expect(appLinks(`시안 ${s} 봐 줘`, ix), s).toEqual([{ kind: 'text', text: `시안 ${s} 봐 줘` }])
    // 같은 글의 경로 밖 id는 그대로 링크
    expect(appLinks('10ac153f의 /x/10ac153f/mockups/a.png', ix).map((p) => p.kind)).toEqual(['agent', 'text'])
    // 빗금으로 늘어놓은 대화와 앱 안 주소는 경로가 아니다
    expect(appLinks('10ac153f/0badcafe.', ix).map((p) => p.kind)).toEqual(['agent', 'text', 'agent', 'text'])
    expect(appLinks('대화/10ac153f', ix).map((p) => p.kind)).toEqual(['text', 'agent'])
    expect(appLinks('#/agent/2026-11-19-10ac153f', ix).map((p) => p.kind)).toEqual(['text', 'agent'])
  })
  it('피드백 키: 가장 긴 키 · 시각이 한 항목뿐이면 시각만으로', () => {
    expect(appLinks('「2026-11-19 12:14 에이전트 › 대화」 처리', ix)[1]).toEqual({ kind: 'feedback', key: '2026-11-19 12:14 에이전트 › 대화', text: '2026-11-19 12:14 에이전트 › 대화' })
    expect(appLinks('2026-11-19 12:14 에이전트에 답', ix)[0]).toMatchObject({ kind: 'feedback', key: '2026-11-19 12:14 에이전트' })
    // 같은 시각이 둘이면 고르지 않는다
    expect(appLinks('2026-11-18 09:00 건', ix)).toEqual([{ kind: 'text', text: '2026-11-18 09:00 건' }])
  })
  it('PR 번호: 저장소를 알 때만, #/ 주소 · 색 값은 아님', () => {
    expect(appLinks('PR #488 합침', ix)[1]).toEqual({ kind: 'pr', n: 488, url: 'https://github.com/o/r/pull/488', text: '#488' })
    expect(appLinks('(#12)', ix)[1]).toMatchObject({ kind: 'pr', n: 12 })
    expect(appLinks('색 #fff · #/agent', ix)).toEqual([{ kind: 'text', text: '색 #fff · #/agent' }])
    expect(appLinks('PR #488', appLinkIndex({ chats: [], feedback: [] }))).toEqual([{ kind: 'text', text: 'PR #488' }])
  })
  it('PR 주소에서 저장소', () => {
    expect(repoOfPr('https://github.com/o/r/pull/3')).toBe('https://github.com/o/r')
    expect(repoOfPr(undefined)).toBeUndefined()
  })
})

describe('피드백 키를 날짜와 시각으로 찾기 (명세 141)', () => {
  /** 옛 방식: 모든 키를 하나의 정규식으로 */
  const old = (text: string, keys: string[]) => {
    const sorted = [...new Set(keys)].sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    return [...text.matchAll(new RegExp(sorted.join('|'), 'g'))].map((m) => [m.index, m[0]])
  }
  const now = (text: string, keys: string[]) => {
    let at = 0
    return appLinks(text, appLinkIndex({ chats: [], feedback: keys })).flatMap((p) => { const from = at; at += p.text.length; return p.kind === 'feedback' && keys.includes(p.text) ? [[from, p.text]] : [] })
  }
  it('출처 말이 앞에 붙은 키와 #번호가 붙은 키도 찾는다', () => {
    const keys = ['2026-01-01 09:00 홈', '벗 2026-01-01 09:00 홈', '2026-01-01 09:00 홈 #2']
    expect(now('벗 2026-01-01 09:00 홈, 2026-01-01 09:00 홈 #2, 2026-01-01 09:00 홈', keys)).toEqual([[0, keys[1]], [22, keys[2]], [45, keys[0]]])
  })
  it('아무렇게나 섞은 글에서 옛 방식과 같은 자리를 찾는다', () => {
    let seed = 7
    const pick = <T,>(list: readonly T[]): T => { seed = (seed * 1103515245 + 12345) % 2147483648; return list[seed % list.length]! }
    const stamps = ['2026-01-01 09:00', '2026-01-01 09:20', '2026-01-02 09:00'], places = ['홈', '홈 › 목록', '홈 › 목록 #2', '(a+b)', '2026-01-02 09:00 뒤'], from = ['', '', '벗 ', '벗 2 ']
    for (let i = 0; i < 400; i++) {
      const keys = Array.from({ length: 6 }, () => `${pick(from)}${pick(stamps)} ${pick(places)}`)
      const text = Array.from({ length: 12 }, () => pick([...keys, ...keys, ...stamps, ...places, ' ', ', ', '20', '벗 ', '1'])).join(pick(['', ' ']))
      expect(now(text, keys), JSON.stringify({ text, keys })).toEqual(old(text, keys))
    }
  })
})
