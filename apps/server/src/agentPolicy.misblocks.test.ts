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
})
