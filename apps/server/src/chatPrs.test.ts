// 대화가 만들었거나 말한 PR: 제목 · 상태 · 명세를 어디서 찾고, 무엇을 모른다고 하는가
import type { AppDocs } from '@rw/core/contract/appDocs'
import { describe, expect, it, vi } from 'vitest'
import { chatPrs, madePrs, prAsker, specsByPr, type ChatPrSource, type PrFacts } from './chatPrs.js'

const REPO = 'https://github.com/someone/sample', url = (n: number) => `${REPO}/pull/${n}`
const facts = (over: Partial<PrFacts> = {}): PrFacts => ({ repo: REPO, merged: new Map([[5, '다섯'], [7, '일곱']]), specs: new Map(), ...over })
const source = (over: Partial<ChatPrSource> = {}): ChatPrSource => ({ made: [], texts: [], elsewhere: false, ...over })
const nobody = prAsker(undefined, '')
const numbers = async (c: ChatPrSource, f = facts(), ask = nobody) => (await chatPrs(c, f, ask)).map((p) => p.number)

describe('대화의 PR', () => {
  it('만든 것 먼저, 그다음 말한 것이 번호가 큰 것부터 한 번씩 나온다', async () => {
    const prs = await chatPrs(source({ made: [{ number: 5, url: url(5) }], texts: ['#7과 #5', `다시 #7, ${url(3)}`] }), facts({ merged: new Map([[3, '셋'], [5, '다섯'], [7, '일곱']]) }), nobody)
    expect(prs.map((p) => [p.number, p.made, p.title, p.state, p.url])).toEqual([[5, true, '다섯', 'merged', url(5)], [7, false, '일곱', 'merged', url(7)], [3, false, '셋', 'merged', url(3)]])
  })

  it('main에 없는 번호만 GitHub에 묻는다. 닫은 PR의 제목도 나오고, PR이 아닌 번호는 빠진다', async () => {
    const gh = vi.fn(async (_: string, args: string[]) => {
      if (args[2] === '9') throw Object.assign(new Error('failed'), { stderr: 'GraphQL: Could not resolve to a PullRequest with the number of 9.' })
      return JSON.stringify({ title: '닫은 것', state: 'CLOSED' })
    })
    const ask = prAsker(gh, '/x'), c = source({ texts: ['#7 #8 #9'] })
    expect((await chatPrs(c, facts(), ask)).map((p) => [p.number, p.title, p.state])).toEqual([[8, '닫은 것', 'closed'], [7, '일곱', 'merged']])
    await chatPrs(c, facts(), ask)
    expect(gh.mock.calls.map(([, a]) => a[2])).toEqual(['9', '8'])
  })

  it('GitHub을 읽지 못하면 번호와 주소만 주고, 앞서 읽은 제목은 버리지 않는다', async () => {
    let now = 0, down = true
    const ask = prAsker(async () => { if (down) throw new Error('offline'); return JSON.stringify({ title: '열린 것', state: 'OPEN' }) }, '/x', () => now)
    const c = source({ texts: ['#8'] }), read = async () => (await chatPrs(c, facts(), ask))[0]
    expect(await read()).toEqual({ number: 8, url: url(8), made: false })
    down = false; now = 61_000
    expect(await read()).toMatchObject({ title: '열린 것', state: 'open' })
    down = true; now = 130_000
    expect(await read()).toMatchObject({ title: '열린 것', state: 'open' })
  })

  it('색이나 너무 큰 번호는 PR이 아니고, 다른 앱의 대화와 저장소를 모르는 앱은 만든 것만 준다', async () => {
    expect(await numbers(source({ texts: ['색 #123456, a#7, #7px, #7'] }))).toEqual([7])
    const c = source({ made: [{ number: 2, url: 'https://example.org/pull/2' }], texts: ['#7'] })
    expect(await chatPrs({ ...c, elsewhere: true }, facts(), nobody)).toEqual([{ number: 2, url: 'https://example.org/pull/2', made: true }])
    expect(await numbers(c, facts({ repo: null }))).toEqual([2])
  })

  it('새 PR을 열어 물러난 앞 PR도 만든 것이다', () => {
    const pr = (number: number) => ({ number, url: url(number) })
    expect(madePrs({ pr: pr(7), lastMerged: { pr: pr(5), sha: 'a' }, olderMerged: [{ pr: pr(3), sha: '' }] }).map((p) => p.number)).toEqual([7, 5, 3])
    expect(madePrs({})).toEqual([])
  })

  it('명세는 앱 문서가 센 것을 따르고, 둘이 센 PR은 잇지 않는다', async () => {
    const doc = (path: string, prs: number[], units: { units: string[]; pr: number }[] = [], kind = 'spec') => ({ path, spec: { kind, prs }, course: { units } })
    const docs = [doc('.agents/specs/1-a.md', [5, 7], [{ units: ['2b'], pr: 5 }]), doc('.agents/specs/2-b.md', [7, 8]), doc('.agents/goals/g.md', [5], [], 'goal')] as unknown as AppDocs['docs']
    const specs = specsByPr(docs)
    expect([...specs]).toEqual([[5, { path: '.agents/specs/1-a.md', unit: 'PR 2b' }], [8, { path: '.agents/specs/2-b.md' }]])
    expect((await chatPrs(source({ texts: ['#5'] }), facts({ specs }), nobody))[0]!.spec).toEqual({ path: '.agents/specs/1-a.md', unit: 'PR 2b' })
  })
})
