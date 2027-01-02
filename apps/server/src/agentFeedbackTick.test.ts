// GitHub을 확인하는 간격 (12/26): 검사가 도는 PR이 있을 때만 1분, 없으면 10분. 새로 올리면 바로 1분으로 돌아온다
import { DEFAULT_AGENT_SETTINGS, type AgentSettings } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent } from './agentChats.js'
import * as history from './appHistory.js'
import type { ErrorInput } from './appHistory.js'
import { sampleAppWork,type AppChecks, type AppWork } from './appWorktree.js'
import { setFeedbackReview, writeFeedbackAnswer } from './feedback.js'
import type { MergeRisk } from './highRisk.js'
import { WorkbenchError } from './workbench.js'

const FIX = path.resolve(import.meta.dirname, '../../../fixtures/sandbox-feedback')
const NEW = '2026-10-04 13:05 노트 화면 › 본문'
const MIN = 60_000

describe('피드백 대화 돌보기가 GitHub을 확인하는 간격', () => {
  let tmp: string, chats: CentralChats, id: string, settings: AgentSettings
  let clock: number
  let ci: AppChecks
  let risk: MergeRisk | undefined
  let down: boolean, handMerged: boolean
  /** 합치기가 던지는 오류 */
  let refused: Error | undefined
  let checksDown = false
  /** main이 바뀌어 다시 합치기 앞에서 쉬는 사이에 일어나는 일 */
  let moved: (() => void) | undefined
  const said = (word: string) => chats.get(id).items.flatMap((i) => (i.kind === 'text' && i.text.includes(word) ? [i.text] : []))
  /** gh가 던지는 모양: message에는 명령 줄, stderr에는 GitHub의 말 */
  const ghError = (stderr: string) => Object.assign(new Error(`Command failed: gh pr merge 234 --squash\n${stderr}`), { stderr })
  /** GitHub을 부른 수: 합쳤나 · 검사 · 합치기 */
  let asked: { merged: number; checks: number; merge: number }
  const running = (): AppChecks => ({ pr: 234, checks: [{ name: 'check', state: 'IN_PROGRESS' }], done: false, ok: false })
  const green = (): AppChecks => ({ pr: 234, checks: [{ name: 'check', state: 'SUCCESS' }], done: true, ok: true })
  /** 맡음을 늘려 달라고 넘긴 키 (1분마다) · 정하면 대화가 이것을 기다리며 일한다 */
  let kept: string[][], work: Promise<void> | undefined
  const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> { await work; yield { type: 'result', ok: true } as RunEvent }
  const idle = () => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  /** 서버처럼 1분에 한 번씩 n분을 보낸다: CI 줄(tickCi)과 피드백 돌보기. 그동안 이 돌보기가 합침을 확인한 수 */
  const minutes = async (n: number): Promise<number> => {
    const from = asked.merged
    for (let i = 0; i < n; i++) { clock += MIN; await chats.tickCi(); await chats.tickFeedback() }
    return asked.merged - from
  }
  const submit = () => chats.appSubmit(id, { title: '고침', body: '' })

  beforeEach(async () => {
    clock = Date.now(); vi.spyOn(Date, 'now').mockImplementation(() => clock)
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbgap-'))
    fs.cpSync(FIX, path.join(tmp, 'feedback'), { recursive: true })
    settings = { ...DEFAULT_AGENT_SETTINGS, feedback: 'manual', merge: 'never' }
    ci = running(); risk = undefined; down = false; handMerged = false; refused = undefined; checksDown = false; asked = { merged: 0, checks: 0, merge: 0 }
    const app: AppWork = {
      ...sampleAppWork(path.join(tmp, 'wt')),
      async prMerged() { asked.merged++; if (down) throw new Error('gh down'); return handMerged ? { number: 234, sha: 'byhand' } : undefined },
      async checks() { asked.checks++; if (checksDown) throw new Error('checks down'); return ci },
      async risk() { return risk },
      async merge(_d, _b, o) { asked.merge++; if (refused) throw refused; if (moved) { moved(); await o?.still?.() } return { number: 234, sha: 'abc1234def' } },
    }
    chats = new CentralChats({ dir: path.join(tmp, 'chats'), runner, limit: 2, project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {}, app, feedback: { dir: path.join(tmp, 'feedback'), claims: { taken: () => false, claim: async () => true, keep: async (keys) => { kept.push(keys); return keys.length } } }, settings: () => settings })
    kept = []; work = undefined; moved = undefined
    id =chats.handOff(NEW).id
    await idle()
  })
  afterEach(() => { chats.stopAll(); vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('일하는 대화의 피드백만 맡음을 늘린다 (12/27)', async () => {
    await minutes(1)
    expect(kept).toEqual([[]])
    let done = () => {}
    work = new Promise((r) => { done = () => r() })
    chats.send(id, { text: '이어서' })
    await minutes(1)
    expect(kept[1]).toEqual([NEW])
    done(); await idle()
    await minutes(1)
    expect(kept[2]).toEqual([])
  })

  it('검사가 도는 동안은 1분마다, 끝나면 그 차례에 한 번 본 뒤 10분마다 확인한다', async () => {
    await submit()
    expect(await minutes(5)).toBe(5)
    ci = green()
    expect(await minutes(1)).toBe(1)
    expect(await minutes(9)).toBe(0)
    expect(await minutes(1)).toBe(1)
    expect(await minutes(20)).toBe(2)
  })

  it('새로 올리면 10분을 기다리지 않고 바로 1분마다로 돌아온다', async () => {
    await submit()
    ci = green()
    await minutes(3)
    expect(await minutes(3)).toBe(0)
    ci = running()
    await submit()
    expect(await minutes(4)).toBe(4)
  })

  it('CI가 초록이 되면 다음 1분에 바로 합친다', async () => {
    settings = { ...settings, merge: 'green' }
    await submit()
    await minutes(2)
    ci = green()
    await minutes(1)
    expect(asked.merge).toBe(1)
  })

  it('쉬는 동안 합치기 설정을 바꾸면 다음 1분에 합친다', async () => {
    await submit()
    ci = green()
    await minutes(4)
    expect(asked.merge).toBe(0)
    settings = { ...settings, merge: 'green' }
    await minutes(1)
    expect(asked.merge).toBe(1)
  })

  it('고위험 PR은 확인하는 간격이 바뀌어도 저절로 합치지 않고, 알림은 한 번이다', async () => {
    settings = { ...settings, merge: 'green' }
    risk = { number: 234, head: '1'.repeat(40), files: ['apps/server/src/gitBox.ts'] }
    await submit()
    ci = green()
    await minutes(25)
    expect(asked.merge).toBe(0)
    expect(chats.get(id).items.filter((i) => i.kind === 'text' && i.text.includes('저절로 합치지 않았습니다'))).toHaveLength(1)
  })

  it('바뀐 파일을 읽지 못했거나 GitHub에 닿지 못했으면 1분 뒤에 다시 본다', async () => {
    settings = { ...settings, merge: 'green' }
    risk = { number: 234, head: '1'.repeat(40), files: [], unread: true }
    await submit()
    ci = green()
    await minutes(1)
    expect(await minutes(3)).toBe(3)
    down = true
    expect(await minutes(3)).toBe(3)
    down = false; risk = undefined
    await minutes(1)
    expect(asked.merge).toBe(1)
  })

  it('합치기가 잇달아 실패하면 셋째에 까닭을 대화 · 중앙 · 앱 이력에 한 번 알리고, 되면 합친다 (12/27)', async () => {
    const errors: ErrorInput[] = []
    vi.spyOn(history, 'noteError').mockImplementation((e) => { errors.push(e); return undefined })
    const central = chats.talk('시작').id
    await vi.waitFor(() => expect(chats.get(central).state).toBe('idle'))
    chats.wakeMs = 5
    settings = { ...settings, merge: 'green' }
    refused = ghError('GraphQL: Pull Request is not mergeable (mergePullRequest)')
    await submit()
    ci = green()
    await minutes(2)
    expect(asked.merge).toBe(2)
    expect(said('합치지 못했습니다')).toEqual([])
    await minutes(5)
    const lines = said('합치지 못했습니다')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('PR #234')
    expect(lines[0]).toContain('GraphQL: Pull Request is not mergeable')
    expect(lines[0]).not.toContain('Command failed')
    expect(lines[0]).toContain('GitHub에서 직접 합쳐도 됩니다')
    expect(errors).toMatchObject([{ kind: 'job', title: expect.stringContaining('Pull Request is not mergeable'), chat: id }])
    await vi.waitFor(() => expect(chats.get(central).items.filter((i) => i.kind === 'user' && i.auto && i.text.includes('PR을 합치지 못함'))).toHaveLength(1))
    // 다른 까닭은 따로 한 번
    refused = ghError('GraphQL: Something else (mergePullRequest)')
    await minutes(3)
    expect(said('합치지 못했습니다')).toHaveLength(2)
    refused = undefined
    await minutes(1)
    expect(said('PR을 합쳤습니다')).toHaveLength(1)
  })

  it('한두 번의 합치기 오류와, 합칠 때가 아닌 PR의 GitHub 오류는 알리지 않는다', async () => {
    settings = { ...settings, merge: 'green' }
    refused = ghError('GraphQL: Base branch was modified.')
    await submit()
    down = true // 검사가 도는 중
    await minutes(5)
    down = false; ci = green()
    await minutes(2)
    refused = undefined
    await minutes(1)
    expect(chats.get(id).merged).toBe('abc1234def')
    expect(said('합치지 못했습니다')).toEqual([])
  })

  it('설정이 「합치지 않음」이면 오류를 알리지 않는다', async () => {
    await submit()
    ci = green()
    await minutes(1)
    down = true
    await minutes(15)
    expect(said('합치지 못했습니다')).toEqual([])
  })

  it('깊은 검토로 보류한 PR은 보류했다고 한 번 적고 합치지 않는다. 풀리면 합친다', async () => {
    settings = { ...settings, merge: 'green' }
    let hold: string | undefined = '깊은 검토 중'
    vi.spyOn(chats as unknown as { held(id: string): string | undefined }, 'held').mockImplementation(() => hold)
    await submit()
    ci = green()
    await minutes(25)
    expect(asked.merge).toBe(0)
    expect(said('보류해')).toHaveLength(1)
    hold = undefined
    // 합치는 사이(main이 바뀌어 다시 합치기 앞)에 보류가 걸리면 합치지 않는다 (12/28 독립 검토)
    moved = () => { hold = '다시 봄' }
    await minutes(1)
    expect(asked.merge).toBe(1)
    expect(chats.get(id).merged).toBeUndefined()
    hold = undefined; moved = undefined
    await minutes(1)
    expect(chats.get(id).merged).toBe('abc1234def')
  })

  it('합치는 사이 합치기 설정을 끄거나 승인을 거두면 다시 합치지 않는다. 그대로면 합친다 (12/28 독립 검토)', async () => {
    const fb = path.join(tmp, 'feedback'), verdict = (v: '승인' | '반려', m: number) => setFeedbackReview(fb, NEW, v, v === '반려' ? '다시' : undefined, new Date(clock + m * MIN))
    settings = { ...settings, merge: 'green' }
    await submit()
    ci = green()
    moved = () => { settings = { ...settings, merge: 'never' } }
    await minutes(1)
    expect(asked.merge).toBe(1)
    expect(chats.get(id).merged).toBeUndefined()
    settings = { ...settings, merge: 'approved' }
    verdict('승인', 2)
    moved = () => { verdict('반려', 3) }
    await minutes(1)
    expect(asked.merge).toBe(2)
    expect(chats.get(id).merged).toBeUndefined()
    verdict('승인', 4)
    moved = () => {}
    await minutes(1)
    expect(chats.get(id).merged).toBe('abc1234def')
  })

  it('합치는 사이 처리의 결과가 다른 PR로 바뀌어 승인되면 다시 합치지 않는다 (12/29 독립 검토)', async () => {
    const fb = path.join(tmp, 'feedback'), approve = (m: number) => setFeedbackReview(fb, NEW, '승인', undefined, new Date(clock + m * MIN))
    settings = { ...settings, merge: 'approved' }
    await submit()
    approve(2)
    ci = green()
    moved = () => { writeFeedbackAnswer(fb, NEW, { state: '반영', note: '수정 완료 (#200)', commit: '#200' }); approve(4) }
    await minutes(1)
    expect(asked.merge).toBe(1)
    expect(chats.get(id).merged).toBeUndefined()
  })

  // 12/27 독립 검토: 앱이 저절로 합치지 않는 PR에 「합치지 못했습니다 · 직접 합쳐도 됩니다」가 가면 검토와 승인을 건너뛰라는 말이 된다
  type Inner = { held(id: string): string | undefined; mergeFailed(...a: unknown[]): void }
  const inner = () => chats as unknown as Inner
  const RISKY: MergeRisk = { number: 234, head: '1'.repeat(40), files: ['apps/server/src/gitBox.ts'] }
  /** prMerged와 checks가 저마다 네 번 잇달아 실패한다 */
  const failBoth = async () => {
    down = true; await minutes(4); down = false
    checksDown = true; await minutes(4); checksDown = false
  }
  const noMergeAdvice = (failed: { mock: { calls: unknown[] } }) => {
    expect(said('합치지 못했습니다')).toEqual([])
    expect(said('직접 합쳐도')).toEqual([])
    expect(failed.mock.calls).toEqual([])
    expect(asked.merge).toBe(0)
  }

  it.each(['본 뒤', '보기 전'])('고위험 PR: 고위험인 것을 %s에 확인이 잇달아 실패해도 합치라고 하지 않고 중앙도 깨우지 않는다', async (when) => {
    const failed = vi.spyOn(inner(), 'mergeFailed')
    settings = { ...settings, merge: 'green' }; risk = RISKY
    await submit()
    ci = green()
    if (when === '본 뒤') await minutes(1)
    else await chats.tickCi() // 검사가 통과한 것만 안다
    expect(said('저절로 합치지 않았습니다')).toHaveLength(when === '본 뒤' ? 1 : 0)
    // 본 뒤에는 10분마다 확인한다: 다음 확인까지 보낸다
    down = true; await minutes(14); down = false
    checksDown = true; await minutes(14); checksDown = false
    noMergeAdvice(failed)
    expect(said('합칠 수 있는지 아직 모릅니다')).toHaveLength(2) // 까닭(prMerged · checks)마다 한 번
  })

  it('보류한 PR: 확인이 잇달아 실패해도 알리지 않는다', async () => {
    const failed = vi.spyOn(inner(), 'mergeFailed')
    vi.spyOn(inner(), 'held').mockReturnValue('깊은 검토 중')
    settings = { ...settings, merge: 'green' }
    await submit()
    ci = green()
    await minutes(11)
    await failBoth()
    await minutes(11)
    noMergeAdvice(failed)
    expect(said('아직 모릅니다')).toEqual([])
  })

  it('승인한 처리가 다른 PR을 결과로 적은 PR: 확인이 잇달아 실패해도 알리지 않는다', async () => {
    const failed = vi.spyOn(inner(), 'mergeFailed')
    const fb = path.join(tmp, 'feedback')
    settings = { ...settings, merge: 'approved' }
    await submit()
    writeFeedbackAnswer(fb, NEW, { state: '반영', note: '수정 완료 (#200)', commit: '#200' })
    setFeedbackReview(fb, NEW, '승인', undefined, new Date(Date.now() + 120_000))
    ci = green()
    await minutes(1)
    expect(said('을 결과로 적어')).toHaveLength(1)
    down = true; await minutes(14); down = false
    checksDown = true; await minutes(14); checksDown = false
    noMergeAdvice(failed)
    expect(said('아직 모릅니다')).toEqual([])
  })

  it('보류한 고위험 PR에는 보류가 풀리면 합친다고 약속하지 않는다', async () => {
    let hold: string | undefined = '깊은 검토 중'
    vi.spyOn(inner(), 'held').mockImplementation(() => hold)
    settings = { ...settings, merge: 'green' }; risk = RISKY
    await submit()
    ci = green()
    await minutes(1)
    expect(said('보류해')).toHaveLength(1)
    expect(said('앱이 합칩니다')).toEqual([])
    expect(said('보류해')[0]).toContain('고위험 PR은 그 뒤에도 사용자가 허락해야 합칩니다')
    hold = undefined
    await minutes(1)
    expect(asked.merge).toBe(0)
    expect(said('저절로 합치지 않았습니다')).toHaveLength(1)
  })

  it('확인이 두 번 실패한 뒤 처음 실패한 합치기는 셋째로 세지 않고, 앱의 관문이 거절한 합치기에는 직접 합치라고 하지 않는다', async () => {
    const failed = vi.spyOn(inner(), 'mergeFailed')
    settings = { ...settings, merge: 'green' }
    refused = new WorkbenchError(409, '사용자가 승인을 취소한 명세의 PR이라 합치지 않습니다')
    await submit()
    ci = green()
    await chats.tickCi()
    down = true; await minutes(2); down = false
    await minutes(2)
    expect(asked.merge).toBe(2)
    expect(said('합치지 못했습니다')).toEqual([])
    await minutes(1)
    expect(said('합치지 못했습니다')).toHaveLength(1)
    expect(said('직접 합쳐도')).toEqual([])
    expect(failed.mock.calls).toMatchObject([[{ id }, '사용자가 승인을 취소한 명세의 PR이라 합치지 않습니다', true]])
  })

  // 1/2: 초안으로 두라고 한 PR의 합치기는 관문(appTake.ts readyToMerge)이 거절한다
  it('초안이라 관문이 거절하는 동안은 합친 것으로 적지 않고, 사용자가 초안을 풀면 다음 1분에 합친다', async () => {
    settings = { ...settings, merge: 'green' }
    refused = new WorkbenchError(409, '초안 PR이라 합치지 않았습니다 (#234)')
    await submit()
    ci = green()
    await minutes(5)
    expect(chats.get(id).merged).toBeUndefined()
    refused = undefined
    await minutes(1)
    expect(chats.get(id).merged).toBe('abc1234def')
  })

  it('사용자가 GitHub에서 직접 합친 PR은 10분 안에 합친 것으로 적는다', async () => {
    await submit()
    ci = green()
    await minutes(2)
    handMerged = true
    await minutes(10)
    expect(chats.get(id).merged).toBe('byhand')
  })
})
