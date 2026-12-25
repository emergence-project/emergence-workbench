// 승인한 명세의 진행과 판단 (명세 133 PR 7, C16 · C50): 임시 저장소와 가짜 GitHub로 본다. 글을 읽는 규칙은 core spec-progress.test.ts
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { changeJudgment, splitFront } from '@rw/core'
import type { SpecClaim } from '@rw/core/contract/appSpecs'
import { appDocsReader, type AppDocsReader, type PendingDocs } from './appDocs.js'
import { guardDocs, prCommenter } from './appDocsJob.js'
import { DAY, fixture, SPEC, TODO, type Fixture } from './appDocsWrite.fixture.js'
import { appDocsWriter, type AppDocsWriter } from './appDocsWrite.js'
import { devStatus } from './devStatus.js'
import type { RepoGh } from './repoStatus.js'

const JUDGE = '- J1. 결정 D1과 부딪힘\n  - 판단: 옛 모양을 쓴다.\n  - 근거: [결정 기록](../decisions.md)'
const text = (o: { ask?: string; judge?: string } = {}) => `---\narea: [가 영역]\ngoal: 없음\n---\n# 5 보기 명세\n\n**목표.** 첫 문장이다.\n\n**완료 조건.**\n- C1. 하나 (시험)\n\n**방법.**\n- PR 1: 첫 조각\n- PR 2: 둘째 조각\n- PR 3: 셋째 조각\n\n**정할 것.**\n${o.ask ?? '없음.'}\n\n**판단.**\n${o.judge ?? '없음.'}\n\n**승인.** 2026-12-20 사용자: 「승인」\n`
const Q1 = '- Q1. 옛 물음', Q2 = '- Q2. 어느 모양으로 할까요?\n  - 선택: 가 — 하나'

let f: Fixture
afterEach(() => { vi.unstubAllEnvs(); f.clean() })
const other = () => path.join(f.tmp, 'other')
const settle = async (w: AppDocsWriter) => { await w.pump(); await w.idle() }

/** 열린 PR을 주는 가짜 gh */
interface Pr { n: number; branch: string; oid?: string; files?: string[]; body?: string; login?: string }
const ghOf = (list: () => Pr[], calls: string[][]): RepoGh => async (_d, args) => {
  calls.push(args)
  if (args[1] === 'user') return 'me\n'
  if (args[0] === 'pr') return JSON.stringify(list().map((p) => ({ number: p.n, title: `PR ${p.n}`, headRefName: p.branch, headRefOid: p.oid ?? String(p.n).padStart(40, '0'), author: { login: p.login ?? 'me' }, isCrossRepository: false, files: (p.files ?? []).map((x) => ({ path: x })), updatedAt: '2026-12-25T00:00:00Z', url: `https://example.com/${p.n}`, body: p.body ?? '' })))
  throw new Error('unexpected gh call')
}
const course = async (docs: AppDocsReader) => (await docs.list()).docs.find((d) => d.path === SPEC)!.course!
const questions = async (docs: AppDocsReader) => (await devStatus(docs, { chats: [], feedback: null, at: '2026-12-25T00:00:00Z' }))!

describe('진행 (C16)', () => {
  it('합친 수는 그 명세의 합친 PR 수와 같고, 단위는 합친 PR의 제목과 열린 PR의 `명세:` 줄에서 안다. 명세를 고치지 않은 PR의 본문에 실린 앞 PR의 줄은 세지 않는다', async () => {
    f = fixture({ [SPEC]: text() })
    f.mainChanged('src/a.ts', '2\n', '첫 조각을 만듦 (명세 5 PR 1) (#11)')
    f.mainChanged('src/b.ts', '3\n', '상관없는 일 (#12)\n\n* A (spec 5, PR 1)')
    f.g(f.root, 'fetch', '-q', 'origin')
    const calls: string[][] = [], docs = appDocsReader({ root: f.root, admin: true, chats: f.base, now: () => 0, gh: ghOf(() => [{ n: 13, branch: 'codex/two', body: `명세: ${SPEC} · PR 2` }, { n: 14, branch: 'x', body: `명세: ${SPEC} · PR 3`, login: 'them' }], calls) })
    const { units } = await course(docs), spec = (await docs.list()).docs.find((d) => d.path === SPEC)!.spec!
    expect(units.map((u) => [u.units[0], u.pr, u.state])).toEqual([['1', 11, 'merged'], ['2', 13, 'open'], ['3', null, 'wait']])
    expect(units.filter((u) => u.state === 'merged').map((u) => u.pr)).toEqual(spec.prs.filter((n) => n !== 13))
    expect(calls.filter((a) => a[0] === 'pr')).toHaveLength(1)
  })
  it('합친 날은 이 컴퓨터의 날짜로 읽는다: GitHub는 합친 커밋에 UTC를 적어, 승인한 날 아침에 합친 것이 전날로 보인다', async () => {
    vi.stubEnv('TZ', 'Asia/Seoul')
    f = fixture({ [SPEC]: text() })
    vi.stubEnv('GIT_COMMITTER_DATE', '2026-12-19T23:12:00+0000')
    f.mainChanged('src/a.ts', '2\n', '첫 조각을 만듦 (명세 5 PR 1) (#11)')
    vi.stubEnv('GIT_COMMITTER_DATE', undefined)
    f.g(f.root, 'fetch', '-q', 'origin')
    expect((await course(f.start().docs)).units[0]).toMatchObject({ pr: 11, state: 'merged' })
  })
})

describe('맡은 브랜치에만 있는 물음과 판단', () => {
  /** 앱 대화 하나가 명세를 맡고 있다. 사용자가 그 대화의 작업 폴더에 적힌 물음에 답한다 */
  function held(branchText: string, files: string[] = [], main = text({ ask: Q1 })) {
    f = fixture({ [SPEC]: main, [TODO]: '# 할 일\n' })
    const id = '20261225-1a2b3c4d', dir = path.join(f.base, id), calls: string[][] = [], sent: string[] = [], clock = { at: 0 }
    f.g(f.tmp, 'clone', '-q', f.origin, dir)
    f.put(dir, SPEC, branchText)
    let writer: AppDocsWriter | undefined
    const pending: PendingDocs = { text: (p, x, from) => writer?.pending.text(p, x, from) ?? x, saved: (p, from) => writer?.pending.saved(p, from) ?? null, marks: (p) => writer?.pending.marks(p) ?? { pressed: {}, opened: null }, writes: () => writer?.pending.writes() ?? [], checks: () => [] }
    const docs = appDocsReader({ root: f.root, admin: true, chats: f.base, pending, now: () => clock.at, gh: ghOf(() => [{ n: 21, branch: 'claude/app-1a2b3c4d', files, body: `명세: ${SPEC} · PR 1` }], calls) })
    const claim: SpecClaim = { ...f.claim({ id, pr: 21 }) }
    writer = appDocsWriter({
      docs, work: f.work, configDir: f.config, now: () => new Date(`${DAY}T12:00:00`), online: async () => true, refresh: async () => undefined,
      chats: () => ({ get: () => ({ id, state: 'idle', items: [] }), send: (to, m) => { sent.push(`${to}\n${m.text}`) }, create: () => { throw new Error('새 대화를 열지 않는다') }, specClaims: async () => ({ claims: [claim], at: null, error: null }) }),
    })
    return { docs, writer, id, dir, calls, sent, clock }
  }

  it('올리기 전에도 한 번 세고, main에서 지운 옛 물음은 세지 않고, 답하면 빠지고 맡은 대화가 한 번 받는다', async () => {
    const h = held(text({ ask: `${Q1}\n${Q2}`, judge: JUDGE }))
    // main에서 Q1을 지웠다. 대화의 폴더에는 남아 있다
    f.mainChanged(SPEC, text()); f.g(f.root, 'fetch', '-q', 'origin')
    const [branch, ...rest] = (await course(h.docs)).branches
    expect(rest).toEqual([])
    expect(branch).toMatchObject({ pr: 21, source: { id: `chat:${h.id}`, kind: 'chat' }, questions: [{ id: 'Q2' }], judgments: [{ id: 'J1', decided: '옛 모양을 쓴다.' }] })
    const s = await questions(h.docs)
    expect(s.status.questions).toMatchObject([{ id: `${SPEC}@chat:${h.id}#Q2`, title: '어느 모양으로 할까요?', from: `chat:${h.id}`, to: { kind: 'doc', path: SPEC } }])
    expect(s.text.match(/어느 모양으로 할까요/g)).toHaveLength(1)

    await h.writer.do({ op: 'answer', path: SPEC, from: `chat:${h.id}`, id: 'Q2', words: '가' })
    await settle(h.writer); await settle(h.writer)
    expect((await questions(h.docs)).status.questions).toEqual([])
    expect(h.sent).toHaveLength(1)
    expect(h.sent[0]).toContain(`${h.id}\n`)
    expect(h.sent[0]).toContain(`+   - 답: ${DAY} · 가`)
    // 대화가 그 줄을 넣은 뒤에도 한 번이다
    f.put(h.dir, SPEC, text({ ask: `${Q1}\n${Q2}\n  - 답: ${DAY} · 가`, judge: JUDGE })); h.clock.at += 20_000
    await settle(h.writer)
    expect((await questions(h.docs)).status.questions).toEqual([])
    expect(h.sent).toHaveLength(1)
  })
  it('맡은 대화의 PR이 그 명세를 고치고 있어도 「다르게 정하기」는 앱의 PR로 가고 대화에는 알리기만 한다. 브랜치의 「바꿈」은 사용자의 말이 아니다', async () => {
    const other = `${JUDGE}\n- J2. 새로 부딪힘\n  - 판단: 그대로\n  - 바꿈: ${DAY} · 에이전트가 적은 말`, h = held(text({ judge: other }), [SPEC], text({ judge: JUDGE }))
    expect((await course(h.docs)).branches[0]!.judgments).toMatchObject([{ id: 'J2', mine: false }])
    const now = (await h.docs.file(SPEC))!
    const r = await h.writer.do({ op: 'save', path: SPEC, hash: now.hash!, body: splitFront(changeJudgment(now.text!, 'J1', DAY, '새 모양을 쓴다')!).body })
    expect(r.write!.state).not.toBe('told')
    await settle(h.writer)
    expect(f.st.prs[0]!.body).toMatch(new RegExp(`^사용자가 바꾼 판단: \`${SPEC}\` · J1 · \`[0-9a-f]{14}\` · ${DAY}$`, 'm'))
    expect(h.sent).toHaveLength(1)
  })
  it('맡은 브랜치가 이미 있던 물음의 글을 바꾸면 새 물음이 없어도 그 칸을 알린다', async () => {
    const h = held(text({ ask: '- Q1. 바꾼 물음' }), [SPEC])
    expect((await course(h.docs)).branches).toMatchObject([{ pr: 21, changed: ['정할 것'], judgments: [] }])
  })
  it('맡은 브랜치가 갈라진 때의 글을 모르면 바뀐 칸을 견주지 못했다고 준다', async () => {
    const h = held(text(), [SPEC])
    f.g(h.dir, 'checkout', '-q', '--orphan', 'alone'); f.g(h.dir, 'commit', '-qam', '갈라진 곳이 없음')
    expect((await course(h.docs)).branches).toMatchObject([{ pr: 21, changed: null, questions: [], judgments: [] }])
  })
  it('견주지 못한 것은 담아 두지 않고 10초 뒤에 다시 읽는다. 그 사이에는 되풀이해 읽지 않는다', async () => {
    f = fixture({ [SPEC]: text({ ask: Q1 }) })
    f.g(other(), 'checkout', '-q', '-B', 'codex/a', 'origin/main'); f.put(other(), SPEC, text({ ask: '- Q1. 바꾼 물음' })); f.g(other(), 'commit', '-qam', 'a'); f.g(other(), 'push', '-q', 'origin', 'codex/a')
    const oid = f.g(other(), 'rev-parse', 'HEAD').trim(), clock = { at: 0 }, files = [SPEC]
    const gh: RepoGh = async (d, args) => (args[0] === 'api' && args[1] !== 'user' ? text({ ask: '- Q1. 바꾼 물음' }) : ghOf(() => [{ n: 31, branch: 'codex/a', oid, files, body: `명세: ${SPEC} · PR 1` }], [])(d, args))
    const docs = appDocsReader({ root: f.root, admin: true, chats: f.base, now: () => clock.at, gh }), changed = async () => (await course(docs)).branches.map((b) => b.changed)
    // 그 커밋을 아직 받지 못해 갈라진 때를 모른다
    expect(await changed()).toEqual([null])
    f.g(f.root, 'fetch', '-q', 'origin', 'codex/a')
    clock.at = 9_000
    expect(await changed()).toEqual([null])
    clock.at = 10_000
    expect(await changed()).toEqual([['정할 것']])
  })
  it('할 일이 없을 때 GitHub를 되풀이해 읽지 않는다', async () => {
    const h = held(text({ ask: `${Q1}\n${Q2}` }))
    for (let i = 0; i < 5; i++) await course(h.docs)
    expect(h.calls).toHaveLength(2)
  })
  it('앱 밖 에이전트의 것은 올린 PR의 글에서 읽고, 다른 계정의 PR은 읽지 않는다', async () => {
    f = fixture({ [SPEC]: text() })
    const at = (branch: string, ask: string) => { f.g(other(), 'checkout', '-q', '-B', branch, 'origin/main'); f.put(other(), SPEC, text({ ask })); f.g(other(), 'commit', '-qam', branch); f.g(other(), 'push', '-q', 'origin', branch); f.g(f.root, 'fetch', '-q', 'origin'); return f.g(other(), 'rev-parse', 'HEAD').trim() }
    const mine = at('codex/a', Q2), theirs = at('codex/b', '- Q3. 남의 물음')
    const calls: string[][] = [], docs = appDocsReader({ root: f.root, admin: true, chats: f.base, now: () => 0, gh: ghOf(() => [{ n: 31, branch: 'codex/a', oid: mine, files: [SPEC], body: `명세: ${SPEC} · PR 1` }, { n: 32, branch: 'codex/b', oid: theirs, files: [SPEC], body: `명세: ${SPEC} · PR 2`, login: 'them' }], calls) })
    expect((await course(docs)).branches).toMatchObject([{ pr: 31, source: { id: 'pr:31', kind: 'pr' }, questions: [{ id: 'Q2' }] }])
    expect((await questions(docs)).text).not.toContain('남의 물음')
  })
})

describe('앱 밖 에이전트의 초안에 한 답 (명세 133 「잇는 규칙」)', () => {
  /** 앱 밖 에이전트가 PR #31의 글에 물음 Q2를 적었다 */
  function outside(o: { comment?: boolean } = {}) {
    f = fixture({ [SPEC]: text(), [TODO]: '# 할 일\n' })
    f.g(other(), 'checkout', '-q', '-B', 'codex/a', 'origin/main'); f.put(other(), SPEC, text({ ask: Q2 })); f.g(other(), 'commit', '-qam', 'a'); f.g(other(), 'push', '-q', 'origin', 'codex/a'); f.g(f.root, 'fetch', '-q', 'origin')
    const oid = f.g(other(), 'rev-parse', 'HEAD').trim(), st = { up: true, open: true, at: 0 }, said: { n: number; body: string }[] = []
    let writer: AppDocsWriter | undefined
    const pending: PendingDocs = { text: (p, x, from) => writer?.pending.text(p, x, from) ?? x, saved: (p, from) => writer?.pending.saved(p, from) ?? null, marks: (p) => writer?.pending.marks(p) ?? { pressed: {}, opened: null }, writes: () => writer?.pending.writes() ?? [], checks: () => [] }
    const docs = appDocsReader({ root: f.root, admin: true, chats: f.base, pending, now: () => st.at, gh: ghOf(() => (st.open ? [{ n: 31, branch: 'codex/a', oid, files: [SPEC], body: `명세: ${SPEC} · PR 1` }] : []), []) })
    const make = () => appDocsWriter({
      docs, work: f.work, configDir: f.config, now: () => new Date(Date.parse(`${DAY}T12:00:00`) + st.at), online: async () => st.up, refresh: async () => undefined,
      chats: () => ({ get: () => { throw new Error('대화 없음') }, send: () => { throw new Error('대화에 보내지 않는다') }, create: () => { throw new Error('새 대화를 열지 않는다') }, specClaims: async () => ({ claims: [f.claim({ pr: 31 })], at: null, error: null }) }),
      ...(o.comment !== false && { commentPr: prCommenter(async (args) => { if (args[0] === 'api') return said.map((x) => x.body).join('\n'); said.push({ n: Number(args[2]), body: args[4]! }); return '' }) }),
    })
    writer = make()
    const asks = async () => (await questions(docs)).status.questions.map((q) => q.id)
    return { docs, st, said, asks, get writer() { return writer! }, restart: () => (writer = make()) }
  }
  const answer = (h: ReturnType<typeof outside>, words = '가로 합니다') => h.writer.do({ op: 'answer', path: SPEC, from: 'pr:31', id: 'Q2', words })

  it('답은 그 PR의 댓글로 한 번만 남고, 답한 물음은 내 차례에서 빠진다. 연결이 없으면 두었다가 한 번 보낸다', async () => {
    const h = outside()
    expect(await h.asks()).toEqual([`${SPEC}@pr:31#Q2`])
    h.st.up = false
    expect((await answer(h)).write).toMatchObject({ state: 'told', chat: null, pr: null, from: 'pr:31' })
    await settle(h.writer)
    expect(h.said).toEqual([]); expect(await h.asks()).toEqual([])
    expect((await questions(h.docs)).text).not.toContain('어느 모양으로')
    // 서버가 다시 켜지고 연결이 돌아오면 한 번 보낸다. 더 돌아도 다시 보내지 않는다
    h.st.up = true; h.restart()
    for (let i = 0; i < 3; i++) await settle(h.writer)
    expect(h.said).toHaveLength(1)
    expect(h.said[0]).toMatchObject({ n: 31, body: expect.stringContaining('- 답: 가로 합니다') })
    expect(h.said[0]!.body).toContain('어느 모양으로 할까요?'); expect(h.said[0]!.body).toContain(`\`${SPEC}\``)
    // 댓글에는 이 컴퓨터의 경로와 대화의 링크가 없다
    for (const bad of [f.tmp, '/Users/', 'localhost', 'claude.ai', '#/agent']) expect(h.said[0]!.body, bad).not.toContain(bad)
    expect(f.st.prs).toHaveLength(0)
    // PR이 닫히거나 합쳐져 초안이 없어지면 그 일도 치운다
    h.st.open = false; h.st.at = 3_600_000
    await h.docs.list(); await settle(h.writer); await settle(h.writer)
    expect((await h.docs.list()).writes).toEqual([])
  })
  it('보낸 뒤 끊겨 다시 보내도 같은 댓글을 두 번 달지 않는다', async () => {
    const calls: string[][] = [], send = prCommenter(async (args) => { calls.push(args); return args[0] === 'api' && calls.length > 2 ? '앞의 댓글 <!-- m1 -->' : '' })
    await send(7, '답 <!-- m1 -->', 'm1'); await send(7, '답 <!-- m1 -->', 'm1')
    expect(calls.map((x) => x[0])).toEqual(['api', 'pr', 'api'])
  })
  it('이 컴퓨터의 경로나 대화의 링크가 든 답과, 답이 아닌 고침은 받지 않는다. 댓글을 달 길이 없으면 앞처럼 거절한다', async () => {
    const h = outside()
    await expect(answer(h, '/Users/someone/x를 보세요')).rejects.toThrow('공개 저장소')
    const { changed } = await h.writer.do({ op: 'approve', path: SPEC, from: 'pr:31', hash: 'x' })
    await expect(h.writer.do({ op: 'save', path: SPEC, from: 'pr:31', hash: changed!.hash, body: '다른 글' })).rejects.toThrow('초안')
    expect(h.said).toEqual([])
    f.clean()
    await expect(answer(outside({ comment: false }))).rejects.toThrow('앱 밖의 에이전트')
  })
})

describe('「다르게 정하기」 (C50)', () => {
  const press = async (docs: AppDocsReader, writer: AppDocsWriter, words: string) => {
    const now = (await docs.file(SPEC))!, next = changeJudgment(now.text!, 'J1', DAY, words)!
    return writer.do({ op: 'save', path: SPEC, hash: now.hash!, body: splitFront(next).body })
  }
  it('사용자의 말이 「판단」 칸에 한 줄 적히고, 승인은 그대로이고, 맡은 대화가 한 번 받는다. 앱을 다시 켜도 같다', async () => {
    f = fixture({ [SPEC]: text({ judge: JUDGE }) })
    f.claims.push(f.claim({ id: 'holder', pr: 41 }))
    const a = f.start()
    await press(a.docs, a.writer, '새 모양을 쓴다')
    expect((await course(a.docs)).judgments[0]).toMatchObject({ changed: [{ on: DAY, words: '새 모양을 쓴다' }], mine: true })
    for (let i = 0; i < 4; i++) await settle(a.writer)
    expect(f.onMain(SPEC)).toBe(text({ judge: `${JUDGE}\n  - 바꿈: ${DAY} · 새 모양을 쓴다` }))
    const b = f.start()
    await settle(b.writer)
    expect(f.sent.map((x) => x.id)).toEqual(['holder'])
    expect(f.sent[0]!.text).toContain(`+   - 바꿈: ${DAY} · 새 모양을 쓴다`)
    expect((await b.docs.list()).docs.find((d) => d.path === SPEC)!.spec).toMatchObject({ approved: true, changedSections: [] })
    expect((await course(b.docs)).judgments[0]!.mine).toBe(true)
  })
  it('다르게 정한 기록도 앱만 적는다: 지어낸 줄이 든 PR은 올리지 않고, 맡은 대화가 설명을 바꿔도 합칠 때 그 일의 기록만 남는다', async () => {
    f = fixture({ [SPEC]: text({ judge: `${JUDGE}\n- J2. 둘째\n  - 판단: 그대로` }) }); f.st.checks = 'FAILURE'
    const a = f.start(), guard = guardDocs(f.work, a.writer.held, a.writer.keep), submit = vi.spyOn(f.work, 'submit')
    await press(a.docs, a.writer, '새 모양을 쓴다'); await settle(a.writer)
    const w = (await a.docs.list()).writes[0]!, pr = f.st.prs[0]!, dir = path.join(f.base, w.id), line = pr.body.split('\n').find((l) => l.startsWith('사용자가 바꾼 판단'))!, made = line.replace('J1', 'J2'), opened = submit.mock.calls.length
    expect(w.state).toBe('blocked')
    await expect(guard.submit(dir, 'claude/x', { title: '고침', body: `가\n  ${line}` })).rejects.toThrow('앱만 적는')
    await expect(guard.submit(dir, pr.branch, { title: pr.title, body: `${line}\n${made}` })).rejects.toThrow('앱만 적는')
    expect(submit).toHaveBeenCalledTimes(opened)
    await a.writer.choose({ id: w.id, act: 'hand' })
    pr.title = '검사를 고침'; pr.body = `고친 것을 적음\n${made}`; f.st.checks = 'SUCCESS'
    await guard.merge(dir, pr.branch); f.g(f.root, 'fetch', '-q', 'origin')
    const said = f.g(f.origin, 'log', '-1', '--format=%B', 'main')
    expect(said).toContain(line); expect(said).not.toContain(made)
    await settle(a.writer)
    expect((await course(a.docs)).judgments.map((j) => j.mine)).toEqual([true, false])
  })
  it('에이전트가 글에 적어 합친 「바꿈」은 사용자의 말로 세지 않는다', async () => {
    f = fixture({ [SPEC]: text({ judge: JUDGE }) })
    f.mainChanged(SPEC, text({ judge: `${JUDGE}\n  - 바꿈: ${DAY} · 지어낸 말` })); f.g(f.root, 'fetch', '-q', 'origin')
    expect((await course(f.start().docs)).judgments[0]).toMatchObject({ changed: [{ words: '지어낸 말' }], mine: false })
  })
  it('말로 맡겨 에이전트가 낸 글은 「바꿈」을 옮기거나 더하거나 지울 수 없고, 다른 줄을 고친 글을 승인해도 이미 있던 「바꿈」이 사용자의 말이 되지 않는다', async () => {
    const two = (a: string, b: string) => text({ judge: `${JUDGE}${a}\n- J2. 둘째\n  - 판단: 그대로${b}` }), line = `\n  - 바꿈: ${DAY} · 에이전트가 지어낸 말`
    f = fixture({ [SPEC]: two(line, '') })
    const a = f.start(), before = await f.text(a.docs, SPEC), send = (after: string) => a.writer.approveWords('정리해 줘', [{ path: SPEC, before, after }])
    for (const bad of [two('', line), two(line, line), two('', '')]) await expect(send(bad)).rejects.toThrow('바꿈')
    expect(f.st.prs).toEqual([])
    await send(before.replace('- PR 1: 첫 조각', '- PR 1: 새 조각'))
    for (let i = 0; i < 4; i++) await settle(a.writer)
    expect(f.onMain(SPEC)).toContain('새 조각')
    expect(f.st.prs[0]!.body).not.toContain('사용자가 바꾼 판단')
    expect((await course(f.start().docs)).judgments.map((j) => j.mine)).toEqual([false, false])
  })
  it('되돌리면 거둔 것으로 적는다: 빠진 말로 알리지 않는다. 에이전트가 지우면 알린다', async () => {
    f = fixture({ [SPEC]: text({ judge: JUDGE }) })
    const a = f.start(), merged = async () => { for (let i = 0; i < 4; i++) await settle(a.writer) }
    await press(a.docs, a.writer, '새 모양을 쓴다'); await merged()
    const said = f.onMain(SPEC), id = (await a.docs.list()).writes.at(-1)!.id
    expect((await course(a.docs)).lost).toEqual([])
    f.mainChanged(SPEC, text({ judge: JUDGE })); f.g(f.root, 'fetch', '-q', 'origin')
    expect((await course(a.docs)).lost).toEqual(['J1'])
    f.mainChanged(SPEC, said); f.g(f.root, 'fetch', '-q', 'origin')
    await a.writer.do({ op: 'undo', id })
    expect((await course(a.docs))).toMatchObject({ lost: [], judgments: [{ changed: [], mine: false }] })
    await merged()
    expect(f.st.prs.at(-1)!.body).toContain(`사용자가 바꾼 판단: \`${SPEC}\` · J1 · 거둠`)
    expect((await course(f.start().docs)).lost).toEqual([])
  })
  it('되돌려 거둔 말을 에이전트가 똑같이 다시 적어 합쳐도 사용자의 말이 아니다. 되돌리기로 되살아난 앞의 말은 사용자의 기록일 때만 다시 적는다', async () => {
    f = fixture({ [SPEC]: text({ judge: JUDGE }) })
    const a = f.start(), merged = async () => { for (let i = 0; i < 4; i++) await settle(a.writer) }, undo = async () => { await a.writer.do({ op: 'undo', id: (await a.docs.list()).writes.at(-1)!.id }); await merged() }
    const first = async () => (await course(f.start().docs)).judgments[0]!
    await press(a.docs, a.writer, '새 모양'); await merged()
    const said = f.onMain(SPEC)
    await press(a.docs, a.writer, '둘 다'); await merged()
    await undo()
    expect(await first()).toMatchObject({ changed: [{ words: '새 모양' }], mine: true })
    // 편집기에서 지우고, 에이전트가 같은 줄을 다시 적는다
    const now = (await a.docs.file(SPEC))!
    await a.writer.do({ op: 'save', path: SPEC, hash: now.hash!, body: splitFront(text({ judge: JUDGE })).body }); await merged()
    f.mainChanged(SPEC, said); f.g(f.root, 'fetch', '-q', 'origin')
    expect(await first()).toMatchObject({ changed: [{ words: '새 모양' }], mine: false })
    await press(a.docs, a.writer, '둘 다'); await merged()
    await undo()
    expect(await first()).toMatchObject({ changed: [{ words: '새 모양' }], mine: false })
  })
  it('사용자가 자기가 정한 판단의 글을 편집기에서 고쳐도 사용자의 말이고, 되돌려도 그렇다. 에이전트의 「바꿈」이 있는 판단은 고쳐도 기록하지 않는다', async () => {
    const LINE = `\n  - 바꿈: ${DAY} · 에이전트가 지어낸 말`
    f = fixture({ [SPEC]: text({ judge: `${JUDGE}\n- J2. 둘째\n  - 판단: 그대로${LINE}` }) })
    const a = f.start(), merged = async () => { for (let i = 0; i < 4; i++) await settle(a.writer) }, mine = async () => (await course(f.start().docs)).judgments.map((j) => j.mine)
    await press(a.docs, a.writer, '새 모양'); await merged()
    const now = (await a.docs.file(SPEC))!
    await a.writer.do({ op: 'save', path: SPEC, hash: now.hash!, body: splitFront(now.text!.replace('옛 모양을 쓴다', '큰 모양을 쓴다').replace('판단: 그대로', '판단: 바꿈')).body })
    expect((await course(a.docs)).judgments.map((j) => j.mine)).toEqual([true, false])
    await merged()
    expect(await mine()).toEqual([true, false])
    expect(f.st.prs.at(-1)!.body).not.toContain('J2')
    await a.writer.do({ op: 'undo', id: (await a.docs.list()).writes.at(-1)!.id }); await merged()
    expect(await mine()).toEqual([true, false])
    expect((await course(f.start().docs)).lost).toEqual([])
    // 에이전트가 말로 맡긴 글에서 그 판단의 글을 바꾸면 기록과 맞지 않고, 새 기록도 없다
    const before = await f.text(a.docs, SPEC)
    await a.writer.approveWords('정리해 줘', [{ path: SPEC, before, after: before.replace('옛 모양을 쓴다', '작은 모양을 쓴다') }]); await merged()
    expect(await mine()).toEqual([false, false])
    expect(f.st.prs.at(-1)!.body).not.toContain('사용자가 바꾼 판단')
  })
  it('화면을 연 뒤 글이 바뀌었으면 적지 않는다: 같은 단추를 두 번 눌러도 한 줄이다', async () => {
    f = fixture({ [SPEC]: text({ judge: JUDGE }) })
    const a = f.start(), now = (await a.docs.file(SPEC))!, body = splitFront(changeJudgment(now.text!, 'J1', DAY, '새 모양')!).body
    await a.writer.do({ op: 'save', path: SPEC, hash: now.hash!, body })
    expect((await a.writer.do({ op: 'save', path: SPEC, hash: now.hash!, body })).changed).not.toBeNull()
    expect((await course(a.docs)).judgments[0]!.changed).toHaveLength(1)
    await a.writer.idle()
  })
})
