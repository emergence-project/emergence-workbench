import { describe, expect, it } from 'vitest'
import type { Proposal, ProposalAnswer, ProposalVerdict } from './contract/projectProposals.js'
import { DEFAULT_AGENT_SETTINGS, normalizeAgentSettings, proposalsOn } from './agent-settings.js'
import { proposalState, proposalsText } from './project-proposals.js'

const v = (verdict: ProposalVerdict['verdict'], more: Partial<ProposalVerdict> = {}): ProposalVerdict => ({ verdict, reasons: ['r'], at: '2026-12-29 10:00', chat: 'c-2', ...more })
const a = (answer: ProposalAnswer['answer'], more: Partial<ProposalAnswer> = {}): ProposalAnswer => ({ answer, at: '2026-12-29 11:00', ...more })
const today = '2026-12-29'

describe('제안의 상태 (명세 164)', () => {
  it.each([
    ['waiting', [], []],
    ['waiting', [v('hold')], []],
    ['kept', [v('hold'), v('keep')], []],
    ['dropped', [v('drop')], []],
    ['merged', [v('merge')], []],
    ['no', [v('keep')], [a('no')]],
    ['later', [v('keep')], [a('later', { until: '2026-12-30' })]],
    ['kept', [v('keep')], [a('later', { until: '2026-12-29' })]],
    ['kept', [v('drop')], [a('restore')]],
    ['task', [v('keep')], [a('restore'), a('task')]],
    // 뒤에 온 판정이 사용자의 답을 뒤집지 못한다
    ['no', [v('keep'), v('keep', { at: '2026-12-30 10:00' })], [a('no')]],
  ] as const)('%s', (state, verdicts, answers) => { expect(proposalState({ verdicts, answers }, today)).toBe(state) })
})

describe('에이전트가 읽는 글', () => {
  const p = (id: string, more: Partial<Proposal> = {}): Proposal => ({
    id, file: `workbench/proposals/${id}.md`, hash: 'h', what: `Check ${id}`, evidence: [{ kind: 'file', ref: 'a.md', says: 'boundary term', guess: true }], expect: 'e', firstCheck: 'f', done: 'd',
    from: { chat: 'c-1' }, agent: 'codex', created: today, verdicts: [], answers: [], state: 'waiting', ...more,
  })
  it('목록은 쓰지 않는 까닭을, 하나는 여섯 칸과 추정을 보인다', () => {
    const all = [p('2026-12-29-one', { state: 'no', answers: [a('no', { reason: '이미 해 봤다' })] }), p('2026-12-29-two')]
    expect(proposalsText(all)).toContain('the user does not want it (reason: 이미 해 봤다)')
    const one = proposalsText(all, { id: '2026-12-29-two' })
    for (const s of ['What: Check', '(guess', 'Expected: e', 'First check: f', 'Done when: d', 'From: conversation c-1']) expect(one).toContain(s)
    expect(proposalsText(all, { waiting: true })).not.toContain('2026-12-29-one')
    expect(proposalsText(all, { query: '해 봤다' })).not.toContain('2026-12-29-two')
  })
})

describe('켠 프로젝트', () => {
  it('처음에는 모두 꺼져 있고, 하나씩 켜고 끈다', () => {
    expect(proposalsOn(DEFAULT_AGENT_SETTINGS, 'a')).toBe(false)
    const on = normalizeAgentSettings({ proposals: { a: true, b: true } }, DEFAULT_AGENT_SETTINGS)
    expect(on.proposals).toEqual(['a', 'b'])
    expect(normalizeAgentSettings({ review: 'edits' }, on).proposals).toEqual(['a', 'b'])
    expect(normalizeAgentSettings({ proposals: { a: false } }, on).proposals).toEqual(['b'])
    expect(normalizeAgentSettings(JSON.parse(JSON.stringify(on))).proposals).toEqual(['a', 'b'])
    expect(normalizeAgentSettings({ proposals: [] }, on).proposals).toBeUndefined()
  })
})
