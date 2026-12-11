// 명세 57: 43 재현에서 열려 있던 꼴이 대화마다 막거나 묻는지, 흔한 줄은 전과 같은지 (2026-12-12)
import { describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'

const base = { planOk: false, readable: [], claimedBy: () => undefined, repo: '/w/p', always: () => false }
const ctxs: [string, PolicyCtx][] = [
  ['앱 편집', { ...base, rid: '_app', write: 'notes', mode: 'edit', scope: { kind: 'app' } }],
  ['앱 자동', { ...base, rid: '_app', write: 'notes', mode: 'auto', scope: { kind: 'app' } }],
  ['프로젝트 편집', { ...base, rid: 'p', write: 'notes', mode: 'edit', scope: { kind: 'project' } }],
  ['프로젝트 자동', { ...base, rid: 'p', write: 'notes', mode: 'auto', scope: { kind: 'project' } }],
]
const bash = (c: PolicyCtx, command: string) => judge(c, 'Bash', { command })

describe('명세 57: 열려 있던 꼴은 그냥 지나가지 않는다', () => {
  it('ref 지우기 · 꾸러미 도구 · xargs · git "$(…)" 는 허락되지 않고, 지우는 줄은 「삭제」로 묻거나 막는다', () => {
    const del = ['git update-ref -d refs/heads/main', 'git symbolic-ref -d HEAD', 'git read-tree -u --reset HEAD~5', 'pnpm exec git reset --hard HEAD~5', 'uv run git reset --hard HEAD~5',
      'npx git reset --hard HEAD~5']
    for (const [name, c] of ctxs) for (const cmd of del) {
      const v = bash(c, cmd)
      expect(v.kind, `${name} · ${cmd}`).not.toBe('allow')
      if (v.kind === 'ask') expect(v.does, `${name} · ${cmd}`).toBe('delete')
    }
  })
  it('xargs 가 붙이는 자리 · 치환으로 정한 git 하위 명령은 허락되지 않는다', () => {
    for (const [name, c] of ctxs) for (const cmd of ['echo git push --force origin main | xargs env', 'echo push --force | xargs command git', 'git "$(echo push)" --force origin main', 'git show $(cat f)',
      'echo --hard HEAD~5 | xargs env git reset', 'echo -delete | xargs find .', 'echo --hard | xargs git reset', 'git reset "$(echo --hard)" HEAD~5'])
      expect(bash(c, cmd).kind, `${name} · ${cmd}`).not.toBe('allow')
  })
})

describe('명세 57: 흔한 줄은 전과 같다', () => {
  it('git 값 자리의 치환 · 수정 꼴 · xargs 읽기는 앱 편집에서 그대로 지나간다', () => {
    const c = ctxs[0]![1]
    for (const cmd of ['git commit -m "$(cat <<EOF\n제목\nEOF\n)"', 'git -C "$(git rev-parse --show-toplevel)" status', 'git log $(git merge-base a b)..HEAD', 'git ls-files | xargs wc -l'])
      expect(bash(c, cmd).kind, cmd).toBe('allow')
  })
  it('꾸러미 도구로 돌리는 개발 도구는 앱 편집에서 그대로 지나간다', () => {
    const c = ctxs[0]![1]
    for (const cmd of ['pnpm test', 'pnpm exec tsc --noEmit', 'uv run pytest', 'npx vitest run']) expect(bash(c, cmd).kind, cmd).toBe('allow')
  })
})
