// 피드백 처리의 결과로 적는 PR (feedbackFixedBy.ts): 끝내 ✓를 달 수 없을 번호는 적지 않는다 (12/26 독립 검토)
import { describe, expect, it, vi } from 'vitest'
import { prReader, type PrOnGithub } from './commitsInApp.js'
import { fixedByPr, prInAppOrThrow } from './feedbackFixedBy.js'

const merged: PrOnGithub = { state: 'MERGED', base: 'main', sha: 'abc1234' }
/** GitHub의 답 하나로 묻는다. 도는 앱에는 없는 PR */
const ask = (v: PrOnGithub, inApp?: boolean) => fixedByPr({ prInApp: async () => false, inApp: async () => inApp, prOnGithub: async () => v }, 7)

describe('다른 대화의 PR을 결과로 적기', () => {
  it('도는 앱에 있는 PR은 GitHub을 묻지 않고 받는다', async () => {
    const prOnGithub = vi.fn(async (): Promise<PrOnGithub> => 'none')
    expect(await fixedByPr({ prInApp: async () => true, prOnGithub }, 7)).toBe('app')
    expect(prOnGithub).not.toHaveBeenCalled()
  })

  it('합쳐졌지만 도는 앱에 없는 PR은 받고 나중이라고 알린다', async () => {
    expect(await ask(merged, false)).toBe('later')
    // 합친 커밋을 아직 받지 않아 모를 때도
    expect(await ask(merged, undefined)).toBe('later')
  })

  it('없는 번호 · 열린 PR · 닫힌 PR · main이 아닌 곳에 합친 PR · 되돌린 PR은 까닭과 함께 거절한다', async () => {
    await expect(ask('none')).rejects.toThrow(/#7이 없습니다/)
    await expect(ask({ state: 'OPEN', base: 'main' })).rejects.toThrow(/아직 합쳐지지 않았습니다/)
    await expect(ask({ state: 'CLOSED', base: 'main' })).rejects.toThrow(/닫혔습니다/)
    await expect(ask({ ...merged, base: 'dev' })).rejects.toThrow(/dev에 합쳐졌습니다/)
    await expect(ask(merged, true)).rejects.toThrow(/되돌려졌거나/)
  })

  it('GitHub을 읽지 못하면 거절하고, 되풀이하지 말라고 한다', async () => {
    await expect(fixedByPr({ prInApp: async () => false, prOnGithub: async () => { throw new Error('offline') } }, 7)).rejects.toThrow(/읽지 못해.*되풀이하지 말고/)
    await expect(fixedByPr({}, 7)).rejects.toThrow(/읽지 못해/)
  })

  it('app(✓)은 PR이 도는 앱에 있을 때만, 없으면 업데이트 뒤에 보내라고 한다', async () => {
    expect(await prInAppOrThrow({ prInApp: async () => true }, '#7')).toBe(true)
    await expect(prInAppOrThrow({ prInApp: async () => false }, '#7')).rejects.toThrow(/앱에 들어온 뒤 확인/)
    await expect(prInAppOrThrow({}, '#7')).rejects.toThrow(/확인할 수 없어/)
    await expect(prInAppOrThrow({ prInApp: async () => true }, undefined)).rejects.toThrow(/pr/)
  })
})

describe('GitHub에서 PR 하나 읽기', () => {
  it('상태 · 합친 곳 · 합친 커밋을 읽는다', async () => {
    const calls: string[][] = []
    const read = prReader(async (_dir, args) => { calls.push(args); return JSON.stringify({ state: 'MERGED', baseRefName: 'main', mergeCommit: { oid: 'abc1234' } }) }, '/repo')
    expect(await read(7)).toEqual(merged)
    expect(calls).toEqual([['pr', 'view', '7', '--json', 'state,baseRefName,mergeCommit']])
    expect(await prReader(async () => JSON.stringify({ state: 'OPEN', baseRefName: 'main', mergeCommit: null }), '/repo')(7)).toEqual({ state: 'OPEN', base: 'main' })
  })

  it('없는 번호만 none이고, 연결 · 로그인 · 저장소 오류는 던진다', async () => {
    const fail = (stderr: string) => prReader(async () => { throw Object.assign(new Error('Command failed: gh pr view 7'), { stderr }) }, '/repo')(7)
    expect(await fail('GraphQL: Could not resolve to a PullRequest with the number of 7. (repository.pullRequest)')).toBe('none')
    await expect(fail('error connecting to api.github.com')).rejects.toThrow()
    await expect(fail('GraphQL: Could not resolve to a Repository with the name x/y. (repository)')).rejects.toThrow()
  })
})
