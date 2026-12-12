// 중앙이 스스로 하는 것과 남기는 것 한 표 (11/30 사용자 피드백): 안내문 · 하위 대화 안내가 표에서 나와 어긋나지 않는다
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CENTRAL_BRIEF, CRITICAL } from './agentCentral.js'
import { appBriefFor } from './agentPrompts.js'
import { CENTRAL_RULES, HIGH_RISK, kidRules, MOCKUP_GO, MOCKUP_WAIT, ruleLine, rulesBrief } from './centralRules.js'

describe('중앙의 표', () => {
  it('중앙 안내문에 표의 줄이 모두 그대로 들어간다', () => {
    expect(CENTRAL_RULES.map((r) => r.key)).toEqual(['answer', 'critical', 'cards', 'merge', 'restart', 'relay', 'screen', 'open', 'background', 'feedback'])
    for (const r of CENTRAL_RULES) expect(CENTRAL_BRIEF).toContain(ruleLine(r))
    expect(CENTRAL_BRIEF.match(/^- Who decides what/gm)).toHaveLength(1)
  })

  it('소개의 「중앙의 표」는 이 표와 같은 줄 · 같은 차례 (12/2 피드백: 중앙 규칙의 정본이 여럿이라 어긋났다)', () => {
    const md = fs.readFileSync(fileURLToPath(new URL('../../../docs/about/agents/central-rules.md', import.meta.url)), 'utf8')
    const head = (s: string) => s.replace(/\s*\(.*$/, '').trim()
    for (const [lang, mark] of [['ko', '<!-- ko -->'], ['en', '<!-- en -->']] as const) {
      const body = md.slice(md.indexOf(mark))
      const start = body.indexOf(lang === 'ko' ? '- **중앙의 표**' : "- **Central's table**")
      const rows = body.slice(start).split('\n').slice(1)
      const table = rows.slice(0, rows.findIndex((l) => !l.startsWith('  ')))
      const names = table.filter((l) => l.startsWith('  - ') && l.includes(' → ')).map((l) => head(l.slice(4, l.indexOf(' → '))))
      expect(names, lang).toEqual(CENTRAL_RULES.map((r) => head(r.what[lang])))
    }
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
    expect(CENTRAL_BRIEF).toContain('Feedback: one sub-conversation per feedback item')
    // 표에 있는 규칙을 안내 글에 따로 적지 않는다 (12/2): 피드백 남기기는 표 한 줄에만
    expect(CENTRAL_BRIEF.split('use feedback_add with their own words')).toHaveLength(2)
    expect(CENTRAL_BRIEF).not.toContain('or you squash-merge it')
    expect(CENTRAL_BRIEF).not.toContain('restarting stays with the app and the user')
    // 일반 허락은 중앙이, 계획 승인 · 시안은 사용자만 (11/30 사용자 결정)
    expect(ruleLine(CENTRAL_RULES[0]!)).toMatch(/Ordinary permissions: you answer them yourself with chat_answer/)
    expect(ruleLine(CENTRAL_RULES[0]!)).not.toMatch(/plan approval: you answer/i)
    expect(ruleLine(CENTRAL_RULES.find((r) => r.key === 'cards')!)).toContain('Plan approval and screen mockups: the user only')
    // 의도 장부의 끝냄
    expect(CENTRAL_BRIEF).toContain('with ends = its number')
  })

  it('중앙이 연 앱 고치기 · 피드백 대화의 안내에 하위 대화 몫(고위험 PR · 시안 먼저)이 들어가고, 중앙이 열지 않은 대화에는 없다', () => {
    expect(kidRules()).toHaveLength(2)
    for (const kid of [appBriefFor({ branch: 'claude/x', write: 'notes', parent: true }), appBriefFor({ branch: 'claude/x', write: 'notes', parent: true, feedback: true })]) {
      for (const l of kidRules()) expect(kid).toContain(l)
      expect(kid).toContain('시안 카드로 진행을 묻는다')
      expect(kid).toContain('open the mockup card with mockup_ask')
      expect(kid).toContain('[중앙이 전함]')
    }
    for (const l of kidRules()) expect(appBriefFor({ branch: 'claude/x', write: 'notes' })).not.toContain(l)
  })

  it('손으로 쓴 줄도 표와 맞다: 「이 차례에 끝내라」는 시안 기다림을 빼고, 중앙은 시안의 진행을 대신 주지 않는다', () => {
    const kid = appBriefFor({ branch: 'claude/x', write: 'notes', parent: true })
    expect(kid).toContain(`finish the work in this turn, ${MOCKUP_WAIT}.`)
    // 중앙이 깨어나 「묻거나 약속하고 끝남」에 답하는 줄 · 일반 허락 줄 · 화면 줄이 같은 글을 쓴다
    expect(CENTRAL_BRIEF).toContain(`answer from the user's words with chat_send, or leave it to the user. Except ${MOCKUP_GO}.`)
    for (const key of ['answer', 'cards', 'screen']) expect(CENTRAL_RULES.find((r) => r.key === key)!.who.en).toContain(MOCKUP_GO)
    // 중앙은 직접 합치지 않는다 (12/1): 첫 줄에 git 쓰기가 없고, 합치기 줄은 하위 대화의 app_merge 만 가리킨다
    expect(CENTRAL_BRIEF).not.toContain('squash-merge them')
    expect(CENTRAL_RULES.find((r) => r.key === 'merge')!.who.en).toContain('you do not merge yourself')
  })

  it('「새 말이 이긴다」는 크리티컬과 승인 전달 줄에는 듣지 않는다', () => {
    const head = rulesBrief()[0]!
    expect(head).toContain('the newer words win')
    expect(head).toContain('Not for the "Critical" and "Plan approval and screen mockups" and "Passing on approval" rows: those change only in this table')
    expect(CENTRAL_RULES.filter((r) => r.fixed).map((r) => r.key)).toEqual(['critical', 'cards', 'relay'])
  })

  it('고위험 목록은 한 곳이고 스킬 rw-pr(소개 › PR과 합치기)의 목록과 같다: 합치기 줄의 중앙 몫과 하위 대화 몫이 같은 목록을 읽는다', () => {
    const merge = CENTRAL_RULES.find((r) => r.key === 'merge')!
    expect(merge.who.en).toContain(HIGH_RISK)
    expect(merge.kid).toContain(HIGH_RISK)
    const md = fs.readFileSync(fileURLToPath(new URL('../../../.agents/skills/rw-pr/SKILL.md', import.meta.url)), 'utf8')
    const section = md.slice(md.indexOf('**사용자가 승인하는 고위험 영역'), md.indexOf('**고위험 PR 합치기'))
    const names = section.split('\n').filter((l) => l.startsWith('  - ')).flatMap((l) => [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1]!))
    expect(names.length).toBeGreaterThanOrEqual(10)
    for (const n of names) expect(HIGH_RISK, n).toContain(n)
  })

  it('고위험 PR (11/30 #874): 곧바로 합치지 않고, 독립 검토 · PR 설명 · 네 가지 브리핑 뒤 사용자가 자기 말로 승인해야 합친다', () => {
    const merge = CENTRAL_RULES.find((r) => r.key === 'merge')!
    expect(merge.who.en).toContain('is not merged right away')
    expect(merge.who.en).toContain('independent review with chat_review')
    expect(merge.who.en).toContain('compare verdicts side by side with main')
    expect(merge.who.en).toContain('what changed · what review found and fixed · remaining risk · tests not done')
    expect(merge.who.en).toContain('approves that pull request in their own words after the briefing (not an earlier request, not words relayed from elsewhere)')
    expect(merge.kid).toContain('do not call app_merge when CI is green')
    expect(merge.kid).toContain('merge only when it tells you the user approved')
    expect(appBriefFor({ branch: 'claude/x', write: 'notes', parent: true })).toContain(merge.kid)
  })
})
