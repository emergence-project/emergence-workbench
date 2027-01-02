// 머리말 오류로 읽기 전용이 된 작업 파일: 프로젝트 대화의 Edit이 머리말만 고친다 (2027-01-02).
// 판정(judge)을 부르고, 허락한 것만 Edit처럼 바꿔 앱이 다시 읽는지 본다.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { keepCopy, restoreCopy } from './agentWriteCopies.js'
import { parseTask } from './tasks.js'

const BODY = '\n## 요약과 결론\n\n결론: 같다.  \n\n---\n\n## 근거\n\n표\n'
const front = (lines: string) => `---\n${lines}---\n${BODY}`

describe.skipIf(process.platform === 'win32')('깨진 작업 파일의 머리말 고치기', () => {
  let tmp = '', repo = ''
  const FILE = 'workbench/tasks/2026-12-01-check.md'
  const yes = () => true
  const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: 'p', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo, readable: [], claimedBy: () => undefined, sandboxed: yes, sandboxUp: yes, shut: () => [], ...o })
  const at = (f = FILE) => path.join(repo, f)
  const put = (text: string | Buffer, f = FILE) => fs.writeFileSync(at(f), text)
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { stdio: 'pipe' })
  const commit = () => { git('add', '-f', FILE); git('commit', '-q', '--allow-empty', '-m', 'x') }
  const edit = (from: string, to: string, o: Partial<PolicyCtx> = {}, more: Record<string, unknown> = {}, tool = 'Edit') =>
    judge(ctx(o), tool, { file_path: at(), old_string: from, new_string: to, ...more })
  /** 허락하면 바꾼 뒤 앱이 읽은 작업 */
  const fixed = (before: string, from: string, to: string) => {
    put(before); commit()
    expect(edit(from, to)).toEqual({ kind: 'allow', claim: FILE })
    const after = before.replace(from, () => to)
    put(after)
    const task = parseTask('2026-12-01-check', FILE, after)
    expect(task.readOnly).toBeUndefined()
    return task
  }
  const refused = (before: string | Buffer, from: string, to: string, why: string) => {
    put(before)
    const v = edit(from, to)
    expect(v, `${from} → ${to}`).toMatchObject({ kind: 'deny', message: expect.stringContaining(why) })
  }

  beforeAll(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-headfix-')))
    repo = path.join(tmp, 'repo')
    for (const d of ['workbench/tasks', 'workbench/notes/a', 'code']) fs.mkdirSync(path.join(repo, d), { recursive: true })
    execFileSync('git', ['-C', repo, 'init', '-q'])
  })
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('머리말이 없는 파일: 첫 줄 앞에 머리말을 더한다', () => {
    const before = '# 점검\n\n본문 글\n'
    const head = '---\ntitle: 점검\ntask: 대조한다\nstate: working\n---\n'
    expect(fixed(before, '# 점검\n', `${head}# 점검\n`)).toMatchObject({ title: '점검', state: 'working', body: before })
    expect(fixed(before, '# 점검\n', `${head}\n# 점검\n`).body).toBe(`\n${before}`)
  })

  it('모르는 상태 값: 상태만 바꾼다. 따옴표 없는 콜론으로 깨진 YAML도 함께 고친다', () => {
    expect(fixed(front('title: 점검\ntask: 대조\nstate: review\n'), 'state: review', 'state: result')).toMatchObject({ state: 'result', body: BODY })
    const broken = 'task: 대조: 세 점\nstate: review\nend-condition: 오차: 1% 이하\n'
    expect(fixed(front(`title: 점검\n${broken}`), broken, 'task: "대조: 세 점"\nstate: result\nend-condition: "오차: 1% 이하"\n')).toMatchObject({ task: '대조: 세 점', endCondition: '오차: 1% 이하', state: 'result' })
  })

  it('옛 상태 값 open', () => {
    expect(fixed(front('title: 점검\ntask: 대조\nstate: open\n'), 'state: open', 'state: working').state).toBe('working')
  })

  const REVIEW = front('title: 점검\ntask: 대조\nstate: review\nanswers: [{ n: 1, answer: 예 }]\n')

  it('본문이 바뀌면 거절한다', () => {
    refused(REVIEW, 'state: review\nanswers: [{ n: 1, answer: 예 }]\n---\n\n## 요약과 결론', 'state: result\nanswers: [{ n: 1, answer: 예 }]\n---\n\n## 결론', 'body would change')
    refused('# 점검\n\n글\n', '# 점검\n', '---\ntitle: 점검\ntask: 대조\nstate: working\n---\n# 다른 제목\n', 'body would change')
    // 본문의 --- 를 머리말의 끝으로 만들어 본문을 삼키는 것
    refused(REVIEW, '---\n\n## 요약과 결론', '\n## 요약과 결론', 'still have errors')
  })

  it('사용자만 정하는 값을 더하거나 바꾸거나 빼면 거절한다', () => {
    for (const s of ['done', 'paused', 'stopped']) refused(REVIEW, 'state: review', `state: ${s}`, 'state can only become')
    for (const add of ['judged: [{ verdict: approve }]', 'end-condition: 통과', 'check: { human: 봄 }', 'next: [{ task: 또, started: 2026-12-02-x }]', 'priority: 1', 'avoid: 없음']) refused(REVIEW, 'state: review', `state: result\n${add}`, "user's to set")
    refused(REVIEW, 'state: review\nanswers: [{ n: 1, answer: 예 }]', 'state: result\nanswers: [{ n: 1, answer: 아니요 }]', "user's to set")
    refused(REVIEW, 'state: review\nanswers: [{ n: 1, answer: 예 }]', 'state: result', "user's to set")
    refused(REVIEW, 'task: 대조\nstate: review', 'task: 다른 일\nstate: result', "user's to set")
    // 사용자가 닫은 작업을 다시 열지 못한다
    refused(front('title: 점검\ntask: 대조\nstate: done\nend-check: ok\n'), 'state: done\nend-check: ok', 'state: working', 'state can only become')
  })

  it('YAML이 깨져 있어도 사용자의 값을 잃거나 바꾸지 못한다', () => {
    const lines = 'conclusion: 결론: 같다\nstate: done\nend-condition: 통과\njudged:\n- { verdict: approve, at: 2026-12-02 }\nnext:\n  - { task: 또, started: 2026-12-02-x }\n'
    const before = front(`title: 점검\ntask: 대조\n${lines}`), ok = lines.replace('결론: 같다', '"결론: 같다"')
    expect(fixed(before, lines, ok)).toMatchObject({ state: 'done', conclusion: '결론: 같다', judged: [{ verdict: 'approve' }] })
    refused(before, lines, ok.replace('state: done', 'state: working'), 'state can only become')
    refused(before, lines, ok.replace('end-condition: 통과\n', ''), 'end-condition')
    refused(before, lines, ok.replace('verdict: approve', 'verdict: discard'), 'judged')
    refused(before, lines, ok.replace(', started: 2026-12-02-x', ''), 'started')
    // 값을 가려 읽지 못하면 막는다
    refused(before.replace('{ verdict: approve, at: 2026-12-02 }', '{ verdict: approve'), 'conclusion: 결론: 같다', 'conclusion: 같다', 'still have errors')
  })

  it('고친 뒤에도 오류가 남으면 무엇이 틀렸는지 알려 거절한다', () => {
    refused(front('title: 점검\nstate: review\n'), 'state: review', 'state: result', 'task')
    refused(REVIEW, 'state: review', 'state: in-review', 'in-review')
  })

  it('모르는 형식과 형식 2는 거절한다. 형식 칸을 더하는 것도 거절한다', () => {
    refused(front('format: 3\ntitle: 점검\ntask: 대조\nstate: review\n'), 'format: 3\n', 'priority: 2\n', 'does not know the task format')
    refused(front('format: 3\ntitle: 가: 나\n'), 'format: 3\ntitle: 가: 나\n', 'title: 가\ntask: 대조\nstate: working\n', 'does not know the task format')
    refused(front('format: 2\ntitle: 점검\nclaims: [{ id: C-01 }]\n'), 'claims: [{ id: C-01 }]\n', 'references: []\n', 'format 2 task')
    refused(REVIEW, 'state: review', 'state: result\nformat: 1', 'format field')
  })

  it('머리말의 끝을 알 수 없거나 Edit이 글을 다르게 적을 수 있는 파일은 거절한다', () => {
    const head = '---\ntitle: 점검\ntask: 대조\nstate: working\n---\n'
    refused('---\ntitle: 점검\njudged: []\n\n본문\n', '---\ntitle: 점검\n', `${head}---\ntitle: 점검\n`, 'where the front matter ends')
    refused('---\ntitle: 점검\nstate: open\n\n## 절\n\n글\n\n---\n뒤\n', 'state: open\n', 'state: working\n---\n', 'where the front matter ends')
    refused('---\n그냥 글\n---\n뒤\n', '그냥 글', 'title: 점검\ntask: 대조\nstate: working', 'where the front matter ends')
    refused(REVIEW.replace(/\n/g, '\r\n'), 'state: review', 'state: result', 'CRLF')
    refused(`\uFEFF${REVIEW}`, 'state: review', 'state: result', 'BOM')
    refused(Buffer.concat([Buffer.from(REVIEW), Buffer.from([0xff])]), 'state: review', 'state: result', 'UTF-8')
  })

  it('Edit 한 번만 받는다: 다른 도구 · 모두 바꾸기 · 빈 글 · 한 곳이 아닌 글', () => {
    put(REVIEW)
    const deny = { kind: 'deny', message: expect.stringContaining('Edit tool') }
    expect(edit('state: review', 'state: result', {}, { replace_all: true })).toMatchObject(deny)
    expect(edit('state: review\n', '')).toMatchObject(deny)
    for (const tool of ['Write', 'MultiEdit', 'NotebookEdit']) expect(edit('state: review', 'state: result', {}, { content: REVIEW.replace('review', 'result') }, tool), tool).toMatchObject(deny)
    refused(REVIEW, 'state: reviewed', 'state: result', 'only once')
    refused(REVIEW, '\n', ' ', 'only once')
  })

  it('정상 작업 · 없는 파일 · 노트 · 링크는 지금처럼 거절한다', () => {
    put(front('title: 점검\ntask: 대조\nstate: working\n'))
    const closed = { kind: 'deny', message: expect.stringContaining('workbench MCP') }
    expect(edit('state: working', 'state: result')).toMatchObject(closed)
    expect(judge(ctx(), 'Edit', { file_path: at('workbench/tasks/2026-12-01-none.md'), old_string: 'a', new_string: 'b' })).toMatchObject(closed)
    for (const f of ['workbench/notes/a/2026-12-01-x.md', 'workbench/tasks/memo.md', 'workbench/tasks/2026-12-01-x.runs.jsonl']) {
      put('state: review\n', f)
      expect(judge(ctx(), 'Edit', { file_path: at(f), old_string: 'state: review', new_string: 'state: result' }), f).toMatchObject(closed)
    }
    put(REVIEW); commit()
    fs.symlinkSync('../workbench/tasks/2026-12-01-check.md', at('code/link.md'))
    expect(judge(ctx(), 'Edit', { file_path: at('code/link.md'), old_string: 'state: review', new_string: 'state: result' })).toMatchObject(closed)
    fs.linkSync(at(), at('code/hard.md'))
    try { expect(edit('state: review', 'state: result')).toMatchObject({ kind: 'deny', message: expect.stringContaining('hard link') }) } finally { fs.rmSync(at('code/hard.md')) }
  })

  it('나머지 판정은 그대로 받는다: 읽기 전용 · 격리 밖 · 계획 승인 전 · 막힌 자리 · 다른 대화 · 묻기', () => {
    put(REVIEW); commit()
    const go =(o: Partial<PolicyCtx>) => edit('state: review', 'state: result', o).kind
    expect([{}, { mode: 'auto' as const }].map(go)).toEqual(['allow', 'allow'])
    for (const o of [{ write: 'read' }, { sandboxed: () => false }, { mode: 'plan' }, { shut: () => [at()] }, { claimedBy: () => '다른 대화' }] as Partial<PolicyCtx>[]) expect(go(o)).toBe('deny')
    expect(go({ mode: 'ask' })).toBe('ask')
    // 셸로 쓰는 길은 열지 않는다
    expect(judge(ctx(), 'Bash', { command: `sed -i '' s/review/result/ ${FILE}` }).kind).toBe('deny')
  })

  it('마지막 커밋 그대로인 파일만 고친다: 고친 뒤 커밋하지 않은 것 · 색인에만 올린 것 · git에 없는 것 · 무시하는 것은 먼저 커밋하라고 거절한다', () => {
    const why = { kind: 'deny', message: expect.stringContaining('Commit the file as it is first') }
    const go = () => edit('state: review', 'state: result')
    put(REVIEW); commit()
    expect(go().kind).toBe('allow')
    put(REVIEW.replace('결론: 같다.', '결론: 다르다.'))
    expect(go()).toMatchObject(why)
    git('add', FILE)
    expect(go()).toMatchObject(why)
    commit()
    expect(go().kind).toBe('allow')
    git('rm', '-q', '--cached', FILE); git('commit', '-q', '-m', 'x')
    expect(go()).toMatchObject(why)
    fs.writeFileSync(at('.gitignore'), 'workbench/\n')
    try { expect(go()).toMatchObject(why) } finally { fs.rmSync(at('.gitignore')) }
  })

  it('작업 파일의 사본은 되살리지 않는다: 그 뒤에 사용자가 적은 판단을 덮지 않는다', async () => {
    const store = path.join(tmp, 'store'), judged = front('title: 점검\ntask: 대조\nstate: done\njudged: [{ verdict: approve }]\n')
    put(`${REVIEW}\n커밋하지 않은 글\n`)
    const copy = await keepCopy({ store, repo, file: FILE })
    put(judged)
    await expect(restoreCopy({ store, repo, id: copy!.id })).rejects.toThrow()
    expect(fs.readFileSync(at(), 'utf8')).toBe(judged)
  })

  it('머리말이 풀리는 파일에서는 사용자의 값이 줄 나눔 · 빈칸 · 빈 값까지 같아야 한다', () => {
    const lines = 'task: |\n  첫째 줄\n  둘째  줄\nend-condition: |\n  하나\n  둘\navoid: |\n  가\n  나\npriority:\nanswers: []\n'
    const before = front(`title: 점검\nstate: review\n${lines}`), from = `state: review\n${lines}`, ok = from.replace('review', 'result')
    expect(fixed(before, from, ok).state).toBe('result')
    for (const [a, b] of [['task: |\n  첫째 줄\n  둘째  줄', 'task: 첫째 줄 둘째 줄'], ['둘째  줄', '둘째 줄'], ['end-condition: |\n  하나\n  둘', 'end-condition: 하나 둘'], ['avoid: |\n  가\n  나', 'avoid: 가 나'], ['priority:\n', ''], ['answers: []\n', '']] as const) {
      expect(ok).toContain(a)
      refused(before, from, ok.replace(a, b), "user's to set")
    }
    // 빈 칸도 사용자가 둔 것이다
    refused(front('title: 점검\ntask: 대조\nend-condition: ""\nstate: review\n'), 'end-condition: ""\nstate: review', 'state: result', 'end-condition')
  })

  it('YAML이 깨져 적힌 글로 읽은 칸은 따옴표로 감싼 것만 같은 값으로 본다', () => {
    const lines = 'task: 대조: 첫  줄\n  이은 줄\nend-condition: |\n  하나\n  둘\n', before = front(`title: 점검\n${lines}state: review\n`)
    const from = `${lines}state: review`, ok = 'task: "대조: 첫  줄\n  이은 줄"\nend-condition: |\n  하나\n  둘\nstate: result'
    expect(fixed(before, from, ok).task).toBe('대조: 첫  줄 이은 줄')
    refused(before, from, ok.replace('첫  줄', '첫 줄'), 'task is')
    refused(before, from, ok.replace('|\n  하나\n  둘', '하나 둘'), 'end-condition is')
    // 빈 줄이 섞여 가려 읽지 못하면 막는다
    refused(front('title: 점검\ntask: 대조: 첫 줄\n\n  다음 문단\nstate: review\n'), 'task: 대조: 첫 줄\n\n  다음 문단\nstate: review', 'task: "대조: 첫 줄 다음 문단"\nstate: result', 'cannot read its present value')
  })
})
