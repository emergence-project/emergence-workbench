// 할 일 82: 값을 모르는 변수로 「외부」가 된 줄도 다른 까닭으로 못 읽었으면 「읽지 못한 명령」으로 묻는다 (2026-12-12)
import { describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { heavyOf } from './critical.js'

const base = { planOk: false, readable: [], claimedBy: () => undefined, repo: '/w/p', always: () => false }
const ctxs: [string, PolicyCtx][] = [
  ['앱 묻기', { ...base, rid: '_app', write: 'notes', mode: 'ask', scope: { kind: 'app' } }],
  ['앱 편집', { ...base, rid: '_app', write: 'notes', mode: 'edit', scope: { kind: 'app' } }],
  ['앱 자동', { ...base, rid: '_app', write: 'notes', mode: 'auto', scope: { kind: 'app' } }],
  ['프로젝트 편집', { ...base, rid: 'p', write: 'notes', mode: 'edit', scope: { kind: 'project' } }],
  ['프로젝트 자동', { ...base, rid: 'p', write: 'notes', mode: 'auto', scope: { kind: 'project' } }],
  ['계획 승인 전', { ...base, rid: 'p', write: 'notes', mode: 'plan', scope: { kind: 'project' } }],
  ['프로젝트 묻기', { ...base, rid: 'p', write: 'notes', mode: 'ask', scope: { kind: 'project' } }],
  ['읽기 전용', { ...base, rid: 'p', write: 'read', mode: 'edit', scope: { kind: 'project' } }],
  ['「늘」 모두 허락', { ...base, rid: 'p', write: 'notes', mode: 'edit', scope: { kind: 'project' }, always: () => true }],
]
const bash = (c: PolicyCtx, command: string) => judge(c, 'Bash', { command })

describe('할 일 82: git 전역 옵션 뒤의 따옴표 밖 치환', () => {
  it('변수 말고도 못 읽은 까닭이 있는 줄은 「읽지 못한 명령」(문장 없이 한 번 · 사용자만)이다', () => {
    const cmds = ['git --exec-path=/x log $(cat r)', 'git --exec-path=$(cat r) status', 'git --exec-path=/x log `cat r`', 'git -C $(cat r) -c a=b log',
      'git -C $(cat r) --exec-path=/x status', 'git --exec-path=/x -C $(cat r) status', 'git --exec-path log $(cat r)', 'git -C $(cat r) status; eval x',
      'git log $(cat r) && git --exec-path=/x log']
    for (const [name, c] of ctxs) for (const cmd of cmds) {
      const v = bash(c, cmd)
      expect(v.kind, `${name} · ${cmd}`).toBe('ask')
      if (v.kind !== 'ask') continue
      expect(v.key, `${name} · ${cmd}`).toBe(`unread:${cmd}`)
      expect(v.critical, `${name} · ${cmd}`).toBe('outside')
      expect([v.does, v.once], `${name} · ${cmd}`).toEqual(['run', true])
      expect(heavyOf({ tool: 'Bash', summary: v.summary, does: v.does, cmd, unread: true }), `${name} · ${cmd}`).toBeUndefined()
    }
  })
})

describe('할 일 82: 그대로인 줄', () => {
  it('값만 모르는 줄은 「외부」 카드 그대로다', () => {
    for (const [name, c] of ctxs.slice(1)) for (const cmd of ['git log "$x"', 'git -C "$x" log', 'git log $(cat r)', 'git --git-dir=$(cat r) log']) {
      const v = bash(c, cmd)
      expect(v.kind === 'ask' && v.key, `${name} · ${cmd}`).toBe(`outside:${cmd}`)
    }
  })
  it('크리티컬 목록 · 이 앱 서버 부르기로 생긴 카드는 이름을 지킨다', () => {
    const edit = ctxs[1]![1]
    for (const cmd of ['cat /etc/ssh/config "$x"; sed $s f', 'curl "$u"; eval x']) {
      const v = bash(edit, cmd)
      expect(v.kind === 'ask' && v.key.startsWith('unread:'), cmd).toBe(false)
    }
    const cmd = `node -e "fetch('http://localhost:5174/api/x')" $x; git $x`
    const v = bash(ctxs[0]![1], cmd)
    expect(v.kind === 'ask' && v.key, cmd).toBe(`outside:${cmd}`)
  })
  it('흔한 git 줄은 앱 편집에서 그대로 지나간다', () => {
    const c = ctxs[1]![1]
    for (const cmd of ['git -C "$(git rev-parse --show-toplevel)" status', 'git log $(git merge-base a b)..HEAD', 'git commit -m "$(cat <<EOF\n제목\nEOF\n)"'])
      expect(bash(c, cmd).kind, cmd).toBe('allow')
  })
})
