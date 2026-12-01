import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { canAnswer, flagsOf, measure, needsUser, parseLog, readRegistry, readRuleAnswers, revisitOf, rowsOf, writeRuleAnswer } from './ruleRegistry.js'
import { tmp, useSampleApp } from './testkit.js'

useSampleApp()

const ROOT = path.resolve(import.meta.dirname, '../../..')
const base = { where: 'CLAUDE.md', since: '2026-11-01', why: 'w', note: 'n', review: '2026-12-01' }
const rule = { ...base, id: 'r', rule: 'r', kind: 'process' as const, audience: 'fixes' as const, enforce: 'prompt' as const, verdict: 'watch' as const, measure: { attest: '^소개: 그대로', touch: ['about/'] } }

describe('규칙 · 실험 목록 (docs/rules/registry.json)', () => {
  it('저장소의 목록이 모양에 맞고, 규칙은 대상 · 방식을, 실험은 판단 기준을 적었다', () => {
    const { rules } = readRegistry(ROOT)
    expect(rules.length).toBeGreaterThan(10)
    for (const r of rules) {
      if (r.kind === 'experiment') expect(r.gauge, r.id).toBeTruthy()
      else expect([r.audience, r.enforce], r.id).not.toContain(undefined)
    }
    // 되돌린 실험도 이유와 함께 남는다
    expect(rules.some((r) => r.verdict === 'reverted')).toBe(true)
  })

  it('git 출력에서 의례 줄과 지키는 파일을 센다', () => {
    const commits = parseLog('\u0001고침\n\n소개: 그대로 — 글만\u0001\napps/web/src/about/x.tsx\n\u0001다른 일\u0001\nREADME.md\n')
    expect(commits).toHaveLength(2)
    expect(measure(rule, commits)).toEqual({ commits: 2, attest: 1, touch: 1 })
    expect(measure({ ...rule, measure: null }, commits)).toBeUndefined()
  })

  it('다시 볼 날이 지나거나 의례 줄이 25%를 넘으면 알리고, 보류 · 되돌림은 알리지 않는다', () => {
    expect(flagsOf(rule, { commits: 4, attest: 2 }, '2026-12-02')).toHaveLength(2)
    expect(flagsOf(rule, { commits: 4, attest: 1 }, '2026-11-27')).toEqual([])
    expect(flagsOf({ ...rule, verdict: 'hold' }, { commits: 4, attest: 4 }, '2027-01-01')).toEqual([])
    expect(flagsOf({ ...rule, verdict: 'reverted' }, undefined, '2027-01-01')).toEqual([])
  })

  it('사용자 답을 적고 읽으며, 답한 줄은 더 묻지 않는다', () => {
    const dir = path.join(tmp, 'rule-answers')
    writeRuleAnswer(dir, 'r', '진행', new Date(2026, 10, 27, 9, 40))
    writeRuleAnswer(dir, 'other', '그대로')
    expect(fs.readFileSync(path.join(dir, 'rules.yaml'), 'utf8')).toMatch(/^# 규칙 · 실험/)
    const answers = readRuleAnswers(dir)
    expect(answers.r).toEqual({ answer: '진행', at: '2026-11-27T09:40' })
    const asks = rowsOf([{ ...rule, verdict: 'ask' }, { ...rule, id: 'q', verdict: 'ask' }], [], '2026-11-27', answers)
    expect(asks.map(needsUser)).toEqual([false, true])
    expect(readRuleAnswers(path.join(tmp, 'none'))).toEqual({})
  })

  it('API: 목록을 돌려주고, 결정을 기다리는 줄에만 답을 받는다', async () => {
    const dir = path.join(tmp, 'feedback-rules')
    const app = buildApp({ configDir: path.join(tmp, 'config-rules'), feedbackDir: dir })
    const view = (await app.inject({ method: 'GET', url: '/api/rules' })).json()
    expect(view.answerable).toBe(true)
    const ask = view.rows.find((r: { entry: { verdict: string } }) => r.entry.verdict === 'ask')
    const keep = view.rows.find((r: { entry: { verdict: string } }) => r.entry.verdict === 'keep')
    if (ask) {
      const res = await app.inject({ method: 'PUT', url: '/api/rules/answer', payload: { id: ask.entry.id, answer: '그대로' } })
      expect(res.statusCode).toBe(200)
      expect(res.json().rows.find((r: { entry: { id: string } }) => r.entry.id === ask.entry.id).answer.answer).toBe('그대로')
    }
    expect((await app.inject({ method: 'PUT', url: '/api/rules/answer', payload: { id: keep.entry.id, answer: '진행' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PUT', url: '/api/rules/answer', payload: { id: 'no-such', answer: '진행' } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'PUT', url: '/api/rules/answer', payload: { id: 'x', answer: '몰라' } })).statusCode).toBe(400)
    await app.close()
    const none = buildApp({ configDir: path.join(tmp, 'config-rules-none') })
    expect((await none.inject({ method: 'GET', url: '/api/rules' })).json().answerable).toBe(false)
    await none.close()
    // 내려받은 앱: 앱 저장소(docs/)가 없으면 빈 목록, 오류가 아니다
    const bare = path.join(tmp, 'no-app-repo')
    fs.mkdirSync(bare, { recursive: true })
    const shipped = buildApp({ configDir: path.join(tmp, 'config-rules-bare'), feedbackDir: dir, aboutRepo: { root: bare, running: 'HEAD' } })
    const empty = await shipped.inject({ method: 'GET', url: '/api/rules' })
    expect(empty.statusCode).toBe(200)
    expect(empty.json()).toMatchObject({ rows: [], answerable: false })
    expect((await shipped.inject({ method: 'PUT', url: '/api/rules/answer', payload: { id: 'x', answer: '진행' } })).statusCode).toBe(404)
    await shipped.close()
  })

  it('다시 볼 날 (12/1): 실험 · 결정을 기다리는 규칙만, 날이 되면 due, 그날 뒤의 답이 있으면 끝, 「나중에」는 14일 뒤', () => {
    const exp = { ...base, id: 'e', rule: 'e', kind: 'experiment' as const, gauge: 'g', verdict: 'watch' as const, measure: null }
    const at = (answer: '진행' | '그대로' | '나중에', day: string) => ({ answer, at: `${day}T10:00` })
    // 날이 안 됨 · 됨
    expect(revisitOf(exp, undefined, '2026-11-30')).toEqual({ at: '2026-12-01', due: false })
    expect(revisitOf(exp, undefined, '2026-12-01')).toEqual({ at: '2026-12-01', due: true })
    // 이미 정한 줄과 지켜보는 규칙은 알리지 않는다
    for (const verdict of ['keep', 'hold', 'reverted'] as const) expect(revisitOf({ ...exp, verdict }, undefined, '2027-01-01')).toBeUndefined()
    expect(revisitOf(rule, undefined, '2027-01-01')).toBeUndefined()
    expect(revisitOf({ ...rule, verdict: 'ask' }, undefined, '2026-12-01')).toEqual({ at: '2026-12-01', due: true })
    // 답함: 그날 뒤의 그대로면 끝. 결정을 기다리는 줄은 답이 있으면 끝
    expect(revisitOf(exp, at('그대로', '2026-12-01'), '2026-12-03')).toBeUndefined()
    expect(revisitOf({ ...rule, verdict: 'ask' }, at('진행', '2026-11-28'), '2026-12-03')).toBeUndefined()
    // 다음 날짜로 미룸: 나중에 → 14일 뒤
    expect(revisitOf(exp, at('나중에', '2026-12-02'), '2026-12-03')).toEqual({ at: '2026-12-16', due: false })
    expect(revisitOf(exp, at('나중에', '2026-12-02'), '2026-12-16')).toEqual({ at: '2026-12-16', due: true })
    // 에이전트가 review를 옮기면 옛 답은 그 날보다 앞이라 새 날에 다시 알린다
    expect(revisitOf({ ...exp, review: '2027-01-30' }, at('그대로', '2026-12-01'), '2027-01-30')).toEqual({ at: '2027-01-30', due: true })
    // 받는 답: 결정을 기다리는 줄은 진행 · 그대로, 날이 된 실험은 그대로 · 나중에
    const [due] = rowsOf([exp], [], '2026-12-01')
    const [early] = rowsOf([exp], [], '2026-11-30')
    const [ask] = rowsOf([{ ...rule, verdict: 'ask' }], [], '2026-11-30')
    expect([canAnswer(due!, '그대로'), canAnswer(due!, '나중에'), canAnswer(due!, '진행')]).toEqual([true, true, false])
    expect(canAnswer(early!, '그대로')).toBe(false)
    expect([canAnswer(ask!, '진행'), canAnswer(ask!, '그대로'), canAnswer(ask!, '나중에')]).toEqual([true, true, false])
  })

  it('API: 다시 볼 날이 된 실험 줄은 그대로 · 나중에를 받고, 나중에면 14일 뒤로 미룬다 (12/1)', async () => {
    const root = path.join(tmp, 'rules-review-repo')
    fs.mkdirSync(path.join(root, 'docs/rules'), { recursive: true })
    const exp = { ...base, id: 'old-exp', rule: '옛 실험', kind: 'experiment', gauge: 'g', verdict: 'watch', measure: null, review: '2020-01-01' }
    fs.writeFileSync(path.join(root, 'docs/rules/registry.json'), JSON.stringify({ about: 'a', rules: [exp, { ...exp, id: 'later-exp', review: '2999-01-01' }] }))
    const app = buildApp({ configDir: path.join(tmp, 'config-rules-review'), feedbackDir: path.join(tmp, 'feedback-rules-review'), aboutRepo: { root, running: 'HEAD' } })
    const rows = (await app.inject({ method: 'GET', url: '/api/rules' })).json().rows
    expect(rows.map((r: { revisit?: { due: boolean } }) => r.revisit?.due)).toEqual([true, false])
    const put = (id: string, answer: string) => app.inject({ method: 'PUT', url: '/api/rules/answer', payload: { id, answer } })
    expect((await put('old-exp', '진행')).statusCode).toBe(400)
    expect((await put('later-exp', '나중에')).statusCode).toBe(400)
    const later = await put('old-exp', '나중에')
    expect(later.statusCode).toBe(200)
    const row = later.json().rows[0]
    expect(row.answer.answer).toBe('나중에')
    expect(row.revisit.due).toBe(false)
    expect(row.revisit.at > row.answer.at.slice(0, 10)).toBe(true)
    await app.close()
  })
})
