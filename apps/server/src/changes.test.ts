// 변경사항 (10/27): 기준 뒤 커밋 · 커밋 안 된 것을 화면 이름으로 묶고, 보는 이(나 · 에이전트 계정)마다 기준을 둔다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { classify } from './changes.js'
import { app, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

const gitIn = (args: string[], env: Record<string, string> = {}) => execFileSync('git', ['-C', repo, ...args], { env: { ...process.env, ...env }, encoding: 'utf8' })
const at = (msAgo: number) => new Date(Date.now() - msAgo).toISOString()
const commit = (msg: string, author: string, when: string) => {
  gitIn(['add', '-A'])
  gitIn(['commit', '-q', '-m', msg], { GIT_AUTHOR_NAME: author, GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: author, GIT_COMMITTER_EMAIL: 'a@example.com', GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when })
}
const DAY = 86_400_000

beforeAll(() => {
  fs.rmSync(path.join(repo, '.git'), { recursive: true, force: true })
  gitIn(['init', '-q'])
  commit('처음', 'Old', at(30 * DAY))
  // 이틀 전: 노트 하나 고침, 흐름 하나 새로
  fs.appendFileSync(path.join(repo, 'workbench/notes/kempe-chains/main.tex'), '\n% 고침\n')
  fs.mkdirSync(path.join(repo, 'workbench/problems/q1'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'workbench/problems/q1/problem.yaml'), 'format: 1\nquestion: 첫 질문\nstate: draft\nby: user\n')
  commit('노트와 점', 'Kim', at(2 * DAY))
  // 커밋 안 됨: 맡긴 일 하나
  fs.mkdirSync(path.join(repo, 'workbench/tasks'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'workbench/tasks/2026-10-27-check.md'), '---\ntitle: 확인하기\nstate: working\nagent: codex\ncreated: 2026-10-27\n---\n')
})

describe('변경사항', () => {
  it('파일을 화면의 이름으로 가른다', () => {
    expect(classify('workbench/topics/t/n1/note.md', 'workbench')).toEqual({ kind: 'note', id: 'n1' })
    expect(classify('workbench/topics/t/topic.yaml', 'workbench')).toEqual({ kind: 'file', id: 'workbench/topics/t/topic.yaml' })
    expect(classify('workbench/notes/n2/code/a.py', 'workbench')).toEqual({ kind: 'note', id: 'n2' })
    expect(classify('workbench/blocks/b.tex', 'workbench')).toEqual({ kind: 'file', id: 'workbench/blocks/b.tex' })
    expect(classify('workbench/problems/q/problem.yaml', 'workbench')).toEqual({ kind: 'problem', id: 'q' })
    expect(classify('workbench/problems/q/a1.yaml', 'workbench')).toEqual({ kind: 'problem', id: 'q' })
    // 지운 노트는 그 노트의 줄로
    expect(classify('workbench/.trash/n1-20261120T202527/note.md', 'workbench')).toEqual({ kind: 'note', id: 'n1' })
    expect(classify('workbench/.trash/n1-20261120T202527-2/note.md', 'workbench')).toEqual({ kind: 'note', id: 'n1' }) // 같은 초에 또 지운 것 (noteTrash.ts trashId)
    expect(classify('workbench/.trash/concept-memos/a.md', 'workbench')).toEqual({ kind: 'file', id: 'workbench/.trash/concept-memos/a.md' })
    expect(classify('workbench/problems/.trash/q/problem.yaml', 'workbench')).toEqual({ kind: 'file', id: 'workbench/problems/.trash/q/problem.yaml' })
    // 예외 기록 폴더는 흐름이 아니다
    expect(classify('workbench/problems/_exceptions/20261021-1132-a1b2c3.yaml', 'workbench')).toEqual({ kind: 'file', id: 'workbench/problems/_exceptions/20261021-1132-a1b2c3.yaml' })
    // 옛 점 파일(11/11 없앰)은 그냥 파일이다
    expect(classify('workbench/flow/q.yaml', 'workbench')).toEqual({ kind: 'file', id: 'workbench/flow/q.yaml' })
    expect(classify('workbench/tasks/x.md', 'workbench')).toEqual({ kind: 'task', id: 'x' })
    // 실행 기록(<작업>.runs.jsonl)은 그 작업의 것이다
    expect(classify('workbench/tasks/x.runs.jsonl', 'workbench')).toEqual({ kind: 'task', id: 'x' })
    expect(classify('workbench/comments/note-b.md', 'workbench')).toEqual({ kind: 'record', id: 'note-b' })
    expect(classify('src/main.py', 'workbench')).toEqual({ kind: 'file', id: 'src/main.py' })
  })

  it('처음 보면 7일 전부터: 커밋한 것과 커밋 안 된 것을 한 줄씩, 최근 순', async () => {
    const res = await app.inject({ method: 'GET', url: `${R}/changes` })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    const rows = body.items.map((i: { kind: string; id: string; name: string; action: string; authors: string[]; uncommitted: boolean }) => [i.kind, i.id, i.name, i.action, i.authors.length, i.uncommitted])
    expect(rows).toEqual(expect.arrayContaining([
      ['task', '2026-10-27-check', '확인하기', 'created', 1, true],
      ['problem', 'q1', '첫 질문', 'created', 1, false],
      ['note', 'kempe-chains', 'Kempe 사슬 이용', 'edited', 1, false],
    ]))
    expect(body.items).toHaveLength(3)
    expect(body.items[0].kind).toBe('task')
    expect(body.items.find((i: { kind: string }) => i.kind === 'problem').authors).toEqual(['Kim'])
    expect(body.agents).toEqual({ claude: null, codex: null })
    // 홈 카드의 수
    expect((await app.inject({ method: 'GET', url: `${R}/changes/count` })).json().count).toBe(3)
  })

  it('since를 주면 그때부터', async () => {
    const body = (await app.inject({ method: 'GET', url: `${R}/changes?since=${encodeURIComponent(at(DAY))}` })).json()
    expect(body.items.map((i: { kind: string }) => i.kind)).toEqual(['task'])
    expect((await app.inject({ method: 'GET', url: `${R}/changes?since=어제` })).statusCode).toBe(400)
  })

  it('화면을 열면 내 기준이 그때로 옮겨 홈 카드의 수가 0이 된다', async () => {
    expect((await app.inject({ method: 'POST', url: `${R}/changes/seen`, payload: {} })).statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url: `${R}/changes/count` })).json()).toEqual({ count: 0, last: null })
  })

  it('에이전트는 계정마다 기준이 따로이고, 받은 때가 새 기준이 된다', async () => {
    const read = (agent: string, account?: string) => app.inject({ method: 'POST', url: `${R}/changes/read`, payload: {}, headers: { 'x-rw-agent': agent, ...(account && { 'x-rw-account': account }) } })
    expect((await read('claude-code', 'acc-a')).json().items).toHaveLength(3)
    expect((await read('claude-code', 'acc-a')).json().items).toHaveLength(0)
    // 다른 계정은 아직 7일 전부터
    expect((await read('claude-code', 'acc-b')).json().items).toHaveLength(3)
    const body = (await read('codex')).json()
    expect(body.items).toHaveLength(3)
    expect(body.agents.claude).toEqual(expect.any(String))
    expect(body.agents.codex).toEqual(expect.any(String))
    // 화면에서도 에이전트가 본 때가 보인다
    expect((await app.inject({ method: 'GET', url: `${R}/changes` })).json().agents.codex).toBe(body.agents.codex)
    // 에이전트 이름이 없으면 받지 않는다
    expect((await app.inject({ method: 'POST', url: `${R}/changes/read`, payload: {} })).statusCode).toBe(400)
  })

  it('지운 노트는 휴지통 파일 여러 줄이 아니라 "노트 · 지움" 한 줄로, 이름은 지우기 전 이름으로', async () => {
    await app.inject({ method: 'POST', url: `${R}/notes`, payload: { kind: 'note', name: 'Wheel partition' } })
    const made = ((await app.inject({ method: 'GET', url: `${R}/manuscripts` })).json() as { key: string; name: string; main: string }[]).find((m) => m.name === 'Wheel partition')!
    const id = path.basename(path.dirname(made.main))
    expect((await app.inject({ method: 'DELETE', url: `${R}/notes?ms=${encodeURIComponent(made.key)}` })).statusCode).toBe(200)
    const items = (await app.inject({ method: 'GET', url: `${R}/changes?since=${encodeURIComponent(at(DAY))}` })).json().items as { kind: string; id: string; name: string; action: string }[]
    expect(items.filter((i) => i.id.includes('.trash'))).toEqual([])
    expect(items.find((i) => i.kind === 'note' && i.id === id)).toMatchObject({ name: 'Wheel partition', action: 'deleted' })
  })

  it('만든 뒤 이름을 바꾼 파일은 새 이름 한 줄이다: 없는 옛 이름을 남기지 않는다', async () => {
    fs.writeFileSync(path.join(repo, '옛 이름.md'), '실험 노트의 글\n')
    commit('만듦', 'Kim', at(3 * 3_600_000))
    gitIn(['mv', '옛 이름.md', '새 이름.md'])
    commit('이름 바꿈', 'Kim', at(2 * 3_600_000))
    const files = async () => (await app.inject({ method: 'GET', url: `${R}/changes?since=${encodeURIComponent(at(4 * 3_600_000))}` })).json().items.filter((i: { id: string }) => i.id.endsWith('이름.md')).map((i: { id: string; action: string }) => [i.id, i.action])
    expect(await files()).toEqual([['새 이름.md', 'created']])
    // 그 뒤 옛 이름으로 다시 만든 파일은 따로 한 줄
    fs.writeFileSync(path.join(repo, '옛 이름.md'), '다른 글\n')
    expect((await files()).sort()).toEqual([['새 이름.md', 'created'], ['옛 이름.md', 'created']])
    fs.rmSync(path.join(repo, '옛 이름.md'))
  })

  it('git 저장소가 아니면 「변경사항 없음」이 아니라 셀 수 없다고 알린다', async () => {
    expect((await app.inject({ method: 'GET', url: `${R}/changes` })).json().noGit).toBeUndefined()
    fs.renameSync(path.join(repo, '.git'), path.join(repo, '.git-away'))
    try {
      expect((await app.inject({ method: 'GET', url: `${R}/changes` })).json()).toMatchObject({ noGit: true, items: [] })
      // 에이전트가 받아도 기준이 옮겨 가지 않는다: 다시 읽을 수 있을 때 그동안의 것을 받게
      const read = await app.inject({ method: 'POST', url: `${R}/changes/read`, headers: { 'x-rw-agent': 'gemini' }, payload: {} })
      expect(read.json()).toMatchObject({ noGit: true })
    }
    finally { fs.renameSync(path.join(repo, '.git-away'), path.join(repo, '.git')) }
    const again = await app.inject({ method: 'POST', url: `${R}/changes/read`, headers: { 'x-rw-agent': 'gemini' }, payload: {} })
    expect(again.json().items.length).toBeGreaterThan(0)
  })

  type Row = { id: string; action: string; uncommitted: boolean }
  const since = async (ms: number): Promise<Row[]> => (await app.inject({ method: 'GET', url: `${R}/changes?since=${encodeURIComponent(at(ms))}` })).json().items

  it('작업 줄의 동작은 작업 파일이 정한다: 실행 기록이 생기거나 지워져도 「고침」이다', async () => {
    const file = (n: string) => path.join(repo, 'workbench/tasks', n)
    fs.writeFileSync(file('runs-a.md'), '---\ntitle: 가\n---\n')
    fs.writeFileSync(file('runs-b.md'), '---\ntitle: 나\n---\n')
    fs.writeFileSync(file('runs-b.runs.jsonl'), '{}\n')
    commit('작업 둘', 'Kim', at(20 * DAY))
    const rows = async () => (await since(DAY)).filter((i) => i.id.startsWith('runs-')).map((i) => [i.id, i.action]).sort()
    fs.writeFileSync(file('runs-a.runs.jsonl'), '{}\n')
    fs.rmSync(file('runs-b.runs.jsonl'))
    expect(await rows()).toEqual([['runs-a', 'edited'], ['runs-b', 'edited']])
    fs.appendFileSync(file('runs-a.md'), '글\n')
    expect(await rows()).toEqual([['runs-a', 'edited'], ['runs-b', 'edited']])
    commit('실행 기록', 'Kim', at(20 * DAY))
  })

  it('노트와 흐름의 동작도 본 파일이 정한다: 그림이나 시도가 생기거나 지워져도 「고침」이고, 본 파일이 생기면 「새로」다', async () => {
    const put = (f: string, text = 'x\n') => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text) }
    for (const n of ['pic-a', 'pic-b']) put(`workbench/notes/${n}/note.md`, '# 노트\n')
    put('workbench/notes/pic-b/old.png', '새 그림과 다른 내용: 같으면 git이 이름 바꾸기로 읽는다\n')
    put('workbench/problems/pic-q/problem.yaml', 'format: 1\nquestion: 물음\nstate: draft\nby: user\n')
    commit('그림 노트', 'Kim', at(20 * DAY))
    put('workbench/notes/pic-a/new.png')
    fs.rmSync(path.join(repo, 'workbench/notes/pic-b/old.png'))
    put('workbench/problems/pic-q/a1.yaml')
    put('workbench/notes/pic-c/note.md', '# 새 노트\n')
    const rows = async () => (await since(DAY)).filter((i) => i.id.startsWith('pic-')).map((i) => [i.id, i.action]).sort()
    const want = [['pic-a', 'edited'], ['pic-b', 'edited'], ['pic-c', 'created'], ['pic-q', 'edited']]
    expect(await rows()).toEqual(want)
    commit('그림', 'Kim', at(3_600_000))
    expect(await rows()).toEqual(want)
    fs.rmSync(path.join(repo, 'workbench/problems/pic-q'), { recursive: true })
    expect((await rows()).at(-1)).toEqual(['pic-q', 'deleted'])
    for (const n of ['pic-a', 'pic-b', 'pic-c']) fs.rmSync(path.join(repo, 'workbench/notes', n), { recursive: true })
    commit('치움', 'Kim', at(20 * DAY))
  })

  it('폴더를 통째로 지운 것도 커밋하기 전에 보인다', async () => {
    fs.mkdirSync(path.join(repo, 'data/old/deep'), { recursive: true })
    for (const f of ['data/keep.csv', 'data/old/deep/run.csv']) fs.writeFileSync(path.join(repo, f), '1\n')
    commit('자료', 'Kim', at(20 * DAY))
    fs.rmSync(path.join(repo, 'data/old'), { recursive: true })
    const rows = async () => (await since(DAY)).filter((i) => i.id.startsWith('data/')).map((i) => [i.id, i.action, i.uncommitted])
    expect(await rows()).toEqual([['data/old/deep/run.csv', 'deleted', true]])
    fs.rmSync(path.join(repo, 'data'), { recursive: true })
    expect((await rows()).sort()).toEqual([['data/keep.csv', 'deleted', true], ['data/old/deep/run.csv', 'deleted', true]])
    commit('자료 지움', 'Kim', at(20 * DAY))
  })

  it('커밋하지 않은 이름 바꾸기는 파일 시각이 커밋보다 앞서도 새 이름 한 줄이고, 옛 이름으로 새로 만든 파일은 따로다', async () => {
    const old = path.join(repo, '초안 가.md'), moved = path.join(repo, '초안 나.md')
    fs.writeFileSync(old, '초안의 글이 여기에 있다\n')
    commit('초안', 'Kim', at(3_600_000))
    fs.utimesSync(old, new Date(Date.now() - 2 * DAY), new Date(Date.now() - 2 * DAY))
    gitIn(['mv', '초안 가.md', '초안 나.md'])
    const rows = async () => (await since(DAY)).filter((i) => i.id.startsWith('초안')).map((i) => [i.id, i.action, i.uncommitted]).sort()
    expect(await rows()).toEqual([['초안 나.md', 'created', true]])
    fs.writeFileSync(old, '전혀 다른 새 글\n')
    expect(await rows()).toEqual([['초안 가.md', 'created', true], ['초안 나.md', 'created', true]])
    fs.rmSync(old); fs.rmSync(moved)
    commit('초안 지움', 'Kim', at(20 * DAY))
  })

  it('git은 있는데 git status나 git log가 실패해도 셀 수 없다고 알리고 기준을 두며, 커밋이 없는 새 저장소는 그대로 센다', async () => {
    const read = async () => (await app.inject({ method: 'POST', url: `${R}/changes/read`, headers: { 'x-rw-agent': 'gemini' }, payload: {} })).json()
    const before = (await read()).agents
    const index = path.join(repo, '.git/index'), kept = fs.readFileSync(index)
    fs.writeFileSync(index, 'broken')
    try { expect(await read()).toMatchObject({ noGit: true, items: [] }) } finally { fs.writeFileSync(index, kept) }
    const head = path.join(repo, '.git/HEAD'), ref = fs.readFileSync(head)
    fs.writeFileSync(head, `${'1'.repeat(40)}\n`)
    try { expect(await read()).toMatchObject({ noGit: true, items: [] }) } finally { fs.writeFileSync(head, ref) }
    // 전원이 끊긴 뒤 남는 빈 브랜치 파일은 새 저장소가 아니다
    const branch = path.join(repo, '.git', ref.toString().trim().replace('ref: ', '')), tip = fs.readFileSync(branch)
    fs.writeFileSync(branch, '')
    try { expect(await read()).toMatchObject({ noGit: true, items: [] }) } finally { fs.writeFileSync(branch, tip) }
    expect((await app.inject({ method: 'GET', url: `${R}/changes` })).json().agents).toEqual(before)
    fs.writeFileSync(head, 'ref: refs/heads/no-commit-yet\n')
    try {
      const body = (await app.inject({ method: 'GET', url: `${R}/changes?since=${encodeURIComponent(at(DAY))}` })).json()
      expect(body.noGit).toBeUndefined()
      expect(body.items.length).toBeGreaterThan(0)
    } finally { fs.writeFileSync(head, ref) }
  })
})
