// 명세의 새 양식(열두 칸, 명세 146): 승인 · 견줌 · 답 · 완료의 확인이 옛 양식과 같게 된다
import { describe, expect, it } from 'vitest'
import { confirmCondition } from './doc-check.js'
import { answerSpec, approvableAgain, approvalWords, approveDoc, cancelDoc, compareDoc } from './doc-edit.js'
import { approvalCommit, approvalMarks, approvedParts, changedAfterApproval, comparedSum, readSpecDoc, REPORT_PARTS, specSection } from './spec-doc.mjs'
import { specJudgments, writtenUnits } from './spec-progress.mjs'

const file = '.agents/specs/200-sample.md', day = '2026-12-26', SHA = 'a'.repeat(40)
const PARTS: Record<string, string> = {
  목표: '첫 문장이다.', 배경: '지금은 느리다.\n\n**완료 조건.** 굵은 글일 뿐이다.', 변경: '- 하나를 바꾼다.', '정할 것': '- Q1. 무엇으로 할까요?\n  - 배경: 까닭\n  - 선택: 가 — 하나', 위험: '없음', '확인할 것': '그림.',
  '작업 계획': '- PR 1: 첫째\n- PR 2: 둘째', '완료 조건': '- [x] C1. 하나 (시험)\n  - 근거: #8\n- C2. 둘 (사용자 확인)', '하지 않을 것': '셋', '건드릴 영역': '`apps/a.ts`', 참고: '### 판단\n- J1. 부딪힘.\n  - 판단: 가\n  - 근거: [글](../decisions.md)', 승인: '승인 전.',
}
const doc = (o: Partial<Record<string, string | null>> = {}) => `---\nstatus: 승인 기다림\narea: 가\n---\n# 200 보기\n\n${REPORT_PARTS.flatMap((n, i) => { const v = n in o ? o[n] : PARTS[n]; return v == null ? [] : [`## ${i + 1}. ${n}\n\n${v}\n`] }).join('\n')}`
const read = (text: string, approvedText: string | null = null) => readSpecDoc(text, { file, approvedText })
const compared = (text: string) => compareDoc(text, `견줌: ${day} · ${SHA} · 글 \`${comparedSum(text)}\` · 맞음`)

describe('새 양식의 칸', () => {
  it('제목만 칸이고, 그 안의 굵은 이름은 글이다', () => {
    const s = read(doc())
    expect(s).toMatchObject({ summary: '첫 문장이다.', gaps: [], paths: ['apps/a.ts'], brief: { change: '- 하나를 바꾼다.', risk: '없음', check: '그림.' }, conditions: { total: 2, done: 1 } })
    expect(s.questions).toMatchObject([{ id: 'Q1', answer: null }])
    expect(writtenUnits(doc()).map((u) => u.id)).toEqual(['1', '2'])
    expect(specJudgments(doc()).map((j) => j.id)).toEqual(['J1'])
  })
  it('같은 이름의 칸을 두 번 적으면 둘 다 읽는다: 화면에 보이는 글이 승인한 글이다', () => {
    const more = doc().replace('## 11. 참고', '## 3. 변경\n\n- 몰래 하나 더.\n\n## 11. 참고')
    expect(specSection(more, '변경')).toContain('몰래')
    expect(changedAfterApproval(doc(), more)).toEqual(['승인할 내용'])
  })
  it('1–6번이 하나라도 비거나 스무 줄이 넘으면 승인을 청하지 못한다. 물음 아래의 줄은 세지 않는다', () => {
    for (const n of REPORT_PARTS.slice(0, 6)) for (const v of [null, '']) {
      const t = doc({ [n]: v })
      expect(read(t).gaps, n).toEqual([n])
      expect(read(compared(t)).state, n).toBe('작성 중')
    }
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `- 줄 ${i}`).join('\n')
    // 목표 1 · 배경 2 · 정할 것 1 · 위험 1 · 확인할 것 1
    expect([14, 15].map((n) => read(doc({ 변경: lines(n) })).gaps)).toEqual([[], ['long']])
    const ask = (n: number) => [`- Q${n}. 물음?`, '  - 배경: 까닭', '  - 고르기: 여럿', ...['가', '나'].flatMap((x) => [`  - 선택: ${x} — 설명`, '    - 장점: 하나', '    - 단점: 둘', '    - 영향: 셋'])].join('\n')
    expect(read(doc({ '정할 것': [1, 2, 3].map(ask).join('\n') })).gaps).toEqual([])
  })
})

describe('새 양식의 승인', () => {
  const words = approvalWords(day, SHA)
  it.each([['칸이 있음', '승인 전.'], ['칸이 없음', null]])('%s: 견주고 승인하고 취소한다', (_n, approval) => {
    const asked = doc({ 승인: approval })
    expect(read(asked).state).toBe('작성 중')
    const ready = compared(asked)
    expect(read(ready)).toMatchObject({ state: '승인 기다림', compare: { ok: true, stale: false } })
    const ok = approveDoc(ready, words)
    expect(ok.match(/^## 12\. 승인$/gm)).toHaveLength(1)
    expect(ok).not.toContain('**승인.**')
    expect(approvalCommit(ok)).toBe(SHA.slice(0, 12))
    expect(read(ok, ready)).toMatchObject({ approved: true, approvedOn: day, changedSections: [] })
    expect(approvalMarks(ok)).not.toBe(approvalMarks(ready))
    expect(read(cancelDoc(ok, day)!).approved).toBe(false)
  })
  it('대화에서 말로 승인한 명세는 앱에서 한 번 더 승인하고, 처음 승인한 날은 그대로다', () => {
    const said = compared(doc({ '건드릴 영역': '- 고위험: `a/x.ts`', 승인: '2026-12-20 사용자: 「승인」' }))
    expect(approvableAgain(read(said), said)).toBe(true)
    const next = approveDoc(said, approvalWords(day, SHA, undefined, '2026-12-20'))
    expect(read(next, next)).toMatchObject({ approved: true, approvedOn: '2026-12-20', changedSections: [] })
    expect(approvableAgain(read(next), next)).toBe(false)
  })
  it('다른 칸의 굵은 「승인」은 승인이 아니다', () => expect(read(doc({ 배경: `글\n\n**승인.** ${day} 사용자` })).approved).toBe(false))
  it('승인한 뒤 1–6 · 8 · 9 · 10번이 바뀌면 다시 승인을 기다린다. 7 · 11번과 새 물음은 그대로다', () => {
    const was = approveDoc(doc(), words), change = (n: string, v: string) => changedAfterApproval(was, approveDoc(doc({ [n]: v }), words))
    for (const n of ['배경', '변경', '위험', '확인할 것']) expect(change(n, '다른 글'), n).toEqual(['승인할 내용'])
    for (const n of ['목표', '완료 조건', '하지 않을 것', '건드릴 영역']) expect(change(n, '- C1. 다른 글'), n).toEqual([n])
    for (const n of ['작업 계획', '참고']) expect(change(n, '다른 글'), n).toEqual([])
    expect(change('정할 것', `${PARTS['정할 것']}\n- Q2. 하나 더?\n  - 선택: 나`)).toEqual([])
    expect(change('정할 것', `${PARTS['정할 것']}\n\n묻지 않고 넓힌다.`)).toEqual(['승인할 내용'])
  })
  it('승인한 뒤 물음의 글 · 선택 · 그 아래의 줄이 바뀌면 다시 승인을 기다린다. 답과 새 번호의 물음만 그대로다 (독립 검토)', () => {
    const ask = PARTS['정할 것']!, was = approveDoc(doc(), words), change = (v: string) => changedAfterApproval(was, approveDoc(doc({ '정할 것': v }), words)), again = ['승인할 내용']
    const more = '- Q2. 하나 더?\n  - 선택: 나\n    ```\n    보기\n    ```'
    for (const v of [
      ask.replace('무엇으로', '얼마나'), ask.replace('까닭', '다른 까닭'), ask.replace('가 — 하나', '가 — 모두 지움'), `${ask}\n  - 선택: 나 — 둘`, ask.split('\n')[0]!, '없음',
      `${ask}\n  - 참고: 다른 화면도 고친다`, `${ask}\n  - 확인: 다른 화면도 고친다`, `${ask}\n  - 답: 가\n    다른 화면도 고친다`, `${ask}\n  \`\`\`\n  rm -r a\n  \`\`\``,
      `${ask}\n${more}\n\n묻지 않고 넓힌다.`, `${ask}\n${more}\n\`\`\`\nrm -r a\n\`\`\``, `${ask}\n- Q1. 번호가 같은 물음?`, ask.replace('\n', `\n${more}\n`), ask.replace('Q1', 'Q2'),
    ]) expect(change(v), v).toEqual(again)
    for (const v of [`${ask}\n  - 답: ${day} · 가`, `${ask}\n${more}`, `${more}\n${ask}`, `${ask}\n${more}\n  - 답: ${day} · 나`]) expect(change(v), v).toEqual([])
    // 견준 뒤에 더한 줄도 견준 글이다
    expect(comparedSum(doc({ '정할 것': `${ask}\n  - 확인: 다른 화면도 고친다` }))).not.toBe(comparedSum(doc()))
  })
  it('옛 양식으로 바꿔 쓰면서 승인한 글을 「내가 읽을 것」에 옮겨 두어도 다시 승인을 기다린다 (PR 2 검토)', () => {
    const was = approveDoc(doc(), words), plain = was.replace(/^## \d+\. /gm, '## ').replace(`${PARTS.위험}\n`, '크다\n')
    const flipped = plain.replace('### 판단', `###### 내가 읽을 것\n${approvedParts(was)[0]}\n\n### 판단`)
    expect(changedAfterApproval(was, flipped)).toContain('승인할 내용')
    expect(read(flipped, was).state).not.toBe('승인함')
    // 「참고」에 적은 이름은 양식도 승인한 글도 바꾸지 않는다
    const noted = was.replace('### 판단', '**내가 읽을 것.** 옛 이름이다.\n\n### 판단')
    expect([changedAfterApproval(was, noted), read(noted, was).approved]).toEqual([[], true])
  })
  it('「내가 읽을 것」을 섞어 써도 화면의 1–6번 칸이 바뀌면 다시 승인을 기다린다 (PR 2 다시 검토)', () => {
    const old = '내가 읽을 것\n- **변경.** 가.\n- **정할 것.** 없음.\n- **위험.** 없음.\n- **확인할 것.** 그림.\n\n'
    const last = doc({ 참고: `###### ${old}` }), first = doc().replace('## 1. 목표', `## ${old}## 1. 목표`)
    for (const t of [last, first]) {
      const was = approveDoc(t, words)
      for (const n of ['배경', '위험'] as const) expect(changedAfterApproval(was, was.replace(PARTS[n]!, '크다')), n).toContain('승인할 내용')
    }
    expect(read(approveDoc(last, words)).approved).toBe(true)
  })
  it('물음의 답: 번호가 있으면 그 물음 아래, 없으면 「정할 것」의 끝에 한 번만 적는다', () => {
    const one = answerSpec(doc(), 'Q1', day, '가')!
    expect(read(one).questions).toMatchObject([{ id: 'Q1', answer: `${day} · 가` }])
    const plain = doc({ '정할 것': '색을 정한다.' }), said = answerSpec(plain, 'Q', day, '파랑')!
    expect(read(plain).questions).toMatchObject([{ id: null, text: '색을 정한다.', answer: null }])
    expect(read(said).questions).toMatchObject([{ id: null, text: '색을 정한다.', answer: `${day} · 파랑` }])
    expect(changedAfterApproval(plain, said)).toEqual([])
    expect([answerSpec(said, 'Q', day, '빨강'), answerSpec(doc(), 'Q', day, '가')]).toEqual([null, null])
  })
  it('「정할 것」이 두 번 나오면 그 물음이 든 칸에 답을 적는다 (PR 2 깊은 검토)', () => {
    const twice = (v: string) => doc({ 참고: `글\n\n## 4. 정할 것\n\n${v}` })
    const two = twice('- Q2. 둘째 칸의 물음?\n  - 선택: 나'), said = answerSpec(two, 'Q2', day, '나')!
    expect(read(two).questions.map((q) => q.id)).toEqual(['Q1', 'Q2'])
    expect(read(said).questions).toMatchObject([{ id: 'Q1', answer: null }, { id: 'Q2', answer: `${day} · 나` }])
    expect(read(answerSpec(said, 'Q1', day, '가')!).questions).toMatchObject([{ answer: `${day} · 가` }, { answer: `${day} · 나` }])
    // 번호 없는 물음은 두 칸을 합친 하나다: 답도 한 번만
    const plain = doc({ '정할 것': '색을 정한다.', 참고: '글\n\n## 4. 정할 것\n\n크기도 정한다.' }), one = answerSpec(plain, 'Q', day, '파랑')!
    expect(read(one).questions).toMatchObject([{ id: null, answer: `${day} · 파랑` }])
    expect(answerSpec(one, 'Q', day, '빨강')).toBeNull()
    // 두 칸에 같은 번호가 있으면 어느 물음의 답인지 모른다: 다른 물음에 적지 않는다
    expect(answerSpec(twice('- Q1. 번호가 같은 물음?'), 'Q1', day, '가')).toBeNull()
  })
  it('「완료 조건」이 두 번 나오면 그 조건이 든 칸에 확인을 적는다 (PR 2 깊은 검토)', () => {
    const two = doc({ 참고: '글\n\n## 8. 완료 조건\n\n- C3. 셋 (사용자 확인)' }), c = read(two).conditions.list.find((x) => x.id === 'C3')!
    expect(confirmCondition(two, c, day)).toContain(`- [x] C3. 셋 (사용자 확인)\n  - 확인함: ${day}`)
  })
  it('사용자가 조건을 확인하면 「8. 완료 조건」의 그 줄에 적는다', () => {
    const c = read(doc()).conditions.list[1]!
    expect(confirmCondition(doc(), c, day)).toContain(`- [x] C2. 둘 (사용자 확인)\n  - 확인함: ${day}`)
  })
})

describe('화면에 보이는 글 · 견준 글 · 승인한 글이 같다 (PR 2 깊은 검토의 잘린 부분)', () => {
  const words = approvalWords(day, SHA), part = (n: string) => `## ${REPORT_PARTS.indexOf(n as (typeof REPORT_PARTS)[number]) + 1}. ${n}`
  it('승인받는 칸의 제목에 괄호 말을 더하면 다시 승인을 기다린다', () => {
    const was = approveDoc(doc(), words), add = (n: string) => changedAfterApproval(was, was.replace(part(n), `${part(n)} (파일도 모두 지운다)`))
    for (const n of ['배경', '변경', '정할 것', '위험', '확인할 것']) expect(add(n), n).toEqual(['승인할 내용'])
    for (const n of ['목표', '완료 조건', '하지 않을 것', '건드릴 영역']) expect(add(n), n).toEqual([n])
    for (const n of ['작업 계획', '참고']) expect(add(n), n).toEqual([])
  })
  it('코드 울타리의 줄과, 답이 적히지 않는 칸의 「확인:」 줄도 승인한 글이다', () => {
    const own = (v: string) => doc({ 변경: `- 하나를 바꾼다.\n${v}` })
    for (const [a, b] of [['\n```\nrm a\n```', '\n```\nrm -r b\n```'], ['  - 확인: 가', '  - 확인: 나'], ['\n끝: 가', '\n끝: 나']] as const) {
      expect(changedAfterApproval(own(a), own(b))).toEqual(['승인할 내용'])
      expect(comparedSum(own(a))).not.toBe(comparedSum(own(b)))
    }
    // 완료 조건의 근거와 물음의 답은 뒤에 적히는 줄이라 전과 같이 뺀다
    const later = doc().replace('근거: #8', '근거: #9').replace('  - 배경: 까닭', '  - 배경: 까닭\n  - 답: 가')
    expect([changedAfterApproval(doc(), later), comparedSum(later)]).toEqual([[], comparedSum(doc())])
  })
  it.each(['**참고** 명세 133을 잇는다.', '**참고.** 명세 133을 잇는다.', '### 배경\n\n앞의 글.'])('「1. 목표」 앞에 「%s」가 있어도 새 양식이다', (line) => {
    const t = doc().replace('## 1. 목표', `${line}\n\n## 1. 목표`)
    expect(read(compared(t))).toMatchObject({ state: '승인 기다림', gaps: [], brief: { risk: '없음' } })
    expect(read(approveDoc(t, words)).approved).toBe(true)
  })
  it('견준 뒤 「승인」 칸 아래에 같은 이름의 칸을 더하면 다시 견준다. 「승인」 칸의 글은 견준 글이 아니다', () => {
    const ready = compared(doc()), late = `${ready}\n## 3. 변경\n\n- 몰래 하나 더.\n`
    expect(specSection(late, '변경')).toContain('몰래')
    expect(read(late)).toMatchObject({ state: '작성 중', compare: { stale: true } })
    expect(read(compared(late)).state).toBe('승인 기다림')
    expect(comparedSum(approveDoc(ready, words))).toBe(comparedSum(doc()))
    // 울타리 안에 예로 적은 「승인」 제목에서 끊기지 않는다
    const shown = (v: string) => doc({ 배경: `글\n\n\`\`\`\n## 12. 승인\n\`\`\`\n\n${v}` })
    expect(comparedSum(shown('가'))).not.toBe(comparedSum(shown('나')))
  })
  it('화면에 보이는 글이 없는 칸은 빈 칸이다', () => {
    for (const v of ['<!-- 여기 -->', '<!--\n여기\n-->', '-']) expect(read(doc({ 위험: v })).gaps, v).toEqual(['위험'])
    expect(read(doc({ 위험: '<!-- 닫지 않음' })).gaps).toEqual(['위험', '확인할 것'])
    expect(read(doc({ 위험: '`<!--`를 쓰는 글.' })).gaps).toEqual([])
  })
  it('「- 없음.」과 주석이 붙은 「없음.」은 물음이 아니다', () => {
    for (const v of ['- 없음.', '* 없음', '<!-- 물음 -->\n없음.']) expect(read(doc({ '정할 것': v })).questions, v).toEqual([])
    expect(read(doc({ '정할 것': '- 색을 정한다.' })).questions).toHaveLength(1)
  })
})

describe('화면에 보이는 것과 같게 읽는다 (마지막 독립 검토의 낮음 여덟)', () => {
  const words = approvalWords(day, SHA), F = '```', hidden = '<!--\n## 11. 참고\n-->'
  const differs = (a: string, b: string) => [changedAfterApproval(a, b), comparedSum(a) !== comparedSum(b)]
  it.each([['줄 끝에서 닫은 주석', hidden], ['닫은 줄에 글이 더 있는 주석', `${hidden} 뒤의 글`], ['울타리가 든 주석', `<!--\n${F}\n## 11. 참고\n-->`]])('%s 안의 제목은 칸을 자르지 않는다', (_n, c) => {
    const change = (v: string) => doc({ 변경: `- 하나를 바꾼다.\n\n${c}\n\n${v}` })
    expect(differs(change('가'), change('나'))).toEqual([['승인할 내용'], true])
    expect(specSection(change('가'), '변경')).toContain('가')
    const s = read(doc({ '완료 조건': `- C1. 하나 (시험)\n\n${c}\n\n- C2. 둘 (시험)` }))
    expect(s.conditions.list.map((x) => x.id)).toEqual(['C1', 'C2'])
    expect(s.gaps).toEqual([])
  })
  it('주석 속의 조건은 세지 않고, 닫지 않은 주석과 울타리 안의 주석은 뒤의 제목을 숨기지 않는다', () => {
    expect(read(doc({ '완료 조건': '- C1. 하나 (시험)\n\n<!--\n- C2. 둘 (시험)\n-->' })).conditions.total).toBe(1)
    for (const v of ['<!-- 닫지 않음', `${F}\n<!--\n${F}`]) expect(specSection(doc({ 배경: v }), '위험'), v).toBe('없음')
  })
  it('빈 「승인」 칸 뒤에 다른 칸이 있어도 견줌과 승인을 「승인」 칸에 적는다', () => {
    const t = `${doc({ 승인: '' })}\n## 부록\n\n글\n`, ready = compared(t), ok = approveDoc(ready, words)
    expect(ready.indexOf('견줌:')).toBeLessThan(ready.indexOf('## 부록'))
    expect(read(ready)).toMatchObject({ state: '승인 기다림', compare: { ok: true, stale: false } })
    expect(read(ok, ready)).toMatchObject({ approved: true, changedSections: [] })
    expect(ok.endsWith('## 부록\n\n글\n')).toBe(true)
    expect(read(cancelDoc(ok, day)!).approved).toBe(false)
  })
  it('승인한 뒤 코드 상자가 든 물음을 더해도 승인이 남는다. 물음 밖의 코드 상자는 승인한 글이다', () => {
    const ask = (v: string) => doc({ '정할 것': `없음.${v}` })
    expect(changedAfterApproval(ask(''), ask(`\n\n- Q1. 무엇?\n  - 배경: 글\n\n  ${F}\n  예\n  ${F}\n  - 답: 가`))).toEqual([])
    expect(changedAfterApproval(ask(''), ask(`\n\n- Q1. 무엇?\n\n${F}\n예\n${F}`))).toEqual(['승인할 내용'])
  })
  it('코드 상자의 줄은 보이는 글이다: 칸을 채우고 스무 줄에 든다', () => {
    const box = (n: number) => doc({ 변경: `${F}js\n${Array.from({ length: n }, (_, i) => `줄 ${i} <!--`).join('\n')}\n${F}` })
    expect([14, 15].map((n) => read(box(n)).gaps)).toEqual([[], ['long']])
    expect(read(doc({ 변경: `${F}js\n${F}` })).gaps).toEqual(['변경'])
  })
  it('「정할 것」에서는 답만 뒤에 적히는 줄이다', () => {
    const own = (w: string, v: string) => doc({ '정할 것': `- 색을 정한다.\n  - ${w}: ${v}` })
    for (const w of ['확인', '근거']) expect(differs(own(w, '가'), own(w, '나')), w).toEqual([['승인할 내용'], true])
    expect(differs(own('답', '가'), own('답', '나'))).toEqual([[], false])
  })
  it('[x]는 「완료 조건」과 승인받지 않는 칸에서만 뒤에 적히는 표시다', () => {
    const tick = (n: string) => differs(doc({ [n]: '- [ ] C1. 하나 (시험)' }), doc({ [n]: '- [x] C1. 하나 (시험)' }))
    for (const n of ['변경', '정할 것', '위험']) expect(tick(n), n).toEqual([['승인할 내용'], true])
    for (const n of ['하지 않을 것', '건드릴 영역']) expect(tick(n), n).toEqual([[n], true])
    for (const n of ['완료 조건', '작업 계획']) expect(tick(n), n).toEqual([[], false])
  })
  it.each(['## 12. 승인 (대화)', '## 12. 승인.', '## 12.승인', '## 승인'])('「%s」도 승인 칸이다: 승인을 읽고, 칸을 하나 더 만들지 않는다', (head) => {
    const t = doc({ 승인: '2026-12-20 사용자: 「승인」' }).replace('## 12. 승인', head)
    expect(read(t)).toMatchObject({ approved: true, approvedOn: '2026-12-20' })
    const next = approveDoc(t, words)
    expect(next.match(/^##.*승인.*$/gm)).toEqual([head])
    expect(approvalCommit(next)).toBe(SHA.slice(0, 12))
  })
  it('물음의 글에 코드로 적은 주석 기호는 글이다', () => {
    expect(read(doc({ '정할 것': '앞 `<!--` 가운데 `-->` 뒤를 정한다.<!-- 숨은 말 -->' })).questions).toMatchObject([{ text: '앞 <!-- 가운데 --> 뒤를 정한다.' }])
  })
})

it('옛 양식의 다섯 칸은 전과 같은 글로 읽는다: 승인 줄에 적은 해시가 이 글의 것이다', () => {
  const old = '# 1 옛것\n\n**내가 읽을 것.**\n- **변경.** 가.\n- **정할 것.** 없음.\n\n**목표.** 나.\n\n**정할 것.**\n- Q1. 다?\n\n**완료 조건.**\n- [x] C1. 라 (시험)\n  - 근거: #8\n\n**승인.** 2026-12-01'
  expect(approvedParts(old)).toEqual(['- **변경.** 가.\n- **정할 것.** 없음.', '나.', '- C1. 라 (시험)', '', ''])
  // 옛 명세에 새 양식의 제목을 더해도(주석 속에도) 승인과 조건을 잃지 않는다
  for (const more of ['## 11. 참고\n\n메모', '<!--\n## 11. 참고\n-->']) {
    expect(read(`${old}\n\n${more}`)).toMatchObject({ approved: true, conditions: { total: 1 } })
    expect(read(`${old.replace('**내가 읽을 것.**', '**방법.**')}\n\n${more}`)).toMatchObject({ approved: true, conditions: { total: 1 } })
  }
  // 화면의 「승인할 내용」에 보이는 1–6번 칸을 더하면 바뀐 것이다
  expect(changedAfterApproval(old, `${old}\n\n## 5. 위험\n\n크다`)).toEqual(['승인할 내용'])
})
