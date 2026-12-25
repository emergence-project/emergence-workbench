// 완료의 확인에서 글을 바꾸는 함수와, 앱에서 누른 확인만 세는 규칙 (명세 133 PR 2c)
import { describe, expect, it } from 'vitest'
import { confirmCondition, conditionIn, rejectCondition, reopenedPath, reopenSpec, repickCondition, replayMarks, reviewKey, reviewSpec, toReview, unsureOf, withdrawn, withoutMarks, withoutTry, goneCondition } from './doc-check.js'
import { uncheckChanged } from './doc-edit.js'
import { changedAfterApproval, DOC_PR, goneSum, heldKey, historyRow, isRecord, okKey, pressedLine, PRESSED_GREP, readPressed, readSpecDoc, specHistory, sumOf, type PressedOn, type SpecPr } from './spec-doc.mjs'

const FILE = '.agents/specs/5-a.md', DAY = '2026-12-25'
const BUILT = '- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: 2026-12-21 · 맞음\n'
const doc = (conditions: string, end = '') => `---\narea: 가\n---\n# 5 보기\n\n**목표.** 가.\n\n**완료 조건.**\n${conditions}\n\n**승인.** 2026-12-20 「승인」\n${end}`
/** 글에 적힌 「맞음」을 모두 앱이 연 확인 대화가 적은 것으로 보는 기록. 기록이 없는 「맞음」은 아래 「맞음의 기록」이 본다 */
const okOn = (text: string, file = FILE): PressedOn => Object.fromEntries(readSpecDoc(text, { file }).conditions.list.flatMap((c) => (c.review?.claimed ? [[okKey(c.id), { sum: c.sum, date: c.review.text.slice(0, 10) }]] : [])))
const read = (text: string, pressed: PressedOn = {}, prs: SpecPr[] = [], file = FILE) => readSpecDoc(text, { file, pressed: { ...okOn(text, file), ...pressed }, prs })
const pick = (text: string, id: string) => ({ id, sum: read(text).conditions.list.find((c) => c.id === id)!.sum })
const user = doc(`${BUILT}- C2. 둘 (사용자 확인)\n- C3. 셋 (사용자 확인)`)
const press = (text: string, ...ids: string[]) => {
  let out = text
  for (const id of ids) out = confirmCondition(out, pick(out, id), DAY)!
  return { text: out, pressed: Object.fromEntries(ids.map((id) => [id, { sum: pick(text, id).sum, date: DAY }])) }
}

describe('「확인함」 (C25 · C34)', () => {
  it('조건에 [x]와 날짜를 적는다. 완료 조건의 수가 하나 늘고 확인할 것이 하나 준다', () => {
    const before = read(user), one = press(user, 'C2'), after = read(one.text, one.pressed)
    expect(one.text).toBe(user.replace('- C2. 둘 (사용자 확인)', `- [x] C2. 둘 (사용자 확인)\n  - 확인함: ${DAY} · 앱에서 「확인함」 단추를 누름`))
    expect([before.conditions.done, before.checks.map((c) => c.id), before.state]).toEqual([1, ['C2', 'C3'], '확인 기다림'])
    expect([after.conditions.done, after.checks.map((c) => c.id), after.state]).toEqual([2, ['C3'], '확인 기다림'])
    const all = press(user, 'C2', 'C3')
    expect(read(all.text, all.pressed)).toMatchObject({ state: '완료', checks: [], conditions: { done: 3 } })
    expect(changedAfterApproval(user, all.text)).toEqual([])
  })
  it('글에 적혀 있어도 앱에서 누른 기록이 없거나, 날짜나 조건의 글이 다르면 세지 않는다', () => {
    const { text, pressed } = press(user, 'C2')
    const c2 = (t: string, p: PressedOn) => { const d = read(t, p); return [d.conditions.list[1]!.confirmed, d.conditions.list[1]!.claimed, d.checks.length] }
    expect(c2(text, pressed)).toEqual([DAY, null, 1])
    expect(c2(text, {})).toEqual([null, DAY, 2])
    expect(c2(text, { C2: null })).toEqual([null, DAY, 2])
    expect(c2(text, { C2: { ...pressed.C2!, date: '2026-12-24' } })).toEqual([null, DAY, 2])
    expect(c2(text.replace('C2. 둘', 'C2. 다른 둘'), pressed)).toEqual([null, DAY, 2])
    expect(c2(text.replace('  - 확인함', '  - 크기가 두 배다\n  - 확인함'), pressed)).toEqual([null, DAY, 2])
  })
  it('조건의 글이 바뀌었거나 같은 번호가 둘이면 적지 않는다', () => {
    expect(confirmCondition(user.replace('둘 (', '둘 더 ('), pick(user, 'C2'), DAY)).toBeNull()
    expect(confirmCondition(user.replace('- C3. 셋', '- C2. 둘'), pick(user, 'C2'), DAY)).toBeNull()
    expect(conditionIn(user, { id: 'C9', sum: '' })).toBeNull()
  })
  it('다른 줄은 바이트까지 그대로다 (줄 끝 · 울타리 안의 보기)', () => {
    const text = user.replace('**완료 조건.**\n', '```\n- C2. 둘 (사용자 확인)\n```\n\n**완료 조건.**\n').replace(/\n/g, '\r\n')
    expect(confirmCondition(text, pick(text, 'C2'), DAY)).toBe(text.replace(/(C1[\s\S]*?)- C2\. 둘 \(사용자 확인\)/, `$1- [x] C2. 둘 (사용자 확인)\r\n  - 확인함: ${DAY} · 앱에서 「확인함」 단추를 누름`))
  })
})

describe('「아님」과 「다시 고르기」', () => {
  it('이유를 적고 진행 중으로 돌아간다. 나머지 조건은 이어서 확인할 수 있다', () => {
    const text = rejectCondition(user, pick(user, 'C2'), DAY, '색이\n다르다')!, d = read(text)
    expect(text).toContain(`- C2. 둘 (사용자 확인)\n  - 아님: ${DAY} · 색이 다르다\n- C3.`)
    expect(d).toMatchObject({ state: '진행 중', checks: [{ id: 'C3' }] })
    expect(d.conditions.list[1]).toMatchObject({ rejected: `${DAY} · 색이 다르다`, done: false })
  })
  it('다시 고르면 고르기 전의 글로 돌아간다. 근거가 있던 [x]는 둔다', () => {
    for (const t of [press(user, 'C2').text, rejectCondition(user, pick(user, 'C2'), DAY, '다름')!]) expect(repickCondition(t, pick(user, 'C2'))!.replace('[ ] ', '')).toBe(user)
    const both = doc('- [x] C1. 하나 (시험 · 사용자 확인)\n  - 근거: #8\n  - 확인: 2026-12-21 · 맞음')
    expect(repickCondition(press(both, 'C1').text, pick(both, 'C1'))).toBe(both)
    expect(rejectCondition(both, pick(both, 'C1'), DAY, '다름')).toContain('- [x] C1.')
    expect(repickCondition(user, pick(user, 'C2'))).toBeNull()
  })
  it('「아님」을 적으면 앞선 다른 에이전트의 확인도 지운다', () => {
    const both = doc('- [x] C1. 하나 (시험 · 사용자 확인)\n  - 근거: #8\n  - 확인: 2026-12-21 · 맞음')
    expect(rejectCondition(both, pick(both, 'C1'), DAY, '다름')).toBe(both.replace('확인: 2026-12-21 · 맞음', `아님: ${DAY} · 다름`))
  })
  it('버린 글에서 표시만 앞의 글로 되돌린다. 사용자가 고친 나머지는 둔다', () => {
    const own = user.replace('**목표.** 가.', '**목표.** 나.').replace('C3. 셋', 'C3. 다른 셋')
    expect(withoutMarks(user, press(own, 'C2', 'C3').text).replace(/\[ \] /g, '')).toBe(own)
    expect(withoutMarks(user, rejectCondition(own, pick(own, 'C2'), DAY, '다름')!).replace(/\[ \] /g, '')).toBe(own)
    expect(withoutMarks(user, own)).toBe(own)
    const done = press(user, 'C2').text
    expect(withoutMarks(done, repickCondition(done, pick(done, 'C2'))!)).toBe(done)
  })
})

describe('「다시 열기」 (C23)', () => {
  it('고른 조건의 [x]와 확인을 지우고 진행 중으로 돌아간다. 끝 · 옮김 줄을 뺀다', () => {
    const { text, pressed } = press(user, 'C2', 'C3'), done = `${text}\n끝: 2026-12-24 · 이룸 · #9\n`
    const out = reopenSpec(done, [pick(user, 'C1'), pick(user, 'C3')], DAY)!
    expect(out).toContain(`- [ ] C1. 하나 (시험)\n  - 근거: #8\n  - 아님: ${DAY} · 완료한 뒤 앱에서 다시 엶\n- [x] C2.`)
    expect(out).not.toContain('끝:')
    expect(read(out, { ...pressed, C3: null })).toMatchObject({ state: '진행 중', end: null, checks: [], conditions: { done: 1 } })
    expect(reopenSpec(done, [], DAY)).toBeNull()
    expect(reopenSpec(done, [{ id: 'C1', sum: '0'.repeat(14) }], DAY)).toBeNull()
  })
  it('PR이 없고 조건이 하나뿐인 명세도 진행 중이 된다. archive에서 꺼낼 자리를 안다', () => {
    const one = doc('- C1. 하나\n\n옮김: 2026-12-24 · 사용자 확인만 남음 · C1'), text = one.replace('- C1. 하나', `- [x] C1. 하나\n  - 확인함: ${DAY}`), old = '.agents/specs/85-ai-connect.md'
    expect(read(text, { C1: { sum: pick(one, 'C1').sum, date: DAY } }, [], old).state).toBe('완료')
    const out = reopenSpec(text, [pick(one, 'C1')], DAY)!
    expect(out).not.toContain('옮김:')
    expect(read(out).state).toBe('진행 중')
    expect(reopenedPath('.agents/specs/archive/5-a.md')).toBe(FILE)
    expect(reopenedPath(FILE)).toBe(FILE)
  })
})

describe('확인 대화의 결과 (C22 · C23)', () => {
  const ready = doc('- [x] C1. 하나 (시험)\n  - 근거: #8\n- [x] C2. 둘 (그림)\n  - 근거: `a.png`\n- C3. 셋 (사용자 확인)')
  it('근거가 다 붙고 일하는 PR이 없고 다시 만드는 중이 아닐 때만 확인한다', () => {
    const ids = (t: string, prs: SpecPr[] = [], f = FILE) => toReview(read(t, {}, prs, f)).map((c) => c.id)
    expect(ids(ready)).toEqual(['C1', 'C2'])
    expect(ids(ready.replace('  - 근거: #8\n', ''))).toEqual([])
    expect(ids(ready, [{ number: 9, branch: 'claude/app-1a2b3c4d', state: 'open', files: ['a.ts', FILE] }])).toEqual([])
    expect(ids(ready.replace('승인.** 2026-12-20 「승인」', '승인.** 승인 전.'))).toEqual([])
    expect(ids(ready, [], '.agents/specs/archive/5-a.md')).toEqual([])
    expect(ids(rejectCondition(ready, pick(ready, 'C3'), DAY, '다름')!)).toEqual([])
  })
  it('맞으면 확인을 적고, 어긋나면 [x]를 지우고 까닭을 적는다', () => {
    const r = (id: string, ok: boolean, text = '') => ({ ...pick(ready, id), ok, text })
    const good = reviewSpec(ready, [r('C1', true), r('C2', true)], [], DAY)!
    expect(read(good)).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C3' }], conditions: { done: 2 } })
    const bad = reviewSpec(ready, [r('C1', true), r('C2', false, '그림이 옛것 · 맞음')], [], DAY)!
    expect(bad).toContain('- [ ] C2. 둘 (그림)\n  - 근거: `a.png`\n  - 확인: 2026-12-25 · 어긋남 · 그림이 옛것 , 맞음 · 앱이 연 확인 대화')
    expect(read(bad)).toMatchObject({ state: '진행 중', checks: [], conditions: { done: 1 } })
    expect(reviewKey(read(bad))).not.toBe(reviewKey(read(ready)))
    expect(reviewSpec(ready.replace('하나', '하나 더'), [r('C1', true)], [], DAY)).toBeNull()
  })
  it('어긋나면 앞선 「확인함」도 거둔다. 맞으면 둔다', () => {
    const both = doc('- [x] C1. 하나 (시험 · 사용자 확인)\n  - 근거: #8'), done = press(both, 'C1').text, r = (ok: boolean) => [{ ...pick(both, 'C1'), ok, text: '옛것' }]
    expect(reviewSpec(done, r(false), [], DAY)).toBe(both.replace('[x]', '[ ]').replace('#8', `#8\n  - 확인: ${DAY} · 어긋남 · 옛것 · 앱이 연 확인 대화`))
    expect([withdrawn(done, r(false)), withdrawn(both, r(false)), withdrawn(done, r(true))]).toEqual([['C1'], [], []])
    expect(reviewSpec(done, r(true), [], DAY)).toContain('확인함:')
  })
  it('해 보는 방법이 없는 조건에 초안을 적는다. 초안은 승인한 칸을 바꾼 것이 아니고, 승인할 때 적은 방법이 먼저다', () => {
    expect(withoutTry(read(ready)).map((c) => c.id)).toEqual(['C3'])
    const text = reviewSpec(ready, [], [{ ...pick(ready, 'C3'), text: '크기를 바꾸면 바로 커진다 · 화면 `#/settings/display`' }], DAY)!
    expect(read(text).conditions.list[2]!.how).toEqual({ text: '크기를 바꾸면 바로 커진다', to: '#/settings/display', draft: true })
    expect(changedAfterApproval(ready, text)).toEqual([])
    expect(pick(text, 'C3')).toEqual(pick(ready, 'C3'))
    const own = text.replace('  - 해 보기 (초안)', '  - 해 보기: 켠다\n  - 해 보기 (초안)')
    expect(read(own).conditions.list[2]!.how).toEqual({ text: '켠다', to: null, draft: false })
    expect(changedAfterApproval(ready, own)).toEqual(['완료 조건'])
  })
  it('사용자가 고쳐 문구가 바뀐 조건은 다른 에이전트의 확인도 지운다', () => {
    const now = user.replace('C1. 하나', 'C1. 하나 더')
    expect(uncheckChanged(user, now)).toBe(now.replace('[x] C1', '[ ] C1').replace('  - 확인: 2026-12-21 · 맞음\n', ''))
  })
})

describe('확인 못 함: 실제 기기 · 실제 계정 · 사람의 눈이 필요한 조건 (명세 137)', () => {
  const ready = doc('- [x] C1. 하나 (시험)\n  - 근거: #8\n- [x] C2. 둘 (그림)\n  - 근거: `a.png`'), both = doc('- [x] C1. 하나 (시험)\n  - 근거: #8\n- [x] C2. 둘 (그림 · 사용자 확인)\n  - 근거: `a.png`')
  const said = (text: string, id: string, v: 'ok' | 'no' | string) => (v === 'ok' || v === 'no' ? reviewSpec(text, [{ ...pick(text, id), ok: v === 'ok', text: '다름' }], [], DAY)! : reviewSpec(text, [], [{ ...pick(text, id), text: '', unsure: v }], DAY)!)
  const of = (text: string, p: PressedOn = {}) => { const s = read(text, p); return { state: s.state, checks: s.checks.map((c) => c.id), done: s.conditions.done } }
  const text = said(said(ready, 'C1', 'ok'), 'C2', '휴대폰 · 실제 기기가 없음')
  it('이유와 함께 적고, 그 조건은 사용자의 확인할 것이 된다. 다시 확인시키지 않는다', () => {
    expect(text).toContain(`- [x] C2. 둘 (그림)\n  - 근거: \`a.png\`\n  - 확인: ${DAY} · 확인 못 함 · 휴대폰 , 실제 기기가 없음 · 앱이 연 확인 대화`)
    expect(of(text)).toEqual({ state: '확인 기다림', checks: ['C2'], done: 1 })
    expect(read(text).conditions.list.map(unsureOf)).toEqual([null, '휴대폰 , 실제 기기가 없음'])
    expect(toReview(read(text))).toEqual([]); expect(withoutTry(read(text)).map((c) => c.id)).toEqual(['C2'])
  })
  it('사용자가 누른 기록이 있어야 채워진다. 글에만 적은 「확인함」, 다른 조건에 누른 것, 이 답보다 먼저 누른 것은 세지 않는다', () => {
    const { text: on, pressed } = press(text, 'C2')
    expect(of(on, pressed)).toEqual({ state: '완료', checks: [], done: 2 })
    for (const p of [{}, { C2: null }, { C2: { ...pressed.C2!, sum: 'x' } }, { C1: pressed.C2! }] as PressedOn[]) expect(of(on, p), JSON.stringify(p)).toMatchObject({ state: '확인 기다림', checks: ['C2'] })
    const early = on.replace(`확인함: ${DAY}`, '확인함: 2026-12-24')
    expect(of(early, { C2: { ...pressed.C2!, date: '2026-12-24' } })).toMatchObject({ state: '확인 기다림', checks: ['C2'] })
  })
  it('두 조건의 답을 모두 짝지어 본다: 하나라도 못 미쳤거나, 확인 못 한 것을 누르지 않았으면 완료가 아니다', () => {
    const all = ['ok', 'no', '기기가 없음', null] as const, closes: string[] = []
    for (const base of [ready, both]) for (const a of all) for (const b of all) for (const p of ['', 'C1', 'C2', 'C1 C2']) {
      let t = base
      if (a) t = said(t, 'C1', a)
      if (b) t = said(t, 'C2', b)
      const on = press(t, ...p.split(' ').filter(Boolean)), s = of(on.text, on.pressed)
      if (s.state === '완료') closes.push(`${base === both ? '둘째는 사용자 확인도' : '시험만'}: ${a} · ${b} · 누름 ${p || '없음'}`)
    }
    // 어긋난 조건은 [x]가 지워진다. 「확인함」을 누르면 [x]가 다시 붙지만 확인이 맞음이 아니라 닫히지 않는다
    expect(closes).toEqual([
      '시험만: ok · ok · 누름 없음', '시험만: ok · ok · 누름 C1', '시험만: ok · ok · 누름 C2', '시험만: ok · ok · 누름 C1 C2',
      '시험만: ok · 기기가 없음 · 누름 C2', '시험만: ok · 기기가 없음 · 누름 C1 C2',
      '시험만: 기기가 없음 · ok · 누름 C1', '시험만: 기기가 없음 · ok · 누름 C1 C2', '시험만: 기기가 없음 · 기기가 없음 · 누름 C1 C2',
      '둘째는 사용자 확인도: ok · ok · 누름 C2', '둘째는 사용자 확인도: ok · ok · 누름 C1 C2',
      '둘째는 사용자 확인도: ok · 기기가 없음 · 누름 C2', '둘째는 사용자 확인도: ok · 기기가 없음 · 누름 C1 C2',
      '둘째는 사용자 확인도: 기기가 없음 · ok · 누름 C1 C2', '둘째는 사용자 확인도: 기기가 없음 · 기기가 없음 · 누름 C1 C2',
    ])
  })
  it('이유가 비었거나 앱이 적는 꼴이 아니면 확인하지 않은 줄이다. 근거나 [x]가 없으면 사용자에게 가지 않는다', () => {
    for (const bad of ['확인 못 함 · 앱이 연 확인 대화', '확인 못 함 ·  · 앱이 연 확인 대화', '확인 못 함 · - · 앱이 연 확인 대화', '확인 못 함 · 기기가 없음', '확인 못 함']) {
      const t = text.replace(/확인 못 함 · .*$/m, bad)
      expect(of(t), bad).toMatchObject({ state: '진행 중', checks: [] }); expect(toReview(read(t)).map((c) => c.id), bad).toEqual(['C2'])
    }
    for (const t of [text.replace('[x] C2', '[ ] C2'), text.replace('  - 근거: `a.png`\n', '')]) expect(of(t)).toMatchObject({ state: '진행 중', checks: [] })
  })
  it('앞선 「확인함」은 지워 다시 누르게 하고, 해 볼 방법을 함께 적는다', () => {
    const t = reviewSpec(press(both, 'C2').text, [], [{ ...pick(both, 'C2'), text: '휴대폰에서 연다', unsure: '기기가 없음' }], DAY)!
    expect(t).not.toContain('확인함:'); expect(t).toContain('해 보기 (초안): 휴대폰에서 연다')
  })
  it('「아님」이면 고친 뒤 다시 확인받고, 다시 고르면 앞의 답으로 돌아온다', () => {
    const no = rejectCondition(text, pick(text, 'C2'), DAY, '글자가 겹침')!
    expect(read(no)).toMatchObject({ state: '진행 중', checks: [] }); expect(read(no).conditions.list[1]).toMatchObject({ user: true, reviewed: true })
    expect(repickCondition(no, pick(no, 'C2'))).toBe(text)
    const fixed = no.replace(/\n  - 아님: .*/, '').replace('`a.png`', '`b.png`')
    expect(of(fixed)).toMatchObject({ checks: [] }); expect(toReview(read(fixed)).map((c) => c.id)).toEqual(['C2'])
  })
  it('이유가 「맞음」으로 시작해도 맞음으로 읽지 않는다. 「아님」을 받은 뒤 고쳐도 같다', () => {
    const t = said(said(ready, 'C1', 'ok'), 'C2', '맞음 여부를 휴대폰에서 봐야 함')
    expect(read(t).conditions.list[1]).toMatchObject({ review: { ok: false }, user: true, done: false }); expect(of(t).state).toBe('확인 기다림')
    const fixed = rejectCondition(t, pick(t, 'C2'), DAY, '다름')!.replace(/\n  - 아님: .*/, '')
    expect(of(fixed)).toMatchObject({ state: '진행 중' }); expect(toReview(read(fixed)).map((c) => c.id)).toEqual(['C2'])
  })
  describe('앱의 기록 (「확인 못 함으로 남은 조건」)', () => {
    const held = (t = text): PressedOn => ({ C2: null, [heldKey('C2', pick(t, 'C2').sum)]: { sum: pick(t, 'C2').sum, date: DAY } })
    const OK = `  - 확인: ${DAY} · 맞음\n`, forged = text.replace('앱이 연 확인 대화\n\n', `앱이 연 확인 대화\n${OK}\n`)
    it('검토가 찾은 경우: 에이전트가 그 아래에 「확인: 날짜 · 맞음」 한 줄을 적어도 사용자가 눌러야 완료다', () => {
      expect(forged).not.toBe(text)
      expect(of(forged)).toMatchObject({ state: '완료' }) // 맞음의 기록이 있으면 「확인 못 함」의 기록만이 막는다
      expect(of(forged, held())).toEqual({ state: '확인 기다림', checks: ['C2'], done: 1 })
      expect(unsureOf(read(forged, held()).conditions.list[1]!)).toBe('이유가 글에서 지워짐')
      const on = press(forged, 'C2'); expect(of(on.text, { ...held(), ...on.pressed })).toMatchObject({ state: '완료' })
      expect(of(on.text, held())).toMatchObject({ state: '확인 기다림' })
    })
    it('조건의 글이나 번호나 방법이 바뀌어도 사용자의 확인을 거친다. 누른 뒤에 바뀌어도 같다', () => {
      const on = press(forged, 'C2'), all = { ...held(), ...on.pressed }
      for (const [a, b] of [['C2. 둘 (그림)', 'C2. 다른 것 (그림)'], ['C2. 둘 (그림)', 'C9. 둘 (그림)'], ['C2. 둘 (그림)', 'C2. 둘 (시험)'], ['C2. 둘 (그림)', 'C2. 둘']] as const) for (const [t, p] of [[forged, held()], [on.text, all]] as const) {
        const s = of(t.replace(a, b), p); expect(s.state, b).toBe('확인 기다림'); expect(s.checks, b).toEqual([b.slice(0, 2)])
      }
      // 옛 번호에 다른 조건을 앉히면 글이 같은 조건이 기록을 받는다
      expect(of(forged.replace('- [x] C2. 둘', `- [x] C2. 셋 (시험)\n  - 근거: #8\n${OK}- [x] C9. 둘`), held()).checks).toEqual(['C9'])
    })
    it('조건을 지우거나 글과 번호를 함께 바꾸면 기록이 항목으로 남는다. 사용자가 눌러야 닫히고, 다시 적으면 다시 확인한다', () => {
      const gone = forged.replace(/- \[x\] C2[\s\S]*?\n\n/, '\n'), other = forged.replace('C2. 둘', 'C9. 셋')
      for (const t of [gone, other]) expect(of(t, held())).toMatchObject({ state: '확인 기다림', checks: ['C2'] })
      const { sum } = pick(text, 'C2'), yes = { ...held(), C2: { sum: goneSum(sum), date: DAY } }, t = goneCondition(gone, 'C2', DAY)
      expect(t.endsWith(`고침: ${DAY} · 완료 조건 C2 · 사용자가 앱에서 없어진 것을 확인함\n`)).toBe(true); expect(changedAfterApproval(gone, t)).toEqual([])
      expect(of(t, yes)).toMatchObject({ state: '완료', checks: [] }); expect(withoutTry(read(gone, held()))).toEqual([])
      expect(of(forged, yes)).toMatchObject({ state: '확인 기다림', checks: ['C2'] })
      expect(of(press(forged, 'C2').text, yes)).toMatchObject({ state: '확인 기다림', checks: ['C2'] })
    })
    it('「확인:」 줄을 지우거나 「아님」 뒤에 고치면 앱이 다시 확인하고, 그 사이에 닫히지 않는다', () => {
      const bare = text.replace(/  - 확인: .*확인 못 함.*\n/, '')
      expect(toReview(read(bare, held())).map((c) => c.id)).toEqual(['C2']); expect(of(bare, held())).toMatchObject({ state: '진행 중', checks: [] })
      const no = rejectCondition(text, pick(text, 'C2'), DAY, '다름')!, fixed = no.replace(/\n  - 아님: .*/, '')
      expect(toReview(read(fixed, held())).map((c) => c.id)).toEqual(['C2'])
      expect(of(fixed.replace(/확인 못 함 · .*「아님」/, '맞음'), held())).toMatchObject({ state: '확인 기다림', checks: ['C2'] })
    })
    it('기록의 줄을 적고 읽는다. 앱의 PR이 아니면 만들지도 지우지도 못한다', () => {
      const { sum } = pick(text, 'C2'), key = heldKey('C2', sum), p = { sum, date: DAY }, on = pressedLine(FILE, key, p), off = pressedLine(FILE, key, null), app = `${DOC_PR}5 보기」 확인한 결과를 적음 (#9)\n\n`
      expect([on, off]).toEqual([`확인 못 함으로 남은 조건: \`${FILE}\` · C2 · \`${p.sum}\` · ${DAY}`, `거둔 확인 못 함: \`${FILE}\` · C2 · \`${sum}\``])
      expect([on, off, ` ${on}`].map(isRecord)).toEqual([true, true, true])
      for (const l of [on, off]) expect(PRESSED_GREP.some((g) => l.includes(g.replace('--grep=', ''))), l).toBe(true)
      expect(readPressed([`${app}${on}`])(FILE)).toEqual({ [key]: p })
      expect(readPressed([`${app}${on}`, `남의 PR (#10)\n\n${off}`])(FILE)).toEqual({ [key]: p })
      expect(readPressed([`남의 PR (#10)\n\n${on}`])(FILE)).toEqual({})
      expect(readPressed([`${app}${on}`, `${app}${off}\n${pressedLine(FILE, 'C2', null)}`])(FILE)).toEqual({ C2: null, [key]: null })
      expect(goneSum(p.sum)).toMatch(/^[0-9a-f]{14}$/); expect(goneSum(p.sum)).not.toBe(sumOf(p.sum))
    })
  })
  describe('파일 이름을 바꿈 (독립 재검토)', () => {
    const OK = `확인: ${DAY} · 맞음 · 앱이 연 확인 대화`, forged = text.replace(/확인: .*확인 못 함.*$/m, OK), { sum } = pick(text, 'C2'), key = heldKey('C2', sum), OTHER = '.agents/specs/7-other.md', NEW = '.agents/specs/5-b.md', SIX = '.agents/specs/6-b.md'
    const WAIT = { state: '확인 기다림', checks: ['C2'] }, DONE = { state: '완료', checks: [] }, reworded = forged.replace('C2. 둘', 'C3. 셋'), A = `A\t${FILE}`, D = `D\t${FILE}`, R = (to: string, from = FILE) => `R090\t${from}\t${to}`
    /** 커밋을 옛것부터: [파일 줄들, 앱의 기록, 제목]. 둘째 커밋이 FILE의 C2를 「확인 못 함」으로 적는다 */
    type Step = [rows: string, lines?: string[], title?: string]
    const REC: Step = [`M\t${FILE}`, [pressedLine(FILE, key, { sum, date: DAY })]]
    const at = (files: string[], steps: Step[], file: string, t = forged) => {
      const all = steps.map(([rows, lines, title = lines ? `${DOC_PR}5 보기」 확인한 결과를 적음 (#9)` : '고침 (#8)'], i) => ({ row: historyRow(`c${i}`, title, rows), said: `${title}\n\n${(lines ?? []).join('\n')}\n\x02c${i}\n` }))
      const s = read(t, readPressed(all.map((x) => x.said), specHistory(files, all.map((x) => x.row).reverse()))(file), [], file)
      return { state: s.state, checks: s.checks.map((c) => c.id) }
    }
    it('이름만, 번호까지, 이름과 번호와 글까지 한꺼번에 바꿔도 기록을 이어받는다. 누르면 닫힌다', () => {
      for (const to of [NEW, SIX, '.agents/specs/b.md']) for (const t of [forged, reworded]) for (const rows of [R(to), `${D}\nA\t${to}`]) {
        expect(at([to], [[A], REC, [rows]], to, t), `${to} ${rows}`).toEqual(WAIT)
        // 두 번 바꿔도, 지운 뒤 따로 더해도 같다
        expect(at(['.agents/specs/9-c.md'], [[A], REC, [rows], [R('.agents/specs/9-c.md', to)]], '.agents/specs/9-c.md', t)).toEqual(WAIT)
        expect(at([to], [[A], REC, [D], [`A\t${to}`]], to, t)).toEqual(WAIT)
      }
      const on = press(forged, 'C2')
      expect(at([NEW], [[A], REC, [R(NEW)], [`M\t${NEW}`, [pressedLine(NEW, 'C2', on.pressed.C2!)]]], NEW, on.text)).toEqual(DONE)
    })
    it('새 이름에서 앱이 지운 기록은 또 바꾸어도 되살아나지 않는다', () => {
      expect(at([SIX], [[A], REC, [R(NEW)], [`M\t${NEW}`, [pressedLine(NEW, key, null)]], [R(SIX, NEW)]], SIX)).toEqual(DONE)
    })
    it('archive로 옮긴 것은 이름이 그대로다', () => {
      const old = '.agents/specs/archive/5-a.md'
      expect(at([old, OTHER], [[A], REC, [`${R(old)}\nA\t${OTHER}`]], OTHER)).toEqual(DONE)
      expect(at([FILE], [[A], REC, [R(old)], [R(FILE, old)]], FILE)).toEqual(WAIT)
    })
    it('앞서 있던 명세는 번호가 같거나 조건의 번호가 같아도 다시 열리지 않는다. 기록의 명세를 지우거나 번호를 고쳐도 같다', () => {
      for (const o of [NEW, OTHER]) for (const last of [D, R(SIX), `${D}\nA\t${SIX}`]) {
        const files = last === D ? [o] : [o, SIX], before = `A\t${o}`
        for (const steps of [[[before], [A], REC, [last]], [[A], REC, [before], [last]], [[A], REC, [last]]] as Step[][]) for (const t of [reworded, forged.replace(/- \[x\] C2[\s\S]*?\n\n/, '\n')]) expect(at(files, steps, o, t), `${o} ${last}`).toEqual(DONE)
        // 같은 문장을 쓴 명세도 기록한 뒤로 고치지 않았으면 그대로다. 기록한 뒤에 고쳤으면 옮겨 받은 것일 수 있다
        expect(at(files, [[before], [A], REC, [last]], o)).toEqual(DONE)
        expect(at(files, [[before], [A], REC, [`${last}\nM\t${o}`]], o)).toEqual(WAIT)
      }
      // 기록의 명세가 그대로 있으면 막지 않는다
      expect(at([FILE, OTHER], [[A], REC, [`A\t${OTHER}`]], OTHER)).toEqual(DONE)
    })
    it('지운 뒤에 들어온 새 명세는 기록보다 뒤에 승인했거나 사용자가 앱에서 승인했으면 막지 않는다', () => {
      const steps: Step[] = [[A], REC, [`${D}\nA\t${OTHER}`]]
      expect(at([OTHER], steps, OTHER, reworded)).toEqual(WAIT)
      expect(at([OTHER], steps, OTHER, reworded.replace('2026-12-20 「승인」', '2026-12-26 「승인」'))).toEqual(DONE)
      expect(at([OTHER], [...steps, [`M\t${OTHER}`, undefined, `${DOC_PR}7 다른 것」 승인함 (#9)`]], OTHER, reworded)).toEqual(DONE)
      // 번호가 같은 새 명세가 하나면 그것만 받는다
      expect(at([OTHER, NEW], [[A], REC, [`${D}\nA\t${OTHER}\nA\t${NEW}`]], OTHER, reworded)).toEqual(DONE)
      expect(at([OTHER, NEW], [[A], REC, [`${D}\nA\t${OTHER}\nA\t${NEW}`]], NEW, reworded)).toEqual(WAIT)
    })
    it('없어진 조건에는 기록한 파일을 적는다. 기록한 커밋을 모르면 글이 같은 조건만 받는다', () => {
      const history = specHistory([NEW], [historyRow('c1', '고침', R(NEW))]), gone = readSpecDoc(reworded, { file: NEW, pressed: readPressed([`${DOC_PR}5」 (#9)\n\n${pressedLine(FILE, key, { sum, date: DAY })}`], history)(NEW) })
      expect(gone.conditions.list.at(-1)).toMatchObject({ gone: true, text: '「확인 못 함」으로 남은 조건이 글에서 없어짐 · 기록한 파일 5-a.md' })
      expect(at([OTHER], [REC], OTHER, reworded)).toEqual(DONE); expect(at([OTHER], [[`A\t${OTHER}`]], OTHER)).toEqual(DONE)
      expect(readPressed([`${DOC_PR}5」 (#9)\n\n${pressedLine(FILE, key, { sum, date: DAY })}`], specHistory([OTHER], []))(OTHER)).toMatchObject({ [key]: { via: 'text', was: FILE } })
    })
  })
  it('번호에 다른 조건을 앉혀 맞음을 받아도 앞의 기록은 남는다. 사용자가 누르면 닫힌다', () => {
    const { sum } = pick(text, 'C2'), hold: PressedOn = { [heldKey('C2', sum)]: { sum, date: DAY } }, OK = `확인: ${DAY} · 맞음 · 앱이 연 확인 대화`
    const swapped = text.replace(/- \[x\] C2[\s\S]*?\n\n/, `- [x] C2. README가 있다 (시험)\n  - 근거: #8\n- [x] C9. 둘 더 (그림)\n  - 근거: \`a.png\`\n  - ${OK}\n\n`), s = read(swapped, hold)
    expect(toReview(s).map((c) => c.id)).toEqual(['C2']); expect(s.conditions.list[1]!.held).toEqual([])
    const after = said(swapped, 'C2', 'ok'); expect(of(after, hold)).toMatchObject({ state: '확인 기다림', checks: ['C2'] })
    const on = press(after, 'C2'); expect(of(on.text, { ...hold, ...on.pressed })).toMatchObject({ state: '완료' })
    // 앉힌 조건이 다시 「확인 못 함」이 되어도 두 기록이 함께 남는다
    const both: PressedOn = { ...hold, [heldKey('C2', pick(swapped, 'C2').sum)]: { sum: pick(swapped, 'C2').sum, date: DAY } }
    expect(read(after, both).conditions.list[1]!.held).toHaveLength(1)
    expect(of(text.replace(/- \[x\] C2[\s\S]*?\n\n/, '\n'), both)).toMatchObject({ state: '확인 기다림', checks: ['C2'] })
  })
  it('누른 날짜가 기록보다 앞서 보여도(시간대가 다른 컴퓨터) 누른 기록이 있으면 센다', () => {
    const { sum } = pick(text, 'C2'), on = press(text, 'C2')
    expect(of(on.text.replace(`확인: ${DAY} · 확인 못 함`, '확인: 2026-12-26 · 확인 못 함'), { [heldKey('C2', sum)]: { sum, date: '2026-12-26' }, ...on.pressed })).toMatchObject({ state: '완료' })
  })
  it('기록을 읽지 못하면(null) 확인을 세지 않고, 완료로도 보지 않고, 새 확인을 열지 않는다', () => {
    expect(readPressed(null)(FILE)).toBeNull()
    for (const t of [said(said(ready, 'C1', 'ok'), 'C2', 'ok'), text, ready, press(text, 'C2').text]) {
      const s = readSpecDoc(t, { file: FILE, pressed: null })
      expect(s).toMatchObject({ unread: true, state: '진행 중', checks: [] }); expect([toReview(s), withoutTry(s)]).toEqual([[], []])
    }
    expect(readSpecDoc(text, { file: '.agents/specs/archive/5-a.md', pressed: null }).state).toBe('완료')
    expect(read(text)).not.toHaveProperty('unread')
  })
  it('어긋남의 이유가 「맞음」으로 시작해도 맞음으로 읽지 않는다', () => {
    const ok = (l: string) => read(doc(`- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: ${l}`)).conditions.list[0]!.review!.ok
    for (const l of ['2026-12-21 · 어긋남 · 맞음 표시가 없음 · 앱이 연 확인 대화', '2026-12-21 · 어긋남 — 옛것 · 맞음', '2026-12-21 · 다른 에이전트 · 어긋남 · 맞음 아님']) expect(ok(l), l).toBe(false)
    for (const l of ['2026-12-21 · 맞음 · 어긋남 없음', '2026-12-21 · 다른 에이전트 · 맞음']) expect(ok(l), l).toBe(true)
    // 앱이 적는 길 그대로
    expect(read(reviewSpec(ready, [{ ...pick(ready, 'C2'), ok: false, text: '맞음 표시가 없음' }], [], DAY)!).conditions.list[1]!.review!.ok).toBe(false)
  })
  it('옛 답은 전과 같이 읽는다', () => {
    const one = (l: string) => { const c = read(doc(`- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: ${l}`)).conditions.list[0]!; return [c.review!.ok, c.reviewed, c.user, c.done] }
    for (const [l, ok] of [['2026-12-21 · 맞음', true], ['2026-12-21 · 맞음 · 앱이 연 확인 대화', true], ['맞음', false], ['2026-12-21 · 어긋남 · 옛것 · 앱이 연 확인 대화', false], ['2026-12-21 · 기기에서 확인 못 함', false]] as const) expect(one(l), l).toEqual([ok, ok, false, true])
  })
})

describe('그새 바뀐 글에 다시 적기', () => {
  const after = press(user, 'C2').text
  it('적은 조건이 그대로면 바로 옆의 조건이 바뀌었어도 옮겨 적고, 그 조건이 바뀌었으면 적지 않는다', () => {
    const now = user.replace('  - 확인: 2026-12-21 · 맞음\n', '  - 확인: 2026-12-24 · 맞음\n').replace('**목표.** 가.', '**목표.** 나.')
    expect(replayMarks(user, after, now)).toBe(press(now, 'C2').text)
    expect(replayMarks(user, after, user.replace('둘 (', '둘 더 ('))).toBeNull()
    expect(replayMarks(user, after, user.replace('- C3.', '  - 근거: #9\n- C3.'))).toBeNull()
  })
  it('조건 말고 다른 곳도 고친 일은 다시 적지 않는다', () => {
    expect(replayMarks(user, after.replace('**목표.** 가.', '**목표.** 나.'), user)).toBeNull()
    expect(replayMarks(user, user, user)).toBeNull()
  })
})

describe('앱에서 누른 기록 (합친 커밋의 글)', () => {
  const a = { sum: 'a'.repeat(14), date: DAY }, body = (title: string, ...l: string[]) => `${title}\n\n${l.join('\n')}`
  it('앱이 연 PR의 커밋만 읽고, 조건마다 마지막 것이 남는다. archive로 옮겨도 같은 명세다', () => {
    const title = `${DOC_PR}5 보기」 확인함 (#9)`
    const of = readPressed([body(title, pressedLine(FILE, 'C1', a), pressedLine(FILE, 'C2', a)), body(title, pressedLine('.agents/specs/archive/5-a.md', 'C2', null)), body('남의 PR (#10)', pressedLine(FILE, 'C3', a))])
    expect(of(FILE)).toEqual({ C1: a, C2: null })
    expect(of('.agents/specs/archive/5-a.md')).toEqual({ C1: a, C2: null })
    expect(of('.agents/specs/6-b.md')).toEqual({})
  })
})

describe('맞음의 기록: 앱이 연 확인 대화가 답한 것만 센다 (12/26 사용자 결정)', () => {
  const bare = doc('- [x] C1. 하나 (시험)\n  - 근거: #8'), wrote = bare.replace('#8', `#8\n  - 확인: ${DAY} · 맞음`), { sum } = pick(bare, 'C1'), p = { sum, date: DAY }, KEY = okKey('C1')
  const raw = (text: string, pressed: PressedOn | null = {}, file = FILE) => readSpecDoc(text, { file, pressed })
  const APP = `${DOC_PR}5 보기」 확인한 결과를 적음 (#9)\n\n`
  it('손으로 적은 「맞음」은 세지 않고, 「확인:」 줄이 없는 조건처럼 앱이 확인한다', () => {
    const s = raw(wrote)
    expect(s).toMatchObject({ state: '진행 중', conditions: { done: 1 } }); expect(s.conditions.list[0]).toMatchObject({ reviewed: false, review: { ok: false, claimed: true, text: `${DAY} · 맞음` } })
    expect(toReview(s).map((c) => c.id)).toEqual(['C1'])
    // 같은 글로 본다: 손으로 적거나 지우거나 고친 「맞음」이 확인을 다시 열지 않는다
    expect([wrote, wrote.replace(DAY, '2026-12-24')].map((t) => reviewKey(raw(t)))).toEqual([reviewKey(raw(bare)), reviewKey(raw(bare))])
    expect(reviewKey(raw(wrote, { [KEY]: p }))).not.toBe(reviewKey(raw(bare)))
  })
  it('기록이 있으면 센다. 날짜나 조건의 글이나 번호가 다르거나 기록을 거뒀으면 세지 않는다', () => {
    const on = raw(wrote, { [KEY]: p }); expect(on.state).toBe('완료'); expect(on.conditions.list[0]!.review).toEqual({ ok: true, text: `${DAY} · 맞음` })
    for (const by of [{ [KEY]: null }, { [KEY]: { ...p, date: '2026-12-24' } }, { [KEY]: { ...p, sum: 'x' } }, { C1: p }] as PressedOn[]) expect(raw(wrote, by).state, JSON.stringify(by)).toBe('진행 중')
    for (const [a, b] of [['C1. 하나', 'C1. 하나 더'], ['C1. 하나', 'C2. 하나'], ['(시험)\n', '(시험)\n  - 두 배 크기에서도\n']] as const) expect(raw(wrote.replace(a, b), { [KEY]: p }), b).toMatchObject({ state: '진행 중' })
    expect(raw(wrote, null)).toMatchObject({ unread: true, state: '진행 중' }); expect(toReview(raw(wrote, null))).toEqual([])
  })
  it('똑같은 줄이 이미 적혀 있어도 앱이 적은 글은 달라서, 기록이 남는다', () => {
    const same = reviewSpec(bare, [{ ...pick(bare, 'C1'), ok: true, text: '' }], [], DAY)!, again = reviewSpec(same, [{ ...pick(bare, 'C1'), ok: true, text: '' }], [], DAY)!
    expect(same).toContain(`확인: ${DAY} · 맞음 · 앱이 연 확인 대화\n`); expect(again).not.toBe(same)
    for (const t of [same, again]) expect(raw(t, { [KEY]: p }).state).toBe('완료')
    expect(again.match(/확인:/g)).toHaveLength(1)
  })
  it('기록의 줄을 적고 읽는다. 앱이 연 PR의 커밋에서만 읽고, archive로 옮겨도 남고, 이름을 바꾸면 「확인함」처럼 따라가지 않는다', () => {
    const on = pressedLine(FILE, KEY, p), off = pressedLine(FILE, KEY, null)
    expect([on, off]).toEqual([`맞음으로 확인된 조건: \`${FILE}\` · C1 · \`${sum}\` · ${DAY}`, `거둔 맞음: \`${FILE}\` · C1`])
    for (const l of [on, off]) { expect(isRecord(l)).toBe(true); expect(PRESSED_GREP.some((g) => l.includes(g.replace('--grep=', ''))), l).toBe(true) }
    const of = readPressed([`${APP}${on}`, `남의 PR (#10)\n\n${off}`])
    expect(of(FILE)).toEqual({ [KEY]: p }); expect(raw(wrote, of(FILE)).state).toBe('완료')
    expect(of('.agents/specs/archive/5-a.md')).toEqual({ [KEY]: p }); expect(of('.agents/specs/5-b.md')).toEqual({})
    expect(readPressed([`남의 PR (#10)\n\n${on}`])(FILE)).toEqual({}); expect(readPressed([`${APP}${on}`, `${APP}${off}`])(FILE)).toEqual({ [KEY]: null })
  })
  it('이름을 바꿨다가 되돌려도 그 전의 「맞음」은 되살아나지 않는다. archive로 옮겼다 꺼낸 것과 되돌린 뒤에 새로 받은 것은 센다', () => {
    const B = '.agents/specs/5-b.md', ARCHIVED = '.agents/specs/archive/5-a.md', on = pressedLine(FILE, KEY, p), said = `${APP}${on}\x02c1`
    const row = (id: string, rest: string) => historyRow(id, '고침', rest), c1 = row('c1', `M\t${FILE}`), back = (x: string) => [row('c3', `R100\t${x}\t${FILE}`), row('c2', `R100\t${FILE}\t${x}`), c1]
    expect(raw(wrote, readPressed([said], specHistory([FILE], back(B)))(FILE)).state).toBe('진행 중')
    expect(raw(wrote, readPressed([said], specHistory([FILE], [c1]))(FILE)).state).toBe('완료')
    expect(raw(wrote, readPressed([said], specHistory([FILE], back(ARCHIVED)))(FILE)).state).toBe('완료')
    expect(raw(wrote, readPressed([said, `${APP}${on}\x02c4`], specHistory([FILE], [row('c4', `M\t${FILE}`), ...back(B)]))(FILE)).state).toBe('완료')
  })
  it('이미 끝난 명세는 그대로다: archive의 글과 「옮김:」으로 옮긴 명세', () => {
    expect(raw(wrote, {}, '.agents/specs/archive/5-a.md').state).toBe('완료')
    const old = '.agents/specs/85-ai-connect.md', one = doc('- C1. 하나\n- C2. 둘 (시험)\n\n옮김: 2026-12-24 · 사용자 확인만 남음 · C1').replace('- C1. 하나', `- [x] C1. 하나\n  - 확인함: ${DAY}`)
    expect(raw(one, { C1: { sum: readSpecDoc(one, { file: old }).conditions.list[0]!.sum, date: DAY } }, old).state).toBe('완료')
  })
})
