import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { researchWriteBlocked } from './agentResearchWrite.js'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-rwrite-')))
const repo = path.join(tmp, 'proj')
const outside = path.join(tmp, 'outside')
fs.mkdirSync(path.join(repo, 'code'), { recursive: true })
fs.mkdirSync(outside)
fs.symlinkSync(outside, path.join(repo, 'link'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: 'proj', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo, readable: [], claimedBy: () => undefined, ...o })

describe('연구 대화의 파일 쓰기 도구 (12/15 하네스 1단계)', () => {
  it('작업 폴더 안의 코드 · 스크립트 · 자료는 쓰고 잡는다', () => {
    expect(judge(ctx(), 'Write', { file_path: 'code/run.py', content: 'x' })).toEqual({ kind: 'allow', claim: 'code/run.py' })
    expect(judge(ctx(), 'Edit', { file_path: `${repo}/data/out.json` })).toEqual({ kind: 'allow', claim: 'data/out.json' })
    expect(judge(ctx(), 'NotebookEdit', { notebook_path: `${repo}/code/a.ipynb` })).toEqual({ kind: 'allow', claim: 'code/a.ipynb' })
    expect(judge(ctx({ mode: 'auto' }), 'Write', { file_path: 'README.md' })).toEqual({ kind: 'allow', claim: 'README.md' })
  })
  it('노트 · workbench/ · sources/ · archive/ · .git/ 은 막고 edit_note 를 알린다', () => {
    for (const f of ['workbench/notes/a/note.md', 'workbench/log/2026-12-15.md', 'sources/a.pdf', 'archive/old.py', '.git/config', 'topics/x/note.md', 'paper/main.tex']) {
      const v = judge(ctx(), 'Write', { file_path: f })
      expect(v.kind, f).toBe('deny')
      if (v.kind === 'deny') expect(v.message, f).toContain('edit_note')
    }
  })
  it('저장소 밖 · .. · 링크로 밖 · 저장소 자체는 막는다', () => {
    for (const f of ['/etc/x', '../other/a.py', 'code/../../a.py', 'link/a.py', `${outside}/a.py`, '~/a.py', repo, '']) expect(judge(ctx(), 'Write', { file_path: f }).kind, f).toBe('deny')
  })
  it('읽기 전용 · 계획 승인 전 · 지식 라이브러리는 막고, 승인 뒤는 쓴다', () => {
    expect(judge(ctx({ write: 'read' }), 'Write', { file_path: 'code/a.py' }).kind).toBe('deny')
    expect(judge(ctx({ mode: 'plan' }), 'Write', { file_path: 'code/a.py' }).kind).toBe('deny')
    expect(judge(ctx({ mode: 'plan', planOk: true }), 'Write', { file_path: 'code/a.py' }).kind).toBe('allow')
    expect(judge(ctx({ rid: LIBRARY_RID }), 'Write', { file_path: 'code/a.py' }).kind).toBe('deny')
  })
  it('「묻기」 단계는 파일마다 묻고, 다른 대화가 잡은 파일은 막는다', () => {
    expect(judge(ctx({ mode: 'ask' }), 'Write', { file_path: 'code/a.py' })).toMatchObject({ kind: 'ask', key: 'edit:code/a.py', claim: 'code/a.py' })
    const v = judge(ctx({ claimedBy: (f) => (f === 'code/a.py' ? '다른 일' : undefined) }), 'Edit', { file_path: 'code/a.py' })
    expect(v).toMatchObject({ kind: 'deny' })
    expect(judge(ctx({ claimedBy: (f) => (f === 'code/a.py' ? '다른 일' : undefined) }), 'Edit', { file_path: 'code/b.py' }).kind).toBe('allow')
  })
  it('막는 자리 표', () => {
    expect(researchWriteBlocked('code/a.py')).toBeUndefined()
    expect(researchWriteBlocked('workbenchx/a.py')).toBeUndefined()
    expect(researchWriteBlocked('note.md')).toContain('note body')
    expect(researchWriteBlocked('workbench')).toContain('workbench/')
  })
})
