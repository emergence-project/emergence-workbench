// 앱 고치기 대화의 보호 경로 묻기 (12/4 D3): 이 시험은 고위험 목록(highRisk.ts 「판정에서 나눈 파일」)에 들어 있다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentChats.js'
import { criticalCard, PROTECTED_WHY } from './critical.js'

const repo = '/w/app-1'
const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({ rid: '_app', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'app' }, repo, readable: [], claimedBy: () => undefined, ...o })

describe('보호 경로', () => {
// 12/4 D3: 소개 › 개발 원칙 「허락 없이 고치지 않는 것」 (protectedList.ts가 도는 앱의 폴더에서 읽는다)
  it('보호 경로는 어느 맡기는 정도든 사용자만 답하는 카드로 한 번 묻고, 목록을 읽지 못하면 모든 고치기를 묻는다', () => {
    const paths = () => ['goals/', 'AGENTS.md', 'apps/web/src/about/principles/']
    for (const mode of ['edit', 'auto', 'ask'] as const) {
      for (const f of ['goals/a.md', 'AGENTS.md', 'apps/web/src/about/principles/x.md']) {
        const v = judge(ctx({ mode, protectedPaths: paths }), 'Edit', { file_path: `${repo}/${f}` })
        expect(v, `${mode} · ${f}`).toMatchObject({ kind: 'ask', once: true, does: 'edit', critical: 'delete', key: `protected:${f}`, claim: f })
        expect(criticalCard({ tool: 'Edit', summary: v.kind === 'ask' ? v.summary : '', does: 'edit', once: true, critical: 'delete' }, '_app')).toBe(PROTECTED_WHY)
      }
      expect(judge(ctx({ mode: 'plan', planOk: true, protectedPaths: paths }), 'Write', { file_path: `${repo}/goals/b.md` }).kind).toBe('ask')
    }
    expect(judge(ctx({ protectedPaths: paths }), 'Edit', { file_path: `${repo}/apps/web/src/App.tsx` })).toEqual({ kind: 'allow', claim: 'apps/web/src/App.tsx' })
    expect(judge(ctx({ protectedPaths: () => null }), 'Edit', { file_path: `${repo}/apps/web/src/App.tsx` })).toMatchObject({ kind: 'ask', once: true, critical: 'delete' })
    // 목록이 없는 대화(다른 앱 · 시험)는 보지 않고, 읽기만 · 계획 전 · 폴더 밖은 전처럼 막는다
    expect(judge(ctx(), 'Edit', { file_path: `${repo}/goals/a.md` }).kind).toBe('allow')
    expect(judge(ctx({ write: 'read', protectedPaths: paths }), 'Edit', { file_path: `${repo}/goals/a.md` }).kind).toBe('deny')
    expect(judge(ctx({ mode: 'plan', protectedPaths: paths }), 'Edit', { file_path: `${repo}/goals/a.md` }).kind).toBe('deny')
    // 보통 고치기 카드(수동)는 크리티컬이 아니다
    expect(criticalCard({ tool: 'Edit', summary: 'x', does: 'edit' }, '_app')).toBeUndefined()
  })

  it('호환 글자로 쓴 경로와 작업 폴더 안의 링크를 거친 경로도 묻는다 (12/4 D3 독립 검토)', () => {
    const paths = () => ['goals/', '.github/']
    expect(judge(ctx({ protectedPaths: paths }), 'Edit', { file_path: `${repo}/goal\u017f/x.md` })).toMatchObject({ kind: 'ask', critical: 'delete' })
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-protected-'))
    fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true })
    fs.symlinkSync(path.join(dir, '.github'), path.join(dir, 'gh'))
    const c = ctx({ repo: dir, protectedPaths: paths })
    expect(judge(c, 'Edit', { file_path: path.join(dir, 'gh', 'workflows', 'ci.yml') })).toMatchObject({ kind: 'ask', critical: 'delete' })
    expect(judge(c, 'Write', { file_path: path.join(dir, 'gh', 'new', 'x.yml') })).toMatchObject({ kind: 'ask', critical: 'delete' })
    expect(judge(c, 'Edit', { file_path: path.join(dir, 'src', 'a.ts') }).kind).toBe('allow')
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
