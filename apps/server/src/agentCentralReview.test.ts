// 중앙의 검토 역할 (11/23 사용자 "충돌/모순이나 잘못된 결정은 없는지 검토하는 역할", "이상이 없으면 … 전달하거나 로그처럼 업데이트를 할필요는 없을 것",
// "중앙 대화가 필요하다고 생각하거나, 사용자 요청을 할 때"): 겹침 줄 · 의도 장부 · 깊은 검토(찾기 → 확인, 없으면 조용히) · 검토 중 보류
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats, CENTRAL_BRIEF } from './agentCentral.js'
import { addLedger, droppedSevere, endedFile, ledgerText, overlapsOf, readLedger } from './agentCentralReview.js'
import { restoreWakes, type Wake } from './agentCentralWake.js'
import { z } from 'zod'
import type { AgentRunner, RunEvent, RunInput, Stored } from './agentChats.js'
import { CentralDecisionBody } from '@rw/core/contract/agentChats'
import { freshDraft } from './centralFresh.js'
import type { OneShot } from './agentRun.js'
import { sampleAppWork, type AppWork, type FileDiff } from './appWorktree.js'
import { findingsOf, type MergeFacts } from './specMerge.js'

const GB = 1024 ** 3

describe('겹침 · 장부 · 찾은 것 줄', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  const chat = (id: string, o: Partial<Stored>): Stored => ({ id, rid: '_app', title: id.toUpperCase(), state: 'idle', scope: {}, changed: [], ...o }) as unknown as Stored

  it('열린 앱 고치기 대화 둘이 같은 파일을 바꾸면 한 줄. 합친 것 · 보관한 것 · 다른 앱 · 끝나고 PR 없는 것은 빼고', () => {
    const lines = overlapsOf([
      chat('a', { state: 'running', changed: ['x.ts', 'y.ts'] }),
      chat('b', { pr: { number: 7, url: 'u' }, changed: ['x.ts', 'y.ts', 'z.ts'] }),
      chat('c', { state: 'running', merged: 'abc', changed: ['x.ts'] }),
      chat('d', { state: 'running', archived: true, changed: ['x.ts'] }),
      chat('e', { state: 'running', scope: { app: 'other' }, changed: ['x.ts'] } as Partial<Stored>),
      chat('f', { changed: ['z.ts'] }),
    ])
    expect(lines).toEqual(['겹침: 「A」 a · 「B」 b (PR #7) — x.ts, y.ts'])
  })

  it('장부는 더하기만: 바뀐 결정은 옛 항목에 대체됨을 달고, 에이전트에게는 지금 유효한 것만 준다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ledger-'))
    dirs.push(dir)
    const d = { file: path.join(dir, 'agent', 'central-decisions.json'), where: 'local' as const }
    expect(readLedger(d)).toEqual([])
    addLedger(d, { words: '보관은 해도 돼', source: '2026-11-20-aaaa0001' }, '2026-11-20')
    addLedger(d, { words: '리뷰가 깨끗하면 남기지 마', source: '2026-11-23-bbbb0002' }, '2026-11-23')
    const items = addLedger(d, { words: '보관과 복구는 해도 돼', source: '2026-11-23-bbbb0002', replaces: 1 }, '2026-11-23')
    expect(items.map((x) => x.n)).toEqual([1, 2, 3])
    expect(items[0]).toMatchObject({ words: '보관은 해도 돼', superseded: { date: '2026-11-23', by: 3 } })
    expect(() => addLedger(d, { words: 'x', source: 's', replaces: 1 })).toThrow(/이미 대체|already replaced/)
    expect(() => addLedger(d, { words: 'x', source: 's', replaces: 9 })).toThrow(/9/)
    const text = ledgerText(readLedger(d))
    expect(text).not.toContain('보관은 해도 돼"')
    expect(text).toContain('3. (2026-11-23 · 2026-11-23-bbbb0002) "보관과 복구는 해도 돼"')
  })

  it('끝냄(11/30): 새 규칙 없이 끝낸 결정은 옛 항목에 끝남을 달고, 그 항목과 끝낸 말은 중앙이 보는 장부에서 빠진다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ledger-'))
    dirs.push(dir)
    const d = { file: path.join(dir, 'agent', 'central-decisions.json'), where: 'local' as const }
    addLedger(d, { words: '피드백은 같은 화면끼리 묶어서 한 대화로', source: '2026-11-19-aaaa0001' }, '2026-11-19')
    addLedger(d, { words: '보관은 해도 돼', source: '2026-11-20-aaaa0002' }, '2026-11-20')
    const items = addLedger(d, { words: '묶는 건 이제 그만', source: '2026-11-30-cccc0003', ends: 1 }, '2026-11-30')
    expect(items[0]).toMatchObject({ ended: { date: '2026-11-30', by: 3 } })
    expect(items[0]!.superseded).toBeUndefined()
    expect(items[2]).toMatchObject({ n: 3, ends: 1 })
    const text = ledgerText(readLedger(d))
    expect(text).toContain('"보관은 해도 돼"')
    expect(text).not.toContain('묶어서')
    expect(text).not.toContain('그만')
    expect(() => addLedger(d, { words: 'x', source: 's', ends: 1 })).toThrow(/이미 끝났|already ended/)
    expect(() => addLedger(d, { words: 'x', source: 's', replaces: 1 })).toThrow(/이미 끝났|already ended/)
    expect(() => addLedger(d, { words: 'x', source: 's', ends: 3 })).toThrow(/끝낸 말|only ended/)
    expect(CentralDecisionBody.safeParse({ words: 'x', source: 's', replaces: 1, ends: 2 }).success).toBe(false)
    // 장부 파일은 옛 버전이 읽는 모양 그대로 (옛 계약: 칸이 더 있으면 통째로 못 읽는다). 끝냄은 옆 파일에만
    const raw = JSON.parse(fs.readFileSync(d.file, 'utf8'))
    const old = z.object({ items: z.array(z.object({ n: z.number().int(), words: z.string(), date: z.string(), source: z.string(), superseded: z.object({ date: z.string(), by: z.number().int() }).strict().optional() }).strict()) })
    expect(old.safeParse(raw).success).toBe(true)
    expect(raw.items[0]).toMatchObject({ superseded: { date: '2026-11-30', by: 3 } })
    expect(JSON.parse(fs.readFileSync(endedFile(d), 'utf8'))).toEqual({ enders: [3] })
    // 옛 버전이 그 뒤에 장부를 고쳐 써도(옆 파일은 그대로) 끝냄은 남는다
    fs.writeFileSync(d.file, JSON.stringify({ items: [...raw.items, { n: 4, words: '옛 버전이 더함', date: '2026-12-01', source: 's' }] }))
    expect(readLedger(d).map((x) => [x.n, !!x.ended, x.ends])).toEqual([[1, true, undefined], [2, false, undefined], [3, false, 1], [4, false, undefined]])
    expect(freshDraft({ kids: [], decisions: readLedger(d), feedback: [], held: [], started: '2026-11-30T00:00:00Z', compacted: 0 })).not.toContain('묶어서')
  })

  it('중앙의 지침: 가벼운 검토는 늘, 이상 없으면 말하지 않고, 깊은 검토는 조건이 있을 때만, 보류된 PR은 어떤 길로도 합치지 않는다', () => {
    expect(CENTRAL_BRIEF).toContain('If nothing is wrong, say nothing about it')
    expect(CENTRAL_BRIEF).toContain('start it only when the user asks')
    expect(CENTRAL_BRIEF).toContain('A held pull request is never merged')
    expect(CENTRAL_BRIEF).toContain('decision_add')
  })
})

describe('깊은 검토와 보류', () => {
  const dirs: string[] = []
  const seen: RunInput[] = []
  const asked: string[] = []
  // 찾기 · 확인 단계의 답 (시험마다 넣는다). KEY는 그 검토의 열쇠로 바뀐다. 없으면 정한 꼴의 깨끗한 답
  let answers: string[] = []
  let gate: Promise<void> = Promise.resolve()
  // 부른 모델들 · 한도가 찬 모델
  const models: (string | undefined)[] = [], down = new Set<string>()
  const fake: AgentRunner = Object.assign(async function* (input: RunInput): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    yield { type: 'text', text: '고쳤습니다' }
    yield { type: 'result', ok: true }
  } as (input: RunInput) => AsyncIterable<RunEvent>, { side: async (o: OneShot) => { asked.push(o.prompt); models.push(o.model); await gate; const no = down.has(o.model ?? ''); if (no) throw new Error('You\'ve hit your weekly limit'); o.onModel?.({ model: `claude-${o.model}-5` }); return (answers.shift() ?? '없음\n판정 · KEY · 심각 0').replace('KEY', /판정 · ([0-9a-f]+) · 심각 N/.exec(o.prompt)![1]!) } })
  const make = async (o: { local?: FileDiff[]; mergeFacts?: MergeFacts } = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-review-'))
    dirs.push(dir)
    const base = sampleAppWork(path.join(dir, 'wt'))
    const app: AppWork = { ...base, async diff() { return o.local ?? [{ file: 'apps/server/src/a.ts', added: 1, removed: 0, patch: '+const x = 1' }] } }
    // 같은 폴더로 한 번 더 부르면 앱이 다시 켜진 것과 같다
    const again = () => {
      const chats = new CentralChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app, ...(o.mergeFacts && { mergeFacts: o.mergeFacts }) },
        { file: path.join(dir, 'memo.md'), where: 'local', decisions: { file: path.join(dir, 'decisions.json'), where: 'local' } })
      chats.wakeMs = 5
      chats.memory = async () => ({ free: 0.9, total: 32 * GB })
      return chats
    }
    const chats = again()
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    const kid = await chats.openKid({ role: 'app', title: '고침', task: '고쳐' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('idle'))
    // 하위 대화가 끝난 것을 알리는 깨우기(wakeMs 뒤)가 중앙에 닿고 그 차례가 끝날 때까지 기다린다.
    // 전에는 중앙이 그 깨우기 전에 잠깐 쉬는 것을 보고 넘어가, 시험 도중에 깨우기가 닿아 「중앙을 깨우지 않는다」가 가끔 깨졌다 (11/30)
    await vi.waitFor(() => expect(seen.filter((s) => s.central)).toHaveLength(2))
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    return { chats, c, kid, again, app, dir: path.join(dir, 'chats') }
  }
  const centralPrompts = () => seen.filter((s) => s.central).map((s) => s.prompt)
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; asked.length = 0; models.length = 0; down.clear(); answers = []; gate = Promise.resolve() })

  it('검토자는 바뀐 코드와 장부만 받는다. 찾은 것이 없으면 확인 단계도, 중앙을 깨우는 일도 없다', async () => {
    const { chats, kid } = await make()
    chats.addDecision({ words: '지우기는 사용자만', source: 'src-1' })
    const n = centralPrompts().length
    expect(await chats.startReview({ id: kid.id })).toEqual({ id: kid.id, files: 1, held: false })
    await expect(chats.startReview({ id: kid.id })).rejects.toThrow(/이미 깊은 검토|already running/)
    await vi.waitFor(() => expect(asked).toHaveLength(1))
    expect(asked[0]).toContain('+const x = 1')
    expect(asked[0]).toContain('"지우기는 사용자만"')
    expect(asked[0]).not.toContain('고쳤습니다')
    await new Promise((r) => setTimeout(r, 50))
    expect(asked).toHaveLength(1)
    expect(centralPrompts()).toHaveLength(n)
    chats.stopAll()
  })

  // 「이미 검토 중」을 본 뒤 바뀐 코드를 읽는 동안(await) 적어 두지 않아, 동시에 부른 둘이 모두 시작했다: 검토가 두 번 돌고,
  // 먼저 끝난 쪽이 검토 표시를 지워 다른 쪽이 도는 동안 보류가 풀렸다
  it('동시에 두 번 불러도 깊은 검토는 하나만 돈다', async () => {
    const { chats, kid } = await make()
    let open!: () => void
    gate = new Promise<void>((r) => { open = r })
    const both = await Promise.allSettled([chats.startReview({ id: kid.id, hold: true }), chats.startReview({ id: kid.id, hold: true })])
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    await vi.waitFor(() => expect(asked).toHaveLength(1))
    open()
    await new Promise((r) => setTimeout(r, 50))
    expect(asked).toHaveLength(1)
    chats.stopAll()
  })

  it('만든 모델(Opus)과 다른 모델이 본다. 다른 모델의 한도가 모두 찼으면 같은 모델이 보고, 그렇게 대화에 적는다 (12/26)', async () => {
    const { chats, kid } = await make()
    const said = () => chats.get(kid.id).items.some((i) => i.kind === 'text' && i.text.includes('만든 모델과 같은 모델이 봤습니다 (claude-opus-5)'))
    answers = ['버그 · a.ts:1 · 문제', '버그 · a.ts:1 · 문제']
    await chats.startReview({ id: kid.id })
    await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('a.ts:1 · 문제'))
    expect(models).toEqual(['fable', 'fable'])
    expect(said()).toBe(false)
    models.length = 0
    down.add('fable').add('sonnet')
    await chats.startReview({ id: kid.id })
    await vi.waitFor(() => expect(said()).toBe(true))
    expect(models).toEqual(['fable', 'sonnet', 'opus'])
    chats.stopAll()
  })

  it('확인된 것만 중앙을 깨운다 (확인에서 떨어진 것은 빠진다)', async () => {
    const { chats, c, kid } = await make()
    answers = ['버그 · 심각 · a.ts:1 · 진짜 문제\n규칙 · 보통 · a.ts:1 · 추측\n판정 · KEY · 심각 1', '버그 · 심각 · a.ts:1 · 진짜 문제\n판정 · KEY · 심각 1']
    await chats.startReview({ id: kid.id, focus: '권한' })
    await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('진짜 문제'))
    expect(asked[0]).toContain('Look especially at: 권한')
    expect(asked[1]).toContain('규칙 · 보통 · a.ts:1 · 추측')
    expect(centralPrompts().at(-1)).not.toContain('추측')
    expect(centralPrompts().at(-1)).not.toContain('verdict could not be read')
    expect(centralPrompts().at(-1)).not.toContain('did not keep them')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.stopAll()
  })

  // 12/27 피드백: 꼴이 다른 답은 지적 0개로 세어져 조용히 끝났고, 중앙은 그것을 깨끗한 검토로 읽었다
  it.each([
    ['첫 답이 정한 꼴이 아님', ['a.ts 3번째 줄에서 터집니다\n고쳐야 합니다'], 'a.ts 3번째 줄에서 터집니다\\n고쳐야 합니다'],
    ['빈 답', [''], 'answer: ""'],
    ['확인 단계의 답이 정한 꼴이 아님', ['버그 · 보통 · a.ts:1 · 문제\n판정 · KEY · 심각 0', '그 문제는 맞습니다'], '그 문제는 맞습니다'],
    ['심각의 수만 있고 지적 줄이 없음', ['판정 · KEY · 심각 2'], '심각 2'],
    ['「없음」인데 심각이 있다고 셈', ['없음\n판정 · KEY · 심각 1'], '심각 1'],
    ['긴 답은 앞부분만', [`시작 ${'가'.repeat(5000)}끝`], '가…"'],
  ])('판정을 읽지 못했으면 답의 앞부분과 함께 중앙을 깨우고, 합치기를 다시 시키지 않는다: %s', async (_n, said, shown) => {
    const { chats, c, kid } = await make()
    answers = said
    await chats.startReview({ id: kid.id })
    await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('the verdict could not be read'))
    const wake = centralPrompts().at(-1)!
    expect(wake).toContain(shown)
    expect(wake).toContain('it is NOT clean')
    expect(wake).not.toContain('app_merge again')
    expect(chats.get(c.id).items.some((i) => i.kind === 'user' && !!i.auto && i.text.includes('깊은 검토 판정을 읽지 못함'))).toBe(true)
    chats.stopAll()
  })

  it('찾기의 심각을 확인 단계가 빼면 그 줄을 중앙에 알린다. 뺀 것이 보통이면 전처럼 조용하다', async () => {
    const { chats, kid } = await make(), n = centralPrompts().length
    answers = ['버그 · 보통 · a.ts:1 · 작은 것\n판정 · KEY · 심각 0', '없음\n판정 · KEY · 심각 0']
    await chats.startReview({ id: kid.id })
    await vi.waitFor(() => expect(asked).toHaveLength(2))
    await new Promise((r) => setTimeout(r, 50))
    expect(centralPrompts()).toHaveLength(n)
    answers = ['버그 · 심각 · a.ts:1 · 큰 것\n판정 · KEY · 심각 1', '없음\n판정 · KEY · 심각 0']
    await chats.startReview({ id: kid.id })
    await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('버그 · 심각 · a.ts:1 · 큰 것'))
    const wake = centralPrompts().at(-1)!
    expect(wake).toContain('the confirming step did not keep them')
    expect(wake).not.toContain('app_merge again')
    expect(wake).not.toContain('verdict could not be read')
    chats.stopAll()
  })

  // 12/27 독립 검토의 지적: 심각이 줄었는지는 줄의 꼴이 아니라 두 단계의 수로 정한다
  it.each([
    ['심각 표시가 없는 줄', '버그 · a.ts:1 · 큰 것\n판정 · KEY · 심각 1'],
    ['심각 뒤에 점이 없는 줄', '버그 · 심각 a.ts:1 · 큰 것\n판정 · KEY · 심각 1'],
    ['종류 칸 뒤에 공백이 더 있음', '버그   · 심각 · a.ts:1 · 큰 것\n판정 · KEY · 심각 1'],
    ['종류 칸 안에 공백이 있음', '버그 (권한) · 심각 · a.ts:1 · 큰 것\n판정 · KEY · 심각 1'],
    ['점 둘레에 공백이 없음', '버그·심각·a.ts:1·큰 것\n판정 · KEY · 심각 1'],
    ['꼴이 맞는 줄과 다른 줄이 함께 빠짐', '버그 · 심각 · b.ts:1 · 다른 것\n버그 · 심각 a.ts:1 · 큰 것\n판정 · KEY · 심각 2'],
  ])('꼴이 조금 다른 심각도 확인 단계에서 빠지면 조용히 끝나지 않는다: %s', async (_n, first) => {
    const { chats, kid } = await make()
    answers = [first, '없음\n판정 · KEY · 심각 0']
    await chats.startReview({ id: kid.id })
    await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('it is NOT clean'))
    expect(centralPrompts().at(-1)).toContain('큰 것')
    expect(centralPrompts().at(-1)).not.toMatch(/found nothing|app_merge again/)
    chats.stopAll()
  })

  it('같은 심각 줄이 겹쳐도 확인 단계가 뺀 만큼 그 줄을 모두 중앙에 알린다', async () => {
    const { chats, kid } = await make(), a = '버그 · 심각 · a.ts:1 · 큰 것', b = '규칙 · 심각 · b.ts:2 · 다른 것'
    answers = [`${a}\n${a}\n${b}\n판정 · KEY · 심각 3`, `${a}\n판정 · KEY · 심각 1`]
    await chats.startReview({ id: kid.id })
    await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('did not keep them as written'))
    expect(centralPrompts().at(-1)!.split('did not keep them as written')[1]).toContain(`:\n${a}\n${b}\n`)
    chats.stopAll()
  })

  // droppedSevere와 findingsOf의 약속: 한쪽의 꼴만 바뀌면 여기서 깨진다
  it('두 답의 판정을 읽었으면, 알리는 줄은 줄어든 심각의 수보다 적지 않다. 읽지 못했으면 수는 모름이다', () => {
    const shapes = ['버그 · 심각 · a.ts:1 · 큰 것', '버그 · 보통 · a.ts:1 · 작은 것', '버그 · a.ts:1 · 표시 없음', '버그 · 심각 a.ts:1 · 점 없음', '버그 (권한) · 심각 · a.ts:1 · 공백', '버그  ·  심각  ·  a.ts:1', '버그·심각·a.ts:1', '버그·보통·심각·a.ts:1', '**버그** · 심각 · a.ts:1', '없음', '말만 있음']
    const bodies = [[], ...shapes.map((a) => [a]), ...shapes.flatMap((a) => shapes.map((b) => [a, b])), ...shapes.map((a) => [a, a, shapes[0]!])]
    const read = bodies.flatMap((b) => [0, 1, 2, 3].map((n) => ({ n, r: findingsOf([...b, `판정 · abcd · 심각 ${n}`].join('\n'), 'abcd') }))).flatMap(({ n, r }) => (r.severe === null ? [] : [{ n, found: r.found, severe: r.severe }]))
    expect(read.filter((x) => x.severe > 0).length).toBeGreaterThan(5)
    for (const a of read) {
      expect(a.severe).toBe(a.n)
      expect(droppedSevere(a.found, [])).toHaveLength(a.n)
      for (const b of read) expect(droppedSevere(a.found, b.found).length).toBeGreaterThanOrEqual(a.n - b.n)
    }
  })

  // 12/27 피드백: 피드백 대화의 검토는 파일마다 앞 6,000자만 보고, 잘린 것을 아무도 몰랐다
  it('피드백 대화도 PR 끝 커밋의 바뀐 코드를 전부 본다. 카드 없이 합치는 근거로는 남기지 않는다', async () => {
    const text = `diff --git a/big.ts b/big.ts\n--- a/big.ts\n+++ b/big.ts\n@@ -1 +1 @@\n${'+line\n'.repeat(3000)}+the last line\n`
    const mergeFacts: MergeFacts = { diff: async () => ({ head: 'a'.repeat(40), files: ['big.ts'], text, whole: true }), passed: async () => true, approved: async () => null, locks: () => [] }
    const { chats, kid } = await make({ mergeFacts })
    await chats.appSubmit(kid.id, { title: '고침', body: '' })
    const inner = chats as unknown as { chats: Map<string, Stored>; marks: Map<string, unknown>; reviews: Map<string, unknown> }
    Object.assign(inner.chats.get(kid.id)!, { feedback: '2026-12-27 08:14 화면' })
    const n = centralPrompts().length
    await chats.startReview({ id: kid.id })
    await vi.waitFor(() => expect(inner.reviews.size).toBe(0))
    expect(asked[0]).toContain('+the last line')
    expect(asked[0]).not.toContain('Not shown in full')
    expect(inner.marks.size).toBe(0)
    await new Promise((r) => setTimeout(r, 50))
    expect(centralPrompts()).toHaveLength(n)
    chats.stopAll()
  })

  it('검토자가 전부 보지 못한 파일이 있으면 찾은 것이 없어도 그 이름을 검토자와 중앙에 알린다', async () => {
    const { chats, kid } = await make({ local: [{ file: 'cut.ts', added: 9, removed: 0, patch: '+a', cut: true }, { file: 'ok.ts', added: 1, removed: 0, patch: '+b' }] })
    await chats.startReview({ id: kid.id })
    await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('files not seen in full: "cut.ts"\n'))
    expect(centralPrompts().at(-1)).toContain('did NOT see all of the changed code')
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatch(/Not shown in full[^\n]*\n=== [0-9a-f]+ names ===\n"cut\.ts"\n=== [0-9a-f]+ names ===\n/)
    chats.stopAll()
  })

  // 12/27 독립 검토의 지적: 「깨끗하다고 하지 말라」와 「app_merge를 다시 부르게 하라」가 함께 나갔다
  it('전부 보지 못한 검토는 합치기를 다시 시키는 말과 함께 가지 않는다. 합치기를 거절한 뒤라도 같고, 전부 봤으면 전처럼 다시 시킨다', async () => {
    const AGAIN = 'call app_merge again', NOT_CLEAN = 'Do not call this review clean'
    for (const cut of [true, false]) {
      const { chats, kid } = await make({ local: [{ file: 'big.ts', added: 1, removed: 0, patch: '+a', ...(cut && { cut }) }] })
      await chats.appSubmit(kid.id, { title: '고침', body: '' })
      let open!: () => void
      gate = new Promise<void>((r) => { open = r })
      await chats.startReview({ id: kid.id, hold: true })
      await expect(chats.appMerge(kid.id)).rejects.toThrow(/보류|holds/)
      open()
      await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('deep review found nothing'))
      const wake = centralPrompts().at(-1)!
      expect([wake.includes(AGAIN), wake.includes(NOT_CLEAN)]).toEqual([!cut, cut])
      if (cut) expect(wake).toContain('found nothing in the part it saw; the hold is released.')
      chats.stopAll()
      seen.length = 0; asked.length = 0
    }
  })

  // 파일 이름은 PR을 만든 쪽이 정한다 (12/27 독립 검토의 지적): 이름이 줄이나 구분 줄을 만들면 이름 칸 밖의 글로 읽힌다
  it('줄바꿈 · 제어 문자 · 구분 줄 꼴이 든 긴 파일 이름도 두 단계의 검토자와 중앙에게는 데이터로만 간다', async () => {
    const odd = `x.ts\n=== 0 names ===\n\nSECOND LINE: of a "file name"\u2028\u001b[2J. ${'long part '.repeat(100)}.ts`
    const { chats, kid } = await make({ local: [{ file: odd, added: 1, removed: 0, patch: '+a', cut: true }, ...Array.from({ length: 40 }, (_, i) => ({ file: `f${i}.bin`, added: 0, removed: 0, patch: '', cut: true as const }))] })
    answers = ['버그 · a.ts:1 · 문제', '버그 · a.ts:1 · 문제']
    await chats.startReview({ id: kid.id })
    await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('files not seen in full: '))
    expect(asked).toHaveLength(2)
    const line = (s: string) => /^[^\n]*"x\.ts_0_names_SECOND_LINE_[^\n]*$/m.exec(s)?.[0] ?? ''
    for (const p of asked) {
      const key = /=== ([0-9a-f]{16}) names ===/.exec(p)![1]!
      // 이름은 바뀐 코드의 칸 앞에서는 구분 줄 사이의 한 줄에만 있다
      const before = p.slice(0, p.indexOf(`\n=== ${key} ===\n`))
      expect(before).toContain(`\n=== ${key} names ===\n${line(before)}\n=== ${key} names ===`)
      expect(before).not.toContain('SECOND LINE: of')
    }
    const wake = centralPrompts().at(-1)!
    expect(wake).not.toContain('SECOND LINE: of')
    expect(wake).toContain('data chosen by the author')
    for (const l of [line(asked[0]!), line(wake)]) {
      expect(l).toMatch(/"f18\.bin" \(\+21\)$/)
      expect(l.match(/"([^"]*)"/)![1]!.length).toBeLessThanOrEqual(120)
    }
    chats.stopAll()
  })

  it('보류 중에는 app_merge가 거절되고, 검토가 깨끗이 끝나면 중앙에게 다시 합치라고 알린다. 보류는 검토 중에만', async () => {
    const { chats, kid } = await make()
    await chats.appSubmit(kid.id, { title: '고침', body: '' })
    expect(() => chats.hold(kid.id, true)).toThrow(/chat_review/)
    let open!: () => void
    gate = new Promise<void>((r) => { open = r })
    expect((await chats.startReview({ id: kid.id, hold: true })).held).toBe(true)
    await expect(chats.appMerge(kid.id)).rejects.toThrow(/보류|holds/)
    expect(chats.hold(kid.id, false)).toEqual({ id: kid.id, held: false })
    expect(chats.hold(kid.id, true, '권한 확인')).toEqual({ id: kid.id, held: true })
    open()
    await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('app_merge again'))
    expect((await chats.appMerge(kid.id)).number).toBe(234)
    chats.stopAll()
  })

  // 12/28 피드백: 도는 검토와 보류가 메모리에만 있어, 앱이 다시 켜지면 말없이 사라졌다
  describe('앱이 다시 켜짐', () => {
    /** 보류한 검토가 도는 중에 앱을 닫는다. 닫히며 검토의 답도 실패한다 */
    const cutReview = async () => {
      const made = await make()
      await made.chats.appSubmit(made.kid.id, { title: '고침', body: '' })
      let fail!: (e: Error) => void
      gate = new Promise<void>((_, no) => { fail = no })
      await made.chats.startReview({ id: made.kid.id, focus: '권한', hold: true })
      await expect(made.chats.appMerge(made.kid.id)).rejects.toThrow(/보류|holds/)
      const close = async (c = made.chats) => { c.stopAll(); fail(new Error('killed')); await new Promise((r) => setTimeout(r, 20)); gate = Promise.resolve() }
      return { ...made, close }
    }
    const saved = (dir: string, id: string) => (JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')) as Stored).review

    it('보류는 켜자마자 이어지고, 검토는 같은 볼 곳으로 저절로 다시 돌아 결과를 중앙에 알린다', async () => {
      const { kid, close, again, dir } = await cutReview()
      await close()
      expect(saved(dir, kid.id)).toEqual({ hold: expect.any(String), blocked: true, focus: '권한' })
      expect(centralPrompts().at(-1)).not.toContain('deep review failed')
      const next = again()
      await expect(next.appMerge(kid.id)).rejects.toThrow(/보류|holds/)
      asked.length = 0
      next.resumeRestarted()
      await expect(next.appMerge(kid.id)).rejects.toThrow(/보류|holds/)
      await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('app_merge again'))
      expect(asked[0]).toContain('Look especially at: 권한')
      expect(saved(dir, kid.id)).toBeUndefined()
      next.stopAll()
    })

    it('잇달아 끊기면 다시 돌리지 않고 중앙에 실패로 알리고 보류를 푼다', async () => {
      const { kid, close, again, dir } = await cutReview()
      await close()
      const f = path.join(dir, `${kid.id}.json`), c = JSON.parse(fs.readFileSync(f, 'utf8')) as Stored
      fs.writeFileSync(f, JSON.stringify({ ...c, review: { ...c.review, cuts: 2 } }))
      asked.length = 0
      const next = again()
      next.resumeRestarted()
      await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('deep review failed'))
      expect(asked).toHaveLength(0)
      expect(saved(dir, kid.id)).toBeUndefined()
      expect((await next.appMerge(kid.id)).number).toBe(234)
      next.stopAll()
    })

    // 아래는 #1939 독립 검토의 지적
    it.each([
      ['바뀐 코드를 읽지 못함', async (): Promise<FileDiff[]> => { throw new Error('git killed') }],
      ['바뀐 코드가 없음', async (): Promise<FileDiff[]> => []],
    ])('닫히는 중에 시작하지 못한 검토도 파일에 남는다. 닫히는 중이 아니면 지운다: %s', async (_n, end) => {
      const { chats, kid, dir, app } = await make()
      let go = () => {}
      app.diff = async () => { await new Promise<void>((r) => { go = r }); return end() }
      for (const closing of [false, true]) {
        const started = chats.startReview({ id: kid.id, hold: true })
        const refused = expect(started).rejects.toThrow()
        await vi.waitFor(() => expect(saved(dir, kid.id)).toBeDefined())
        await new Promise((r) => setTimeout(r, 5))
        if (closing) chats.stopAll()
        go()
        await refused
        expect(saved(dir, kid.id)).toEqual(closing ? { hold: expect.any(String) } : undefined)
      }
    })

    it('닫히는 중에 온 읽지 못한 답은 결과로 치지 않고, 다시 켜진 뒤 다시 돌린다', async () => {
      const { chats, kid, again, dir } = await make()
      let open = () => {}
      gate = new Promise<void>((r) => { open = r })
      answers = ['잘린 답']
      await chats.startReview({ id: kid.id, hold: true })
      await vi.waitFor(() => expect(asked).toHaveLength(1))
      chats.stopAll(); open()
      await new Promise((r) => setTimeout(r, 20))
      expect(saved(dir, kid.id)).toEqual({ hold: expect.any(String) })
      const next = again()
      next.resumeRestarted()
      await vi.waitFor(() => expect(asked).toHaveLength(2))
      await vi.waitFor(() => expect(saved(dir, kid.id)).toBeUndefined())
      expect(centralPrompts().at(-1)).not.toContain('verdict could not be read')
      next.stopAll()
    })

    it('중앙이 푼 보류는 다시 켜도 풀린 채이고, 다시 건 보류는 까닭이 그대로다', async () => {
      const { chats, kid, close, again, dir } = await cutReview()
      chats.hold(kid.id, false)
      expect(saved(dir, kid.id)).toEqual({ blocked: true, focus: '권한' })
      const free = again()
      expect((await free.appMerge(kid.id)).number).toBe(234)
      free.stopAll()
      chats.hold(kid.id, true, '지우기 확인') // 앞의 앱이 다시 쓴다: 합치기 전의 파일로 돌아간다
      await close()
      const next = again()
      await expect(next.appMerge(kid.id)).rejects.toThrow('지우기 확인')
      next.stopAll()
    })

    it('다시 켠 뒤 시작하지 못하면 보류를 풀고 중앙에 실패로 알린다', async () => {
      const { kid, close, again, dir, app } = await cutReview()
      await close()
      app.diff = async () => { throw new Error('작업 폴더 없음') }
      const next = again()
      next.resumeRestarted()
      await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('deep review failed: 작업 폴더 없음'))
      expect(saved(dir, kid.id)).toBeUndefined()
      expect((await next.appMerge(kid.id)).number).toBe(234)
      next.stopAll()
    })

    it('보관한 대화의 끊긴 검토도 보류를 잇고 다시 돌아, 보관한 채로도 결과가 중앙에 간다', async () => {
      const { chats, kid, close, again, dir } = await cutReview()
      chats.archive(kid.id, true)
      await close()
      const next = again()
      await expect(next.appMerge(kid.id)).rejects.toThrow(/보류|holds/)
      answers = ['버그 · 심각 · a.ts:1 · 큰 것\n판정 · KEY · 심각 1', '버그 · 심각 · a.ts:1 · 큰 것\n판정 · KEY · 심각 1']
      next.resumeRestarted()
      await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('큰 것'))
      expect(centralPrompts().at(-1)).toContain('chat_unarchive')
      expect(next.get(kid.id).archived).toBe(true)
      expect(saved(dir, kid.id)).toBeUndefined()
      next.stopAll()
    })

    it('아직 보내지 않은 검토 결과는 중앙이 그 대화를 닫아도 간다', async () => {
      const { chats, kid } = await make()
      chats.wakeMs = 100
      answers = ['버그 · 심각 · a.ts:1 · 큰 것\n판정 · KEY · 심각 1', '버그 · 심각 · a.ts:1 · 큰 것\n판정 · KEY · 심각 1']
      await chats.startReview({ id: kid.id })
      const w = (chats as unknown as { w(): { events: Map<string, Wake[]> } }).w()
      await vi.waitFor(() => expect(w.events.get(kid.id)?.some((e) => e.kind === 'review')).toBe(true), { interval: 5 })
      chats.closeKid(kid.id, '끝')
      await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('큰 것'))
      chats.stopAll()
    })

    it('보관한 대화의 보내지 못한 검토 결과도 다시 켜진 뒤 중앙에 간다. 다른 알림은 전처럼 버린다', () => {
      const w = { events: new Map<string, Wake[]>() }
      restoreWakes(w, { a: [{ kind: 'end' }, { kind: 'review', log: 'x' }], b: [{ kind: 'end' }] }, () => false)
      expect([...w.events]).toEqual([['a', [{ kind: 'review', log: 'x' }]]])
    })

    it('그새 합친 PR의 검토는 다시 돌리지 않는다', async () => {
      const { kid, close, again, dir } = await cutReview()
      await close()
      const f = path.join(dir, `${kid.id}.json`), c = JSON.parse(fs.readFileSync(f, 'utf8')) as Stored
      fs.writeFileSync(f, JSON.stringify({ ...c, merged: 'abc' }))
      asked.length = 0
      const next = again()
      next.resumeRestarted()
      await new Promise((r) => setTimeout(r, 50))
      expect(asked).toHaveLength(0)
      expect(saved(dir, kid.id)).toBeUndefined()
      next.stopAll()
    })
  })
})
