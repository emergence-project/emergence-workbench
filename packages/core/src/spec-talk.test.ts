// 토의를 개인 저장소에 떼어 둔 물음 (2026-12-31 사용자 결정): 공개 글에는 번호와 정한 결과만 있다
import { describe, expect, it } from 'vitest'
import { askBlocks, changedAfterApproval, comparedSum, hasChange, openAsks, publicResult, readSpecDoc, settleTalk, TALK_SET, unknownResults, waitLine, withTalk, type TalkEntry } from './index.js'

const FILE = '.agents/specs/200-x.md'
const spec = (asks: string) => `---\narea: 가\n---\n# 200 보기\n\n## 1. 목표\n\n글.\n\n## 4. 정할 것\n\n${asks}\n\n## 5. 계획\n\n글\n`
const asks = (text: string) => readSpecDoc(text, { file: FILE }).questions
const talk: TalkEntry = { text: '무엇으로 할까요?', background: '배경', options: [{ name: '가', text: '하나' }, { name: '나', text: null }], answers: [] }

describe('공개 글의 한 줄', () => {
  it('「답 기다림」은 답하지 않은 물음이고, 결과와 날짜가 적히면 답한 물음이다', () => {
    expect(asks(spec(waitLine('Q1')))).toMatchObject([{ id: 'Q1', talk: true, answer: null }])
    const done = settleTalk(spec(waitLine('Q1')), 'Q1', '가', '2026-12-31')!
    expect(done).toContain('\n- Q1. 가 (2026-12-31)\n')
    expect(asks(done)).toMatchObject([{ id: 'Q1', talk: true, answer: '2026-12-31 · 가' }])
  })
  it('옛 물음은 지금처럼 읽는다: 아래에 줄이 딸린 것도, 날짜로 끝나는 것도', () => {
    expect(asks(spec('- Q1. 하나?\n  - 선택: 가\n  - 답: 2026-12-25 · 가'))).toMatchObject([{ text: '하나?', answer: '2026-12-25 · 가' }])
    const dated = asks(spec('- Q1. 이 날까지인가요 (2026-12-25)\n  - 선택: 네'))[0]!
    expect([dated.talk, dated.answer, dated.options.length]).toEqual([undefined, null, 1])
    expect(settleTalk(spec('- Q1. 하나?'), 'Q1', '가', '2026-12-31')).toBeNull()
    // 토의를 떼어 두기 전의 날짜로 끝나는 한 줄: 물음표가 없어도 답하지 않은 옛 물음이고, 새로 적으면 원문이다
    const old = spec('- Q1. 이 이름으로 정한다 (2026-12-20)'), one = asks(old)[0]!
    expect([one.talk, one.answer, one.text]).toEqual([undefined, null, '이 이름으로 정한다 (2026-12-20)'])
    expect(openAsks(old, [])).toEqual(['Q1'])
  })
  it('없는 번호와 겹친 번호에는 적지 않는다', () => {
    expect(settleTalk(spec(waitLine('Q1')), 'Q2', '가', '2026-12-31')).toBeNull()
    expect(settleTalk(spec(`${waitLine('Q1')}\n${waitLine('Q1')}`), 'Q1', '가', '2026-12-31')).toBeNull()
  })
})

describe('공개해도 되는 결과', () => {
  it('고른 선택지의 이름만 적고, 직접 쓴 말은 「정함」이다', () => {
    expect(publicResult(talk, '가')).toBe('가')
    for (const said of ['가로 하되 천천히', '가 · 나', '']) expect(publicResult(talk, said)).toBe(TALK_SET)
    expect(publicResult({ ...talk, multi: true }, '가 · 나')).toBe('가 · 나')
    expect(publicResult({ ...talk, multi: true }, '가 · 다른 말')).toBe(TALK_SET)
  })
  it('원문은 개인 저장소의 글로 채우고, 답했는지는 공개 글을 따른다', () => {
    const said = { ...talk, answers: [{ at: '2026-12-31T01:00:00Z', day: '2026-12-31', words: '가로 하되 천천히' }] }
    const open = asks(spec(waitLine('Q1')))[0]!, done = asks(spec('- Q1. 정함 (2026-12-31)'))[0]!
    expect(withTalk(open, said)).toMatchObject({ text: talk.text, background: '배경', answer: null })
    expect(withTalk(done, said).answer).toBe('2026-12-31 · 가로 하되 천천히')
    expect(withTalk(done, undefined)).toBe(done)
    const two = { ...said, answers: [{ at: '2026-12-31T00:00:00Z', day: '2026-12-31', words: '가' }, { at: '2026-12-31T02:00:00Z', day: '2026-12-31', words: '나' }] }
    expect(withTalk(asks(spec('- Q1. 가 (2026-12-31)'))[0]!, two).answer).toBe('2026-12-31 · 가') // 바꾼 답을 버렸다
  })
})

describe('새로 적은 원문 찾기', () => {
  it('이미 공개된 글에 없던 번호의 원문만 찾는다', () => {
    const was = spec('- Q1. 하나?')
    expect(openAsks(spec(`- Q1. 하나?\n${waitLine('Q2')}\n- Q3. 셋?\n  - 선택: 가`), [was])).toEqual(['Q3'])
    expect(openAsks(was, [was])).toEqual([])
    expect(openAsks(was, ['', was])).toEqual([])
  })
  it('한 줄만 공개된 번호를 원문으로 바꿔 적거나, 그 줄 아래에 글을 적은 것도 찾는다', () => {
    const was = spec(waitLine('Q1'))
    expect(openAsks(spec('- Q1. 무엇?\n  - 선택: 가'), [was])).toEqual(['Q1'])
    expect(openAsks(spec(`${waitLine('Q1')}\n  숨길 글`), [was])).toEqual(['Q1'])
    expect(openAsks(spec('- Q1. 가 (2026-12-31)'), [was])).toEqual([])
    expect(openAsks(spec('- Q1. 언제 낼까? (2026-12-31)'), [was])).toEqual(['Q1'])
  })
})

describe('앱에 있는 답과 다른 결과 찾기', () => {
  const at = '2026-12-31T01:00:00Z', day = '2026-12-31', line = (s: string) => spec(`- Q1. ${s} (${day})`), wait = spec(waitLine('Q1'))
  const odd = (now: string, before: string[], words: string | null, main?: string[]) => unknownResults(now, before, () => (words === null ? undefined : { ...talk, answers: words ? [{ at, day, words }] : [] }), main)
  it('고른 선택지의 이름이나, 직접 쓴 답을 옮긴 문장이면 지나간다', () => {
    expect(odd(line('가'), [wait], '가')).toEqual([])
    for (const s of ['정함', '천천히 한다.']) expect(odd(line(s), [wait], '가로 하되 천천히')).toEqual([])
    expect(odd(line('천천히 한다.'), [line('정함')], '가로 하되 천천히')).toEqual([])
    expect(odd(line('더 다듬은 문장.'), [line('정함'), line('천천히 한다.')], '가로 하되 천천히', [line('정함')])).toEqual([]) // 아직 main에 없는 문장
    expect(odd(wait, [], '')).toEqual([])
  })
  it('답이 없거나, 고른 것과 다르거나, main에 있는 문장을 바꾸면 찾는다', () => {
    expect(odd(line('가'), [wait], '')).toEqual(['Q1'])
    for (const s of ['나', '나로 한다.', '정함']) expect(odd(line(s), [line('가')], '가')).toEqual(['Q1'])
    for (const s of ['다른 문장.', '정함']) expect(odd(line(s), [line('천천히 한다.')], '가로 하되 천천히')).toEqual(['Q1'])
    expect(odd(spec('- Q1. 가 (2027-01-01)'), [wait], '가')).toEqual(['Q1'])
  })
  it('원문이 없는 번호는 찾되, 공개된 줄 그대로면 지나간다', () => {
    expect(odd(wait, [], null)).toEqual(['Q1'])
    expect(odd(line('가'), [line('가')], null)).toEqual([])
  })
  it('물음의 묶음은 물음 줄과 그 아래에 들여 쓴 줄이다', () => {
    expect(askBlocks(spec('- Q1. 하나?\n  - 선택: 가\n\n  글\n- Q2. 둘?'), 'Q1')).toEqual(['- Q1. 하나?\n  - 선택: 가\n\n  글'])
    expect(askBlocks(spec('- Q1. 하나?\n- Q2. 둘?'), 'Q2')).toEqual(['- Q2. 둘?'])
  })
})

describe('승인한 뒤의 답', () => {
  const report = (asks: string) => `---\narea: 가\n---\n# 200 보기\n\n## 승인할 내용\n\n## 1. 목표\n\n글.\n\n## 4. 정할 것\n\n${asks}\n\n## 8. 완료 조건\n\n- C1. 하나 (시험)\n\n## 12. 승인\n\n승인: 2026-12-31\n`
  const wait = report(waitLine('Q1')), set = report('- Q1. 정함 (2026-12-31)'), said = report('- Q1. 천천히 바꾼다. (2026-12-31)')
  it('떼어 둔 물음에 답하거나 결과를 문장으로 바꿔도 승인과 견줌이 풀리지 않는다', () => {
    for (const now of [set, said]) { expect(changedAfterApproval(wait, now)).toEqual([]); expect(comparedSum(now)).toBe(comparedSum(wait)) }
    expect(changedAfterApproval(set, said)).toEqual([])
  })
  it('옛 양식의 명세도 떼어 둔 물음에 답하는 것으로는 견줌이 풀리지 않고, 다른 줄을 고치면 풀린다', () => {
    const old = (ask: string, way = '글.') => `# 200 보기\n\n**방법.** ${way}\n\n**정할 것.**\n${ask}\n\n**승인.** 승인 전.\n`, sum = comparedSum(old(waitLine('Q1')))
    expect(comparedSum(old('- Q1. 가 (2026-12-31)'))).toBe(sum)
    for (const now of [old('- Q1. 무엇?'), old(`${waitLine('Q1')}\n  글`), old(waitLine('Q1'), '다른 글.')]) expect(comparedSum(now), now).not.toBe(sum)
    // 다른 칸에 같은 꼴로 적은 줄은 그대로 견준다
    expect(comparedSum(old('없음.', '\n- Q1. 가 (2026-12-31)'))).not.toBe(comparedSum(old('없음.', '\n- Q1. 나 (2026-12-31)')))
  })
  it('승인한 글에 이미 적힌 결과를 다르게 바꾸거나 되돌리면 풀린다', () => {
    for (const now of [report('- Q1. 빨리 지운다. (2026-12-31)'), report('- Q1. 천천히 바꾼다. (2027-01-01)'), set, wait]) expect(changedAfterApproval(said, now), now).toEqual(['승인할 내용'])
    expect(changedAfterApproval(said, said)).toEqual([])
    expect(changedAfterApproval(said, report(`- Q1. 천천히 바꾼다. (2026-12-31)\n${waitLine('Q2')}`))).toEqual([])
  })
  it('물음을 빼거나 원문으로 바꾸거나 다른 줄을 고치면 풀린다', () => {
    for (const now of [report('없음'), report('- Q1. 무엇?'), report(`${waitLine('Q1')}\n  글`), report(`${waitLine('Q1')}\n- 다른 줄`)]) expect(changedAfterApproval(wait, now), now).not.toEqual([])
  })
  it('원문으로 적은 물음은 날짜로 끝나도 승인한 글 그대로 견준다', () => {
    expect(changedAfterApproval(report('- Q1. 언제? (2026-12-01)'), report('- Q1. 언제? (2026-12-02)'))).not.toEqual([])
  })
})

describe('맡은 대화가 「정함」을 결과의 문장으로 바꾼 것', () => {
  const base = spec(waitLine('Q1')), mine = settleTalk(base, 'Q1', TALK_SET, '2026-12-31')!
  it('앱의 답이 들어간 것으로 본다', () => {
    expect(hasChange(base, mine, mine)).toBe(true)
    expect(hasChange(base, mine, spec('- Q1. 천천히 바꾼다. (2026-12-31)'))).toBe(true)
  })
  it('아직 답 기다림이거나 다른 번호의 줄이면 들어가지 않은 것이다', () => {
    expect(hasChange(base, mine, base)).toBe(false)
    const was = spec('- Q1. 가 (2026-12-31)') // 답을 바꿨는데 앞의 결과가 그대로 있다
    expect(hasChange(was, settleTalk(was, 'Q1', TALK_SET, '2027-01-01')!, was)).toBe(false)
    expect(hasChange(base, mine, spec(`${waitLine('Q1')}\n- Q2. 다른 결과 (2026-12-31)`))).toBe(false)
  })
})
