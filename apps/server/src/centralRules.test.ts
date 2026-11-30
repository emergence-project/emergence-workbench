// 중앙이 스스로 하는 것과 남기는 것 한 표 (11/30 사용자 피드백): 안내문 · 하위 대화 안내가 표에서 나와 어긋나지 않는다
import { describe, expect, it } from 'vitest'
import { CENTRAL_BRIEF, CRITICAL } from './agentCentral.js'
import { appBriefFor } from './agentPrompts.js'
import { CENTRAL_RULES, HIGH_RISK, kidRules, MOCKUP_GO, MOCKUP_WAIT, ruleLine, rulesBrief } from './centralRules.js'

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

  it('중앙이 연 앱 고치기 · 피드백 대화의 안내에 하위 대화 몫(고위험 PR · 시안 먼저)이 들어가고, 중앙이 열지 않은 대화에는 없다', () => {
    expect(kidRules()).toHaveLength(2)
    for (const kid of [appBriefFor({ branch: 'claude/x', write: 'notes', parent: true }), appBriefFor({ branch: 'claude/x', write: 'notes', parent: true, feedback: true })]) {
      for (const l of kidRules()) expect(kid).toContain(l)
      expect(kid).toContain('시안을 보이고 진행을 기다린다')
    }
    for (const l of kidRules()) expect(appBriefFor({ branch: 'claude/x', write: 'notes' })).not.toContain(l)
  })

  it('손으로 쓴 줄도 표와 맞다: 「이 차례에 끝내라」는 시안 기다림을 빼고, 중앙은 시안의 진행을 대신 주지 않는다', () => {
    const kid = appBriefFor({ branch: 'claude/x', write: 'notes', parent: true })
    expect(kid).toContain(`finish the work in this turn, ${MOCKUP_WAIT}.`)
    // 중앙이 깨어나 「묻거나 약속하고 끝남」에 답하는 줄 · 일반 허락 줄 · 화면 줄이 같은 글을 쓴다
    expect(CENTRAL_BRIEF).toContain(`answer from the user's words with chat_send, or leave it to the user. Except ${MOCKUP_GO}.`)
    for (const key of ['answer', 'screen']) expect(CENTRAL_RULES.find((r) => r.key === key)!.who.en).toContain(MOCKUP_GO)
    // 첫 줄의 squash 합치기도 표를 따른다
    expect(CENTRAL_BRIEF).toContain('squash-merge them (merge only as the table below allows)')
  })

  it('「새 말이 이긴다」는 크리티컬과 승인 전달 줄에는 듣지 않는다', () => {
    const head = rulesBrief()[0]!
    expect(head).toContain('the newer words win')
    expect(head).toContain('Not for the "Critical" and "Passing on approval" rows: those change only in this table')
    expect(CENTRAL_RULES.filter((r) => r.fixed).map((r) => r.key)).toEqual(['critical', 'relay'])
  })

  it('고위험 목록은 한 곳: 합치기 줄의 중앙 몫과 하위 대화 몫이 같은 목록을 읽는다', () => {
    const merge = CENTRAL_RULES.find((r) => r.key === 'merge')!
    expect(merge.who.en).toContain(HIGH_RISK)
    expect(merge.kid).toContain(HIGH_RISK)
  })
})
