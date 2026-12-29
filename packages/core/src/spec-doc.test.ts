// 명세 · 목표 글을 읽는 함수 (명세 133). 꼴은 .agents/specs/README.md
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { specLinkOf } from './contract/agentWork.js'
import { branchAgent, changedAfterApproval, readSpecDoc, REPORT_PARTS, specApproval, okKey, type SpecPr } from './spec-doc.mjs'
import { realFrom } from './spec-evidence.mjs'
import { linkSpecPrs } from './spec-progress.mjs'

const file = '.agents/specs/200-sample.md'
const doc = (o: { front?: string; conditions?: string; approval?: string; extra?: string } = {}) => `---
area: 가 영역
goal: 없음
${o.front ?? ''}
---
# 200 보기

**목표.** 첫 문장이다. 둘째 문장이다.

**완료 조건.**
${o.conditions ?? '- C1. 하나 (시험)\n- C2. 둘 (사용자 확인)'}

**건드릴 영역.** 고위험 \`apps/server/src/app.ts\`, \`app.ts\`, \`../secret.txt\`, \`apps/web/\`, \`AGENTS.md\`, \`pnpm test\`, \`https://a.b/c.md\`

${o.extra ?? ''}
**승인.** ${o.approval ?? '2026-12-20 사용자: 「승인」'}
`
const pr = (p: Partial<SpecPr> = {}): SpecPr => ({ number: 7, branch: 'claude/app-1a2b3c4d', state: 'open', files: [file, 'apps/server/src/app.ts'], ...p })
const state = (text: string, prs: SpecPr[] = [], f = file) => readSpecDoc(text, { file: f, prs, comparedText: text }).state
/** 글에 적힌 「맞음」을 모두 앱이 연 확인 대화가 적은 때의 기록 */
const okOn = (text: string) => Object.fromEntries(readSpecDoc(text, { file }).conditions.list.flatMap((c) => (c.review?.claimed ? [[okKey(c.id), { sum: c.sum, date: c.review.text.slice(0, 10) }]] : [])))
/** 글에 적힌 「확인함」과 「맞음」을 모두 앱이 기록한 때의 상태 */
const pressedState = (text: string, prs: SpecPr[] = []) => {
  const pressed = Object.fromEntries(readSpecDoc(text, { file }).conditions.list.flatMap((c) => (c.claimed ? [[c.id, { sum: c.sum, date: c.claimed }]] : [])))
  return readSpecDoc(text, { file, prs, pressed: { ...okOn(text), ...pressed } }).state
}
const built = '- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: 2026-12-21 · 맞음\n'

describe('상태 여섯', () => {
  it('작성 중 · 승인 기다림은 머리말에서, 승인함은 「승인」 칸에서 읽는다', () => {
    expect(state(doc({ approval: '승인 전.' }))).toBe('작성 중')
    // 네 칸과 다른 에이전트가 견준 결과가 있어야 승인 기다림이다 (자세한 것은 doc-edit.test.ts)
    const own = '**내가 읽을 것.**\n- **변경.** 가.\n- **정할 것.** 없음.\n- **위험.** 없음.\n- **확인할 것.** 없음.\n\n'
    expect(state(doc({ approval: '승인 전.', front: 'status: 승인 기다림' }))).toBe('작성 중')
    expect(state(doc({ approval: '승인 전.\n\n견줌: 2026-12-19 · abcdef1 · 맞음', front: 'status: 승인 기다림', extra: own }))).toBe('승인 기다림')
    expect(state(doc())).toBe('승인함')
    // 승인하기 전에는 PR이 열려도 진행 중이 아니다
    expect(state(doc({ approval: '승인 전.' }), [pr()])).toBe('작성 중')
  })
  it('진행 중은 승인한 뒤 일을 한 PR이 있을 때다', () => {
    expect(state(doc(), [pr()])).toBe('진행 중')
    expect(state(doc(), [pr({ state: 'merged', date: '2026-12-20' })])).toBe('진행 중')
    expect(state(doc(), [pr({ state: 'merged', date: '2026-12-19' })]), '승인하기 전에 합친 PR').toBe('승인함')
    expect(state(doc(), [pr({ files: [file, '.agents/notes/a.md', 'STATUS.md'] })]), '글만 고친 PR').toBe('승인함')
    expect(state(doc(), [pr({ files: ['apps/a.ts', file, ...[1, 2, 3, 4, 5].map((n) => `.agents/specs/${n}-x.md`)] })]), '명세 여럿을 손본 PR').toBe('승인함')
    expect(state(doc(), [pr({ trusted: false })]), '다른 계정 · fork의 PR').toBe('승인함')
  })
  it('사용자 확인만 남으면 확인 기다림, 모두 지나고 열린 PR이 없으면 완료다', () => {
    const left = doc({ conditions: `${built}- C2. 둘 (사용자 확인)` }), done = doc({ conditions: `${built}- [x] C2. 둘 (사용자 확인)\n  - 확인함: 2026-12-22` })
    expect(readSpecDoc(left, { file, pressed: okOn(left) })).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C2', text: '둘 (사용자 확인)' }], conditions: { total: 2, done: 1 } })
    expect(pressedState(done)).toBe('완료')
    expect(readSpecDoc(done, { file, pressed: okOn(done) }).state, '앱에서 누른 기록이 없는 「확인함」').toBe('확인 기다림')
    expect(state(left), '앱의 기록이 없는 「맞음」').toBe('진행 중')
    expect(pressedState(done, [pr()])).toBe('진행 중')
    expect(pressedState(done.replace('[x] C2', 'C2')), '다시 연 조건').toBe('진행 중')
    expect(pressedState(done.replace('확인함: 2026-12-22', '아님: 2026-12-22 · 색이 다르다'))).toBe('진행 중')
  })
  it('다른 에이전트의 확인이 없거나 어긋나면 완료가 아니다', () => {
    for (const c of ['- [x] C1. 하나 (시험)\n  - 근거: #8', '- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: 2026-12-21 · 어긋남', '- [x] C1. 하나 (시험)']) expect(state(doc({ conditions: c }))).toBe('진행 중')
  })
  it('archive의 글은 완료이고 「끝:」의 말을 함께 준다', () => {
    const r = readSpecDoc(`${doc()}\n끝: 2026-12-22 · 그만둠 · #9\n`, { file: '.agents/specs/archive/200-sample.md' })
    expect(r).toMatchObject({ state: '완료', archived: true, end: { date: '2026-12-22', word: '그만둠' }, checks: [] })
  })
  it('「설계 참고」는 상태가 없다', () => expect(readSpecDoc(doc({ extra: '> **설계 참고다.** 승인할 작업이 아니다.\n' }), { file })).toMatchObject({ state: null, design: true }))
  it('승인한 뒤 다섯 칸이 바뀌면 승인 기다림으로 돌아간다. 근거를 적는 것은 바꾼 것이 아니다', () => {
    const before = doc(), checked = doc({ conditions: `${built}- C2. 둘 (사용자 확인)` })
    expect(changedAfterApproval(before, checked)).toEqual([])
    expect(readSpecDoc(before.replace('C1. 하나', 'C1. 하나 더'), { file, approvedText: before })).toMatchObject({ state: '승인 기다림', changedSections: ['완료 조건'] })
    expect(readSpecDoc(doc({ extra: '**바꿀 것.** 방법을 바꿨다.\n' }), { file, approvedText: before }).state).toBe('승인함')
  })
  it('옮긴 옛 명세는 적힌 조건만 남은 것으로 본다', () => {
    const moved = doc({ conditions: '- C1. 하나 (시험)\n- C2. 둘\n\n옮김: 2026-12-24 · 사용자 확인만 남음 · C2' })
    // C2 하나만 남긴 진짜 옛 명세는 없어 C3 하나인 111로 본다
    const old = '.agents/specs/111-chat-two-layers.md', three = moved.replace('- C2. 둘', '- C2. 둘\n- C3. 셋').replace('남음 · C2', '남음 · C3')
    expect(readSpecDoc(three, { file: old, prs: [pr({ files: [old, 'a.ts'] })] })).toMatchObject({ state: '확인 기다림', checks: [{ id: 'C3' }], conditions: { done: 0 } })
    const done = three.replace('- C3. 셋', '- [x] C3. 셋\n  - 확인함: 2026-12-25'), sum = readSpecDoc(done, { file: old }).conditions.list[2]!.sum
    expect(readSpecDoc(done, { file: old, pressed: { C3: { sum, date: '2026-12-25' } } }).state).toBe('완료')
    // 다른 글이나 다른 조건에 적은 「옮김:」 줄은 읽지 않는다
    expect(pressedState(moved.replace('- C2. 둘', '- [x] C2. 둘\n  - 확인함: 2026-12-25'))).toBe('진행 중')
    for (const [text, f] of [[moved, file], [moved, old], [three.replace('2026-12-24 · 사용자', '2026-12-25 · 사용자'), old], [three, '.agents/specs/constructor.md']] as const) expect(readSpecDoc(text, { file: f }).moved, f).toBeNull()
  })
})

describe('승인', () => {
  it('「견줌:」 줄은 승인으로 읽지 않는다', () => {
    expect(specApproval(doc({ approval: '승인 전.\n견줌: 2026-12-24 · abc1234 · 맞음' })).approved).toBe(false)
    expect(specApproval(doc({ approval: '\n견줌: 2026-12-24 · abc1234 · 맞음' })).approved).toBe(false)
    expect(specApproval(doc({ approval: '\n- 견줌: 2026-12-24 · abc1234 · 맞음\n승인 전.' })).approved).toBe(false)
    expect(specApproval(doc({ approval: '\n견줌: 2026-12-24 · abc1234 · 맞음\n2026-12-25 「승인」' }))).toEqual({ approved: true, date: '2026-12-25' })
  })
  it('승인 전이라는 말, 날짜 없는 말, 코드 울타리 안의 보기는 승인이 아니다', () => {
    for (const a of ['승인 전 (12/24)', '(승인 전)', '아직. 12/24에 묻는다', '미승인 2026-12-24', '사용자가 좋다고 했다', '(설명이다)']) expect(specApproval(doc({ approval: a })).approved, a).toBe(false)
    expect(specApproval('# a\n```\n**승인.** 2026-12-24\n```\n').approved).toBe(false)
  })
  it('「없음」으로 시작하면 뒤에 날짜가 있어도 승인이 아니다', () => {
    for (const a of ['없음', '없음. 2026-12-28 초안을 쓴다.', '- 없음 (12/28 초안)', '(없음. 2026-12-28 초안)', '(없음)\n2026-12-28 초안을 쓴다.', '\n\n( 없음. )\n\n2026-12-28 초안을 쓴다.']) expect(specApproval(doc({ approval: a })), a).toEqual({ approved: false, date: null })
    const report = (approval: string) => `# 200 보기\n\n## 승인할 내용\n\n${REPORT_PARTS.map((n, i) => `## ${i + 1}. ${n}\n\n${n === '승인' ? approval : '글이다.'}\n`).join('\n')}`
    expect(readSpecDoc(report('없음. 2026-12-28 초안을 쓴다.'), { file })).toMatchObject({ state: '작성 중', approved: false, approvedOn: null })
    expect(readSpecDoc(report('2026-12-28 「승인」'), { file })).toMatchObject({ approved: true, approvedOn: '2026-12-28' })
    // 첫 글에 「없음」이 들어 있기만 한 승인은 그대로 승인이다
    expect(specApproval(doc({ approval: '2026-12-28 「승인」. 고칠 것 없음.' })).approved).toBe(true)
    expect(specApproval(doc({ approval: '(이력 없음)\n2026-12-28 「승인」' })).approved).toBe(true)
  })
  it('괄호로만 된 설명 줄은 건너뛰고, 해가 없는 날짜는 고친 날에 가까운 해로 읽는다', () => {
    expect(specApproval(doc({ approval: '(이력이다.)\n- 2026-12-16 「가자」' })).date).toBe('2026-12-16')
    expect(specApproval(doc({ approval: '12/30 「승인」' }), '2027-01-02').date).toBe('2026-12-30')
    expect(specApproval(doc({ approval: '12/30 「승인」' }))).toEqual({ approved: true, date: null })
  })
})

describe('칸', () => {
  it('제목 · 한 줄 설명 · 상위 목표 · 영역', () => {
    expect(readSpecDoc(doc(), { file })).toMatchObject({ number: 200, title: '200 보기', summary: '첫 문장이다.', area: ['가 영역'], goal: null })
    expect(readSpecDoc(doc({ front: 'title: "다른: 제목"\nsummary: 한 줄' }), { file })).toMatchObject({ title: '다른: 제목', summary: '한 줄' })
    expect(readSpecDoc(doc().replace('area: 가 영역', 'area: [나, "다 라", 나, 가 영역]'), { file }).area).toEqual(['나', '다 라', '가 영역'])
    expect(readSpecDoc('본문뿐', { file })).toMatchObject({ title: '200-sample', area: [], state: '작성 중' })
    // 머리말이 없는 옛 글은 본문의 줄에서 읽는다
    expect(readSpecDoc('# a\n\n상위 목표: [이름](../goals/2026-12-16-x.md)\n', { file }).goal).toBe('2026-12-16-x')
  })
  it('근거가 없는 [x]는 세지 않고, 근거는 가리키는 것이 있어야 한다', () => {
    const count = (c: string) => readSpecDoc(doc({ conditions: c }), { file }).conditions.done
    expect(count('- [x] C1. 하나 (시험)')).toBe(0)
    expect(count('- [x] C1. 하나 (시험)\n  - 근거: 돌려 봤다')).toBe(0)
    expect(count('- [x] C1. 하나 (시험)\n  - 근거: a/b.test.ts'), '백틱 없이 적은 경로').toBe(0)
    expect(count('- C1. 하나 (시험)\n  - 근거: #8')).toBe(0)
    expect(count('- [x] C1. 하나 (시험)\n  - 근거: `a/b.test.ts`')).toBe(1)
    expect(count('- [x] C1. 하나 (시험 · 사용자 확인)\n  - 근거: #8')).toBe(0)
  })
  it('main의 글에서는 근거가 진짜여야 센다: 합친 PR이고 저장소에 있는 파일이다', () => {
    const files = ['a/b.test.ts', 'docs/shots/x.png', '.agents/specs/1-x.md'], real = realFrom([8], files, 'git@github.com:Own/Repo.git')
    const count = (e: string) => readSpecDoc(doc({ conditions: `- [x] C1. 하나 (시험)\n  - 근거: ${e}` }), { file, real }).conditions.done
    for (const e of ['#8', '`a/b.test.ts`', '`b.test.ts` 「이름」', '`a/b.test.ts:12`', '#8 · `pnpm test`', '[그림](../../docs/shots/x.png)', '#8 · `docs/shots/`', 'https://github.com/own/repo/pull/8', '#8 · https://github.com/a/b/pull/99999']) expect(count(e), e).toBe(1)
    for (const e of ['#99999', '`아무 말`', '`docs/shots/none.png`', '#8 · #99999', '#8 · [그림](../../docs/shots/none.png)', 'https://example.com/x', 'https://github.com/own/repo/pull/9']) expect(count(e), e).toBe(0)
    // 주소는 이 저장소의 PR일 때만 센다. 다른 저장소의 같은 번호와 폴더만 적은 것은 근거가 아니다
    for (const e of ['https://github.com/a/b/pull/8', 'https://github.com/own/repo-two/pull/8', '`docs/shots/`', '`docs/none/`']) expect(count(e), e).toBe(0)
    // 이 저장소가 어디인지 모르면 주소는 세지 않는다
    expect(readSpecDoc(doc({ conditions: '- [x] C1. 하나 (시험)\n  - 근거: https://github.com/own/repo/pull/8' }), { file, real: realFrom([8], files) }).conditions.done).toBe(0)
    // 아직 main에 없는 초안은 꼴만 본다
    expect(readSpecDoc(doc({ conditions: '- [x] C1. 하나 (시험)\n  - 근거: #99999' }), { file }).conditions.done).toBe(1)
  })
  it('번호 없는 조건은 셀 수 없다고 하고, 번호 줄이 있으면 나머지 줄은 설명이다', () => {
    expect(readSpecDoc(doc({ conditions: '- 하나\n- 둘' }), { file }).conditions).toMatchObject({ total: 0, unnumbered: 2, countable: false })
    expect(readSpecDoc(doc({ conditions: '- 확인하는 조각: 1\n- C1. 하나' }), { file }).conditions).toMatchObject({ total: 1, unnumbered: 0, countable: true })
  })
  it('누가 정했는지 적은 괄호는 사용자 확인이 아니다', () => {
    const user = (s: string) => readSpecDoc(doc({ conditions: `- C1. ${s}` }), { file }).conditions.list[0]!.user
    for (const s of ['본다 (사용자)', '실제 확인(사용자): 본다', '본다 (시험 · 사용자 확인)', '본다(TeX가 있는 컴퓨터, 사용자 Mac 확인)']) expect(user(s), s).toBe(true)
    for (const s of ['본다(12/24 사용자)', '사용자가 고른다 (시험)', '본다 (12/23 사용자 「추천대로」)']) expect(user(s), s).toBe(false)
  })
  it('「내가 읽을 것」 네 칸과 「정할 것」의 물음', () => {
    const brief = (decide: string) => `## 내가 읽을 것\n\n- **변경.** 바뀐다.\n- **정할 것.** ${decide}\n- **위험.** 없음\n- **확인할 것.** 화면\n\n## 에이전트가 읽을 것\n\n`
    const r = readSpecDoc(doc({ extra: brief('색을 고른다.') }), { file })
    expect(r.brief).toEqual({ change: '바뀐다.', decide: '색을 고른다.', risk: '없음', check: '화면' })
    expect(r.questions).toEqual([{ id: null, text: '색을 고른다.', answer: null, background: null, options: [] }])
    expect(readSpecDoc(doc({ extra: brief('없음. 다 정했다.') }), { file }).questions).toEqual([])
    expect(readSpecDoc(doc({ extra: '**정할 것.** 설명\n- Q1. 하나?\n  - 배경: 까닭\n  - 선택: 가 — 추천하는 까닭\n  - 선택: 나\n  - 답: 그렇다\n- Q2. 둘?\n- 정한 것\n' }), { file }).questions).toEqual([{ id: 'Q1', text: '하나?', answer: '그렇다', background: '까닭', options: [{ name: '가', text: '추천하는 까닭' }, { name: '나', text: null }] }, { id: 'Q2', text: '둘?', answer: null, background: null, options: [] }])
  })
  it('선택마다 장점 · 단점 · 영향을, 물음마다 「고르기: 여럿」을 읽는다. 적히지 않은 것은 없다', () => {
    const ask = '**정할 것.**\n- Q1. 하나?\n  - 배경: 까닭\n  - 고르기: 여럿\n  - 선택: 가 — 설명\n    - 장점: 빠르다\n    - 단점: 작다\n    - 영향: `표`가 바뀐다\n  - 선택: 나\n- Q2. 둘?\n  - 고르기: 하나\n  - 장점: 선택이 없다\n'
    expect(readSpecDoc(doc({ extra: ask }), { file }).questions).toEqual([
      { id: 'Q1', text: '하나?', answer: null, background: '까닭', multi: true, options: [{ name: '가', text: '설명', pros: '빠르다', cons: '작다', effect: '표가 바뀐다' }, { name: '나', text: null }] },
      { id: 'Q2', text: '둘?', answer: null, background: null, options: [] },
    ])
  })
  it('여럿을 고르는 물음의 「추천」 줄은 이름을 가운뎃점으로 나눈다 (명세 177)', () => {
    const q = readSpecDoc(doc({ extra: '**정할 것.**\n- Q1. 하나?\n  - 고르기: 여럿\n  - 추천: 가 · 다\n  - 선택: 가\n  - 선택: 나\n  - 선택: 다\n' }), { file }).questions[0]!
    expect(q).toMatchObject({ multi: true, recommended: ['가', '다'] })
    expect(q.options.map((o) => o.name)).toEqual(['가', '나', '다'])
  })
  it('「건드릴 영역」은 저장소 기준 전체 경로만 읽는다', () => expect(readSpecDoc(doc(), { file }).paths).toEqual(['apps/server/src/app.ts', 'apps/web/', 'AGENTS.md']))
  it('맡은 에이전트는 열린 PR의 브랜치에서 읽는다', () => {
    expect(readSpecDoc(doc(), { file, prs: [pr()] }).agents).toEqual([{ pr: 7, branch: 'claude/app-1a2b3c4d', where: 'app', chat: '1a2b3c4d', name: null }])
    expect(branchAgent('codex/fix')).toEqual({ where: 'outside', chat: null, name: 'Codex' })
    expect(branchAgent('fix')).toEqual({ where: 'outside', chat: null, name: null })
  })
  it('제목의 「(명세 200 PR 1)」로도 잇고, 번호가 같은 명세가 둘이면 잇지 않는다', () => {
    const p = pr({ files: ['apps/a.ts'], title: '고침 (명세 200 PR 1) (#7)' })
    expect(state(doc(), linkSpecPrs([p], [file]))).toBe('진행 중')
    expect(state(doc(), linkSpecPrs([p], [file, '.agents/specs/archive/200-other.md']))).toBe('승인함')
    expect(state(doc(), linkSpecPrs([{ ...p, title: '명세 2001을 고침 (명세 2001)' }], [file]))).toBe('승인함')
  })
  it('설명의 `명세:` 줄로 잇는다: 바뀐 파일이 없는 초안 PR도 진행 중이다 (명세 133 PR 4)', () => {
    const claim = (o: Partial<SpecPr> = {}) => linkSpecPrs([pr({ files: [], branch: 'codex/fix', body: `명세: \`${file}\` · PR 2\n\nNot done: 모두`, ...o })], [file])
    expect(readSpecDoc(doc(), { file, prs: claim() })).toMatchObject({ state: '진행 중', prs: [7], agents: [{ where: 'outside', name: 'Codex' }] })
    expect(state(doc(), claim({ files: [file] })), '글만 고친 PR').toBe('진행 중')
    expect(readSpecDoc(doc(), { file: '.agents/specs/archive/200-sample.md', prs: claim() }).prs, '옮긴 명세').toEqual([7])
    expect(state(doc(), claim({ trusted: false })), '다른 계정 · fork의 PR').toBe('승인함')
    expect(state(doc(), claim({ body: `<!-- 명세: ${file} -->` })), '주석').toBe('승인함')
    // 줄이 다른 명세를 가리키면, 이 명세 파일을 함께 고쳤어도 이 명세를 맡은 PR이 아니다
    expect(state(doc(), claim({ files: [file, 'apps/a.ts'], body: '명세: .agents/specs/9-other.md' }))).toBe('승인함')
    expect(specLinkOf(claim()[0]!.body!)).toEqual({ spec: file, unit: 'PR 2' })
  })
})

it('설치 없이 node만으로 돈다 (agent-dev-status.mjs가 쓴다)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-doc-'))
  try {
    for (const f of ['spec-doc.mjs', 'spec-lines.mjs', 'spec-words.mjs', 'goal-parts.mjs']) fs.copyFileSync(fileURLToPath(new URL(`./${f}`, import.meta.url)), path.join(dir, f))
    fs.writeFileSync(path.join(dir, 'a.mjs'), `import { specApproval } from './spec-doc.mjs'\nconsole.log(specApproval('**승인.** 2026-12-24').approved)\n`)
    expect(execFileSync(process.execPath, [path.join(dir, 'a.mjs')], { encoding: 'utf8' }).trim()).toBe('true')
  } finally { fs.rmSync(dir, { recursive: true }) }
})
