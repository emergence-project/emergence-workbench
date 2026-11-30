// 중앙이 스스로 하는 것과 남기는 것 한 표 (11/30 사용자 피드백): 안내문 · 하위 대화 안내가 표에서 나와 어긋나지 않는다
import { describe, expect, it } from 'vitest'
import { CENTRAL_BRIEF, CRITICAL } from './agentCentral.js'
import { appBriefFor } from './agentPrompts.js'
import { CENTRAL_RULES, kidRules, ruleLine } from './centralRules.js'

describe('중앙의 표', () => {
  it('중앙 안내문에 표의 줄이 모두 그대로 들어간다', () => {
    expect(CENTRAL_RULES.map((r) => r.key)).toEqual(['answer', 'critical', 'merge', 'restart', 'relay', 'screen', 'open', 'background'])
    for (const r of CENTRAL_RULES) expect(CENTRAL_BRIEF).toContain(ruleLine(r))
    expect(CENTRAL_BRIEF.match(/^- Who decides what/gm)).toHaveLength(1)
  })

  it('크리티컬 줄은 판정이 쓰는 목록 그대로', () => {
    const crit = CENTRAL_RULES.find((r) => r.key === 'critical')!
    for (const c of CRITICAL) {
      expect(crit.what.en).toContain(c.en)
      expect(crit.what.ko).toContain(c.ko)
    }
  })

  it('표와 어긋나던 옛 줄은 없다: 피드백 묶음 하나에 대화 하나 · 중앙이 합치기 · 다시 시작을 사용자와 나눔', () => {
    expect(CENTRAL_BRIEF).not.toContain('one sub-conversation per group')
    expect(CENTRAL_BRIEF).toContain('one sub-conversation per item')
    expect(CENTRAL_BRIEF).not.toContain('or you squash-merge it')
    expect(CENTRAL_BRIEF).not.toContain('restarting stays with the app and the user')
    // 계획 승인은 그대로 중앙이 (11/23)
    expect(ruleLine(CENTRAL_RULES[0]!)).toMatch(/plan approval: you answer them yourself with chat_answer/)
    // 의도 장부의 끝냄
    expect(CENTRAL_BRIEF).toContain('with ends = its number')
  })

  it('중앙이 연 이 앱의 앱 고치기 안내에만 하위 대화 몫(고위험 PR · 시안 먼저)이 들어간다', () => {
    const kid = appBriefFor({ branch: 'claude/x', write: 'notes', parent: true })
    expect(kidRules()).toHaveLength(2)
    for (const l of kidRules()) expect(kid).toContain(l)
    expect(kid).toContain('시안을 보이고 진행을 기다린다')
    for (const brief of [appBriefFor({ branch: 'claude/x', write: 'notes' }), appBriefFor({ branch: 'claude/x', write: 'notes', parent: true, feedback: true })]) {
      for (const l of kidRules()) expect(brief).not.toContain(l)
    }
  })
})
