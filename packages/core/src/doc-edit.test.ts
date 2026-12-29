// 앱 문서에서 고치고 승인하고 답할 때의 글 (명세 133 PR 5)
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { addTodo, answerSpec, approvableAgain, answerTodo, applyPatches, approvalWords, approveDoc, approveIdea, cancelDoc, compareDoc, docHunks, docTabOf, docWay, doneTodo, hasChange, ideaApproved, lockOf, LOCKED_ONE_BY_ONE, lockSettings, mergeDoc, newPrivate, privateIn, readPatches, savedByUser, sectionAt, setFront, setLocked, withBody } from './doc-edit.js'
import { approvalCommit, approvalMarks, comparedSum, changedAfterApproval, readSpecDoc, specApproval, type SpecPr } from './spec-doc.mjs'
import { PROTECTED_LIST_FILE, protectedPaths } from './chat-protected.js'
import { askRules, FIXED_PROTECTED } from './protected-edit.js'
import { openTodos, readTodo, todoAsks } from './dev-status.mjs'

const file = '.agents/specs/200-sample.md'
const spec = (approval = '**승인.** 승인 전.', extra = '') => `---
area: [가 영역]
status: 승인 기다림
goal: 없음
---
# 200 보기

**내가 읽을 것.**
- **변경.** 하나를 바꾼다.
- **정할 것.** 색을 정한다.
- **위험.** 없음.
- **확인할 것.** 그림.

**목표.** 첫 문장이다.

**완료 조건.**
- [x] C1. 하나 (시험)
  - 근거: #8
- C2. 둘 (시험)

**정할 것.**
- Q1. 무엇으로 할까요?
  - 배경: 까닭
  - 선택: 가 — 하나
- Q2. 언제 할까요?

## 방법

차례대로 한다.

${approval}
${extra}`
const SHA = 'a'.repeat(40)
const day = '2026-12-25'
const lines = (a: string, b: string) => docHunks(a, b).map((h) => [h.del.length, h.add.length])

describe('승인 칸', () => {
  const words = approvalWords(day, SHA)
  it.each([['한 줄', '**승인.** 승인 전.'], ['아래 줄', '**승인.**\n\n승인 전.'], ['제목', '## 승인\n\n승인 전.'], ['칸이 없음', ''], ['견줌 줄이 있음', `**승인.**\n\n승인 전.\n\n견줌: 2026-12-24 · ${SHA} · 맞음`]])('%s: 승인을 적고 다른 줄은 그대로 둔다', (_n, a) => {
    const before = spec(a), after = approveDoc(before, words)
    expect(specApproval(after)).toMatchObject({ approved: true, date: day })
    expect(approvalCommit(after)).toBe(SHA.slice(0, 12))
    expect(changedAfterApproval(before, after)).toEqual([])
    // 바뀐 곳은 둘이다: 지운 머리말의 status 줄과 승인 줄
    expect(docHunks(before, after)[0]).toMatchObject({ del: ['status: 승인 기다림'], add: [] })
    expect(lines(before, after).length).toBe(2)
  })
  it('머리말에 status만 있던 글도 승인과 취소를 오갈 수 있다', () => {
    const only = '---\nstatus: 승인 기다림\n---\n# 목표\n\n**승인.** 승인 전.\n', ok = approveDoc(only, words)
    expect(ok.startsWith('# 목표\n')).toBe(true)
    expect(cancelDoc(ok, day)!.startsWith('---\nstatus: 승인 기다림\n---\n# 목표\n')).toBe(true)
  })
  it('다시 승인하면 앞의 승인 말을 아래에 남긴다', () => {
    const again = approveDoc(spec('**승인.** 2026-12-20 사용자: 「승인」'), words)
    expect(approvalCommit(again)).toBe(SHA.slice(0, 12))
    expect(again).toContain('2026-12-20 사용자: 「승인」')
  })
  it('견줌 줄만 있는 명세는 승인함이 아니고, 견준 뒤에만 승인 기다림이다', () => {
    const none = spec(), sum = `글 \`${comparedSum(none)}\``, line = `견줌: 2026-12-24 · ${SHA} · ${sum} · 맞음`, done = compareDoc(none, line)
    const state = (t: string) => readSpecDoc(t, { file }).state
    expect(state(none)).toBe('작성 중')
    expect(state(done)).toBe('승인 기다림')
    expect(state(compareDoc(none, `견줌: 2026-12-24 · ${SHA} · ${sum} · 빠짐 — 위험`))).toBe('작성 중')
    expect(state(done.replace('첫 문장', '새 문장')), '견준 뒤 바뀐 글').toBe('작성 중')
    expect(state(answerSpec(done, 'Q1', day, '가')!), '답을 적은 것은 바뀐 것이 아니다').toBe('승인 기다림')
    expect(compareDoc(done, line.replace('24', '25')).match(/견줌:/g)).toHaveLength(1)
    const old = compareDoc(none, `견줌: 2026-12-24 · ${SHA} · 맞음`)
    expect(state(old), '해시도 견준 글도 없으면 통과가 아니다').toBe('작성 중')
    expect(readSpecDoc(old, { file, comparedText: none }).state).toBe('승인 기다림')
    expect(state(done.replace('- **위험.** 없음.\n', ''))).toBe('작성 중')
    expect(readSpecDoc(done.replace('- **위험.** 없음.\n', ''), { file }).gaps).toEqual(['위험'])
    expect(state(done.replace('- **위험.** 없음.', `- **위험.** 없음.\n${Array.from({ length: 9 }, (_, i) => `  - ${i}`).join('\n')}`))).toBe('작성 중')
  })
  it('취소하면 승인 전으로 돌아가고 앞의 승인을 남긴다. 다시 승인할 수 있다', () => {
    const ok = approveDoc(compareDoc(spec(), `견줌: 2026-12-24 · ${SHA} · 글 \`${comparedSum(spec())}\` · 맞음`), words), back = cancelDoc(ok, day)!
    expect(specApproval(back).approved).toBe(false)
    expect(readSpecDoc(back, { file }).state).toBe('승인 기다림')
    expect(back).toContain('취소한 승인: 2026-12-25 앱에서')
    expect(cancelDoc(back, day)).toBeNull()
    expect(specApproval(approveDoc(back, words)).approved).toBe(true)
  })
  it.each(['**승인.** 없음. 2026-12-24 초안을 쓴다.', '**승인.**\n\n없음. 2026-12-24 초안을 쓴다.', '## 승인\n\n없음. 2026-12-24 초안을 쓴다.', '## 승인\n\n(없음)\n승인 전.', '## 승인\n\n(없음)\n\n2026-12-24 초안을 쓴다.', '**승인.**\n\n(없음)\n아직. 12/24에 묻는다.', '**승인.** (없음)\n2026-12-24 초안을 쓴다.', '## 승인\n\n(승인 전)\n승인 전.', '## 승인\n\n(이력 없음)\n승인 전.'])('「없음」이나 괄호 줄이 있는 칸도 승인하고 취소하고 다시 승인할 수 있다: %j', (a) => {
    expect(specApproval(spec(a)).approved).toBe(false)
    const ok = approveDoc(spec(a), words), back = cancelDoc(ok, day)!
    expect(specApproval(ok)).toEqual({ approved: true, date: day })
    expect(approvalCommit(ok)).toBe(SHA.slice(0, 12))
    expect(specApproval(back).approved).toBe(false)
    expect(back).toContain('취소한 승인: 2026-12-25 앱에서')
    expect(approvalCommit(approveDoc(back, words))).toBe(SHA.slice(0, 12))
  })
  it('괄호 안에 날짜를 적은 승인을 취소하면 그 줄이 취소한 승인으로 남는다', () => {
    const back = cancelDoc(spec('## 승인\n\n(2026-12-20 「가자」)\n이력이다.'), day)!
    expect(specApproval(back).approved).toBe(false)
    expect(back).toContain('취소한 승인: (2026-12-20 「가자」)\n이력이다.')
  })
  it('승인한 뒤 다섯 칸이 바뀌면 승인 기다림이고, 방법만 바뀌면 그대로다', () => {
    const ok = approveDoc(spec(), words), pr: SpecPr = { number: 1, branch: 'x', state: 'open', files: [file, 'apps/a.ts'] }
    const read = (t: string) => readSpecDoc(t, { file, approvedText: ok, prs: [pr] })
    expect(read(ok.replace('C2. 둘', 'C2. 셋'))).toMatchObject({ state: '승인 기다림', changedSections: ['완료 조건'] })
    expect(read(ok.replace('차례대로', '거꾸로')).state).toBe('진행 중')
  })
})

it('승인 칸과 견줌 · 고침 줄만 표시로 본다', () => {
  const ok = approveDoc(spec(), approvalWords(day, SHA))
  expect(approvalMarks(ok.replace('차례대로', '거꾸로'))).toBe(approvalMarks(ok))
  for (const [a, b] of [['aaaaaaaaaaaa', 'aaaaaaaaaaab'], ['차례대로', '고침: 2026-12-25 · 목표 · x\n차례대로'], ['차례대로', '견줌: x'], ['## 방법', '### 승인\n\n## 방법\n\n**승인.** 2026-01-01\n']] as const) expect(approvalMarks(ok.replace(a, b)), b).not.toBe(approvalMarks(ok))
})
it('바꾼 것이 글에 들어 있는지 본다: 다른 줄이 함께 바뀌어도 된다', () => {
  const [a, b] = ['가\n나\n다\n', '가\n나2\n다\n']
  expect(hasChange(a, b, '머리\n가\n나2\n다3\n')).toBe(true)
  for (const now of [a, '가\n다\n', '가\n나\n나2\n다\n']) expect(hasChange(a, b, now), now).toBe(false)
  expect(hasChange('가', '  가', '가')).toBe(false)
})

describe('사용자가 직접 고친 승인한 글', () => {
  const ok = approveDoc(spec(), approvalWords(day, SHA))
  it('다섯 칸을 고치면 고침 줄을 한 번 적고 바뀐 조건의 [x]를 지운다', () => {
    const r = savedByUser(ok, ok.replace('C1. 하나', 'C1. 하나 더').replace('첫 문장', '새 문장'), day)
    expect(r.sections).toEqual(['목표', '완료 조건'])
    expect(r.text.match(/^고침:.*$/gm)).toEqual([`고침: ${day} · 목표 · 완료 조건 · 사용자가 앱에서 직접 고침`])
    expect(r.text).toContain('- [ ] C1. 하나 더 (시험)')
    expect(readSpecDoc(r.text, { file }).conditions.list[0]?.checked).toBe(false)
    expect(savedByUser(r.text, r.text, day).text, '다시 저장해도 더 적지 않는다').toBe(r.text)
  })
  it('방법만 고치거나 승인하지 않은 글이면 적지 않는다', () => {
    const how = ok.replace('차례대로', '거꾸로'), draft = spec()
    expect(savedByUser(ok, how, day)).toEqual({ text: how, sections: [] })
    expect(savedByUser(draft, draft.replace('첫 문장', '새 문장'), day).sections).toEqual([])
  })
})

describe('물음과 할 일', () => {
  it('물음 아래에 답을 한 번만 적는다', () => {
    const one = answerSpec(spec(), 'Q1', day, '  가로\n합니다 ')!
    expect(one).toContain('  - 선택: 가 — 하나\n  - 답: 2026-12-25 · 가로 합니다\n- Q2.')
    expect(readSpecDoc(one, { file }).questions.map((q) => !!q.answer)).toEqual([true, false])
    expect(answerSpec(one, 'Q1', day, '나')).toBeNull()
    expect(answerSpec(spec(), 'Q9', day, '나')).toBeNull()
    // 바꾸기: 읽은 답이 그대로일 때만 그 줄을 바꾼다 (명세 177)
    const was = readSpecDoc(one, { file: '.agents/specs/1-a.md' }).questions.find((q) => q.id === 'Q1')!.answer!
    const two = answerSpec(one, 'Q1', '2026-12-26', '나', was)!
    expect(two).toBe(one.replace(was, '2026-12-26 · 나'))
    expect(answerSpec(two, 'Q1', day, '다', was)).toBeNull()
    expect(answerSpec(spec(), 'Q1', day, '다', was)).toBeNull()
  })
  it('번호 없는 물음의 답은 「내가 읽을 것」의 그 칸 아래에 적는다', () => {
    const t = spec().replace(/\*\*정할 것\.\*\*\n- Q1[\s\S]*?(?=## 방법)/, ''), one = answerSpec(t, 'Q', day, '파랑')!
    expect(readSpecDoc(t, { file }).questions).toMatchObject([{ id: null, answer: null }])
    expect(readSpecDoc(one, { file }).questions).toMatchObject([{ id: null, answer: `${day} · 파랑` }])
    expect(changedAfterApproval(t, one)).toEqual([])
  })
  const todo = '# 할 일\n\n## 내가 할 일\n\n- **1 앱을 깐다.** 처음부터.\n\n## 다음\n\n- **2 표를 고친다.** 글\n  - Q1. 어느 표인가요?\n    - 선택: 가\n- **3 이름을 바꾼다.**\n\n## 나중에\n\n- **4 나중.**\n'
  it('할 일의 물음에 답하고, 끝낸 일을 지우고, 한 줄을 더한다', () => {
    const id = readTodo(todo).next[0]!.id, a = answerTodo(todo, id, 'Q1', day, '가')!
    expect(todoAsks(openTodos(readTodo(todo), []))).toHaveLength(1)
    expect(todoAsks(openTodos(readTodo(a), []))).toHaveLength(0)
    expect(a).toContain('    - 선택: 가\n    - 답: 2026-12-25 · 가\n- **3')
    const gone = doneTodo(todo, readTodo(todo).mine[0]!.id)!
    expect(readTodo(gone).mine).toHaveLength(0)
    expect(lines(todo, gone)).toEqual([[1, 0]])
    expect(readTodo(addTodo(todo, '새 일.\n둘째 줄')!).next.map((x) => x.title)).toEqual([...readTodo(todo).next.map((x) => x.title), '새 일. 둘째 줄'])
    expect(doneTodo(todo, '없는 것')).toBeNull()
  })
  it('비전의 생각 한 줄에 승인한 날짜를 적는다', () => {
    const v = '# 비전\n\n**비전.** 글\n\n## 비전에 더할 것\n\n1. **빠르게.** 글\n   - 사용자의 말: 「빨리」\n2. **쉽게.** 글\n'
    const line = '1. **빠르게.** 글', out = approveIdea(v, '빠르게', line, day)!
    expect(approveIdea(v, '빠르게', '1. **빠르게.** 다른 글', day)).toBeNull()
    expect(ideaApproved(out.split('\n')[6]!)).toBe(day)
    expect(lines(v, out)).toEqual([[1, 1]])
    expect(approveIdea(out, '빠르게', out.split('\n')[6]!, day)).toBeNull()
  })
})

describe('고치지 않은 줄은 바이트까지 그대로다', () => {
  it('CRLF와 LF가 섞인 글에서도 고친 줄만 바뀐다', () => {
    const t = '---\r\na: 1\r\n---\r\n# 제목\r\n둘\n셋\r\n넷'
    expect(withBody(t, '# 제목\n둘\n셋\n넷')).toBe(t)
    expect(withBody(t, '# 제목\n둘\n새 줄\n셋\n넷')).toBe('---\r\na: 1\r\n---\r\n# 제목\r\n둘\n새 줄\r\n셋\r\n넷')
  })
  it('머리말은 고친 칸의 줄만 바뀐다', () => {
    const t = spec(), out = setFront(t, { goal: '2026-12-01-g', area: '[가 영역]' })
    expect(lines(t, out)).toEqual([[1, 1]])
    expect(setFront('글만', { short: '짧게: 이름' })).toBe('---\nshort: "짧게: 이름"\n---\n글만')
    expect(readSpecDoc(setFront(t, { summary: '한 줄: 설명' }), { file }).summary).toBe('한 줄: 설명')
    // 여러 줄에 걸친 값은 한 줄로 바꾸면 나머지 줄이 깨진 채 남는다
    for (const v of ['\n  - 가\n  - 나', '\n- 가\n- 나', ' |\n  가', ' >-\n  가', ' [가,\n  나]', ' "가\n  나"']) expect(() => setFront(`---\narea:${v}\ngoal: 없음\n---\n글`, { area: '다' }), v).toThrow('multi-line')
    expect(setFront('---\narea:\n  - 가\ngoal: 없음\n---\n글', { goal: '새 목표' })).toBe('---\narea:\n  - 가\ngoal: 새 목표\n---\n글')
  })
  it('새 글 위에 내가 바꾼 곳을 얹고, 겹친 곳은 따로 준다', () => {
    const base = 'a\nb\nc\nd\ne\nf\ng'
    expect(mergeDoc(base, 'a\nb\nc\nd\ne\nF\ng', 'A\nA2\nb\nc\nd\ne\nf\ng')).toEqual({ text: 'A\nA2\nb\nc\nd\ne\nF\ng', missed: [] })
    expect(mergeDoc(base, 'a\nB\nc\nd\ne\nf\ng', 'a\nb2\nc\nd\ne\nf\ng')).toMatchObject({ text: 'a\nb2\nc\nd\ne\nf\ng', missed: [{ del: ['b'], add: ['B'] }] })
  })
  it('바뀐 곳이 든 칸의 이름을 준다', () => {
    const t = spec().split('\n')
    expect(sectionAt(t.join('\n'), t.indexOf('- C2. 둘 (시험)'))).toBe('완료 조건')
    expect(sectionAt(t.join('\n'), t.indexOf('차례대로 한다.'))).toBe('방법')
  })
})

describe('고치는 방식', () => {
  const tabs = [{ id: 'goals', folder: '.agents/goals' }, { id: 'decisions', file: '.agents/decisions.md' }, { id: 'specs', folder: '.agents/specs' }, { id: 'guides', groups: [{ items: ['AGENTS.md', { folder: '.agents/rules' }, 'docs/about/rules/review.md'] }] }, { id: 'standards', groups: [{ items: ['docs/repo-format.md'] }] }, { id: 'notes', folder: '.agents/notes' }]
  const way = (p: string, chars = 100, s?: { archived: boolean; state: '완료' | '진행 중' }) => { const r = docWay(p, { tab: docTabOf(tabs, p), chars, spec: s }); return [r.way, r.why] }
  it.each([
    ['.agents/goals/a.md', 100, 'direct', undefined], ['.agents/decisions.md', 10_000, 'direct', undefined], ['.agents/decisions.md', 10_001, 'words', 'long'],
    ['.agents/specs/1-a.md', 100, 'words', undefined], ['AGENTS.md', 100, 'words', undefined], ['.agents/rules/working.md', 100, 'words', undefined], ['docs/about/rules/review.md', 100, 'words', undefined], ['docs/repo-format.md', 100, 'words', undefined],
    ['docs/about/home/a.md', 100, 'read', 'about'], ['docs/other.md', 100, 'read', 'about'], ['.agents/notes/a.md', 100, 'read', 'note'], ['.agents/specs/archive/1-a.md', 100, 'read', 'done'], ['package.json', 100, 'read', 'file'],
  ])('%s (%i자)', (p, chars, w, why) => expect(way(p, chars)).toEqual([w, why]))
  it('완료한 명세는 읽기만 한다', () => expect(way('.agents/specs/1-a.md', 1, { archived: false, state: '완료' })).toEqual(['read', 'done']))
})

describe('비공개 글과 말로 맡긴 글', () => {
  it('이 컴퓨터의 경로와 대화의 링크를 찾고, 이미 있던 줄은 보지 않는다', () => {
    for (const s of ['/Users/someone/x', '/home/someone/x', 'http://localhost:4400/x', '#/agent/20261225-aa', 'https://claude.ai/chat/1']) expect(privateIn(`글 ${s}`), s).not.toBeNull()
    expect(privateIn('`~/.config/research-workspace/`와 https://github.com/a/b')).toBeNull()
    expect(newPrivate('/Users/a/x\n글', '/Users/a/x\n새 글')).toBeNull()
  })
  it('SEARCH/REPLACE 덩어리만 넣고, 한 번만 있는 글이 아니면 넣지 않는다', () => {
    const got = readPatches('말\nFILE: `AGENTS.md`\n<<<<<<< SEARCH\n둘\n=======\n두 번째\n>>>>>>> REPLACE\n')
    expect(got).toEqual([{ path: 'AGENTS.md', find: '둘', put: '두 번째' }])
    expect(applyPatches('하나\r\n둘\r\n셋', got)).toBe('하나\r\n두 번째\r\n셋')
    expect(() => applyPatches('둘 둘', got)).toThrow('more than once')
    expect(() => applyPatches('셋', got)).toThrow('not found')
  })
})

describe('글마다의 잠금', () => {
  // 진짜 목록은 사용자가 글마다 바꾸므로 시험이 그 내용을 정하지 않는다: 꼴은 지어낸 목록으로, 진짜 목록에는 없는 글을 넣었다 뺀다
  const read = (f: string) => fs.readFileSync(new URL(`../../../${f}`, import.meta.url), 'utf8')
  const DOC = 'docs/test-only/a.md', TWO = 'docs/test-only/b.md', FORM = '.agents/forms/test-only.md'
  const md = `# Rules\n\n- **Never changed without permission.** x\n  - guides: ${[...FIXED_PROTECTED, FORM].map((p) => `\`${p}\``).join(', ')}\n  - other words\n\nkeep\n`
  const changed = (a: string, b: string) => docHunks(a, b).map((h) => [h.del.length, h.add.length])
  it('누를 수 없는 까닭: 고정된 글 · 폴더째 잠긴 글 · 읽지 못한 목록', () => {
    const locks = protectedPaths(md)
    expect(lockOf(DOC, locks)).toEqual({ on: false })
    expect(lockOf(FORM, locks)).toEqual({ on: true })
    expect(lockOf('AGENTS.md', locks)).toEqual({ on: true, why: 'fixed' })
    expect(lockOf('.agents/rules/working.md', locks)).toEqual({ on: true, why: 'folder', folder: '.agents/rules/' })
    expect(lockOf('.Agents/Rules/working.md', locks).why).toBe('folder')
    expect(lockOf(DOC, null)).toEqual({ on: true, why: 'unread' })
  })
  it('잠그기와 풀기는 한 줄만 바꾸고, 잠갔다 풀면 처음 글이다', () => {
    const one = setLocked(md, DOC, true), two = setLocked(one, TWO, true)
    expect(changed(md, one)).toEqual([[0, 1]]); expect(changed(one, two)).toEqual([[1, 1]])
    expect(two).toContain(`  - ${LOCKED_ONE_BY_ONE}: \`${DOC}\`, \`${TWO}\`\n  - other words\n`)
    expect(protectedPaths(two)).toEqual([...protectedPaths(md), DOC, TWO])
    expect(setLocked(setLocked(two, TWO, false), DOC, false)).toBe(md)
    const off = setLocked(md, FORM, false)
    expect(changed(md, off)).toEqual([[1, 1]]); expect(protectedPaths(off)).toEqual(protectedPaths(md).filter((p) => p !== FORM))
    expect(setLocked(md, FORM, true)).toBe(md)
  })
  it('고정된 글과 폴더째 잠긴 글, 꼴이 이상한 목록은 고치지 않는다', () => {
    for (const p of [...FIXED_PROTECTED.filter((x) => !x.endsWith('/')), '.agents/goals/a.md']) for (const on of [true, false]) expect(() => setLocked(md, p, on), p).toThrow('바꿀 수 없는')
    for (const p of ['docs/a `b`.md', 'docs/a*.md', 'docs/a?.md', 'docs/[a].md', 'docs/{a}.md', 'docs/a (1).md', 'docs/!a.md']) {
      expect(lockOf(p, protectedPaths(md)), p).toEqual({ on: false, why: 'name' })
      for (const on of [true, false]) expect(() => setLocked(md, p, on), p).toThrow('바꿀 수 없는')
    }
    for (const bad of ['# 글\n', md.replace('- **Never changed', '- **Changed'), md.replace('`AGENTS.md`, `CLAUDE.md`', '`AGENTS.md` and `CLAUDE.md`'), `${md}\n${md}`]) expect(() => setLocked(bad, DOC, true)).toThrow()
  })
  it('진짜 목록과 설정: 한 줄만 바뀌고, 설정은 묻기 규칙과 셸 쓰기 막기가 목록과 같다. 되돌리면 처음 글이다. 꼴이 다르면 던진다', () => {
    const list = read(PROTECTED_LIST_FILE), json = read('.claude/settings.json'), next = setLocked(list, DOC, true), out = lockSettings(json, list, next), all = JSON.parse(out)
    expect(docHunks(list, next).flatMap((h) => h.add)).toHaveLength(1)
    expect(all.permissions.ask).toEqual(askRules(protectedPaths(next)))
    expect(all.sandbox.filesystem.denyWrite).toEqual(protectedPaths(next).map((p) => p.replace(/\/$/, '')))
    expect(docHunks(json, out)).toHaveLength(2)
    expect(setLocked(next, DOC, false)).toBe(list); expect(lockSettings(out, next, list)).toBe(json)
    for (const bad of [json.replace('"ask": [', '"ask": [1,'), json.replace('"denyWrite"', '"deny"'), '{}', 'x']) expect(() => lockSettings(bad, list, next)).toThrow()
    // 이미 목록과 어긋난 설정은 맞추지 않는다
    const drop = (key: 'ask' | 'denyWrite') => { const o = JSON.parse(json); const at = key === 'ask' ? o.permissions : o.sandbox.filesystem; at[key] = at[key].slice(1); return JSON.stringify(o, null, 2) }
    for (const key of ['ask', 'denyWrite'] as const) expect(() => lockSettings(drop(key), list, next), key).toThrow('이미 달라')
  })
})

describe('앱에서 한 번 더 승인하는 명세', () => {
  const FILE = '.agents/specs/5-a.md', SAID = '2026-12-20 사용자: 「승인」'
  const doc = (ok: string, area = '고위험: `a/x.ts`', brief = '- **변경.** 하나.\n- **정할 것.** 없음.\n- **위험.** 없음.\n- **확인할 것.** 없음.') => `---\ngoal: 없음\n---\n# 5 보기\n\n**내가 읽을 것.**\n${brief}\n\n**목표.** 하나.\n\n**건드릴 영역.** ${area}\n\n**완료 조건.**\n- [ ] C1. 하나(시험).\n\n**승인.** ${ok}\n`
  const seen = (text: string, said = '맞음') => `${text}\n견줌: 2026-12-20 · abcdef1 · 글 \`${comparedSum(text)}\` · ${said}\n`
  const again = (text: string, o: Partial<Parameters<typeof readSpecDoc>[1]> = {}) => approvableAgain(readSpecDoc(text, { file: FILE, ...o }), text)
  it('말로 승인했고, 고위험 파일을 적었고, 견준 결과가 맞을 때만이다', () => {
    expect(again(seen(doc(SAID)))).toBe(true)
    expect(again(seen(doc(SAID, '없음')))).toBe(false)
    expect(again(seen(doc('승인 전.')))).toBe(false)
    expect(again(seen(doc(approvalWords('2026-12-20', 'a'.repeat(40)))))).toBe(false)
    expect(again(doc(SAID))).toBe(false)
    expect(again(seen(doc(SAID), '누락 있음'))).toBe(false)
    expect(again(seen(doc(SAID)).replace('**목표.** 하나.', '**목표.** 둘.'))).toBe(false)
    expect(again(seen(doc(SAID, undefined, '- **변경.** 하나.')))).toBe(false)
  })
  it('승인한 뒤 칸이 바뀐 명세는 「진행 승인」으로만 다시 승인한다', () => {
    const text = seen(doc(SAID))
    expect(again(text, { approvedText: text.replace('**목표.** 하나.', '**목표.** 둘.') })).toBe(false)
  })
  it('같은 날 취소한 앱의 승인은 누른 것으로 보지 않는다', () => {
    const off = cancelDoc(doc(approvalWords('2026-12-20', 'a'.repeat(40))), '2026-12-20')!
    expect(again(seen(approveDoc(off, SAID)))).toBe(true)
  })
  it('다시 승인해도 처음 승인한 날과 그 뒤에 합친 PR이 그대로다', () => {
    const prs: SpecPr[] = [{ number: 40, branch: 'claude/a', state: 'merged', files: [FILE, 'a/x.ts'], claim: FILE, title: '하나', date: '2026-12-22', trusted: true }]
    const text = seen(doc(SAID)), next = approveDoc(text, approvalWords('2026-12-26', 'b'.repeat(40), 'c'.repeat(64), '2026-12-20'))
    const of = (x: string) => { const s = readSpecDoc(x, { file: FILE, prs, approvedText: x }); return [s.state, s.approvedOn, s.prs] }
    expect(of(next)).toEqual(of(text)); expect(of(next)).toEqual(['진행 중', '2026-12-20', [40]])
    expect(next).toContain(SAID); expect(approvalCommit(next)).toBe('b'.repeat(12)); expect(again(next)).toBe(false)
  })
})
