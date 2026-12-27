// 고위험 PR을 카드 없이 합쳐도 되나 (12/26 사용자 결정): 조건 하나만 빠져도 묻는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { approvalWords, comparedSum, isRecord, splitFront, writtenFiles } from '@rw/core'
import type { AppDocs } from '@rw/core/contract/appDocs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { approvedLine, savedLine, sectionsSum, sha256 } from './appDocsApproval.js'
import { guardDocs } from './appDocsJob.js'
import { DAY as TODAY, fixture, SPEC as MAIN_SPEC, specText } from './appDocsWrite.fixture.js'
import { HIGH_RISK_AREAS, riskCard, type MergeRisk } from './highRisk.js'
import { clearedBySpec, codeBlock, codeParts, DIFF_MAX, findingsOf, mergeFacts, shownCode, specBlock, verdictAsk, type MergeFacts, type ReviewMark } from './specMerge.js'

const H1 = '1'.repeat(40), H2 = '2'.repeat(40), SPEC = '.agents/specs/5-sample.md'
const FILE = 'apps/server/src/secretStore.ts'
const RISK: MergeRisk = { number: 7, head: H1, files: [FILE] }
const MARK: ReviewMark = { pr: 7, head: H1, files: [FILE, 'apps/web/src/A.tsx'], whole: true, spec: 'sum', severe: 0, used: 'claude-fable-5-2', by: 'other' }
const FACTS: MergeFacts = { diff: async () => { throw new Error('unused') }, passed: async () => true, approved: async () => ({ text: '목표: 하나', sum: 'sum', files: [FILE] }), locks: () => ['docs/about/'] }
const down = async () => { throw new Error('down') }

describe('카드 없이 합치는 조건', () => {
  const files = (...f: string[]) => ({ approved: async () => ({ text: '', sum: 'sum', files: f }) })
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
    ['승인한 그대로가 아닌 명세', { facts: { approved: async () => null } }, /승인한 그대로이고 끝나지 않은/],
    ['검토가 명세를 함께 보지 않음', { mark: { spec: undefined } }, /승인한 명세를 함께 보지 않음/],
    ['검토 뒤 명세를 다시 승인함', { mark: { spec: 'old' } }, /승인한 명세를 함께 보지 않음/],
    ['명세에 적지 않은 고위험 파일', { facts: files('apps/web/src/A.tsx') }, /적지 않은 고위험 파일: apps\/server\/src\/secretStore\.ts/],
    ['검토가 본 파일에만 있는 고위험 파일', { mark: { files: [FILE, 'apps/server/src/gitsync.ts'] } }, /적지 않은 고위험 파일: apps\/server\/src\/gitsync\.ts/],
    ['검사가 통과하지 않음', { facts: { passed: async () => false } }, /모두 통과하지 않음/],
    ['명세를 읽지 못함', { facts: { approved: down } }, /읽지 못함/],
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
      expect((await decide({ risk: { files: all }, mark: { files: all }, facts: files(...all) })).why, f).toMatch(/늘 묻는 파일/)
      expect((await decide({ mark: { files: all }, facts: files(...all) })).why, f).toMatch(/늘 묻는 파일/)
    }
  })
})

describe('검토자의 답', () => {
  const K = 'abcd1234', severe = (answer: string) => findingsOf(answer, K).severe
  it('정한 꼴이고 수가 맞을 때만 심각한 수를 읽는다', () => {
    expect(severe(`없음\n판정 · ${K} · 심각 0`)).toBe(0)
    expect(severe(`판정 · ${K} · 심각 0\n`)).toBe(0)
    expect(findingsOf(`- 버그 · 보통 · a.ts:1 · 문제\n버그 · 심각 · b.ts:2 · 문제\n\n판정 · ${K} · 심각 1`, K)).toEqual({ found: ['버그 · 보통 · a.ts:1 · 문제', '버그 · 심각 · b.ts:2 · 문제'], severe: 1 })
    expect(verdictAsk(K)).toContain(`판정 · ${K} · 심각 N`)
  })
  it.each([
    ['줄이 없음', '없음'], ['빈 답', ''], ['수가 다름', `버그 · 심각 · a.ts:1 · 문제\n판정 · ${K} · 심각 0`], ['지적 없이 수만', `판정 · ${K} · 심각 1`],
    ['심각한지 적지 않은 지적', `버그 · a.ts:1 · 문제\n판정 · ${K} · 심각 0`], ['다른 열쇠', '없음\n판정 · 00000000 · 심각 0'], ['열쇠 없음', '없음\n판정 · 심각 0'],
    ['마지막 줄이 아님', `판정 · ${K} · 심각 0\n그런데 문제가 있습니다`], ['다른 말이 섞임', `다 보지 못했습니다\n판정 · ${K} · 심각 0`],
    ['판정이 둘', `판정 · ${K} · 심각 2\n판정 · ${K} · 심각 0`], ['없음과 지적', `없음\n버그 · 보통 · a.ts:1 · 문제\n판정 · ${K} · 심각 0`],
    ['한도만큼 많은 지적', `${'버그 · 보통 · a.ts:1 · 문제\n'.repeat(20)}판정 · ${K} · 심각 0`],
  ])('어긋나면 모름: %s', (_n, answer) => { expect(severe(answer)).toBeNull() })
  it('꼴이 어긋나도 지적은 버리지 않는다', () => {
    expect(findingsOf('검토했습니다.\n- 버그 · a.ts:3 · 빈 목록에서 터짐\n의도 · b.ts:1 · 지우기를 연다\n그 밖에 좋음', K).found).toEqual(['버그 · a.ts:3 · 빈 목록에서 터짐', '의도 · b.ts:1 · 지우기를 연다'])
    expect(findingsOf('없음', K).found).toEqual([])
  })
  it('바뀐 코드는 그 검토의 구분 줄 사이에 넣고, 명세는 있을 때만 넣는다', () => {
    expect(codeBlock('+a', K).split('\n').slice(1)).toEqual([`=== ${K} ===`, '+a', `=== ${K} ===`])
    expect(specBlock()).toEqual([])
    expect(specBlock('목표: 하나')[0]).toMatch(/의도 · 심각\]\n목표: 하나$/)
  })
})

describe('「건드릴 영역」의 「고위험:」 줄에 적은 파일', () => {
  const read = (area: string) => writtenFiles(`# 5. 보기\n\n**건드릴 영역.** ${area}\n\n**확인하지 않은 것.**\n- 고위험: \`a/z.ts\`\n`)
  it.each([
    ['한 줄', '고위험: `a/x.ts`', ['a/x.ts']], ['목록 · 가운뎃점 · 쉼표', '\n- 고위험: `a/x.ts` · `a/y.ts`, `a/w.ts`.\n- 화면: `b/x.tsx`', ['a/x.ts', 'a/y.ts', 'a/w.ts']],
    ['두 줄', '\n- 고위험: `a/x.ts`\n- 고위험: `a/y.ts`', ['a/x.ts', 'a/y.ts']], ['폴더는 세지 않음', '고위험: `a/x.ts` · `a/dir/`', ['a/x.ts']],
    ['그 말로 시작하지 않는 줄', '\n- 자리: `a/x.ts`\n- 고위험 파일 `a/y.ts`', []], ['다른 말이 있는 줄', '\n- 고위험: `a/x.ts`는 그대로 둔다\n- 고위험: 없음. `a/y.ts`', []],
    ['괄호의 말', '고위험: `a/x.ts`(그대로)', []], ['아래 목록', '\n- 고위험:\n  - `a/x.ts`', []], ['없음', '고위험: 없음', []],
    ['주석에 숨긴 줄', '\n<!--\n- 고위험: `a/x.ts`\n-->', []], ['접힌 HTML', '\n<details>\n\n- 고위험: `a/x.ts`\n\n</details>', []], ['다른 줄에 딸린 줄', '\n- 고치지 않는다:\n  - 고위험: `a/x.ts`', []],
  ])('%s', (_n, area, want) => { expect(read(area)).toEqual(want) })
})

describe('앱이 저장소와 GitHub에서 읽는 것', () => {
  let dir: string, origin: string, root: string, work: string
  const g = (at: string, ...a: string[]) => execFileSync('git', ['-C', at, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }).trim()
  const put = (f: string, s: string | Buffer) => { fs.mkdirSync(path.dirname(path.join(work, f)), { recursive: true }); fs.writeFileSync(path.join(work, f), s) }
  const commit = (m: string) => { g(work, 'add', '-A'); g(work, 'commit', '-qm', m); return g(work, 'rev-parse', 'HEAD') }
  const main = (m: string) => { const sha = commit(m); g(work, 'push', '-q', 'origin', 'HEAD:main'); return sha }
  let view: Record<string, unknown>, shown: { kind: string; approved: boolean; changedSections: string[]; state: string; archived: boolean; design: boolean }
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
    shown = { kind: 'spec', approved: true, changedSections: [], state: '승인함', archived: false, design: false }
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
  it('검토자가 전부 보지 못하는 파일의 이름을 안다: 글이 아닌 파일, 한도를 넘은 파일과 그 뒤의 것 (12/27)', async () => {
    g(work, 'checkout', '-qb', 'x')
    put('a.txt', 'two\n'); put('b 그림.bin', Buffer.from([0, 1, 2, 0])); put('c.txt', 'diff --git a/no b/no\nBinary files a and b differ\n'); push()
    const small = shownCode(codeParts((await facts().diff(7)).text))
    expect(small.unseen).toEqual(['b 그림.bin'])
    expect(small.text).toBe((await facts().diff(7)).text)
    put('m.txt', 'x'.repeat(DIFF_MAX)); put('z.txt', 'z\n'); push()
    const big = shownCode(codeParts((await facts().diff(7)).text))
    expect(big.unseen).toEqual(['b 그림.bin', 'm.txt', 'z.txt'])
    expect(big.text.endsWith('\n… (cut)')).toBe(true)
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
  const TITLE = '앱 문서: 「5 보기 명세」 승인함'
  /** 앱의 「승인」 단추가 연 PR이 합쳐진 것 */
  const press = (o: { title?: string; line?: string; area?: string; was?: string } = {}) => {
    put(SPEC, text('승인 전', o.area)); const was = main('spec'), sum = sectionsSum(text('승인 전', o.area))
    put(SPEC, text(approvalWords(DAY, was, sum), o.area))
    main(`${o.title ?? TITLE} (#9)\n\n- ${DAY} 앱에서 「승인」 단추를 누름\n\n${o.line ?? approvedLine(SPEC, sum)}`)
  }
  const now = () => fs.readFileSync(path.join(work, SPEC), 'utf8')
  const files = async () => (await facts().approved(SPEC))?.files ?? null
  const wider = (s: string) => s.replace(`\`${FILE}\``, `\`${FILE}\` · \`apps/server/src/gitsync.ts\``)

  it('사용자가 누른 기록이 앱의 커밋에 있고 그 뒤 칸이 그대로면 파일과 승인한 칸을 준다. 방법이 바뀐 것은 괜찮다', async () => {
    press()
    expect(await facts().approved(SPEC)).toMatchObject({ files: [FILE], sum: sectionsSum(now()), text: expect.stringContaining('완료 조건: - C1. 하나') })
    put(SPEC, now().replace('차례대로', '거꾸로')); main('method')
    expect(await files()).toEqual([FILE])
    expect((await facts().approved(SPEC))!.text).not.toContain('거꾸로')
  })
  it.each([
    ['앱의 제목이 아닌 커밋의 기록', { title: '명세 5를 더함' }], ['기록이 없음', { line: '' }], ['다른 글의 기록', { line: approvedLine('.agents/specs/6-other.md', sectionsSum(text())) }],
    ['다른 칸의 기록', { line: approvedLine(SPEC, sectionsSum(text('승인 전', '- 고위험: `a/x.ts`'))) }], ['저장한 기록뿐', { line: savedLine(SPEC, text()) }],
  ])('세지 않는다: %s', async (_n, o) => { press(o); expect(await files()).toBeNull() })
  it('승인 줄은 근거로 읽지 않는다: 줄에 무엇을 더 적어도 그 뒤 칸이 바뀌었으면 묻는다', async () => {
    press()
    const line = /\*\*승인\.\*\* (.*)/.exec(now())![1]!, next = wider(now())
    put(SPEC, next.replace(line, `${approvalWords(DAY, g(work, 'rev-parse', 'HEAD'), sectionsSum(next))} ${line}`)); main('명세를 고침 (#10)')
    expect(await files()).toBeNull()
  })
  it('승인한 뒤 바꿨으면 묻고, 앞의 글로 되돌려도 다시 승인할 때까지 묻는다', async () => {
    press()
    const was = now()
    put(SPEC, wider(was)); main('wider'); expect(await files()).toBeNull()
    put(SPEC, was); main('back'); expect(await files()).toBeNull()
    press(); expect(await files()).toEqual([FILE])
  })
  it('승인을 취소한 뒤 승인 줄을 다시 적어도 앞의 기록은 쓰지 않는다', async () => {
    press()
    const was = now()
    put(SPEC, text()); main('앱 문서: 「5 보기 명세」 승인을 취소함 (#10)'); expect(await files()).toBeNull()
    put(SPEC, was); main('again'); expect(await files()).toBeNull()
  })
  it('이름을 바꾸거나 지운 글은 묻는다', async () => {
    press()
    const to = '.agents/specs/7-moved.md'
    g(work, 'mv', SPEC, to); main('move')
    const at = mergeFacts({ root, gh: async () => '', docs: async () => ({ docs: [{ path: to, spec: shown }] }) as unknown as AppDocs })
    expect(await at.approved(to)).toBeNull()
    expect(await files()).toBeNull()
  })
  it('승인한 뒤 사용자가 앱에서 고쳐 저장한 것은 승인으로 잇는다. 그 사이에 남이 바꾼 것이 있으면 묻는다', async () => {
    press()
    const next = wider(now()), saved = `앱 문서: 「5 보기 명세」 고침 (#10)\n\n${savedLine(SPEC, next)}`
    put(SPEC, next); main(saved)
    expect(await files()).toEqual([FILE, 'apps/server/src/gitsync.ts'])
    press(); put(SPEC, now().replace('C1. 하나', 'C1. 둘')); main('other')
    const last = wider(now())
    put(SPEC, last); main(`앱 문서: 「5 보기 명세」 고침 (#11)\n\n${savedLine(SPEC, last)}`)
    expect(await files()).toBeNull()
  })
  it('화면에서 승인 전 · 바뀐 칸 · 완료 · 보관이거나 앱 문서에 없으면 묻는다', async () => {
    press()
    const ok = shown
    for (const o of [{ approved: false }, { changedSections: ['완료 조건'] }, { state: '완료' }, { archived: true }, { design: true }, { kind: 'goal' }]) { shown = { ...ok, ...o }; expect(await files(), JSON.stringify(o)).toBeNull() }
    expect(await facts().approved('.agents/specs/6-other.md')).toBeNull()
  })

  // 앱 문서의 실제 길 (appDocsWrite.ts)로 처음부터 끝까지
  const READY = specText('승인 전.').replace(/\*\*건드릴 영역\.\*\* .*/, `**건드릴 영역.** 고위험: \`${FILE}\``)
  const DRAFT = READY.replace('\n**승인.**\n\n승인 전.\n', `\n**승인.**\n\n승인 전.\n\n견줌: 2026-12-24 · ${'b'.repeat(40)} · 글 \`${comparedSum(READY)}\` · 맞음\n`)
  const app = async (run: (o: { f: ReturnType<typeof fixture>; a: ReturnType<ReturnType<typeof fixture>['start']>; settle: () => Promise<void>; press: () => Promise<unknown>; files: () => Promise<string[] | null> }) => Promise<void>) => {
    const f = fixture({ [MAIN_SPEC]: DRAFT }), a = f.start()
    const settle = async () => { await a.writer.idle(); await a.writer.pump(); await a.writer.idle(); f.g(f.root, 'fetch', '-q', 'origin') }
    const read = mergeFacts({ root: f.root, gh: async () => '', docs: () => a.docs.list() })
    try {
      await run({ f, a, settle, files: async () => (await read.approved(MAIN_SPEC))?.files ?? null, press: async () => a.writer.do({ op: 'approve', path: MAIN_SPEC, hash: await f.hash(a.docs, MAIN_SPEC) }) })
    } finally { await a.writer.idle(); f.clean() }
  }
  it('「승인」을 누르면 앱이 연 PR로 기록이 남아 조건이 채워지고, 취소하면 묻고, 다시 누르면 채워진다', () => app(async ({ f, a, settle, press, files }) => {
    expect(await files()).toBeNull()
    await press(); await settle()
    expect(await files()).toEqual([FILE])
    await a.writer.do({ op: 'cancel', path: MAIN_SPEC, hash: await f.hash(a.docs, MAIN_SPEC) })
    expect(await files()).toBeNull()
    await settle(); expect(await files()).toBeNull()
    await press(); await settle(); expect(await files()).toEqual([FILE])
  }), 60_000)
  it('말로 승인해 에이전트가 줄을 적은 명세는 묻고, 앱에서 한 번 더 승인하면 채워진다. 앞의 말은 글에 남고, 앱에서 승인한 뒤에는 또 누르지 못한다', () => app(async ({ f, a, settle, press, files }) => {
    f.mainChanged(MAIN_SPEC, DRAFT.replace('승인 전.', `${TODAY} 사용자: 「승인」`)); f.g(f.root, 'fetch', '-q', 'origin')
    expect((await a.docs.now(MAIN_SPEC))!.doc!.spec!.state).toBe('승인함')
    expect(await files()).toBeNull()
    await press(); await settle()
    expect(await files()).toEqual([FILE])
    expect(f.onMain(MAIN_SPEC)).toContain('사용자: 「승인」')
    await expect(press()).rejects.toThrow('승인을 기다리는')
  }), 60_000)
  it('맡은 대화의 PR이 그 명세를 고치고 있어도, 한 번 더 한 승인은 앱의 PR로 바로 남는다', () => app(async ({ f, a, settle, press, files }) => {
    f.mainChanged(MAIN_SPEC, DRAFT.replace('승인 전.', `${TODAY} 사용자: 「승인」`)); f.g(f.root, 'fetch', '-q', 'origin')
    f.claims.push(f.claim({ id: 'holder', pr: 7 })); vi.spyOn(a.docs, 'prsOn').mockResolvedValue([{ number: 7, branch: 'claude/x', title: '' }])
    await press(); await settle()
    expect(await files()).toEqual([FILE])
  }), 60_000)
  it('한 번 더 한 승인을 되돌리면 다시 묻는다: 말로 한 승인의 글은 남아도 앱의 기록은 세지 않는다', () => app(async ({ f, a, settle, press, files }) => {
    const said = DRAFT.replace('승인 전.', `${TODAY} 사용자: 「승인」`)
    f.mainChanged(MAIN_SPEC, said); f.g(f.root, 'fetch', '-q', 'origin')
    const { write } = await press() as { write: { id: string } }; await settle()
    expect(await files()).toEqual([FILE])
    await a.writer.do({ op: 'undo', id: write.id }); await settle()
    expect(f.onMain(MAIN_SPEC)).toBe(said); expect(await files()).toBeNull()
    await press(); await settle(); expect(await files()).toEqual([FILE])
  }), 60_000)
  it('견준 결과가 없거나 틀린 명세는 말로 승인했어도 한 번 더 승인하지 못한다', () => app(async ({ f, press, files }) => {
    for (const said of [null, '누락 있음']) {
      const text = DRAFT.replace('승인 전.', `${TODAY} 사용자: 「승인」`)
      f.mainChanged(MAIN_SPEC, said ? text.replace(/· 맞음\n/, `· ${said}\n`) : text.replace(/\n견줌: .*\n/, '')); f.g(f.root, 'fetch', '-q', 'origin')
      await expect(press()).rejects.toThrow('승인을 기다리는')
    }
    expect(await files()).toBeNull()
  }), 60_000)
  /** 대화의 작업 폴더에만 있는 초안을 승인한다. 준 것 = 그 대화에 전한 승인 줄 */
  const NEW = '.agents/specs/6-new.md', CHAT = '20261225-1a2b3c4d'
  const told = async (f: ReturnType<typeof fixture>, a: ReturnType<ReturnType<typeof fixture>['start']>, settle: () => Promise<void>) => {
    const dir = path.join(f.base, CHAT), from = `chat:${CHAT}`
    f.g(f.tmp, 'clone', '-q', f.origin, dir); f.put(dir, NEW, DRAFT); f.g(dir, 'add', '-A'); f.g(dir, 'commit', '-qm', 'draft')
    f.rows.set(CHAT, { id: CHAT, state: 'idle', items: [] })
    const cur = (await a.docs.now(NEW, from))!
    expect((await a.writer.do({ op: 'approve', path: NEW, from, hash: sha256(cur.text) })).write).toMatchObject({ state: 'told', chat: CHAT })
    await settle()
    return /\d{4}-\d{2}-\d{2} 앱에서 「승인」 단추를 누름 · 글 `[0-9a-f]+` · 칸 `[0-9a-f]+`\./.exec(f.sent.at(-1)!.text)![0]
  }
  const newFiles = async (f: ReturnType<typeof fixture>, a: ReturnType<ReturnType<typeof fixture>['start']>) => (await mergeFacts({ root: f.root, gh: async () => '', docs: () => a.docs.list() }).approved(NEW))?.files ?? null
  it('대화의 초안에 한 승인: 그 대화의 PR이 합쳐지면 앱이 누른 때의 해시로 기록을 한 번 남겨 채워진다', () => app(async ({ f, a, settle }) => {
    const line = await told(f, a, settle)
    await a.writer.spoken(); await settle(); expect(f.st.prs).toHaveLength(0)
    f.mainChanged(NEW, DRAFT.replace('승인 전.', line), '명세 6 (#55)'); f.g(f.root, 'fetch', '-q', 'origin'); f.rows.set(CHAT, { id: CHAT, state: 'idle', items: [], merged: 'x' })
    await settle(); expect(await newFiles(f, a)).toBeNull()
    // 앱을 다시 켜도 남아 있다
    const b = f.start()
    await b.writer.spoken(); for (let i = 0; i < 2; i++) { await b.writer.idle(); await b.writer.pump() } f.g(f.root, 'fetch', '-q', 'origin')
    expect(await newFiles(f, b)).toEqual([FILE])
    expect((await b.docs.now(NEW))!.doc!.spec!.state).toBe('승인함')
    await b.writer.spoken(); await b.writer.idle(); expect(f.st.prs).toHaveLength(1)
  }), 60_000)
  it('대화의 초안에 한 승인: 합쳐진 글의 칸이 누른 때와 다르거나, 그 뒤 승인을 취소했으면 기록하지 않는다', () => app(async ({ f, a, settle }) => {
    const line = await told(f, a, settle), other = wider(DRAFT)
    f.mainChanged(NEW, other.replace('승인 전.', approvalWords(TODAY, 'c'.repeat(12), sectionsSum(other))), '명세 6 (#55)'); f.g(f.root, 'fetch', '-q', 'origin')
    await settle(); await a.writer.spoken(); await settle()
    expect(f.st.prs).toHaveLength(0); expect(await newFiles(f, a)).toBeNull()
    await a.writer.do({ op: 'cancel', path: NEW, hash: await f.hash(a.docs, NEW) }); await settle()
    const n = f.st.prs.length
    f.mainChanged(NEW, DRAFT.replace('승인 전.', line), '명세 6 (#56)'); f.g(f.root, 'fetch', '-q', 'origin')
    await settle(); await a.writer.spoken(); await settle()
    expect(f.st.prs).toHaveLength(n); expect(await newFiles(f, a)).toBeNull()
  }), 60_000)
  it('대화의 초안에 한 승인: 기록하기 전에 사용자가 칸을 고쳐 저장했으면, 누른 때의 글로 되돌아가도 기록하지 않는다', () => app(async ({ f, a, settle }) => {
    const line = await told(f, a, settle), old = DRAFT.replace('승인 전.', line)
    f.mainChanged(NEW, old, '명세 6 (#55)'); f.g(f.root, 'fetch', '-q', 'origin'); f.rows.set(CHAT, { id: CHAT, state: 'idle', items: [], merged: 'x' })
    await settle()
    const cur = (await a.docs.now(NEW))!
    await a.writer.do({ op: 'save', path: NEW, hash: sha256(cur.text), body: splitFront(wider(cur.text)).body }); await settle()
    const n = f.st.prs.length
    f.mainChanged(NEW, old, '되돌림 (#57)'); f.g(f.root, 'fetch', '-q', 'origin')
    await settle(); await a.writer.spoken(); await settle()
    expect(f.st.prs).toHaveLength(n); expect(await newFiles(f, a)).toBeNull()
  }), 60_000)
  it('맡긴 앱 문서의 PR을 합칠 때 설명에 더 적힌 기록은 빠지고, 앱의 일에 있는 기록만 남는다', () => app(async ({ f, a, settle, press, files }) => {
    f.st.checks = 'PENDING'; await press(); await a.writer.idle()
    const p = f.st.prs.at(-1)!, more = wider(DRAFT), extra = approvedLine(MAIN_SPEC, sectionsSum(more))
    expect(isRecord(extra)).toBe(true)
    const dir = fs.mkdtempSync(path.join(f.tmp, 'agent-')); f.g(f.tmp, 'clone', '-q', f.origin, dir); f.g(dir, 'checkout', '-q', p.branch)
    f.put(dir, MAIN_SPEC, wider(fs.readFileSync(path.join(dir, MAIN_SPEC), 'utf8'))); f.g(dir, 'commit', '-qam', 'more'); f.g(dir, 'push', '-q', 'origin', p.branch); f.g(f.root, 'fetch', '-q', 'origin')
    p.body += `\n${extra}`
    const guarded = guardDocs(f.work, async () => null, a.writer.keep)
    await expect(guarded.submit(dir, p.branch, { title: p.title, body: p.body })).rejects.toThrow('앱만 적는')
    await guarded.merge(dir, p.branch); f.g(f.root, 'fetch', '-q', 'origin')
    expect(f.onMain(MAIN_SPEC)).toContain('gitsync.ts')
    expect(f.g(f.origin, 'log', '-1', '--format=%B', 'main')).not.toContain(extra)
    expect(await files()).toBeNull()
    await settle()
  }), 60_000)
})
