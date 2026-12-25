// 앱 문서의 묶기 · 줄이기 규칙 (명세 133, 시안에 맞춤)
import { describe, expect, it } from 'vitest'
import type { SpecClaim, SpecClaims } from '../api'
import { agentGroups } from './AgentGroups'
import { gist, prsShown } from './docParts'
import { changedPaths } from './DocsSide'
import type { SpecRow } from './model'
import { cutQuotes } from './text'

const row = (path: string) => ({ path, key: path }) as SpecRow
const claim = (spec: string, pr: number, holder: SpecClaim['holder'], branch = 'codex/a'): SpecClaim => ({ spec, by: 'line', pr, url: `https://github.com/a/b/pull/${pr}`, title: '일', branch, draft: true, empty: false, updated: '2026-12-24T00:00:00Z', stalled: false, holder })
const chat = (id: string): SpecClaim['holder'] => ({ kind: 'chat', id, title: '같은 이름', state: 'idle', live: false })

describe('맡은 에이전트 정렬', () => {
  it('에이전트마다 한 묶음이고, 이름이 같아도 다른 대화는 나누고, 맡은 이가 없는 글은 끝에 모은다', () => {
    const claims: SpecClaims = { at: 'x', error: null, claims: [claim('b', 1, chat('c1')), claim('c', 2, chat('c2')), claim('d', 3, chat('c1')), claim('e', 4, { kind: 'outside' })] }
    const got = agentGroups(['a', 'b', 'c', 'd', 'e'].map(row), claims)
    expect(got.map((g) => [g.name, g.chat, g.rows.map((r) => r.path).join()])).toEqual([['같은 이름', 'c1', 'b,d'], ['같은 이름', 'c2', 'c'], ['앱 밖 · Codex', undefined, 'e'], [null, undefined, 'a']])
    expect(agentGroups([row('a')], undefined)).toEqual([{ key: 'none', name: null, rows: [row('a')] }])
  })
})

describe('상자에 보일 것', () => {
  it('PR은 맡은 이의 것이 먼저고, 그다음 새것부터 한 번씩', () => {
    expect(prsShown({ prs: [3, 9, 5] }, [claim('a', 5, { kind: 'outside' })])).toEqual([5, 9, 3])
    expect(prsShown({ prs: [] }, [])).toEqual([])
  })
  it('요지는 요약의 첫 문장이다. 숫자의 점에서는 자르지 않는다', () => {
    expect(gist('버튼은 대상 옆에 둡니다. 삭제는 휴지통입니다.')).toBe('버튼은 대상 옆에 둡니다.')
    expect(gist('v0.4.0부터 씁니다')).toBe('v0.4.0부터 씁니다')
    expect(gist('Fixed things stay in place. Delete is the bin.')).toBe('Fixed things stay in place.')
    expect(gist('`STATUS.md`를 읽습니다')).toBe('STATUS.md를 읽습니다')
  })
})

describe('모든 파일의 점', () => {
  it('합치지 않은 고침 · 초안 · 고치다 만 글과 그 위 폴더에만 있다', () => {
    const w = (state: 'waiting' | 'merged', files: string[]) => ({ state, files }) as Parameters<typeof changedPaths>[0]['writes'][number]
    expect([...changedPaths({ writes: [w('waiting', ['a/b.md']), w('merged', ['c.md'])], draftPaths: ['a/d.md'] }, ['e.md'])].sort()).toEqual(['a', 'a/b.md', 'a/d.md', 'e.md'])
  })
})

it('비전 글의 사용자의 말만 접는다', () => {
  expect(cutQuotes('**비전.** 가.\n- 사용자의 말 (12/24): 「나」\n- 다')).toBe('**비전.** 가.\n- 다')
})
