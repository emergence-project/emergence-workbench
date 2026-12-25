// 명세 106 PR 1 (C1 · C2): 서버가 형식 2 작업 파일을 읽고 상태를 계산한다. 옛 형식은 지금처럼 읽는다. 옛 쓰기 길은 형식 2 파일에 쓰지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { planByOf } from '@rw/core'
import * as C from '@rw/core/contract/tasks'
import { generateStatus } from './agentStatus.js'
import { readSections, scanSections } from './taskFormat2.js'
import { parseTask, readTask } from './tasks.js'
import { app, R, repo, useSampleApp } from './testkit.js'
import { Workbench } from './workbench.js'

useSampleApp()

const dir = () => path.join(repo, 'workbench/tasks')
const file = (id: string) => path.join(dir(), `${id}.md`)
const write = (id: string, content: string) => fs.writeFileSync(file(id), content)
const wb = () => new Workbench(path.join(repo, 'workbench'))
beforeEach(() => { fs.rmSync(dir(), { recursive: true, force: true }); fs.mkdirSync(dir(), { recursive: true }) })

const BODY = [
  '', '## 1. 목표 · 완료 조건 · 계획', '', '목표: 지수를 대조한다.', '',
  '## 2. 결론', '', '지수가 문헌과 같다.', '',
  '## 3. 과정', '', '1. 계산을 돌렸다 (R1).', '',
  '```md', '## 4. 코드 울타리 안의 줄은 절 머리가 아니다', '```', '',
  '## 4. 남은 문제 · 다음 일', '', 'L=48을 계산하지 않았다.', '',
  '## 5. 사용자 의견', '', '오차 막대를 넣어 주세요.', '',
].join('\n')

/** 형식 2의 예시 파일: 모든 칸 갈래가 들어 있다 */
const FRONT = `format: 2
title: 임계 지수 대조
topic: v-phase
priority: 1
agent: claude-code
created: 2026-12-18 09:10
chat: c-ab12
plan-by: agent
plan-confirmed-at: 2026-12-18 09:30
result-at: 2026-12-18 12:00
end-confirmed-at: 2026-12-18 12:30
references: [workbench/notes/v-phase/note.md]
outputs: [data-space/run1/results.csv]
checkpoint: L=24 끝남
checkpoint-at: 2026-12-18 10:20
claims:
  - id: C-01
    statement: L=32에서 지수가 0.23이다
    condition: 시작 배치 셋
    question: 이 값으로 받아들이는가?
    negative: true
    evidence:
      - { kind: run, ref: R1, note: 본 계산 }
      - { kind: lit, ref: "paper-a p.3 eq.(4)" }
      - { kind: reason }
      - { kind: user, ref: r-12 }
    from: { chat: c-ab12, turn: 4 }
    verdict: approve
    reason: 값이 문헌과 같다
    judged-at: 2026-12-18 13:00
    mark: { version: 1, at: 2026-12-18 13:00, items: [{ kind: statement, hash: abc }] }
    history:
      - { verdict: send-back, reason: 오차를 적어 주세요, at: 2026-12-18 12:10, sent-at: 2026-12-18 12:11, ended-at: 2026-12-18 12:40, by: rereport }
  - id: C-02
    statement: L=48에서는 닫히지 않는다
    evidence: []
    verdict: send-back
    reason: 다시 계산
    judged-at: 2026-12-18 13:05
    sent-at: 2026-12-18 13:06
    replaced-by: C-03
  - id: C-03
    statement: L=48에서 닫힌다
    evidence: [{ kind: run, ref: R2 }]
next:
  - { task: L=48 한 점 더, end-condition: 오차 0.001 이하, started: 2026-12-18-l48 }
  - { task: 인접 모형 후보, near: 가까운 연구 하나, gap: 유한 온도가 비어 있다, rests: [C-01], first: 문헌부터 읽는다, dropped: true }
`
const v2file = (front = FRONT, body = BODY) => `---\n${front}---\n${body}`
/** 가장 작은 형식 2 파일에 칸을 더한다 */
const small = (extra = '', body = BODY) => v2file(`format: 2\ntitle: 작은 작업\n${extra}`, body)
const OLD = '---\ntitle: 점검\nagent: codex\ncreated: 2026-10-05 09:10\nstate: result\ntask: 대조\nend-condition: 셋이 같다\navoid: 노트는 고치지 않는다\nresult-at: 2026-10-06 12:59\nconclusion: 같다\nend-check: pass\nask: [반영할까요?]\nissues: [{ text: 한 점이 빈다 }]\nnext: [{ task: 한 점 더 }]\njudged: [{ at: 2026-10-06 13:00, verdict: send-back, note: 다시 }]\ncheck: { machine: 통과 }\n---\n\n## 요약과 결론\n\n같다.\n\n## 근거\n\n표.\n'

const get = async (id: string) => {
  const res = await app.inject({ method: 'GET', url: `${R}/tasks/${id}` })
  expect(res.statusCode).toBe(200)
  return C.TaskOne.parse(res.json()).task
}

describe('C1: 두 형식의 예시 파일', () => {
  it('형식 2 파일을 읽는다: 다섯 절 · 머리말 칸 · claims · next', async () => {
    write('2026-12-18-exponent', v2file())
    const t = await get('2026-12-18-exponent')
    expect(t.readOnly).toBeUndefined()
    expect(t.format).toBe(2)
    expect(t.v2!.sections).toEqual({
      plan: '목표: 지수를 대조한다.',
      summary: '지수가 문헌과 같다.',
      process: '1. 계산을 돌렸다 (R1).\n\n```md\n## 4. 코드 울타리 안의 줄은 절 머리가 아니다\n```',
      issues: 'L=48을 계산하지 않았다.',
      opinion: '오차 막대를 넣어 주세요.',
    })
    expect(t.v2!.claims.map((c) => c.id)).toEqual(['C-01', 'C-02', 'C-03'])
    expect(t.v2!.claims[0]).toEqual({
      id: 'C-01', statement: 'L=32에서 지수가 0.23이다', condition: '시작 배치 셋', question: '이 값으로 받아들이는가?', negative: true,
      evidence: [{ kind: 'run', ref: 'R1', note: '본 계산' }, { kind: 'lit', ref: 'paper-a p.3 eq.(4)' }, { kind: 'reason' }, { kind: 'user', ref: 'r-12' }],
      from: { chat: 'c-ab12', turn: 4 }, verdict: 'approve', reason: '값이 문헌과 같다', judgedAt: '2026-12-18 13:00',
      mark: { version: 1, at: '2026-12-18 13:00', items: [{ kind: 'statement', hash: 'abc' }] },
      history: [{ verdict: 'send-back', reason: '오차를 적어 주세요', at: '2026-12-18 12:10', sentAt: '2026-12-18 12:11', endedAt: '2026-12-18 12:40', by: 'rereport' }],
    })
    expect(t.v2!.claims[1]).toMatchObject({ verdict: 'send-back', sentAt: '2026-12-18 13:06', replacedBy: 'C-03', evidence: [], history: [] })
    expect(t.next).toEqual([
      { task: 'L=48 한 점 더', endCondition: '오차 0.001 이하', started: '2026-12-18-l48' },
      { task: '인접 모형 후보', dropped: true, near: '가까운 연구 하나', gap: '유한 온도가 비어 있다', rests: ['C-01'], first: '문헌부터 읽는다' },
    ])
    // 목록에도 같은 모양으로 나오고 진단이 없다
    const scan = C.TaskScan.parse((await app.inject({ method: 'GET', url: `${R}/tasks` })).json())
    expect(scan.diagnostics).toEqual([])
    expect(scan.tasks[0]).toEqual(t)
  })

  it('옛 형식 파일은 지금처럼 읽힌다: 옛 state가 그대로 화면 상태이고 plan-by는 user로 본다', async () => {
    write('2026-10-05-old', OLD)
    const t = await get('2026-10-05-old')
    expect(t).toMatchObject({
      state: 'result', task: '대조', endCondition: '셋이 같다', avoid: '노트는 고치지 않는다', conclusion: '같다', endCheck: 'pass',
      asks: [{ q: '반영할까요?', options: [] }], issues: [{ text: '한 점이 빈다' }], next: [{ task: '한 점 더' }],
      judged: [{ at: '2026-10-06 13:00', verdict: 'send-back', note: '다시' }], check: { machine: '통과' },
    })
    expect(t.format).toBeUndefined()
    expect(t.v2).toBeUndefined()
    expect(planByOf(t)).toBe('user')
  })
})

describe('C1: 머리말 칸의 자리 (명세 102 절 2), 칸 갈래마다 하나', () => {
  it('그대로 둔 칸: title · topic · priority · references · outputs · checkpoint · checkpoint-at', async () => {
    write('2026-12-18-exponent', v2file())
    expect(await get('2026-12-18-exponent')).toMatchObject({
      title: '임계 지수 대조', topic: 'v-phase', priority: 1, references: ['workbench/notes/v-phase/note.md'], outputs: ['data-space/run1/results.csv'],
      checkpoint: 'L=24 끝남', checkpointAt: '2026-12-18 10:20',
    })
  })
  it('앱이 쓰는 칸: format · created · agent · chat · plan-by · plan-confirmed-at · result-at · end-confirmed-at · closed', async () => {
    write('2026-12-18-exponent', v2file(`${FRONT}closed: { kind: pause, at: 2026-12-18 14:00, note: 잠시 둔다 }\n`))
    const t = await get('2026-12-18-exponent')
    expect(t).toMatchObject({ format: 2, created: '2026-12-18 09:10', agent: 'claude-code', resultAt: '2026-12-18 12:00' })
    expect(t.v2).toMatchObject({
      chat: 'c-ab12', planBy: 'agent', planConfirmedAt: '2026-12-18 09:30', endConfirmedAt: '2026-12-18 12:30',
      closed: { kind: 'pause', at: '2026-12-18 14:00', note: '잠시 둔다' },
    })
  })
  it('본문으로 옮긴 칸(task · end-condition · avoid · conclusion · issues)은 머리말이 아니라 1 · 2 · 4절에서 읽는다', async () => {
    write('2026-12-18-moved', small('task: 머리말의 옛 작업 글\nend-condition: 머리말의 옛 조건\navoid: 머리말의 옛 금지\nconclusion: 머리말의 옛 결론\nissues: [{ text: 머리말의 옛 문제 }]\n'))
    const t = await get('2026-12-18-moved')
    expect(t.readOnly).toBeUndefined()
    expect(t.task).toBe('목표: 지수를 대조한다.')
    expect(t.v2!.sections).toMatchObject({ plan: '목표: 지수를 대조한다.', summary: '지수가 문헌과 같다.', issues: 'L=48을 계산하지 않았다.' })
    expect(t.endCondition).toBeUndefined()
    expect(t.avoid).toBeUndefined()
    expect(t.conclusion).toBeUndefined()
    expect(t.issues).toEqual([])
    expect(JSON.stringify({ ...t, body: '' })).not.toContain('머리말의 옛')
  })
  it('주장으로 옮긴 judged는 머리말에서 읽지 않고, 판정은 주장마다 있다', async () => {
    write('2026-12-18-judged', small('judged: [{ at: 2026-12-18 13:00, verdict: approve }]\nclaims:\n  - { id: C-01, statement: 하나, evidence: [], verdict: discard, reason: 근거 없음, judged-at: 2026-12-18 13:10 }\n'))
    const t = await get('2026-12-18-judged')
    expect(t.judged).toEqual([])
    expect(t.v2!.claims[0]).toMatchObject({ verdict: 'discard', reason: '근거 없음', judgedAt: '2026-12-18 13:10' })
  })
  it('없앤 칸(state · check · end-check · ask · answers · proposal)은 파일에 있어도 읽지 않는다: 상태는 계산한다', async () => {
    write('2026-12-18-removed', small('state: done\ncheck: { human: 승인 }\nend-check: pass\nask: [물음]\nanswers: [{ n: 1, answer: 예 }]\nproposal: { end-condition: [조건] }\nplan-by: user\n'))
    const t = await get('2026-12-18-removed')
    expect(t.readOnly).toBeUndefined()
    // 파일의 state: done이 아니라 계산한 값: 주장도 보고도 없어 에이전트 차례(첫 보고 대기)
    expect(t.v2!.status).toEqual({ top: 'agent', note: 'first-report', reasons: [], mine: false, cautions: [] })
    expect(t.state).toBe('working')
    expect(t).toMatchObject({ check: {}, asks: [], answers: [] })
    expect(t.endCheck).toBeUndefined()
    expect(t.proposal).toBeUndefined()
  })
  it('머리말에 남긴 next: 시작 · 버림 추적과 주제 후보 네 칸', async () => {
    write('2026-12-18-next', small('next:\n  - 글만 적은 다음 일\n  - { task: 후보, near: 가, gap: 나, rests: [C-01, C-02], first: 다 }\n'))
    expect((await get('2026-12-18-next')).next).toEqual([{ task: '글만 적은 다음 일' }, { task: '후보', near: '가', gap: '나', rests: ['C-01', 'C-02'], first: '다' }])
  })
  it('plan-by 칸이 없는 형식 2 파일은 user로 읽는다', async () => {
    write('2026-12-18-small', small())
    expect((await get('2026-12-18-small')).v2!.planBy).toBe('user')
  })
})

describe('C1: 근거 kind와 주장의 모양', () => {
  it.each(['run', 'lit', 'reason', 'user'])('근거 kind %s는 읽는다', async (kind) => {
    write('2026-12-18-kind', small(`claims:\n  - { id: C-01, statement: 하나, evidence: [{ kind: ${kind} }] }\n`))
    const t = await get('2026-12-18-kind')
    expect(t.readOnly).toBeUndefined()
    expect(t.v2!.claims[0]!.evidence).toEqual([{ kind }])
  })
  it('문헌 근거의 확인 수준 level(full · abstract)을 읽는다', async () => {
    write('2026-12-18-level', small('claims:\n  - { id: C-01, statement: 하나, evidence: [{ kind: lit, ref: paper-a, level: full }, { kind: lit, ref: paper-b, level: abstract }, { kind: lit, ref: paper-c }] }\n'))
    const t = await get('2026-12-18-level')
    expect(t.readOnly).toBeUndefined()
    expect(t.v2!.claims[0]!.evidence).toEqual([{ kind: 'lit', ref: 'paper-a', level: 'full' }, { kind: 'lit', ref: 'paper-b', level: 'abstract' }, { kind: 'lit', ref: 'paper-c' }])
  })
  it.each(['{ kind: lit, level: partial }', '{ kind: lit, level: 3 }', '{ kind: run, ref: R1, level: full }'])('모르는 level 값이나 문헌이 아닌 근거의 level(%s)은 오류다', async (evidence) => {
    write('2026-12-18-level', small(`claims:\n  - { id: C-01, statement: 하나, evidence: [${evidence}] }\n`))
    const t = await get('2026-12-18-level')
    expect(t.readOnly?.reason).toBe('invalid')
    expect(t.readOnly?.errors).toEqual([expect.objectContaining({ code: 'schema', message: expect.stringContaining('full · abstract') })])
  })
  it.each(['computation', '계산', 'file', ''])('근거 kind가 넷 밖의 값(%s)이면 오류다: 읽기 전용이 되고 오류 위치가 보인다', async (kind) => {
    write('2026-12-18-kind', small(`claims:\n  - { id: C-01, statement: 하나, evidence: [{ kind: "${kind}" }] }\n`))
    const t = await get('2026-12-18-kind')
    expect(t.readOnly?.reason).toBe('invalid')
    expect(t.readOnly?.errors).toEqual([expect.objectContaining({ code: 'schema', line: 4, message: expect.stringContaining('run · lit · reason · user') })])
    expect(t.v2).toBeUndefined()
  })
  it.each([
    ['statement가 없음', '  - { id: C-01, evidence: [] }'],
    ['evidence가 없음', '  - { id: C-01, statement: 하나 }'],
    ['id가 C-01 꼴이 아님', '  - { id: claim-1, statement: 하나, evidence: [] }'],
    ['id가 겹침', '  - { id: C-01, statement: 하나, evidence: [] }\n  - { id: C-01, statement: 둘, evidence: [] }'],
    ['모르는 판정 값', '  - { id: C-01, statement: 하나, evidence: [], verdict: accepted }'],
    ['history의 모양이 틀림', '  - { id: C-01, statement: 하나, evidence: [], history: [{ verdict: approve }] }'],
  ])('주장의 모양이 틀리면(%s) 읽기 전용이다', async (_name, claim) => {
    write('2026-12-18-claim', small(`claims:\n${claim}\n`))
    const t = await get('2026-12-18-claim')
    expect(t.readOnly?.reason).toBe('invalid')
    expect(t.readOnly?.errors[0]).toMatchObject({ code: 'schema', line: 4 })
  })
  it.each([
    ['plan-by', 'plan-by: me\n'],
    ['closed', 'closed: { kind: finished, at: 2026-12-18 14:00 }\n'],
    ['closed', 'closed: { kind: done }\n'],
    ['next', 'next: [{ task: 후보, rests: C-01 }]\n'],
    ['topic', 'topic: [a, b]\n'],
  ])('머리말 칸 %s의 값이 틀리면 읽기 전용이다', async (key, line) => {
    write('2026-12-18-bad', small(line))
    const t = await get('2026-12-18-bad')
    expect(t.readOnly?.reason).toBe('invalid')
    expect(t.readOnly?.errors.at(-1)?.message).toContain(key)
  })
})

it('title이 없는 형식 2 파일은 읽기 전용이다', async () => {
  write('2026-12-18-untitled', v2file('format: 2\nplan-by: none\n'))
  expect((await get('2026-12-18-untitled')).readOnly?.errors[0]?.message).toContain('title')
})

describe('C1: 다섯 절', () => {
  it('절 머리는 번호만 본다: 뒤의 글이 달라도 읽는다', () => {
    const body = '\n## 1. Goal\n\n가\n## 2.\n나\n## 3. 과정\n\n다\n\n## 4. Open issues\n\n## 5. 의견\n'
    expect(readSections(body).sections).toEqual({ plan: '가', summary: '나', process: '다', issues: '', opinion: '' })
  })
  it.each([
    ['절이 없음', '## 1. 가\n## 2. 나\n## 3. 다\n## 5. 마\n', '4절'],
    ['절이 겹침', '## 1. 가\n## 2. 나\n## 2. 나\n## 3. 다\n## 4. 라\n## 5. 마\n', '2절'],
    ['차례가 다름', '## 1. 가\n## 3. 다\n## 2. 나\n## 4. 라\n## 5. 마\n', '차례'],
    ['본문이 빔', '', '1절'],
  ])('%s: 절을 풀지 않고 까닭을 알린다. 작업은 목록에 남고 머리말은 읽힌다', async (_name, body, why) => {
    expect(scanSections(body).ok).toBe(false)
    write('2026-12-18-sections', small('claims:\n  - { id: C-01, statement: 하나, evidence: [] }\n', `\n${body}`))
    const t = await get('2026-12-18-sections')
    expect(t.readOnly).toBeUndefined()
    expect(t.v2!.sections).toBeUndefined()
    expect(t.v2!.sectionsError).toContain(why)
    expect(t.v2!.claims).toHaveLength(1)
    expect(t.v2!.status.top).toBe('judge')
  })
  it('절의 자리는 글자 위치로 나온다: 1 · 5절의 원문을 그대로 잘라 낼 수 있다 (CRLF 포함)', () => {
    const body = BODY.split('\n').join('\r\n')
    const scan = scanSections(body)
    if (!scan.ok) throw new Error(scan.error)
    expect(scan.spans.map((s) => s.n)).toEqual([1, 2, 3, 4, 5])
    expect(body.slice(scan.spans[0]!.start, scan.spans[0]!.end)).toBe('## 1. 목표 · 완료 조건 · 계획\r\n\r\n목표: 지수를 대조한다.\r\n\r\n')
    expect(body.slice(scan.spans[4]!.textStart, scan.spans[4]!.end)).toBe('\r\n오차 막대를 넣어 주세요.\r\n')
    expect(scan.spans.map((s) => body.slice(s.start, s.end)).join('')).toBe(body.slice(scan.spans[0]!.start))
  })
})

describe('C2: 서버가 읽을 때 상태를 계산한다', () => {
  it('예시 파일: 판정 없는 주장이 있어 판정 대기이고, 미확인 1절도 사유로 남는다', async () => {
    write('2026-12-18-exponent', v2file())
    const t = await get('2026-12-18-exponent')
    expect(t.v2!.status).toEqual({
      top: 'judge', mine: true, cautions: [],
      reasons: [{ kind: 'judge', count: 1, claims: ['C-03'] }, { kind: 'plan-confirm', count: 1 }],
    })
    expect(t.state).toBe('result')
  })
  it('닫은 작업은 닫음이고 옛 상태 값도 그 꼴이다', async () => {
    write('2026-12-18-closed', small('closed: { kind: drop, at: 2026-12-18 14:00 }\nclaims:\n  - { id: C-01, statement: 하나, evidence: [] }\n'))
    const t = await get('2026-12-18-closed')
    expect(t.v2!.status).toMatchObject({ top: 'closed', note: 'drop', mine: false, reasons: [] })
    expect(t.state).toBe('stopped')
  })
  it('계산은 작업 파일의 글만 받는다: 서버 · 대화 저장소 없이 parseTask로 같은 값이 나온다', () => {
    const t = parseTask('2026-12-18-exponent', 'workbench/tasks/2026-12-18-exponent.md', v2file())
    expect(t.v2!.status.top).toBe('judge')
  })
  it('읽기는 파일을 바꾸지 않는다: state를 파일에 쓰지 않는다', async () => {
    write('2026-12-18-exponent', v2file())
    await get('2026-12-18-exponent')
    await app.inject({ method: 'GET', url: `${R}/tasks` })
    await generateStatus(wb())
    expect(fs.readFileSync(file('2026-12-18-exponent'), 'utf8')).toBe(v2file())
    expect(fs.readFileSync(file('2026-12-18-exponent'), 'utf8')).not.toMatch(/^state:/m)
  })
})

describe('옛 쓰기 길은 형식 2 파일에 쓰지 않는다 (형식 2의 보고 · 실행 기록은 taskReport2.test.ts · taskRuns.test.ts)', () => {
  const WRITES: [string, Record<string, unknown>][] = [
    ['judge', { verdict: 'approve' }],
    ['answer', { n: 1, answer: '예' }],
    ['report', { kind: 'result', conclusion: '같다', endCheck: 'pass', summary: '요약', evidence: '근거' }],
    ['report', { kind: 'proposal', endCondition: ['조건'] }],
    ['next', { i: 1, action: 'drop' }],
    ['next', { i: 1, action: 'start' }],
  ]
  it.each(WRITES)('옛 쓰기 길 %s는 형식 2 작업을 409로 거절하고 파일 바이트가 그대로다', async (route, body) => {
    write('2026-12-18-exponent', v2file())
    const hash = readTask(wb(), '2026-12-18-exponent').hash
    const res = await app.inject({ method: 'POST', url: `${R}/tasks/2026-12-18-exponent/${route}`, payload: { ...body, baseHash: hash } })
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toContain('형식 2')
    expect(fs.readFileSync(file('2026-12-18-exponent'), 'utf8')).toBe(v2file())
    expect(fs.readdirSync(dir())).toEqual(['2026-12-18-exponent.md'])
  })
  it('스위치가 없는 저장소의 새 작업은 옛 형식으로 만든다 (Parallel Change ①)', async () => {
    const res = await app.inject({ method: 'POST', url: `${R}/tasks`, payload: { title: 'check exponents', task: '대조' } })
    expect(res.statusCode).toBe(200)
    const t = C.TaskCreated.parse(res.json()).task
    expect(t.format).toBeUndefined()
    expect(fs.readFileSync(file(t.id), 'utf8')).toContain('state: working')
  })
})

describe('칸 이름을 바꾼 뒤에도 옛 글을 같게 읽는다 (명세 133 C37)', () => {
  it('절은 번호로 읽는다: 옛 제목 「목표 · 끝낼 조건 · 계획」 「남은 문제 · 다음 일」과 새 제목의 내용이 같다', () => {
    const now = BODY.replace('## 4. 남은 문제 · 다음 일', '## 4. 미확인 · 남은 일')
    const old = BODY.replace('목표 · 완료 조건 · 계획', '목표 · 끝낼 조건 · 계획')
    expect(now).not.toBe(BODY)
    expect(readSections(old)).toEqual(readSections(now))
  })
})
