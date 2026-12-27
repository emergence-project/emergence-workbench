// 두 컴퓨터(맥북 · 맥미니)가 같은 개인 저장소 · 연구 저장소를 쓸 때 (10/22 "두 맥 동기화와 충돌 대비")
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import { FeedbackChats } from './agentFeedbackTick.js'
import { buildApp } from './app.js'
import { sampleAppWork } from './appWorktree.js'
import { machineName } from './backup.js'
import { publishFeedback } from './feedback.js'
import { feedbackMergeFor, mergeYamlMap } from './feedbackMerge.js'
import { CLAIM_TTL_MS, claimedElsewhere, claimFeedback, keepClaims, readClaims, writeClaim, type Claim } from './feedbackClaims.js'
import { ensurePersonalClone, pullPersonal } from './personalRepo.js'
import { autoPull, offDefaultBranch, repoSync } from './gitsync.js'
import { gitTest, syncRepo } from './gitSyncTestkit.js'

let tmp: string
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]).toString().trim()
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-two-')) })
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

const entry = (time: string, text: string) => `\n## ${time} · 수정 · 홈\n- 화면: #/\n\n${text}\n`
const HEAD = '# 피드백 2026-10-22\n'

/** 피드백이 든 개인 저장소와 두 컴퓨터의 사본 */
async function twoClones(name: string, files: Record<string, string>) {
  const remote = path.join(tmp, `${name}.git`)
  const seed = path.join(tmp, `${name}-seed`)
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
  git(tmp, 'clone', '-q', remote, seed)
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(seed, f)), { recursive: true }); fs.writeFileSync(path.join(seed, f), body) }
  git(seed, 'add', '-A'); git(seed, 'commit', '-qm', 'seed'); git(seed, 'push', '-q', 'origin', 'HEAD:main')
  const clone = async (who: string) => {
    const dir = path.join(tmp, `${name}-${who}/personal`)
    await ensurePersonalClone(dir, remote)
    git(dir, 'config', 'user.name', who); git(dir, 'config', 'user.email', `${who}@t`)
    return dir
  }
  return { remote, a: await clone('macbook'), b: await clone('macmini') }
}
const append = (dir: string, file: string, text: string) => fs.appendFileSync(path.join(dir, 'feedback', file), text)
const remoteFile = (remote: string, file: string) => git(remote, 'show', `main:feedback/${file}`)

describe('피드백: 같은 날 두 컴퓨터에서 남기기', () => {
  it('먼저 올린 컴퓨터가 있어도 나중 컴퓨터가 항목 단위로 합쳐 올리고, 받으면 둘 다 보인다', async () => {
    const { remote, a, b } = await twoClones('fb1', { 'feedback/2026-10-22.md': HEAD + entry('08:00', '처음') })
    append(a, '2026-10-22.md', entry('09:00', '맥북에서'))
    append(b, '2026-10-22.md', entry('09:01', '맥미니에서'))
    expect((await publishFeedback(path.join(a, 'feedback'))).pushed).toBe(true)
    expect((await publishFeedback(path.join(b, 'feedback'))).pushed).toBe(true)
    const up = remoteFile(remote, '2026-10-22.md')
    for (const s of ['처음', '맥북에서', '맥미니에서']) expect(up).toContain(s)
    expect(await pullPersonal(a)).toEqual({ ok: true })
    expect(await pullPersonal(b)).toEqual({ ok: true })
    for (const dir of [a, b]) expect(fs.readFileSync(path.join(dir, 'feedback/2026-10-22.md'), 'utf8')).toContain('맥미니에서')
    expect(fs.readFileSync(path.join(a, 'feedback/2026-10-22.md'), 'utf8')).toContain('맥북에서')
  })

  it('이 컴퓨터에만 커밋된 피드백이 있어도 받기가 줄 단위 부딪힘에서 멈추지 않는다', async () => {
    const { a, b } = await twoClones('fb2', { 'feedback/2026-10-22.md': HEAD, 'feedback/reviews.yaml': 'x:\n  verdict: 승인\n' })
    append(a, '2026-10-22.md', entry('10:00', '맥북'))
    append(a, 'reviews.yaml', 'y:\n  verdict: 반려\n')
    expect((await publishFeedback(path.join(a, 'feedback'))).pushed).toBe(true)
    // 맥미니: 커밋했지만 올리지 못한 채로(네트워크가 끊긴 때 등)
    append(b, '2026-10-22.md', entry('10:01', '맥미니'))
    append(b, 'reviews.yaml', 'z:\n  verdict: 승인\n')
    git(b, 'commit', '-qam', 'Add app feedback')
    expect(await pullPersonal(b)).toEqual({ ok: true })
    const md = fs.readFileSync(path.join(b, 'feedback/2026-10-22.md'), 'utf8')
    expect(md).toContain('맥북'); expect(md).toContain('맥미니')
    expect(Object.keys(YAML.parse(fs.readFileSync(path.join(b, 'feedback/reviews.yaml'), 'utf8')))).toEqual(['x', 'z', 'y'])
    expect(git(b, 'status', '--porcelain')).toBe('')
  })

  it('같은 항목의 같은 칸을 서로 다르게 고쳤으면(status.yaml) 받지 않고 사본을 그대로 둔다', async () => {
    const { a, b } = await twoClones('fb3', { 'feedback/status.yaml': 'x:\n  state: 반영\n' })
    fs.writeFileSync(path.join(a, 'feedback/status.yaml'), 'x:\n  state: 답변\n')
    expect((await publishFeedback(path.join(a, 'feedback'))).pushed).toBe(true)
    fs.writeFileSync(path.join(b, 'feedback/status.yaml'), 'x:\n  state: 대기\n')
    git(b, 'commit', '-qam', 'local')
    const r = await pullPersonal(b)
    expect(r.ok).toBe(false)
    expect(fs.readFileSync(path.join(b, 'feedback/status.yaml'), 'utf8')).toBe('x:\n  state: 대기\n')
    expect(git(b, 'status', '--porcelain')).toBe('')
  })

  it('같은 피드백의 승인·반려를 두 컴퓨터가 다르게 적어도 올리기가 멈추지 않고 둘 다 남긴다 (11/23)', async () => {
    const { remote, a, b } = await twoClones('fb4', { 'feedback/reviews.yaml': 'x:\n  verdict: 승인\n  at: 2026-11-23T20:00\n' })
    fs.writeFileSync(path.join(a, 'feedback/reviews.yaml'), 'x:\n  verdict: 진행\n  at: 2026-11-23T23:56\n  note: 일관되게하자.\n')
    expect((await publishFeedback(path.join(a, 'feedback'))).pushed).toBe(true)
    fs.writeFileSync(path.join(b, 'feedback/reviews.yaml'), 'x:\n  verdict: 진행\n  at: 2026-11-23T23:56\n  note: 일관되게 적용하자.\n  edited: 2026-11-23T23:58\n')
    expect((await publishFeedback(path.join(b, 'feedback'))).pushed).toBe(true)
    const up = YAML.parse(remoteFile(remote, 'reviews.yaml'))
    expect(up.x.note).toBe('일관되게 적용하자.')
    expect(up.x.history).toEqual([{ verdict: '진행', at: '2026-11-23T23:56', note: '일관되게하자.' }])
  })
})

describe('피드백 YAML 합치기', () => {
  it('다른 키는 모두 두고, 같은 키는 칸 단위로, 목록은 양쪽이 더한 것을 모두 둔다', () => {
    const base = 'a:\n  verdict: 승인\n  comments:\n    - { at: "1", note: 처음 }\n'
    const ours = 'a:\n  verdict: 승인\n  comments:\n    - { at: "1", note: 처음 }\n    - { at: "2", note: 맥북 }\nb: 1\n'
    const theirs = 'a:\n  verdict: 반려\n  comments:\n    - { at: "1", note: 처음 }\n    - { at: "3", note: 맥미니 }\nc: 2\n'
    const out = YAML.parse(mergeYamlMap(base, ours, theirs)!)
    expect(out).toEqual({ a: { verdict: '반려', comments: [{ at: '1', note: '처음' }, { at: '2', note: '맥북' }, { at: '3', note: '맥미니' }] }, b: 1, c: 2 })
  })
  it('한쪽이 지운 키는 지우고, 같은 칸을 다르게 고쳤으면 null', () => {
    expect(YAML.parse(mergeYamlMap('a: 1\nb: 2\n', 'a: 1\n', 'a: 1\nb: 2\nc: 3\n')!)).toEqual({ a: 1, c: 3 })
    expect(mergeYamlMap('a: 1\n', 'a: 2\n', 'a: 3\n')).toBeNull()
  })
  it('reviews.yaml은 같은 항목을 다르게 적었으면 나중 것이 최신, 다른 것은 history, 코멘트는 모두', () => {
    const m = feedbackMergeFor('feedback/reviews.yaml')!
    const base = 'k:\n  verdict: 승인\n  at: "1"\n'
    const ours = 'k:\n  verdict: 반려\n  at: "3"\n  history:\n    - { verdict: 승인, at: "1" }\n  comments:\n    - { at: "2", note: 맥북 }\n'
    const theirs = 'k:\n  verdict: 진행\n  at: "4"\n  note: 맥미니\n  history:\n    - { verdict: 승인, at: "1" }\n'
    expect(YAML.parse(m(base, ours, theirs)!).k).toEqual({
      verdict: '진행', at: '4', note: '맥미니',
      history: [{ verdict: '승인', at: '1' }, { verdict: '반려', at: '3' }],
      comments: [{ at: '2', note: '맥북' }],
    })
  })
  it('칸 차례만 다른 같은 항목은 같은 것으로 본다: 코멘트 · history가 두 번 쌓이지 않는다', () => {
    const m = feedbackMergeFor('feedback/reviews.yaml')!
    const ours = 'k:\n  verdict: 반려\n  at: "3"\n  history:\n    - { verdict: 승인, at: "1" }\n  comments:\n    - { at: "2", note: 같은 글 }\n'
    const theirs = 'k:\n  verdict: 진행\n  at: "4"\n  history:\n    - { at: "1", verdict: 승인 }\n  comments:\n    - { note: 같은 글, at: "2" }\n    - { at: "5", note: 새 글 }\n'
    const k = YAML.parse(m('', ours, theirs)!).k
    expect(k.history).toEqual([{ verdict: '승인', at: '1' }, { verdict: '반려', at: '3' }])
    expect(k.comments).toEqual([{ at: '2', note: '같은 글' }, { at: '5', note: '새 글' }])
    // 칸 단위 합치기(status.yaml)의 목록도, 한쪽이 지우고 다른 쪽은 차례만 바뀐 항목도
    const status = feedbackMergeFor('feedback/status.yaml')!
    expect(YAML.parse(status('', 'k:\n  replies: [{ at: "1", text: a }]\n', 'k:\n  replies: [{ text: a, at: "1" }, { at: "2", text: b }]\n')!).k.replies).toHaveLength(2)
    expect(YAML.parse(status('k: { a: 1, b: 2 }\n', 'x: 1\n', 'k: { b: 2, a: 1 }\n')!)).toEqual({ x: 1 })
  })
  it('시간대가 적힌 판정은 글자 차례가 아니라 실제 때로 고른다 (+09:00과 Z). 시간대가 없으면 글자 그대로와 같다', () => {
    const m = feedbackMergeFor('feedback/reviews.yaml')!
    const at = (verdict: string, when: string) => `k:\n  verdict: ${verdict}\n  at: "${when}"\n`
    // 09:00+09:00 = 00:00Z 라서 01:00Z가 나중이다. 어느 컴퓨터에서 합쳐도 같다
    for (const [o, th] of [['2026-11-23T09:00+09:00', '2026-11-23T01:00Z'], ['2026-11-23T01:00Z', '2026-11-23T09:00+09:00']] as const) {
      const k = YAML.parse(m('', at(o.endsWith('Z') ? '나중' : '먼저', o), at(th.endsWith('Z') ? '나중' : '먼저', th))!).k
      expect(k).toEqual({ verdict: '나중', at: '2026-11-23T01:00Z', history: [{ verdict: '먼저', at: '2026-11-23T09:00+09:00' }] })
    }
    expect(YAML.parse(m('', at('먼저', '2026-11-23T08:59'), at('나중', '2026-11-23T09:00'))!).k.verdict).toBe('나중')
    // history도 시간대가 적혔으면 실제 때 차례로
    const h = YAML.parse(m('', `${at('지금', '2026-11-24T00:00Z')}  history: [{ verdict: b, at: "2026-11-23T01:00Z" }]\n`, at('앞', '2026-11-23T09:00+09:00'))!).k.history
    expect(h.map((x: { verdict: string }) => x.verdict)).toEqual(['앞', 'b'])
    // 때를 읽지 못하는 판정은 읽히는 것에 진다. 둘 다 못 읽으면 전처럼 글자 차례
    expect(YAML.parse(m('', at('가', '모름'), at('나', '2026-11-23T01:00Z'))!).k.verdict).toBe('나')
    expect(YAML.parse(m('', at('가', '모름-1'), at('나', '모름-2'))!).k.verdict).toBe('나')
  })
  it('handoff.yaml은 같은 항목을 둘이 맡으면 먼저 올린 쪽(GitHub의 것). 같은 컴퓨터의 것이면 늘린 쪽', () => {
    const m = feedbackMergeFor('feedback/handoff.yaml')!
    const c = (machine: string, sec: number) => `k:\n  machine: ${machine}\n  at: "2026-10-22T01:00:0${sec}Z"\n`
    // 적은 때가 이르든 늦든 이미 올라간 B가 남는다
    for (const sec of [1, 3]) expect(YAML.parse(m('', c('A', 2), c('B', sec))!).k.machine).toBe('B')
    expect(YAML.parse(m(c('A', 1), c('A', 3), c('A', 2))!).k.at).toBe('2026-10-22T01:00:03Z')
    // GitHub에서 푼 맡음은 이 컴퓨터가 늘렸어도 되살리지 않는다
    expect(YAML.parse(m(c('A', 1), c('A', 3), 'x: 1\n')!).k).toBeUndefined()
  })
  it('그림 같은 다른 파일은 합치지 않는다', () => {
    expect(feedbackMergeFor('feedback/pictures/a.png')).toBeUndefined()
    expect(feedbackMergeFor('feedback/2026-10-22.md')).toBeDefined()
  })
})

describe('피드백 맡기기는 한 컴퓨터만', () => {
  const deps = (dir: string, machine: string) => ({ dir: path.join(dir, 'feedback'), machine, pull: () => pullPersonal(dir), publish: () => publishFeedback(path.join(dir, 'feedback')) })
  it('함께 적으면 먼저 올린 쪽만 맡는다: 먼저 적고 나중에 올린 쪽은 시작하지 않는다 (12/27)', async () => {
    const { a, b } = await twoClones('claim2', { 'feedback/2026-10-22.md': HEAD })
    const A = deps(a, 'MacBook'), B = deps(b, 'Macmini')
    let first: boolean | undefined
    // B가 받고 적은 뒤 올리기 직전에 A가 적어 올린다. 다른 항목 z는 두 파일을 다르게 만든다
    writeClaim(A.dir, 'z', 'MacBook')
    const second = await claimFeedback({ ...B, publish: async () => { first = await claimFeedback(A, 'k', 0, true); return B.publish() } }, 'k', 0, true)
    expect([first, second]).toEqual([true, false])
    expect(readClaims(B.dir).k?.machine).toBe('MacBook')
  })

  it('일하는 동안 맡음이 늘어, 세 시간이 지나도 다른 컴퓨터가 맡지 않는다', async () => {
    const { a, b } = await twoClones('claim3', { 'feedback/2026-10-22.md': HEAD })
    const A = deps(a, 'MacBook'), B = deps(b, 'Macmini'), now = Date.now(), unsent = new Set<string>()
    writeClaim(A.dir, 'k', 'MacBook', new Date(now - 0.4 * CLAIM_TTL_MS), true)
    expect(await keepClaims(A, ['k'], unsent, now)).toBe(0) // 아직 반이 지나지 않았다
    writeClaim(A.dir, 'k', 'MacBook', new Date(now - 0.9 * CLAIM_TTL_MS), true)
    await A.publish()
    // 커밋까지 하고 올리지 못했다: 고친 채 남은 파일이 없어 받기가 막히지 않고, 다음 차례에 다시 올린다
    const offline = async () => { git(a, 'commit', '-qam', 'claim'); throw new Error('offline') }
    await expect(keepClaims({ ...A, publish: offline }, ['k'], unsent, now)).rejects.toThrow('offline')
    expect(git(a, 'status', '--porcelain')).toBe('')
    expect(await claimFeedback(B, 'z', 0)).toBe(true) // 그 사이 GitHub의 handoff.yaml이 바뀐다
    expect(await A.pull()).toEqual({ ok: true })
    expect(await keepClaims(A, ['k'], unsent, now)).toBe(1)
    expect(unsent.size).toBe(0)
    expect(await claimFeedback(B, 'k', 0)).toBe(false)
    expect(readClaims(B.dir).k).toMatchObject({ machine: 'MacBook', at: new Date(now).toISOString(), chat: true })
    expect(await keepClaims(B, ['k'], new Set(), now + CLAIM_TTL_MS)).toBe(0) // 다른 컴퓨터의 맡음은 늘리지 않는다
  })

  it('잠든 사이 다른 컴퓨터가 맡은 것은 되찾지 않는다', async () => {
    const { a, b } = await twoClones('claim4', { 'feedback/2026-10-22.md': HEAD })
    const A = deps(a, 'MacBook'), B = deps(b, 'Macmini')
    writeClaim(A.dir, 'k', 'MacBook', new Date(Date.now() - CLAIM_TTL_MS - 1000), true)
    await A.publish()
    expect(await claimFeedback(B, 'k', 0, true)).toBe(true) // 멈춘 컴퓨터의 맡음은 세 시간 뒤 풀린다
    expect(await keepClaims(A, ['k'], new Set())).toBe(0)
    expect(readClaims(A.dir).k?.machine).toBe('Macmini')
  })

  it('서버의 연결(routes/agentChats.ts): 앱 대화의 맡음에만 chat이 적히고, 일하는 동안 늘어난다', async () => {
    const { remote, a } = await twoClones('claim5', { 'feedback/2026-10-22.md': HEAD + entry('09:00', '하나') + entry('09:01', '둘') })
    const dir = path.join(a, 'feedback'), [k, k2] = ['2026-10-22 09:00 홈', '2026-10-22 09:01 홈'] as const
    let done = () => {}
    const work = new Promise<void>((r) => { done = r })
    const handOff = vi.spyOn(FeedbackChats.prototype, 'handOff')
    const app = buildApp({
      configDir: path.join(tmp, 'claim5-config'), feedbackDir: dir, feedbackPublish: true, feedbackSync: () => pullPersonal(a),
      agentApp: sampleAppWork(path.join(tmp, 'claim5-wt')), agentRunner: async function* () { await work; yield { type: 'result', ok: true } },
    })
    const pushed = () => (YAML.parse(remoteFile(remote, 'handoff.yaml')) ?? {}) as Record<string, Claim>
    try {
      expect((await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: k } })).statusCode).toBe(200)
      await vi.waitFor(() => expect(pushed()[k]).toMatchObject({ machine: machineName(), chat: true }), { timeout: 10_000 })
      // 돕는 맥에 맡긴 것 (pickOne이 부르는 그대로): 그 맥의 이름만 적힌다
      const chats: unknown = handOff.mock.contexts[0]
      if (!(chats instanceof FeedbackChats)) throw new Error('맡긴 대화 묶음을 찾지 못함')
      expect(await chats['deps'].feedback!.claims!.claim(k2, 0, 'laptop')).toBe(true)
      expect(pushed()[k2]).toMatchObject({ machine: 'laptop' })
      expect(pushed()[k2]).not.toHaveProperty('chat')
      // 반이 지난 맡음: 1분마다의 돌보기가 일하는 이 컴퓨터의 것만 늘려 올린다
      const old = new Date(Date.now() - 0.6 * CLAIM_TTL_MS)
      writeClaim(dir, k, machineName(), old, true); writeClaim(dir, k2, 'laptop', old)
      await publishFeedback(dir)
      await chats.tickFeedback()
      expect(Date.parse(pushed()[k]!.at)).toBeGreaterThan(old.getTime())
      expect(pushed()[k]).toMatchObject({ machine: machineName(), chat: true })
      expect(pushed()[k2]!.at).toBe(old.toISOString())
    } finally { done(); handOff.mockRestore(); await app.close() }
  }, 30_000)

  it('먼저 적어 올린 컴퓨터만 맡고, 다른 컴퓨터는 받은 뒤 건너뛴다', async () => {
    const { a, b } = await twoClones('claim1', { 'feedback/2026-10-22.md': HEAD })
    const since = Date.parse('2026-10-22T00:00:00Z')
    expect(await claimFeedback(deps(a, 'MacBook'), '2026-10-22 09:00 홈', since)).toBe(true)
    expect(await claimFeedback(deps(b, 'Macmini'), '2026-10-22 09:00 홈', since)).toBe(false)
    expect(claimedElsewhere(path.join(b, 'feedback'), '2026-10-22 09:00 홈', 'Macmini', since)).toBe('MacBook')
    // 앱의 대화가 맡은 것이 아니면, 답을 적은 뒤 사용자가 다시 손대면(claimSince가 맡은 때보다 뒤) 다른 컴퓨터도 맡을 수 있다
    expect(claimedElsewhere(path.join(b, 'feedback'), '2026-10-22 09:00 홈', 'Macmini', Date.now() + 60_000)).toBeNull()
    expect(readClaims(path.join(a, 'feedback'))['2026-10-22 09:00 홈']?.machine).toBe('MacBook')
  })
})

describe('연구 폴더가 기본 브랜치가 아닐 때', () => {
  it('저절로 받지 않고, 기록도 올리지 않으며, 홈 카드에 기본 브랜치 이름을 알린다', async () => {
    const r = syncRepo(tmp, 'branch1')
    gitTest(r.mine, 'switch', '-q', '-c', 'claude/project-thread-x')
    gitTest(r.mine, 'push', '-q', '-u', 'origin', 'claude/project-thread-x')
    expect((await repoSync(r.mine))?.defaultBranch).toBe('main')
    expect(await offDefaultBranch(r.mine)).toContain('git switch main')
    // 그 브랜치에 새 커밋이 있어도 저절로 받지 않는다
    const other = path.join(tmp, 'branch1-other')
    execFileSync('git', ['clone', '-q', '-b', 'claude/project-thread-x', r.remote, other])
    fs.writeFileSync(path.join(other, 'new.txt'), 'x')
    git(other, 'add', '-A'); git(other, 'commit', '-qm', 'x'); git(other, 'push', '-q')
    expect(await autoPull(r.mine)).toBe(false)
    gitTest(r.mine, 'switch', '-q', 'main')
    expect((await repoSync(r.mine))?.defaultBranch).toBeUndefined()
    expect(await offDefaultBranch(r.mine)).toBeNull()
  })
})
