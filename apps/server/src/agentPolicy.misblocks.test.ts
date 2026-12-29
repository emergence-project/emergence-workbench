// 명세 125: 허락 판정이 잘못 알리거나 잘못 막던 곳
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'

const base = { planOk: false, readable: [], claimedBy: () => undefined, repo: '/w/wt', write: 'notes', mode: 'edit' } satisfies Partial<PolicyCtx>
const app: PolicyCtx = { ...base, rid: '_app', scope: { kind: 'app' } }
const project: PolicyCtx = { ...base, rid: 'demo', scope: { kind: 'project' } }

describe('폴더 밖 읽기 카드의 문구', () => {
  it('앱 고치기 대화는 작업 폴더 밖이라고, 다른 대화는 등록한 폴더 밖이라고 말한다', () => {
    const read = (ctx: PolicyCtx) => judge(ctx, 'Read', { file_path: '/w/other/a.md' })
    expect(read(app)).toMatchObject({ kind: 'ask', summary: '이 대화의 작업 폴더 밖 읽기: /w/other/a.md', key: 'Read:/w/other/a.md' })
    expect(read(project)).toMatchObject({ kind: 'ask', summary: '등록한 폴더 밖 읽기: /w/other/a.md', key: 'Read:/w/other/a.md' })
  })
})

describe('임시 폴더 안의 workbench/ (실제 링크)', () => {
  let dir: string
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'misblocks-'))
    fs.mkdirSync(path.join(dir, 'copy'))
    fs.symlinkSync('/usr', path.join(dir, 'out'))
  })
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  const boxed: PolicyCtx = { ...project, sandboxed: () => true, sandboxUp: () => true }
  it('진짜 임시 폴더면 막지 않고, 밖을 가리키는 링크면 막는다', () => {
    expect(judge(boxed, 'Bash', { command: `mkdir -p ${dir}/copy/workbench/tasks` }).kind).toBe('allow')
    expect(judge(boxed, 'Bash', { command: `mkdir -p ${dir}/out/workbench/tasks` })).toMatchObject({ kind: 'deny', reason: expect.stringContaining('workbench/') })
    expect(judge(boxed, 'Bash', { command: `mkdir -p ${dir}/out/plain/tasks` }).kind).toBe('allow')
  })
  it('사본을 만들고 형식 검사를 돌리는 한 줄은 막지 않고, 링크나 .. 로 연구 저장소에 닿으면 막는다 (C3 · C4)', () => {
    const line = (at: string) => `cp -R workbench ${at}/workbench && pnpm agent:check-tasks ${at}/workbench`
    expect(judge(boxed, 'Bash', { command: line(`${dir}/copy`) }).kind).toBe('allow')
    for (const at of [`${dir}/out`, `${dir}/copy/../out`, `${dir}/../../../../../../w/wt`, '/w/wt', '.', '$TMPDIR/copy']) {
      expect(judge(boxed, 'Bash', { command: line(at) }), at).toMatchObject({ kind: 'deny', reason: expect.stringContaining('workbench/') })
    }
  })
  it('$TMPDIR 로 적은 줄은 전처럼 막고, 실제 경로로 적으라고 알린다. 다른 막힘에는 그 말이 없다', () => {
    const hint = 'with that literal path instead of $TMPDIR'
    const deny = (command: string) => {
      const v = judge(boxed, 'Bash', { command })
      expect(v.kind, command).toBe('deny')
      return v.kind === 'deny' ? v.message : ''
    }
    for (const c of ['mkdir -p $TMPDIR/fmt/workbench/tasks', 'cp a.md "${TMPDIR}/fmt/workbench/a.md"', 'git show main:workbench/research.yaml > $TMPDIR/fmt/workbench/research.yaml']) expect(deny(c), c).toContain(hint)
    // 실제 경로로 바꿔도 막힐 줄에는 붙이지 않는다: 저장소에 쓰는 줄, 임시 사본을 빼지 않는 프로그램 (독립 검토)
    for (const c of ['cp $TMPDIR/fmt/a.md workbench/tasks/a.md', "sed -i '' s/a/b/ $TMPDIR/fmt/workbench/a.md", 'git -C $TMPDIR/fmt checkout -- workbench/a.md']) expect(deny(c), c).not.toContain(hint)
    for (const c of ['cp a.md workbench/tasks/a.md', 'mkdir -p /w/wt/workbench/tasks','mkdir -p $TMPDIRX/workbench/tasks', 'git push --force origin x > $TMPDIR/log']) expect(deny(c), c).not.toContain(hint)
  })
})

describe('앱 저장소의 예제 workbench/ (12/28 피드백)', () => {
  const up = { sandboxed: () => true, sandboxUp: () => true }
  const example = 'fixtures/sandbox-extra/workbench/notes/a/note.md'
  const message = (ctx: PolicyCtx, command: string) => {
    const v = judge({ ...ctx, ...up }, 'Bash', { command })
    expect(v.kind, command).toBe('deny')
    return v.kind === 'deny' ? v.message : ''
  }
  it('앱 고치기 대화의 셸 쓰기는 전처럼 막고, 파일 도구로 고치라고 알린다', () => {
    for (const c of [`printf 'x\\n' >> ${example} && pnpm test`, `cd fixtures/sandbox-extra && touch workbench/a.md`]) {
      expect(message(app, c), c).toContain('with the Edit or Write tool')
      expect(message(app, c).startsWith(message(project, c)), c).toBe(true) // 막는 말은 그대로 두고 뒤에 더하기만 한다
    }
  })
  it('다른 대화와 다른 막힘에는 그 말이 없다', () => {
    expect(message(project, `printf x >> ${example}`)).not.toContain('Edit or Write tool')
    expect(message(app, 'git reset --hard')).not.toContain('Edit or Write tool')
  })
  it('안내한 길은 실제로 열려 있다: 파일 도구로 예제를 고치고 새로 만든다', () => {
    const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'example-')))
    try {
      for (const tool of ['Edit', 'Write']) expect(judge({ ...app, ...up, repo }, tool, { file_path: path.join(repo, example) }), tool).toMatchObject({ kind: 'allow', claim: example })
    } finally { fs.rmSync(repo, { recursive: true, force: true }) }
  })
})
