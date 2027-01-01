// 목표와 그 명세들을 묶어 한 번에 승인하기 (명세 143 PR 2: C2의 승인 · C3 · C14)
import { compareDoc, comparedSum, readSpecDoc } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSeen } from './appDocsBundle.js'
import { DAY, fixture, type Fixture } from './appDocsWrite.fixture.js'
import { entrustRows } from './entrustPick.js'

vi.setConfig({ testTimeout: 30_000 })
const GOAL = '.agents/goals/2026-12-29-lists.md', OLD = '.agents/goals/archive/2026-11-10-folders.md', S = (n: number) => `.agents/specs/${n}-s.md`
const goalText = (conds = '- G1. 1초 안에 열린다 (측정)\n- G2. 표로 받는다 (시험)', why = '자주 연다.') => `---\narea: [가]\nstatus: 승인 기다림\n---\n# 목록\n\n**목표.** 바로 열린다.\n\n**배경.** 4초 걸렸다.\n\n**이유.** ${why}\n\n**고르지 않은 방향.** 폴더로 나누기\n\n**다시 볼 때.** 만 장일 때.\n\n**이룬 것으로 볼 조건.**\n${conds}\n\n**하지 않을 것.**\n- 모양은 그대로 둔다.\n\n**승인.**\n\n승인 전.\n`
const spec = (n: number, meets: string, o: { ask?: string; units?: string; goal?: string } = {}) => {
  const text = `---\narea: [가]\ngoal: ${o.goal ?? '2026-12-29-lists'}\nmeets: ${meets}\nstatus: 승인 기다림\n---\n# ${n} 명세\n\n**내가 읽을 것.**\n- **변경.** 하나.\n- **정할 것.** 없음.\n- **위험.** 없음.\n- **확인할 것.** 없음.\n\n**목표.** 첫 문장.\n\n**완료 조건.**\n- C1. 하나 (시험)\n${o.ask ? `\n**정할 것.**\n- Q1. ${o.ask}\n` : ''}\n**바꿀 것.**\n${o.units ?? '- PR 1: 첫 조각'}\n\n**하지 않을 것.**\n- 다른 화면은 두기\n\n**건드릴 영역.** \`src/${n}.ts\`\n\n**승인.**\n\n승인 전.\n`
  return compareDoc(text, `견줌: 2026-12-24 · ${'b'.repeat(40)} · 글 \`${comparedSum(text)}\` · 맞음`)
}
const ended = '---\narea: [가]\n---\n# 폴더\n\n**목표.** 나눈다.\n\n**바꾼 이유.** 다시 커졌다.\n\n끝: 2026-11-20 · 그만둠\n'
const NONE = 'MISSING: 없음\nCONFLICT: 없음\nSIMILAR: 없음\nEND OF ANSWER'
let f: Fixture, a: ReturnType<Fixture['start']>
const open = (files: Record<string, string> = {}) => { f = fixture({ [GOAL]: goalText(), [OLD]: ended, [S(11)]: spec(11, 'G1'), [S(12)]: spec(12, 'G2'), ...files }); a = f.start() }
beforeEach(() => open())
afterEach(async () => { await a.writer.idle(); f.clean() })
const settle = async () => { await a.writer.pump(); await a.writer.idle() }
const look = async (said = NONE) => { const r = await a.checker.start({ kind: 'bundle', path: GOAL }); f.answer(r.chat!, said); await a.checker.collect(); return a.checker.bundle(GOAL) }
const reopen = async (files: Record<string, string>) => { await a.writer.idle(); f.clean(); open(files); return a.checker.bundle(GOAL) }

describe('묶을 것', () => {
  it('조건마다 채우는 명세와, 할 명세의 조각 · 영역, 목표와 명세가 하지 않을 것을 준다. 다른 목표의 명세는 넣지 않는다', async () => {
    const b = await reopen({ [S(13)]: spec(13, 'G1', { goal: '없음' }) })
    expect(b).toMatchObject({ why: [], approved: false, seen: { state: 'none' }, conditions: [{ id: 'G1', how: '측정', by: [{ path: S(11) }] }, { id: 'G2', by: [{ path: S(12) }] }], specs: [{ path: S(11), units: 1, files: 1 }, { path: S(12) }] })
    expect(b.reasons.map((x) => x.text)).toEqual(['4초 걸렸다.', '자주 연다.', '폴더로 나누기', '만 장일 때.'])
    expect(b.not).toEqual([{ text: '모양은 그대로 둔다.', from: GOAL }, { text: '다른 화면은 두기', from: S(11) }, { text: '다른 화면은 두기', from: S(12) }])
  })
  it.each([
    ['채우는 명세가 없는 조건', { [S(12)]: spec(12, 'G1') }, '채우는 명세가 없는 조건: G2'],
    ['빈 칸이 있는 목표', { [GOAL]: goalText(undefined, '') }, '목표의 빈 칸: 이유'],
    ['번호 없는 조건', { [GOAL]: goalText('- G1. 하나\n- G2. 둘\n- 셋') }, '조건으로 읽지 못한 줄'],
    ['답하지 않은 물음', { [S(12)]: spec(12, 'G2', { ask: '무엇으로?' }) }, '답하지 않은 물음'],
    ['조각이 없는 명세', { [S(12)]: spec(12, 'G2', { units: '하나씩 한다.' }) }, '조각이 적혀 있지 않습니다'],
    ['아직 견주지 않은 명세', { [S(12)]: spec(12, 'G2').replace(/^견줌: .*$/m, '') }, '아직 승인을 청하지 않았습니다'],
  ])('승인할 수 없는 까닭을 말하고, 보게 하지도 승인하지도 않는다: %s', async (_n, files, why) => {
    const b = await reopen(files as Record<string, string>)
    expect(b.why.join()).toContain(why)
    await expect(a.checker.start({ kind: 'bundle', path: GOAL })).rejects.toThrow(why)
    await expect(a.checker.approveBundle(GOAL, b.key)).rejects.toThrow(why)
    expect(f.made).toHaveLength(0)
  })
})

describe('다른 에이전트가 보는 것 (C14)', () => {
  it('읽기만인 대화에 목표 · 명세 · 끝난 목표를 주고, 닮은 지난 목표를 그때의 이유와 함께 보인다', async () => {
    const b = await look(`먼저 읽었다.\nMISSING: G2 받은 표를 여는 일이 없다\nCONFLICT: 없음\nSIMILAR: ${OLD} — 폴더 하나가 다시 커져 그만두었다. 이번에는 나누지 않는다\nEND OF ANSWER`)
    expect(f.made[0]).toMatchObject({ write: 'read' })
    for (const p of [GOAL, S(11), S(12), OLD]) expect(f.made[0]!.text).toContain(p)
    expect(b.seen).toMatchObject({ state: 'done', missing: ['G2 받은 표를 여는 일이 없다'], conflict: [], similar: [{ path: OLD, text: '폴더 하나가 다시 커져 그만두었다. 이번에는 나누지 않는다' }] })
  })
  it('셋 가운데 하나라도 말하지 않은 답은 「없음」이 아니라 실패다. 다시 시킬 수 있다', async () => {
    expect(readSeen('MISSING: 없음\nCONFLICT: 없음')).toBeNull()
    expect(readSeen('MISSING:\nCONFLICT: 없음\nSIMILAR: 없음\nEND OF ANSWER')).toBeNull()
    // 줄을 나누어 적은 것도 찾은 것이다
    expect(readSeen('**MISSING:**\n- G2 여는 일이 없다\n**CONFLICT:** 없음\n- 11과 12가 같은 칸을 다르게 고친다\nSIMILAR: 없음.\nEND OF ANSWER')).toEqual({ missing: ['G2 여는 일이 없다'], conflict: ['11과 12가 같은 칸을 다르게 고친다'], similar: [] })
    const b = await look('MISSING: 없음\nCONFLICT: 없음\nEND OF ANSWER')
    expect(b.seen.state).toBe('failed')
    await expect(a.checker.approveBundle(GOAL, b.key)).rejects.toThrow('아직 다 보지 않았습니다')
    expect((await look()).seen).toMatchObject({ state: 'done', missing: [], conflict: [], similar: [] })
    // 같은 글을 이미 보았으면 대화를 또 열지 않는다
    await a.checker.start({ kind: 'bundle', path: GOAL }); expect(f.made).toHaveLength(2)
  })
})

describe('한 번에 승인하기', () => {
  it('목표와 명세를 PR 하나로 승인하고, 합친 뒤 모두 승인한 그대로다', async () => {
    const b = await look()
    expect((await a.checker.approveBundle(GOAL, b.key)).write).toMatchObject({ did: ['approve'], files: [GOAL, S(11), S(12)] })
    await settle(); await settle()
    expect(f.st.prs).toHaveLength(1)
    for (const p of [GOAL, S(11), S(12)]) {
      expect(f.st.prs[0]!.body).toContain(`사용자가 승인한 칸: \`${p}\``)
      expect(f.onMain(p)).toContain(`${DAY} 앱에서 「승인」 단추를 누름`)
      expect((await a.docs.now(p))!.doc!.spec).toMatchObject({ approved: true, changedSections: [], state: '승인함' })
    }
    // 승인하며 적은 줄은 본 것을 바꾸지 않는다. 다시 눌러도 또 적지 않는다
    const again = await a.checker.bundle(GOAL)
    expect(again).toMatchObject({ approved: true, key: b.key, seen: { state: 'done' } })
    expect(await a.checker.approveBundle(GOAL, b.key)).toEqual({ write: null, changed: null })
  })
  it('대화에서 말로 승인한 옛 목표는 다시 승인해 적는다: 그래야 뒤에 조건이 바뀐 것을 안다', async () => {
    const said = goalText().replace('status: 승인 기다림\n', '').replace('승인 전.', '승인. 2026-12-13, 사용자: 「승인」')
    expect((await reopen({ [GOAL]: said })).approved).toBe(false)
    const b = await look()
    expect((await a.checker.approveBundle(GOAL, b.key)).write!.files).toEqual([GOAL, S(11), S(12)])
    await settle(); await settle()
    expect(await a.checker.bundle(GOAL)).toMatchObject({ approved: true, key: b.key })
    f.mainChanged(GOAL, f.onMain(GOAL).replace('1초', '5초')); f.g(f.root, 'fetch', '-q', 'origin')
    expect((await a.docs.now(GOAL))!.doc!.spec!.changedSections).not.toEqual([])
  })
  it('화면을 연 뒤 어느 조건을 채우는지나 영역이 바뀌어도 승인하지 않는다', async () => {
    const b = await look()
    f.mainChanged(S(12), spec(12, 'G1, G2')); f.g(f.root, 'fetch', '-q', 'origin')
    await expect(a.checker.approveBundle(GOAL, b.key)).rejects.toThrow('글이 바뀌어')
  })
  it('화면을 연 뒤 PR 나눔이나 목표의 까닭이 바뀌어도 승인하지 않는다. 뒤에 적는 PR 번호는 바뀐 것이 아니다', async () => {
    await reopen({ [S(12)]: spec(12, 'G2', { units: '- PR 1(첫 조각): 표를 만든다' }) })
    const b = await look(), put = (p: string, text: string) => { f.mainChanged(p, text); f.g(f.root, 'fetch', '-q', 'origin') }, key = async () => (await a.checker.bundle(GOAL)).key
    put(S(12), spec(12, 'G2', { units: '- PR 1(첫 조각): #9. 표를 만든다' }))
    expect(await key()).toBe(b.key)
    // 할 일의 글이 가리키는 번호와, 화면의 한 줄에서 잘리는 뒷글은 승인한 글이다
    const keyOf = async (plan: string) => { put(S(12), spec(12, 'G2', { units: `- PR 1(첫 조각): ${plan}` })); return key() }, long = '긴 글 '.repeat(60)
    for (const [x, y] of [['#12를 고친다', '#99를 고친다'], ['#12 뒤에 고친다', '#99 뒤에 고친다'], ['표를 만든다 (#12)', '표를 만든다 (#99)'], [`${long}하나`, `${long}둘`]] as const) expect(await keyOf(x), x).not.toBe(await keyOf(y))
    put(S(12), spec(12, 'G2', { units: '- PR 1(첫 조각): 표를 만든다\n- PR 2(둘째 조각): 옛 표를 지운다' }))
    await expect(a.checker.approveBundle(GOAL, b.key)).rejects.toThrow('글이 바뀌어')
    put(S(12), spec(12, 'G2', { units: '- PR 1(첫 조각): 표를 만든다' }))
    expect(await key()).toBe(b.key)
    put(GOAL, goalText(undefined, '다른 까닭.'))
    await expect(a.checker.approveBundle(GOAL, b.key)).rejects.toThrow('글이 바뀌어')
  })
  it('이미 승인한 명세는 두고 나머지만 승인한다', async () => {
    await a.writer.do({ op: 'approve', path: S(11), hash: await f.hash(a.docs, S(11)) }); await settle(); await settle()
    const b = await look()
    expect((await a.checker.approveBundle(GOAL, b.key)).write!.files).toEqual([GOAL, S(12)])
  })
  it('화면을 연 뒤 명세 하나가 바뀌었으면 아무것도 승인하지 않는다', async () => {
    const b = await look()
    f.mainChanged(S(12), spec(12, 'G2').replace('C1. 하나', 'C1. 둘')); f.g(f.root, 'fetch', '-q', 'origin')
    await expect(a.checker.approveBundle(GOAL, b.key)).rejects.toThrow()
    await settle(); expect(f.st.prs).toHaveLength(0)
  })
  it('명세를 맡은 대화의 PR이 그 글을 고치고 있으면 승인하지 않고 까닭을 말한다', async () => {
    const b = await look(), was = a.docs.prsOn
    f.claims.push(f.claim({ id: 'c1', pr: 50, spec: S(11) })); a.docs.prsOn = async (p) => (p === S(11) ? [{ number: 50, branch: 'x', title: '' }] : was(p))
    await expect(a.checker.approveBundle(GOAL, b.key)).rejects.toThrow('열려 있습니다')
    await settle(); expect(f.st.prs).toHaveLength(0)
  })
})

describe('승인한 뒤 바뀌면 그 일만 멈춘다 (C3)', () => {
  const rows = async () => { const { docs, writes } = await a.docs.list(); return entrustRows([S(11), S(12)], { docs, writes, past: new Map(), overlaps: () => ({ mine: [], rows: [] }) }).map((r) => [r.state, r.why] as const) }
  const approve = async () => { const b = await look(); await a.checker.approveBundle(GOAL, b.key) }
  it('승인이 main에 합쳐질 때까지 기다렸다가, 묻지 않고 차례로 할 수 있다', async () => {
    f.st.checks = 'PENDING'; await approve(); await settle()
    expect((await rows()).map((r) => r[0])).toEqual(['wait', 'wait'])
    f.st.checks = 'SUCCESS'; f.st.later = 60_000; await settle(); await settle()
    expect((await rows()).map((r) => r[0])).toEqual(['ready', 'ready'])
  })
  it('먼저 승인한 명세도 목표의 승인이 main에 합쳐질 때까지 기다린다', async () => {
    await a.writer.do({ op: 'approve', path: S(11), hash: await f.hash(a.docs, S(11)) }); await settle(); await settle()
    f.st.checks = 'PENDING'; await approve(); await settle()
    expect((await rows()).map((r) => r[0])).toEqual(['wait', 'wait'])
  })
  it('목표의 조건을 바꾸면 그 조건을 채우는 명세들이 멈추고, 명세의 칸을 바꾸면 그 명세만 멈춘다', async () => {
    await approve(); await settle(); await settle()
    const goal = f.onMain(GOAL), one = f.onMain(S(11))
    f.mainChanged(S(11), one.replace('C1. 하나', 'C1. 둘')); f.g(f.root, 'fetch', '-q', 'origin')
    expect((await rows()).map((r) => r[0])).toEqual(['stop', 'ready'])
    f.mainChanged(S(11), one); f.mainChanged(GOAL, goal.replace('1초', '5초')); f.g(f.root, 'fetch', '-q', 'origin')
    expect(await rows()).toEqual([['stop', expect.stringContaining('목표가 승인한 뒤 바뀌어')], ['stop', expect.stringContaining('목표가 승인한 뒤 바뀌어')]])
    expect((await a.docs.now(GOAL))!.doc!.spec!.state).toBe('승인 기다림')
  })
  it('목표의 승인을 취소하거나, 고치며 승인 줄을 지우거나, 목표를 끝내도 그 명세들이 멈춘다', async () => {
    await approve(); await settle(); await settle()
    const goal = f.onMain(GOAL), all = async (why: string) => expect(await rows()).toEqual([['stop', expect.stringContaining(why)], ['stop', expect.stringContaining(why)]])
    f.mainChanged(GOAL, goalText('- G1. 5초 안에 열린다 (측정)\n- G2. 표로 받는다 (시험)')); f.g(f.root, 'fetch', '-q', 'origin')
    await all('승인되어 있지 않습니다')
    f.mainChanged(GOAL, goal); f.g(f.root, 'fetch', '-q', 'origin')
    expect((await rows()).map((r) => r[0])).toEqual(['ready', 'ready'])
    await a.writer.do({ op: 'cancel', path: GOAL, hash: await f.hash(a.docs, GOAL) })
    await all('승인되어 있지 않습니다')
  })
  it('배경과 이유, 첫머리의 글도 승인한 글이고, 끝에 적는 줄은 아니다', () => {
    const was = goalText(), changed = (text: string) => readSpecDoc(text.replace('승인 전.', '2026-12-29, 사용자').replace('status: 승인 기다림\n', ''), { file: GOAL, approvedText: was }).changedSections
    expect(changed(was)).toEqual([])
    expect(changed(was.replace('4초', '1초'))).not.toEqual([])
    expect(changed(was.replace('# 목록\n', '# 목록\n\n새 글이다.\n'))).not.toEqual([])
    expect(changed(was.replace(/\*\*이룬 것으로 볼 조건\.\*\*[\s\S]*?(?=\*\*하지)/, ''))).not.toEqual([])
    expect(changed(`${was}\n끝: 2026-12-30 · 이룸\n`)).toEqual([])
  })
})
