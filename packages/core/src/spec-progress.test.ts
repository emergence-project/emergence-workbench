// 승인한 명세의 진행과 판단 (명세 133 C16 · C50)
import { describe, expect, it } from 'vitest'
import { approvalMarks, specLines, specPrs, type SpecPr } from './spec-doc.mjs'
import { asksWhole, branchAsks, branchOnly, changeJudgment, joinJudged, judgedIn, judgedLines, linkSpecPrs, lostJudgments, nameStatus, prDid, progressNow, prUnits, readJudged, sameChanges, specJudgments, specProgress, writtenUnits } from './spec-progress.mjs'

const file = '.agents/specs/200-sample.md', other = '.agents/specs/12-x.md'
const doc = (o: { ask?: string; judge?: string } = {}) => `---
area: 가
---
# 200 보기

**방법.**
- PR 1: 첫 조각. 자세한 글.
- **PR 2a: 둘째 조각.** 글
- PR 2b (셋째 조각): 글

**정할 것.**
${o.ask ?? '없음.'}

**판단.**
${o.judge ?? '없음.'}

**하지 않을 것.**
- PR 9는 하지 않는다.

**건드릴 영역.**
- PR 1: 고위험 \`apps/a.ts\`
- PR 3: \`apps/b.ts\`
- PR 2 · 3에 적은 글은 옮기지 않는다.

**승인.** 2026-12-20 사용자: 「승인」
`
const pr = (p: Partial<SpecPr>): SpecPr => ({ number: 7, branch: 'x', state: 'open', files: ['apps/a.ts'], ...p })
const JUDGE = '- J1. 결정 D1과 부딪힘\n  - 판단: 옛 모양을 쓴다.\n  - 근거: [결정 기록](../decisions.md)\n- J2. 둘째'

describe('진행 (C16)', () => {
  it('글에 적힌 단위: 「하지 않을 것」과 여럿을 묶은 줄은 빼고, 파일 목록은 이름으로 쓰지 않는다', () => {
    expect(writtenUnits(doc())).toEqual([{ id: '1', name: '첫 조각', plan: '자세한 글.', prs: [] }, { id: '2a', name: '둘째 조각', plan: '글', prs: [] }, { id: '2b', name: '셋째 조각', plan: '글', prs: [] }, { id: '3', name: null, plan: null, prs: [] }])
  })
  it('PR이 단위를 적지 않았으면 명세의 줄에 적힌 PR 번호로 안다', () => {
    const prs = [pr({ number: 5, state: 'merged', title: '하나 (#5)', files: [file, 'apps/a.ts'] })]
    expect(specProgress('- PR 1 (첫째): 글\n- PR 2 (둘째): 글\n\n**결과.**\n- PR 2(둘째): #5. 끝', { file, prs }).map((r) => [r.units[0], r.state])).toEqual([['1', 'wait'], ['2', 'merged']])
  })
  it('명세의 단위 줄에 적힌 합친 PR은 커밋이 그 명세를 말하지 않아도 잇는다. 날짜와 코드 파일은 그대로 본다', () => {
    const text = `- PR 1(하나): #5\n- PR 1(하나): #6\n- PR 2(둘): #7`, files = ['apps/a.ts']
    const prs = linkSpecPrs([5, 6, 7, 8].map((number) => pr({ number, state: 'merged', title: `일 (#${number})`, date: number === 6 ? '2026-12-19' : '2026-12-21', files: number === 7 ? [file] : files })), [file, other], new Map([[file, text]]))
    expect(specPrs(file, prs, '2026-12-20').map((p) => p.number)).toEqual([5])
    expect(specPrs(other, prs)).toEqual([])
    expect(linkSpecPrs([pr({ number: 5 })], [file], new Map([[file, text]]))[0]!.specs).toBeUndefined()
  })
  it('합침의 수는 그 명세의 합친 PR 수와 같고, PR이 없는 단위는 기다림이다', () => {
    const prs = linkSpecPrs([
      pr({ number: 5, state: 'merged', title: '하나 (명세 200 PR 1) (#5)', date: '2026-12-21' }),
      pr({ number: 6, state: 'merged', title: '둘과 셋 (#6)', date: '2026-12-22', files: [file, 'apps/a.ts'], body: '* a (spec 200, PR 2a)\n* b (spec 200, PR 2b)\n* c (spec 12, PR 1)' }),
      pr({ number: 8, state: 'merged', title: '단위 없음 (#8)', date: '2026-12-22', files: [file, 'apps/a.ts'] }),
      pr({ number: 9, body: `명세: ${file} · PR 3` }),
      pr({ number: 10, state: 'merged', title: '남의 것 (#10)', body: 'Spec: .agents/specs/12-x.md, PR 1' }),
      pr({ number: 11, trusted: false, body: `명세: ${file} · PR 1` }),
    ], [file, other])
    const rows = specProgress(doc(), { file, prs, approvedOn: '2026-12-20' })
    // #6은 PR 2a 위에 쌓은 브랜치다: 커밋 글의 마지막 단위만 그 PR의 것이다
    expect(rows.map((r) => [r.pr, r.state, r.units])).toEqual([[5, 'merged', ['1']], [null, 'wait', ['2a']], [6, 'merged', ['2b']], [9, 'open', ['3']], [8, 'merged', []]])
    expect(rows.filter((r) => r.state === 'merged')).toHaveLength(specPrs(file, prs, '2026-12-20').filter((p) => p.state === 'merged').length)
    expect(rows[0]).toMatchObject({ name: '첫 조각', title: '하나' })
    const none = specProgress(doc(), { file, prs: [] })
    expect(none.map((r) => r.state)).toEqual(['wait', 'wait', 'wait', 'wait'])
    expect(specProgress(doc(), { file, prs: [], left: false })).toEqual([])
  })
  it('합친 커밋의 글에서는 제목이나 줄 끝의 괄호와 줄 머리의 꼴만 읽고, 문장 속의 말은 잇지 않는다', () => {
    const units = (body: string, title = '일 (#7)') => { const p = linkSpecPrs([pr({ state: 'merged', title, body, files: [file, 'apps/a.ts'] })], [file])[0]!; return [p.specs ?? [], prUnits(p, file)] }
    for (const said of ['* 하나 (spec 200, PR 3)', '하나 (명세 200 PR 3).', 'Spec 200, PR 3. 글', '* Spec 200 PR 3 (C1), 글', `Spec: ${file}, PR 3 (서버만).`]) expect(units(said), said).toEqual([[file], ['3']])
    expect(units('', '하나 (명세 200, PR 3) (#7)')).toEqual([[file], ['3']])
    expect(units('', '명세 200 PR 3: 하나 (#7)')[1]).toEqual(['3'])
    for (const said of ['소개: 나중에 — 명세 200 PR 3 뒤에 고친다', '절은 #1(명세 200 PR 3) 뒤에 고친다', '절은 #1(명세 200 PR 3)', 'still resolve by file name (spec 200 PR 3), so skip', 'Since spec 200 PR 3 (#1) a new id', 'spec 200 PR 3 (#1) changed the id', '명세 200 PR 3의 빈칸']) expect(units(said), said).toEqual([[], []])
  })
  it('PR 하나는 단위 하나다: `명세:` 줄은 첫 단위, 제목이 말하면 제목, 아니면 커밋 글의 마지막 단위', () => {
    expect(prUnits(pr({ body: `명세: ${file} · PR 2b (PR 2a 위에 쌓음)` }), file)).toEqual(['2b'])
    expect(prUnits(pr({ state: 'merged', files: [file], title: '하나', body: '* a (spec 200, PR 1)\n* b (spec 200, PR 2a)\n* c (spec 12, PR 9)' }), file)).toEqual(['2a'])
    expect(prUnits(pr({ state: 'merged', title: '하나 (명세 200 PR 1) (#7)', body: '* b (spec 200, PR 2a)' }), file)).toEqual(['1'])
  })
  it('합친 PR은 `명세:` 줄이 있어도 승인한 날보다 먼저 합쳤거나 코드를 고치지 않았으면 세지 않는다', () => {
    const line = `명세: ${file} · PR 1`, numbers = (...prs: SpecPr[]) => specPrs(file, linkSpecPrs(prs, [file]), '2026-12-20').map((p) => p.number)
    expect(numbers(pr({ number: 1, state: 'merged', date: '2026-12-19', body: line }), pr({ number: 2, state: 'merged', date: '2026-12-21', body: line, files: [file] }), pr({ number: 3, state: 'merged', date: '2026-12-21', body: line, files: [file, 'apps/a.ts'] }), pr({ number: 4, body: line, files: [] }))).toEqual([3, 4])
  })
  it('합친 커밋의 본문은 그 PR이 명세 파일을 고쳤거나 명세의 단위 줄에 번호가 있을 때만 근거다: 앞 커밋의 줄이 뭉친 커밋에 실려 온다', () => {
    const merged = (o: Partial<SpecPr> = {}) => pr({ number: 5, state: 'merged', title: '다른 일 (#5)', date: '2026-12-21', body: '* 앞 조각 (spec 200, PR 1)', ...o })
    const of = (p: SpecPr, text = doc()) => { const prs = linkSpecPrs([p], [file, other], new Map([[file, text]])); return specProgress(text, { file, prs, left: false }).map((r) => r.units) }
    expect(of(merged())).toEqual([])
    expect(of(merged({ body: `명세: ${file} · PR 1` }))).toEqual([])
    expect(of(merged({ title: '하나 (명세 200 PR 2a) (#5)' }))).toEqual([['2a']])
    expect(of(merged({ files: [file, 'apps/a.ts'] }))).toEqual([['1']])
    expect(of(merged(), doc().replace('- PR 1: 첫 조각.', '- PR 1(첫 조각): #5.'))).toEqual([['1']])
  })
  it('다른 명세 파일을 새로 더한 PR은 이 명세의 일이 아니다. 제목이나 `명세:` 줄이 이 명세를 말하면 센다', () => {
    const of = (o: Partial<SpecPr>) => specPrs(file, linkSpecPrs([pr({ files: [file, other, 'apps/a.ts'], ...o })], [file, ...(o.state === 'merged' ? [other] : [])])).length
    expect(nameStatus(`M\t${file}\nA\t${other}\nR100\tapps/x.ts\tapps/a.ts\n`)).toEqual({ files: [file, other, 'apps/a.ts'], adds: [other] })
    expect(of({ state: 'merged', adds: [other] })).toBe(0)
    expect(of({ state: 'merged', adds: [file] })).toBe(1)
    expect(of({ state: 'merged', adds: ['.agents/specs/archive/12-x.md'] })).toBe(1)
    expect(of({ state: 'merged', adds: [other], title: '하나 (명세 200 PR 1) (#7)' })).toBe(1)
    // 열린 PR은 빼지 않는다: 이 명세의 글과 코드를 고치는 중인데 완료로 보이면 안 된다
    expect(of({})).toBe(1)
    expect(of({ body: `명세: ${file} · PR 1` })).toBe(1)
  })
  it('합친 PR은 제목이 말하는 명세와 단위가 본문의 `명세:` 줄보다 먼저다: 뭉친 커밋의 본문에는 앞 PR의 줄이 실려 온다', () => {
    const of = (state: SpecPr['state'], body: string) => { const p = linkSpecPrs([pr({ state, title: '하나 (명세 200 PR 2a) (#7)', files: [file, other, 'apps/a.ts'], body })], [file, other])[0]!; return [specPrs(file, [p]).length, specPrs(other, [p]).length, prUnits(p, file)] }
    expect(of('merged', `명세: ${other} · PR 1`)).toEqual([1, 0, ['2a']])
    expect(of('merged', `명세: ${file} · PR 1`)).toEqual([1, 0, ['2a']])
    expect(of('open', `명세: ${file} · PR 1`)).toEqual([1, 0, ['1']])
    expect(of('open', `명세: ${other} · PR 1`).slice(0, 2)).toEqual([0, 1])
  })
  it('단위 뒤에 「:」이나 「(이름)」이 오는 줄만 단위다', () => {
    expect(writtenUnits('- PR 1: 하나\n- PR 2 (둘): 글\n- PR 3(셋): #9\n- **PR 4: 넷.** 글\n- PR 5 뒤에 고친다\n- PR 6. 글\n- PR 7이 끝나면: 글').map((u) => [u.id, u.name])).toEqual([['1', '하나'], ['2', '둘'], ['3', '셋'], ['4', '넷']])
  })
  it('열린 PR의 설명이 말하는 다른 명세의 단위는 이 PR의 것이 아니다', () => {
    expect(prUnits(pr({ body: '명세 200 PR 2a 위에 쌓음' }), file)).toEqual([])
    expect(linkSpecPrs([pr({ body: 'spec 200, PR 2a 위에 쌓음' })], [file])[0]!.specs).toBeUndefined()
    expect(specLines('하나\n(spec 200, PR 1)\n둘')).toBe('(spec 200, PR 1)')
  })
  it('내 답을 기다림: 맡은 대화가 묻거나 답하지 않은 물음이 있을 때. 단위를 적은 물음은 그 단위만', () => {
    const rows = specProgress(doc(), { file, prs: linkSpecPrs([pr({ number: 1, body: `명세: ${file} · PR 1` }), pr({ number: 2, body: `명세: ${file} · PR 2a` })], [file]) })
    const now = (o: Parameters<typeof progressNow>[1]) => progressNow(rows, o).map((r) => r.state)
    expect(now({ waiting: new Set(), asks: [] })).toEqual(['open', 'open', 'wait', 'wait'])
    expect(now({ waiting: new Set([2]), asks: [] })).toEqual(['open', 'turn', 'wait', 'wait'])
    expect(now({ waiting: new Set(), asks: [{ text: 'PR 1에서 무엇으로 할까?', pr: null }] })).toEqual(['turn', 'open', 'wait', 'wait'])
    expect(now({ waiting: new Set(), asks: [{ text: '무엇으로 할까?', pr: 2 }] })).toEqual(['open', 'turn', 'wait', 'wait'])
    // main의 단위 없는 물음은 줄에 되풀이하지 않고 「진행」의 머리에 한 번 보인다
    const whole = [{ text: '무엇으로 할까?', pr: null }]
    expect(now({ waiting: new Set(), asks: whole })).toEqual(['open', 'open', 'wait', 'wait'])
    expect([whole, [{ text: 'PR 8에서 무엇으로 할까?', pr: null }], [{ text: 'PR 1에서 무엇으로 할까?', pr: null }], [{ text: '무엇으로 할까?', pr: 2 }]].map((a) => asksWhole(rows, a))).toEqual([true, true, false, false])
    // 가리킨 줄이 하는 중이 아니면(기다림 · 합침) 어느 줄도 바뀌지 않으니 머리에 보인다
    for (const q of [{ text: 'PR 3에서 무엇으로 할까?', pr: null }, { text: 'PR 3에서 무엇으로 할까?', pr: 2 }, { text: '무엇으로 할까?', pr: 77 }]) {
      expect(now({ waiting: new Set(), asks: [q] })).toEqual(['open', 'open', 'wait', 'wait'])
      expect(asksWhole(rows, [q])).toBe(true)
    }
    // 없는 단위를 말하는 물음은 그 물음이 적힌 PR의 것이다
    expect(now({ waiting: new Set(), asks: [{ text: 'PR 8에서 무엇으로 할까?', pr: 2 }] })).toEqual(['open', 'turn', 'wait', 'wait'])
  })
})

describe('판단 (C50)', () => {
  it('무엇이 부딪혔는지 · 판단 · 근거의 링크 · 사용자가 바꾼 말을 읽는다', () => {
    expect(specJudgments(doc({ judge: JUDGE }))).toEqual([
      { id: 'J1', text: '결정 D1과 부딪힘', decided: '옛 모양을 쓴다.', grounds: [{ name: '결정 기록', to: '../decisions.md' }], changed: [], mine: false },
      { id: 'J2', text: '둘째', decided: null, grounds: [], changed: [], mine: false },
    ])
    expect(specJudgments(doc())).toEqual([])
  })
  it('바꾸면 그 판단 아래에 한 줄만 늘고, 다시 바꾸면 앞의 말이 남는다', () => {
    const before = doc({ judge: JUDGE }), one = changeJudgment(before, 'J1', '2026-12-25', '새 모양을\n쓴다')!
    expect(one).toBe(before.replace('decisions.md)\n', 'decisions.md)\n  - 바꿈: 2026-12-25 · 새 모양을 쓴다\n'))
    const two = changeJudgment(one, 'J1', '2026-12-26', '둘 다 쓴다')!
    expect(specJudgments(two)[0]!.changed).toEqual([{ on: '2026-12-25', words: '새 모양을 쓴다' }, { on: '2026-12-26', words: '둘 다 쓴다' }])
    expect(changeJudgment(two, 'J1', '2026-12-26', '둘 다 쓴다')).toBe(two)
    expect(changeJudgment(before, 'J9', '2026-12-26', 'x')).toBeNull()
    expect(changeJudgment(before, 'J1', '2026-12-26', '  ')).toBeNull()
    expect(changeJudgment(before.replace(/\n/g, '\r\n'), 'J1', '2026-12-25', '새 모양을 쓴다')).toBe(one.replace(/\n/g, '\r\n'))
  })
  it('「바꿈」은 앱의 PR에 적은 기록과 맞을 때만 사용자의 말이다', () => {
    const before = doc({ judge: JUDGE }), after = changeJudgment(before, 'J1', '2026-12-25', '새 모양')!, title = '앱 문서: 「200 보기」 고침 (#9)'
    const mine = (text: string, ...messages: string[]) => specJudgments(text, readJudged(messages)(file)).map((j) => j.mine)
    const lines = judgedLines(file, judgedIn(before, after))
    expect(lines).toHaveLength(1)
    expect(mine(after)).toEqual([false, false])
    expect(mine(after, `${title}\n\n${lines[0]}`)).toEqual([true, false])
    // 앱이 연 PR이 아니거나, 사용자의 말이나 판단의 글이 그 뒤 바뀌었으면 세지 않는다
    expect(mine(after, `남의 PR (#10)\n\n${lines[0]}`)).toEqual([false, false])
    expect(mine(after.replace('새 모양', '큰 모양'), `${title}\n\n${lines[0]}`)).toEqual([false, false])
    expect(mine(after.replace('옛 모양을', '큰 모양을'), `${title}\n\n${lines[0]}`)).toEqual([false, false])
    // 이미 있던 「바꿈」은 이 저장이 적은 것이 아니다
    expect(judgedIn(after, after.replace('첫 조각', '새 조각'))).toEqual({})
    expect(judgedIn(after, changeJudgment(after, 'J2', '2026-12-25', '둘째도')!)).toEqual({ J2: { sum: expect.any(String), date: '2026-12-25' } })
  })
  it('기록은 모두 간직한다: 어느 하나와 맞으면 사용자의 말이고, 마지막에 정한 말이 글에 없으면 빠진 것이다. 사용자가 거둔 것은 빠진 것이 아니다', () => {
    const zero = doc({ judge: JUDGE }), one = changeJudgment(zero, 'J1', '2026-12-25', '새 모양')!, two = changeJudgment(one, 'J1', '2026-12-26', '둘 다')!
    const said = (...o: ReturnType<typeof judgedIn>[]) => readJudged(o.map((j) => `앱 문서: 「200 보기」 고침 (#9)\n\n${judgedLines(file, j).join('\n')}`))(file)
    const both = said(judgedIn(zero, one), judgedIn(one, two)), of = (text: string, on = both) => [specJudgments(text, on)[0]?.mine, lostJudgments(text, on)]
    expect(both).toEqual(joinJudged(judgedIn(zero, one), judgedIn(one, two)))
    expect(of(two)).toEqual([true, []])
    // 에이전트가 마지막 말을 지웠거나, 바꿨거나, 판단을 통째로 지웠다
    expect(of(one)).toEqual([false, ['J1']])
    expect(of(zero)).toEqual([false, ['J1']])
    expect(of(two.replace('둘 다', '하나만'))).toEqual([false, ['J1']])
    expect(of(doc())).toEqual([undefined, ['J1']])
    // 사용자의 말 뒤에 기록 없는 말이 붙었다: 사용자의 말은 글에 있다
    expect(of(changeJudgment(two, 'J1', '2026-12-27', '지어낸 말')!)).toEqual([false, []])
    // 사용자가 앞의 글로 되돌렸다
    expect(judgedIn(two, one)).toEqual({ J1: null })
    expect(of(one, said(judgedIn(zero, one), judgedIn(one, two), judgedIn(two, one, both)))).toEqual([true, []])
    expect(of(zero, said(judgedIn(zero, one), judgedIn(one, zero)))).toEqual([false, []])
    expect(judgedIn(one, doc())).toEqual({ J1: null })
  })
  it('사용자가 거둔 말을 에이전트가 같은 날짜 · 같은 말로 다시 적어도 사용자의 말이 아니다', () => {
    const zero = doc({ judge: JUDGE }), one = changeJudgment(zero, 'J1', '2026-12-25', '새 모양')!, two = changeJudgment(one, 'J1', '2026-12-26', '둘 다')!
    const a = judgedIn(zero, one), took = joinJudged(a, judgedIn(one, zero, a && joinJudged(a)))
    expect(specJudgments(one, took)[0]!.mine).toBe(false)
    // 그 위에 다르게 정했다가 되돌려도, 다시 살아난 에이전트의 줄은 사용자의 말이 되지 않는다
    const again = joinJudged(took, judgedIn(one, two, took))
    expect(specJudgments(two, again)[0]!.mine).toBe(true)
    for (const undone of [false, true]) expect(judgedIn(two, one, again, undone)).toEqual({ J1: null })
    // 사용자가 다시 적으면 사용자의 말이다
    expect(specJudgments(one, joinJudged(took, judgedIn(zero, one, took)))[0]!.mine).toBe(true)
  })
  it('되돌리기: 되살아난 말이 바로 앞의 기록과 같을 때만 다시 적고, 앞의 해시가 달라진 판단은 모두 거둔 것으로 적는다', () => {
    const zero = doc({ judge: JUDGE }), one = changeJudgment(zero, 'J1', '2026-12-25', '새 모양')!, two = changeJudgment(one, 'J1', '2026-12-26', '둘 다')!, three = changeJudgment(one, 'J1', '2026-12-27', '셋째')!
    const a = judgedIn(zero, one).J1!, b = judgedIn(one, two).J1!, c = judgedIn(one, three).J1!
    const back = (before: string, after: string, ...l: (typeof a | null)[]) => judgedIn(before, after, { J1: l }, true)
    expect(back(two, one, a, b)).toEqual({ J1: a })
    expect(back(two, one, b)).toEqual({ J1: null })
    // 둘째 말의 줄은 사라졌고 셋째를 되돌렸다: 첫째는 이미 다르게 정한 말이다
    expect(back(three, one, a, b, c)).toEqual({ J1: null })
    // 지운 것을 되돌리면 지우기 전의 기록이 돌아온다. 기록이 없던 말은 아니다
    expect(back(zero, one, a, null)).toEqual({ J1: a })
    expect(back(zero, one, null)).toEqual({ J1: null })
    expect(back(zero, one, a, null, null)).toEqual({ J1: null })
    expect(back(one, one, a)).toEqual({})
  })
  it('사용자가 자기 바꿈이 있는 판단의 글을 고쳐 저장하면 새 글의 해시로 다시 적는다. 기록이 없거나 맞지 않던 바꿈에는 아무 줄도 적지 않는다', () => {
    const zero = doc({ judge: JUDGE }), one = changeJudgment(zero, 'J1', '2026-12-25', '새 모양')!, had = joinJudged(judgedIn(zero, one))
    for (const next of [one.replace('옛 모양을', '큰 모양을'), one.replace('결정 D1과', '결정 D2와')]) {
      const now = judgedIn(one, next, had)
      expect(specJudgments(next, joinJudged(had, now))[0]!.mine).toBe(true)
      expect(judgedIn(one, next)).toEqual({})
      expect(judgedIn(one, next, { J1: [...had.J1!, null] })).toEqual({})
      expect(judgedIn(next, one, joinJudged(had, now), true)).toEqual(judgedIn(zero, one))
      // 에이전트가 먼저 그 글을 바꿔 기록과 맞지 않으면, 사용자가 이어 고쳐도 사용자의 말이 되지 않는다
      expect(judgedIn(next, next.replace('모양을 쓴다.', '모양만 쓴다.'), had)).toEqual({})
    }
  })
  it('에이전트가 적은 말과 같은 말을 같은 날 사용자가 다시 적으면 새로 적은 것이다', () => {
    const line = '\n  - 바꿈: 2026-12-25 · 새 모양', agent = changeJudgment(doc({ judge: JUDGE }), 'J1', '2026-12-25', '새 모양')!
    expect(judgedIn(agent, agent.replace(line, line + line), {})).toEqual({})
    const two = changeJudgment(agent, 'J1', '2026-12-25', '둘 다')!
    expect(judgedIn(two, changeJudgment(two, 'J1', '2026-12-25', '새 모양')!, {})).toEqual({ J1: { sum: expect.any(String), date: '2026-12-25' } })
  })
  it('말을 넘기지 않으면 「다르게 정함」만 적고, 맡은 대화가 적은 결과는 그 바로 위의 바꿈에 붙는다. 결과를 적어도 기록은 풀리지 않는다', () => {
    const zero = doc({ judge: JUDGE }), one = changeJudgment(zero, 'J1', '2026-12-31')!, line = '  - 바꿈: 2026-12-31 · 다르게 정함', had = joinJudged(judgedIn(zero, one))
    expect(one).toBe(zero.replace('decisions.md)\n', `decisions.md)\n${line}\n`))
    const told = one.replace(line, `${line}\n  - 결과: 새 모양을 쓴다.`), two = changeJudgment(told, 'J1', '2026-12-31')!
    expect(specJudgments(told, had)[0]).toMatchObject({ changed: [{ on: '2026-12-31', words: '다르게 정함', result: '새 모양을 쓴다.' }], mine: true })
    expect([sameChanges(one, told), approvalMarks(one) === approvalMarks(told), branchOnly(told, one, one).changed]).toEqual([true, true, []])
    expect(branchOnly(told.replace('옛 모양을', '큰 모양을'), one, one).changed).toEqual(['판단'])
    expect(branchOnly(told.replace('새 모양을 쓴다.', '큰 모양을 쓴다.'), told, told).changed).toEqual(['판단'])
    // 같은 날의 둘째 줄은 글자가 같아도 새로 적은 것이고, 되돌려도 첫 줄은 사용자의 것이다
    const both = joinJudged(had, judgedIn(told, two, had))
    expect(both.J1).toHaveLength(2)
    expect(specJudgments(told, joinJudged(both, judgedIn(two, told, both, true)))[0]!.mine).toBe(true)
    expect(judgedIn(told, zero, had, true)).toEqual({ J1: null })
    // 에이전트가 같은 줄을 앞이나 뒤에 더 적으면 사용자의 기록과 맞지 않는다. 되돌리기로 사용자의 것이 되지도 않는다
    for (const forged of [two, one.replace(line, `${line}\n  - 결과: 지어낸 결과\n${line}`)]) expect(specJudgments(forged, had)[0]!.mine).toBe(false)
    expect(judgedIn(two, told, {}, true)).toEqual({ J1: null })
  })
  it('바꿈을 다른 판단 아래로 옮기거나 지우면 판단의 바꿈이 달라진 것이다', () => {
    const one = changeJudgment(doc({ judge: JUDGE }), 'J1', '2026-12-25', '새 모양')!, line = '\n  - 바꿈: 2026-12-25 · 새 모양'
    expect(sameChanges(one, one.replace(line, '').replace('- J2. 둘째', `- J2. 둘째${line}`))).toBe(false)
    expect(sameChanges(one, one.replace(line, ''))).toBe(false)
    expect(sameChanges(one, one.replace('첫 조각', '새 조각').replace('옛 모양을', '큰 모양을'))).toBe(true)
  })
  it('에이전트가 낸 글이 「바꿈」을 더하거나 고치면 사용자만 적는 글이 바뀐 것이다', () => {
    const before = doc({ judge: JUDGE })
    expect(approvalMarks(changeJudgment(before, 'J1', '2026-12-25', '새 모양')!)).not.toBe(approvalMarks(before))
    expect(approvalMarks(before.replace('옛 모양을', '큰 모양을'))).toBe(approvalMarks(before))
  })
})

describe('맡은 브랜치에만 있는 것', () => {
  const spec = (questions: { text: string }[]) => ({ file, state: '진행 중' as const, archived: false, design: false, questions: questions.map((q) => ({ id: 'Q1', answer: null, background: null, options: [], ...q })) })
  it('새로 적힌 것만 읽고, main에서 지운 옛 물음은 다시 나오지 않는다', () => {
    const base = doc({ ask: '- Q1. 옛 물음' }), main = doc(), branch = doc({ ask: '- Q1. 옛 물음\n- Q2. 새 물음', judge: JUDGE })
    const r = branchOnly(branch, base, main)
    expect(r.questions.map((q) => q.id)).toEqual(['Q2'])
    expect(r.judgments.map((j) => j.id)).toEqual(['J1', 'J2'])
    expect(branchOnly(branch, base, branch)).toEqual({ questions: [], judgments: [], changed: [] })
  })
  it('브랜치가 바꾼 승인한 칸과, 이미 있던 물음 · 판단의 칸을 알린다. main이 바꾼 것과 새로 적은 것은 빼고 센다', () => {
    const goal = (t: string, g: string) => t.replace('**방법.**', `**목표.** ${g}\n\n**방법.**`)
    const base = goal(doc({ ask: '- Q1. 옛 물음\n  - 선택: 가 — 하나\n  - 답: 2026-12-20 · 가', judge: JUDGE }), '하나')
    const changed = (branch: string, main = base) => branchOnly(branch, base, main).changed
    expect(changed(base)).toEqual([])
    expect(changed(base, goal(doc(), '둘'))).toEqual([])
    expect(changed(base.replace('**목표.** 하나', '**목표.** 둘'))).toEqual(['목표'])
    expect(changed(base.replace('가 — 하나', '가 — 둘'))).toEqual(['정할 것'])
    expect(changed(base.replace('답: 2026-12-20 · 가', '답: 2026-12-20 · 나'))).toEqual(['정할 것'])
    expect(changed(base.replace('옛 모양을', '새 모양을'))).toEqual(['판단'])
    expect(changed(base.replace(JUDGE, '없음.'))).toEqual(['판단'])
    expect(changed(changeJudgment(base, 'J1', '2026-12-25', '지어낸 말')!)).toEqual(['판단'])
    // 새 물음과 새 판단, 답이 없던 물음의 답은 바꾼 것이 아니다
    expect(changed(base.replace('- J1.', '- J9. 새 판단\n  - 판단: 가\n- J1.').replace('- Q1.', '- Q9. 새 물음\n- Q1.'))).toEqual([])
    const open = doc({ ask: '- Q1. 물음' })
    expect(branchOnly(open.replace('- Q1. 물음', '- Q1. 물음\n  - 답: 가'), open, open).changed).toEqual([])
  })
  it('토의를 떼어 둔 물음에 답한 브랜치는 「정할 것」을 바꾼 것이 아니고, 물음이나 적힌 결과를 바꾼 것은 바꾼 것이다', () => {
    const wait = doc({ ask: '- Q1. 답 기다림' }), said = doc({ ask: '- Q1. 가 (2026-12-31)' }), changed = (branch: string, base = wait) => branchOnly(branch, base, base)
    expect(changed(said)).toEqual({ questions: [], judgments: [], changed: [] })
    for (const ask of ['- Q1. 무엇으로?', '- Q1. 답 기다림\n  - 배경: 글', '없음.']) expect(changed(doc({ ask })).changed, ask).toEqual(['정할 것'])
    expect(changed(doc({ ask: '- Q1. 나 (2026-12-31)' }), said).changed).toEqual(['정할 것'])
  })
  it('갈라진 때의 글을 모르면 바뀐 칸을 견주지 못한 것이다: main이 바꾼 것을 브랜치가 바꾼 것으로 보이지 않는다', () => {
    const main = doc({ ask: '- Q1. 물음', judge: JUDGE })
    expect(branchOnly(doc({ judge: JUDGE }), null, main)).toEqual({ questions: [], judgments: [], changed: null })
    expect(branchOnly(doc({ ask: '- Q2. 새 물음', judge: JUDGE }), null, main).questions.map((q) => q.id)).toEqual(['Q2'])
  })
  it('두 브랜치에 같은 물음이 있어도, 이미 main에 있어도 한 번만 센다. 같은 번호의 다른 물음은 따로다', () => {
    const q = (text: string, answer: string | null = null) => ({ id: 'Q2', text, answer, background: null, options: [] })
    const branches = [{ source: { id: 'chat:a' }, pr: 1, questions: [q('가'), q('답한 것', '예')] }, { source: { id: 'chat:b' }, pr: 2, questions: [q('가'), q('나'), q('main의 물음')] }]
    expect(branchAsks(spec([{ text: 'main의 물음' }]), branches).map((x) => [x.id, x.q.text, x.pr])).toEqual([[`${file}@chat:a#Q2`, '가', 1], [`${file}@chat:b#Q2`, '나', 2]])
    expect(branchAsks({ ...spec([]), state: '완료' }, branches)).toEqual([])
  })
})

describe('prDid', () => {
  it('설명의 「변경」 칸을 줄로 읽는다: 양식의 세 꼴 모두, 다음 칸에서 멈춘다', () => {
    expect(prDid('## 이유\n\n가\n\n## 변경\n\n- 하나\n- `둘`\n\n## 검증\n- 셋')).toEqual(['하나', '둘'])
    expect(prDid('- **이유.** 가\n- **변경.**\n  - 하나\n  - 둘\n- **검증.** 셋')).toEqual(['하나', '둘'])
    expect(prDid('Before: 가\n\nAfter: 나\n\nHow: 다')).toEqual(['나'])
    expect(prDid('## Before\n가\n\n## After\n나\n\n## How\n다')).toEqual(['나'])
    expect(prDid('이유: 가\n\n변경: 하나\n\n검증: 둘')).toEqual(['하나'])
  })
  it('그 말로 시작하는 문장은 칸이 아니고, 굵은 글씨로 시작하는 목록 줄은 내용이다', () => {
    expect(prDid('* Delete the branch\n\nAfter a merge the remote branch is deleted only if it still points at the\nmerged commit.')).toEqual([])
    expect(prDid('- 한 일 달력: 새 화면')).toEqual([])
    expect(prDid('- 변경사항: 보통 대화는 고친 파일\n- 하나')).toEqual([])
    expect(prDid('변경:\n- **목록**을 나눔\n- 둘\n\n**검증**\n- 셋')).toEqual(['목록을 나눔', '둘'])
    expect(prDid('## 변경 사항\n- 하나')).toEqual(['하나'])
  })
  it('그 칸이 없으면 비어 있고, 셋까지만 준다', () => {
    expect(prDid('* Fix the list\n\nCo-Authored-By: x')).toEqual([])
    expect(prDid(undefined)).toEqual([])
    expect(prDid('변경:\n- 1\n- 2\n- 3\n- 4')).toEqual(['1', '2', '3'])
  })
})
