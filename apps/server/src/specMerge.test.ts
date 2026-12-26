// 고위험 PR을 카드 없이 합쳐도 되나 (12/26 사용자 결정): 조건 하나만 빠져도 묻는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { approvalWords } from '@rw/core'
import type { AppDocs } from '@rw/core/contract/appDocs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sectionsSum } from './appDocsApproval.js'
import { fixture, SPEC as MAIN_SPEC } from './appDocsWrite.fixture.js'
import { HIGH_RISK_AREAS, riskCard, type MergeRisk } from './highRisk.js'
import { clearedBySpec, DIFF_MAX, mergeFacts, severeOf, verdictAsk, writtenFiles, type MergeFacts, type ReviewMark } from './specMerge.js'

const H1 = '1'.repeat(40), H2 = '2'.repeat(40), SPEC = '.agents/specs/5-sample.md'
const FILE = 'apps/server/src/secretStore.ts'
const RISK: MergeRisk = { number: 7, head: H1, files: [FILE] }
const MARK: ReviewMark = { pr: 7, head: H1, files: [FILE, 'apps/web/src/A.tsx'], whole: true, severe: 0, used: 'claude-fable-5-2', by: 'other' }
const FACTS: MergeFacts = { diff: async () => { throw new Error('unused') }, passed: async () => true, listed: async () => [FILE], locks: () => ['docs/about/'] }
const down = async () => { throw new Error('down') }

describe('카드 없이 합치는 조건', () => {
  const decide = (o: { risk?: Partial<MergeRisk>; mark?: Partial<ReviewMark> | null; spec?: string | null; facts?: Partial<MergeFacts> } = {}) =>
    clearedBySpec({ ...RISK, ...o.risk }, { spec: o.spec === null ? undefined : o.spec ?? SPEC, mark: o.mark === null ? undefined : { ...MARK, ...o.mark }, facts: { ...FACTS, ...o.facts } })

  it('모두 맞으면 그 끝 커밋 하나만 묻지 않는다', async () => {
    const clear = await decide()
    expect(clear).toEqual({ head: H1 })
    for (const mode of ['plan', 'edit', 'auto']) expect(riskCard({ ...RISK, clear }, mode)).toBeUndefined()
    // 「하나씩 묻기」는 늘 묻고, 다른 커밋이나 목록을 다 읽지 못한 PR에는 쓰지 못한다
    expect(riskCard({ ...RISK, clear }, 'ask')).toMatchObject({ critical: 'merge', once: true })
    expect(riskCard({ ...RISK, head: H2, clear }, 'auto')).toMatchObject({ critical: 'merge', once: true })
    expect(riskCard({ ...RISK, unread: true, clear }, 'auto')).toMatchObject({ critical: 'merge', once: true })
  })

  const cases: [string, Parameters<typeof decide>[0], RegExp][] = [
    ['바뀐 파일 목록을 다 읽지 못함', { risk: { unread: true } }, /목록을 다 읽지 못함/],
    ['걸린 파일이 없음', { risk: { files: [] } }, /목록을 다 읽지 못함/],
    ['앱에서 맡은 명세가 없음', { spec: null }, /맡은 명세가 없음/],
    ['검토가 없음 (앱을 다시 켬)', { mark: null }, /깊은 검토가 없음/],
    ['검토 뒤 커밋이 바뀜', { risk: { head: H2 } }, /깊은 검토가 없음/],
    ['다른 PR의 검토', { mark: { pr: 8 } }, /깊은 검토가 없음/],
    ['전부 보지 못한 검토', { mark: { whole: false } }, /전부 보지 못함/],
    ['결과를 모르는 검토', { mark: { severe: null } }, /결과를 알 수 없음/],
    ['심각한 지적', { mark: { severe: 2 } }, /심각한 지적 2개/],
    ['같은 모델이 본 검토', { mark: { by: 'same' } }, /다른 모델이 검토했는지/],
    ['모델을 모르는 검토', { mark: { by: 'unknown' } }, /다른 모델이 검토했는지/],
    ['잠긴 글 목록을 읽지 못함', { facts: { locks: () => null } }, /잠긴 글 목록을 읽지 못함/],
    ['잠긴 글을 고침', { mark: { files: [FILE, 'docs/about/x.md'] } }, /잠긴 글을 고침: docs\/about\/x\.md/],
    ['승인한 그대로가 아닌 명세', { facts: { listed: async () => null } }, /승인한 그대로인 명세인지/],
    ['명세에 적지 않은 고위험 파일', { facts: { listed: async () => ['apps/web/src/A.tsx'] } }, /적지 않은 고위험 파일: apps\/server\/src\/secretStore\.ts/],
    ['검토가 본 파일에만 있는 고위험 파일', { mark: { files: [FILE, 'apps/server/src/gitsync.ts'] } }, /적지 않은 고위험 파일: apps\/server\/src\/gitsync\.ts/],
    ['검사가 통과하지 않음', { facts: { passed: async () => false } }, /모두 통과하지 않음/],
    ['명세를 읽지 못함', { facts: { listed: down } }, /읽지 못함/],
    ['검사를 읽지 못함', { facts: { passed: down } }, /읽지 못함/],
  ]
  it.each(cases)('묻는다: %s', async (_name, o, why) => {
    const clear = await decide(o)
    expect(clear.head).toBeUndefined()
    expect(clear.why).toMatch(why)
    const card = riskCard({ ...RISK, clear }, 'auto')
    expect(card).toMatchObject({ kind: 'ask', critical: 'merge', once: true })
    expect(card!.summary).toContain(`카드로 묻는 까닭: ${clear.why}`)
  })

  it('명세에 적혀 있어도 늘 묻는 파일: 허락 판정 · 격리 · 관문 · 검사 · 앱 비밀번호. 다른 파일과 섞여 있어도 묻는다', async () => {
    const asks = HIGH_RISK_AREAS.filter((a) => ['judge', 'split', 'wall', 'gate', 'ci', 'git', 'password'].includes(a.key))
    expect(asks).toHaveLength(7)
    for (const f of asks.flatMap((a) => a.paths.map((p) => p.replace('*', 'x') + (p.endsWith('/') ? 'x.mjs' : '')))) {
      const all = [FILE, f]
      expect((await decide({ risk: { files: all }, mark: { files: all }, facts: { listed: async () => all } })).why, f).toMatch(/늘 묻는 파일/)
      expect((await decide({ mark: { files: all }, facts: { listed: async () => all } })).why, f).toMatch(/늘 묻는 파일/)
    }
  })
})

describe('검토의 판정 줄', () => {
  const K = 'abcd1234'
  it('정한 꼴이고 수가 맞을 때만 읽는다', () => {
    expect(severeOf(`없음\n판정 · ${K} · 심각 0`, K)).toBe(0)
    expect(severeOf(`판정 · ${K} · 심각 0\n`, K)).toBe(0)
    expect(severeOf(`- 버그 · 보통 · a.ts:1 · 문제\n버그 · 심각 · b.ts:2 · 문제\n\n판정 · ${K} · 심각 1`, K)).toBe(1)
    expect(verdictAsk(K)).toContain(`판정 · ${K} · 심각 N`)
  })
  it.each([
    ['줄이 없음', '없음'], ['빈 답', ''], ['수가 다름', `버그 · 심각 · a.ts:1 · 문제\n판정 · ${K} · 심각 0`], ['지적 없이 수만', `판정 · ${K} · 심각 1`],
    ['심각한지 적지 않은 지적', `버그 · a.ts:1 · 문제\n판정 · ${K} · 심각 0`], ['다른 열쇠', '없음\n판정 · 00000000 · 심각 0'], ['열쇠 없음', '없음\n판정 · 심각 0'],
    ['마지막 줄이 아님', `판정 · ${K} · 심각 0\n그런데 문제가 있습니다`], ['다른 말이 섞임', `다 보지 못했습니다\n판정 · ${K} · 심각 0`],
    ['판정이 둘', `판정 · ${K} · 심각 2\n판정 · ${K} · 심각 0`], ['없음과 지적', `없음\n버그 · 보통 · a.ts:1 · 문제\n판정 · ${K} · 심각 0`],
  ])('어긋나면 모름: %s', (_n, answer) => { expect(severeOf(answer, K)).toBeNull() })
})

describe('「건드릴 영역」에 고친다고 적은 파일', () => {
  const read = (area: string, paths: string[]) => writtenFiles(`# 5. 보기\n\n**건드릴 영역.**\n${area}\n\n**확인하지 않은 것.**\n- \`a/z.ts\`\n`, [...paths, 'a/z.ts'])
  it('전체 경로를 적은 파일만이고, 폴더는 세지 않는다', () => {
    expect(read('- 고위험: `a/x.ts` · `a/y.ts`(판정)\n- 자리: `a/dir/`', ['a/x.ts', 'a/y.ts', 'a/dir/'])).toEqual(['a/x.ts', 'a/y.ts'])
  })
  it('고치지 않는다거나 묻겠다고 적은 줄과 그 아래 목록의 파일은 뺀다. 다른 줄에 또 적혀 있어도 뺀다', () => {
    expect(read('- 자리: `a/x.ts`\n- 고위험: 없음. `a/y.ts`는 고치지 않는다', ['a/x.ts', 'a/y.ts'])).toEqual(['a/x.ts'])
    expect(read('- 닿으면 멈추고 사용자에게 묻는다:\n  - `a/y.ts`\n- `a/x.ts`', ['a/x.ts', 'a/y.ts'])).toEqual(['a/x.ts'])
    expect(read('- `a/x.ts` · `a/y.ts`\n- `a/y.ts`는 고치지 않는다', ['a/x.ts', 'a/y.ts'])).toEqual(['a/x.ts'])
  })
})

describe('앱이 저장소와 GitHub에서 읽는 것', () => {
  let dir: string, origin: string, root: string, work: string
  const g = (at: string, ...a: string[]) => execFileSync('git', ['-C', at, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }).trim()
  const put = (f: string, s: string | Buffer) => { fs.mkdirSync(path.dirname(path.join(work, f)), { recursive: true }); fs.writeFileSync(path.join(work, f), s) }
  const commit = (m: string) => { g(work, 'add', '-A'); g(work, 'commit', '-qm', m); return g(work, 'rev-parse', 'HEAD') }
  const main = (m: string) => { const sha = commit(m); g(work, 'push', '-q', 'origin', 'HEAD:main'); return sha }
  let view: Record<string, unknown>, shown: { approved: boolean; changedSections: string[] }
  const run = (name: string, o: object = {}) => ({ name, status: 'COMPLETED', conclusion: 'SUCCESS', startedAt: '2026-12-26T01:00:00Z', ...o })
  const facts = () => mergeFacts({ root, gh: async () => JSON.stringify(view), docs: async () => ({ docs: [{ path: SPEC, spec: shown }] }) as unknown as AppDocs, locks: () => [] })
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-spec-merge-'))
    origin = path.join(dir, 'origin.git'); root = path.join(dir, 'app'); work = path.join(dir, 'work')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin])
    execFileSync('git', ['init', '-q', '-b', 'main', work]); g(work, 'remote', 'add', 'origin', origin)
    put('a.txt', 'one\n'); main('first')
    execFileSync('git', ['clone', '-q', origin, root])
    view = { state: 'OPEN', baseRefName: 'main', headRefOid: H1, isCrossRepository: false, statusCheckRollup: ['check', 'shots', 'protected'].map((n) => run(n)) }
    shown = { approved: true, changedSections: [] }
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  const push = (m = 'change') => { const sha = commit(m); g(work, 'push', '-q', '-f', 'origin', 'HEAD:refs/heads/claude/x'); view = { ...view, headRefOid: sha }; return sha }

  it('바뀐 코드는 PR 끝 커밋의 것 전부다: 옮긴 파일은 옛 이름도, main에 그새 들어온 것은 빼고', async () => {
    g(work, 'checkout', '-qb', 'x'); g(work, 'mv', 'a.txt', 'b.txt'); put('c.txt', 'new line\n')
    const head = push()
    g(work, 'checkout', '-q', 'main'); put('later.txt', 'x\n'); main('later')
    const d = await facts().diff(7)
    expect(d).toMatchObject({ head, whole: true })
    expect(d.files.sort()).toEqual(['a.txt', 'b.txt', 'c.txt'])
    expect(d.text).toContain('+new line')
  })
  it('글이 아닌 파일이 있거나 한도보다 길면 전부 본 것이 아니다', async () => {
    g(work, 'checkout', '-qb', 'x'); put('d.bin', Buffer.from([0, 1, 2, 0])); push()
    expect((await facts().diff(7)).whole).toBe(false)
    fs.rmSync(path.join(work, 'd.bin')); put('long.txt', 'x'.repeat(DIFF_MAX)); push()
    expect((await facts().diff(7)).whole).toBe(false)
  })
  it('닫힌 PR · 다른 가지로 가는 PR · 다른 저장소의 PR은 읽지 않는다', async () => {
    for (const o of [{ state: 'MERGED' }, { baseRefName: 'dev' }, { isCrossRepository: true }]) {
      view = { ...view, headRefOid: H1, state: 'OPEN', baseRefName: 'main', isCrossRepository: false, ...o }
      await expect(facts().diff(7)).rejects.toThrow()
      await expect(facts().passed(7, H1)).rejects.toThrow()
    }
  })

  it('검사: 셋 모두 그 커밋에서 끝나 통과했을 때만. 건너뜀 · 도는 중 · 실패 · 빠짐 · 다른 커밋은 아니다', async () => {
    const all = (x: object) => [run('check', x), run('shots'), run('protected')]
    const passed = (roll: unknown) => { view = { ...view, statusCheckRollup: roll }; return facts().passed(7, H1) }
    expect(await passed(all({}))).toBe(true)
    expect(await facts().passed(7, H2)).toBe(false)
    for (const x of [{ conclusion: 'SKIPPED' }, { conclusion: 'FAILURE' }, { conclusion: 'NEUTRAL' }, { status: 'IN_PROGRESS', conclusion: '' }, { startedAt: null }]) expect(await passed(all(x)), JSON.stringify(x)).toBe(false)
    expect(await passed([run('check'), run('shots')])).toBe(false)
    expect(await passed([])).toBe(false)
    expect(await passed(null)).toBe(false)
    // 다시 돌렸으면 마지막 것을 본다
    const later = { startedAt: '2026-12-26T02:00:00Z' }
    expect(await passed([...all({ conclusion: 'FAILURE' }), run('check', later)])).toBe(true)
    expect(await passed([...all({}), run('check', { ...later, conclusion: 'FAILURE' })])).toBe(false)
  })

  const text = (approval = '승인 전', area = `- 고위험: \`${FILE}\``) => `# 5. 보기 명세\n\n**내가 읽을 것.**\n- 바뀌는 것: 하나\n\n**문제.** 하나\n\n**방법.** 차례대로\n\n**완료 조건.**\n- C1. 하나\n\n**건드릴 영역.**\n${area}\n\n**승인.** ${approval}\n`
  const DAY = '2026-12-26'
  /** 앱의 「승인」 단추가 연 PR이 합쳐진 것 */
  const press = (o: { title?: string; line?: string } = {}) => {
    put(SPEC, text()); const was = main('spec')
    put(SPEC, text(approvalWords(DAY, was, sectionsSum(text()))))
    main(`${o.title ?? '앱 문서: 「5 보기 명세」 승인함'} (#9)\n\n${o.line ?? `- ${DAY} 앱에서 「승인」 단추를 누름`}`)
  }
  it('명세: 앱의 「승인」 단추로 승인한 그대로면 적은 파일을 준다', async () => {
    press()
    expect(await facts().listed(SPEC)).toEqual([FILE])
  })
  it('앱이 실제로 연 승인 PR의 커밋을 읽는다 (appDocsWrite.ts)', async () => {
    const f = fixture(), a = f.start()
    try {
      await a.writer.do({ op: 'approve', path: MAIN_SPEC, hash: await f.hash(a.docs, MAIN_SPEC) })
      await a.writer.pump(); await a.writer.idle()
      expect(f.onMain(MAIN_SPEC)).toContain('앱에서 「승인」 단추를 누름')
      const read = mergeFacts({ root: f.root, gh: async () => '', docs: async () => ({ docs: [{ path: MAIN_SPEC, spec: shown }] }) as unknown as AppDocs })
      expect(await read.listed(MAIN_SPEC)).toContain('apps/server/src/highRisk.ts')
    } finally { await a.writer.idle(); f.clean() }
  }, 30_000)
  it('승인 줄을 에이전트가 글에 적었으면(앱이 연 PR이 아니면) 승인으로 세지 않는다', async () => {
    press({ title: '명세 5를 더함' })
    expect(await facts().listed(SPEC)).toBeNull()
  })
  it('앱이 연 PR이라도 승인한 일이 아니면 세지 않는다', async () => {
    press({ line: `- ${DAY} 글을 직접 고침` })
    expect(await facts().listed(SPEC)).toBeNull()
  })
  it('대화의 말로 한 승인은 에이전트가 옮겨 적은 것이라 세지 않는다', async () => {
    put(SPEC, text(`${DAY}, 사용자: 「승인」.`)); main('spec')
    expect(await facts().listed(SPEC)).toBeNull()
  })
  it('승인한 뒤 「건드릴 영역」이 바뀌었거나 승인 전이거나 명세가 없으면 세지 않는다', async () => {
    press()
    const now = fs.readFileSync(path.join(work, SPEC), 'utf8')
    put(SPEC, now.replace(`\`${FILE}\``, `\`${FILE}\` · \`apps/server/src/gitsync.ts\``)); main('wider')
    expect(await facts().listed(SPEC)).toBeNull()
    put(SPEC, text()); main('withdrawn')
    expect(await facts().listed(SPEC)).toBeNull()
    fs.rmSync(path.join(work, SPEC)); main('gone')
    expect(await facts().listed(SPEC)).toBeNull()
  })
  it('아직 합치지 않은 승인 취소 · 고침이 화면에 얹혀 있으면 세지 않는다', async () => {
    press()
    shown = { approved: false, changedSections: [] }
    expect(await facts().listed(SPEC)).toBeNull()
    shown = { approved: true, changedSections: ['완료 조건'] }
    expect(await facts().listed(SPEC)).toBeNull()
    expect(await facts().listed('.agents/specs/6-other.md')).toBeNull()
  })
})
