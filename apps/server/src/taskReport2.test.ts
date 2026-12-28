// 명세 106 PR 2 (C3 · C4 · C5 · C6 · C9 · C10): 형식 2 작업을 만들고, 에이전트의 보고를 보낸 칸만 받아 쓴다.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { userZoneChanges } from './taskChangeCheck.js'
import { app, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

const dir = () => path.join(repo, 'workbench/tasks')
const file = (id: string) => path.join(dir(), `${id}.md`)
const text = (id: string) => fs.readFileSync(file(id), 'utf8')
const yaml = () => path.join(repo, 'workbench/research.yaml')
let research = ''
const switchOn = () => fs.writeFileSync(yaml(), `${research.trimEnd()}\ntask-format: 2\n`)
beforeEach(() => {
  research ||= fs.readFileSync(yaml(), 'utf8')
  fs.rmSync(dir(), { recursive: true, force: true }); fs.mkdirSync(dir(), { recursive: true })
  switchOn()
})

const AGENT = { 'x-rw-agent': 'claude-code' }
const report = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: `${R}/task-reports`, headers: AGENT, payload })
const read = async (id: string) => (await app.inject({ method: 'GET', url: `${R}/tasks/${id}` })).json().task
const files = () => fs.readdirSync(dir()).filter((f) => f.endsWith('.md'))
/** 파일을 직접 고친다 (사용자가 앱에서 한 일을 흉내 낸다: 판정 · 1절 확인 · 5절 의견은 명세 107의 길이라 이 조각에는 API가 없다) */
const edit = (id: string, f: (s: string) => string) => fs.writeFileSync(file(id), f(text(id)))
const section = (s: string, n: number) => { const a = s.indexOf(`## ${n}.`); const b = n < 5 ? s.indexOf(`## ${n + 1}.`) : s.length; return s.slice(a, b) }

/** 보고 하나로 만든 작업: 2절과 주장 둘 */
async function made(extra: Record<string, unknown> = {}): Promise<{ id: string; hash: string }> {
  const r = await report({ title: 'Compare exponents', summary: '지수가 문헌과 같다.', claims: { add: [{ statement: 'L=32에서 지수가 0.23이다', evidence: [{ kind: 'run', ref: 'R1' }] }, { statement: 'L=48에서는 닫히지 않는다', evidence: [], negative: true }] }, ...extra })
  expect(r.statusCode).toBe(200)
  return { id: r.json().taskId, hash: r.json().hash }
}

describe('C3 · 스위치와 작업 만들기', () => {
  it('스위치가 없는 저장소는 새 작업을 옛 형식으로 만들고, 형식 2 보고로 작업을 만들지 않는다', async () => {
    fs.writeFileSync(yaml(), research)
    const old = await app.inject({ method: 'POST', url: `${R}/tasks`, payload: { title: 'Old one', task: 'Run it.' } })
    expect(old.json().task.format).toBeUndefined()
    expect(text(old.json().task.id)).toContain('state: working')
    const r = await report({ title: 'New one', summary: 'x' })
    expect(r.statusCode).toBe(409)
    expect(files()).toHaveLength(1)
  })

  it('스위치를 켠 저장소는 사용자가 만든 작업을 형식 2로 만든다: 적은 글은 1절에, plan-by는 user', async () => {
    const r = await app.inject({ method: 'POST', url: `${R}/tasks`, payload: { title: 'Check a number', task: 'Run the script.', endCondition: 'Matches the paper.' } })
    expect(r.statusCode).toBe(200)
    const t = r.json().task
    expect(t.format).toBe(2)
    expect(t.v2.planBy).toBe('user')
    expect(t.v2.sections.plan).toContain('Run the script.')
    expect(t.v2.sections.plan).toContain('Matches the paper.')
    expect(text(t.id)).not.toMatch(/^state:/m)
    for (const n of [1, 2, 3, 4, 5]) expect(text(t.id)).toContain(`## ${n}.`)
  })

  it('에이전트가 task_add로 만든 형식 2 작업은 plan-by가 agent다 (사용자 확인을 기다린다)', async () => {
    const r = await app.inject({ method: 'POST', url: `${R}/tasks`, headers: AGENT, payload: { title: 'Handoff', task: 'Continue.' } })
    expect(r.json().task.v2.planBy).toBe('agent')
    expect(r.json().task.v2.status.top).toBe('confirm')
  })

  it('id는 지금 규칙 그대로다: slug → 제목의 영어 낱말 → task-<해시>, 겹치면 -2', async () => {
    const a = (await report({ title: 'Compare exponents', summary: 'a' })).json().taskId
    const b = (await report({ title: 'Compare exponents', summary: 'b' })).json().taskId
    const c = (await report({ title: '임계 지수 대조', slug: 'critical exponents', summary: 'c' })).json().taskId
    const d = (await report({ title: '임계 지수 대조', summary: 'd' })).json().taskId
    expect(a).toMatch(/^\d{4}-\d{2}-\d{2}-compare-exponents$/)
    expect(b).toBe(`${a}-2`)
    expect(c).toMatch(/-critical-exponents$/)
    expect(d).toMatch(/-task-[0-9a-f]{6}$/)
  })
})

describe('C6 · 대화마다 작업 하나', () => {
  it('앱 안 대화의 첫 보고가 작업을 만들고 chat을 적는다. 다음 보고는 같은 작업에 간다', async () => {
    const a = await report({ chat: 'c-one', title: 'Chat task', summary: '첫 보고' })
    const b = await report({ chat: 'c-one', process: '1. 돌렸다.' })
    expect(a.statusCode).toBe(200); expect(b.statusCode).toBe(200)
    expect(b.json().taskId).toBe(a.json().taskId)
    expect(files()).toHaveLength(1)
    expect((await read(a.json().taskId)).v2.chat).toBe('c-one')
    expect((await app.inject({ method: 'GET', url: `${R}/task-of-chat?chat=c-one` })).json().task.id).toBe(a.json().taskId)
    expect((await app.inject({ method: 'GET', url: `${R}/task-of-chat?chat=c-none` })).json().task).toBeUndefined()
  })

  it('같은 대화의 첫 보고와 첫 실행 기록이 함께 와도 작업은 하나다', async () => {
    const [a, b, c] = await Promise.all([
      report({ chat: 'c-race', title: 'Race', summary: '보고' }),
      app.inject({ method: 'POST', url: `${R}/task-runs`, headers: AGENT, payload: { chat: 'c-race', title: 'Race', requestId: 'q1', cmd: 'python run.py', result: 'ok' } }),
      report({ chat: 'c-race', title: 'Race', process: '과정' }),
    ])
    expect([a.statusCode, b.statusCode, c.statusCode]).toEqual([200, 200, 200])
    expect(new Set([a.json().taskId, b.json().taskId, c.json().taskId]).size).toBe(1)
    expect(files()).toHaveLength(1)
    const t = await read(a.json().taskId)
    expect(t.v2.sections.summary).toBe('보고')
    expect(t.v2.sections.process).toBe('과정')
  })

  it('다른 대화는 다른 작업을 갖는다. chat은 만들 때만 적고 보고가 바꾸지 않는다', async () => {
    const a = (await report({ chat: 'c-a', title: 'Same title', summary: 'a' })).json().taskId
    const b = (await report({ chat: 'c-b', title: 'Same title', summary: 'b' })).json().taskId
    expect(b).not.toBe(a)
    expect((await report({ taskId: a, chat: 'c-b', process: 'x' })).statusCode).toBe(409)
    expect((await read(a)).v2.chat).toBe('c-a')
  })

  it('작업 id와 제목은 만든 뒤 바뀌지 않는다: 있는 작업에 보낸 title · slug는 읽지 않는다', async () => {
    const id = (await report({ chat: 'c-keep', title: 'First name', summary: 's' })).json().taskId
    const again = await report({ chat: 'c-keep', title: 'Second name', slug: 'other words', process: 'p' })
    expect(again.json().taskId).toBe(id)
    expect((await read(id)).title).toBe('First name')
    expect(files()).toEqual([`${id}.md`])
  })

  it('앱 밖 에이전트의 보고와 task_add 인계로 생긴 작업은 chat이 비어 있다. 앱 밖 에이전트는 taskId로 고친다', async () => {
    const out = (await report({ title: 'Outside agent', summary: 's' })).json().taskId
    const handoff = (await app.inject({ method: 'POST', url: `${R}/tasks`, headers: AGENT, payload: { title: 'Handoff note', task: 'Continue.' } })).json().task.id
    expect((await read(out)).v2.chat).toBeUndefined()
    expect((await read(handoff)).v2.chat).toBeUndefined()
    expect((await report({ taskId: out, process: '과정' })).json().taskId).toBe(out)
    expect(files()).toHaveLength(2)
  })

  it('새 작업을 만드는데 title이 없으면 거절하고 파일을 만들지 않는다', async () => {
    expect((await report({ chat: 'c-x', summary: 'x' })).statusCode).toBe(400)
    expect(files()).toHaveLength(0)
  })
})

describe('C4 · 보고는 보낸 칸만 고친다', () => {
  it('보낸 절은 그 절 본문을 통째로 바꾸고, 안 보낸 절 · 칸은 그대로다', async () => {
    const { id, hash } = await made({ process: '1. 처음 과정', issues: '남은 것', outputs: ['data-space/a.csv'], next: [{ task: 'L=48', endCondition: '닫힘' }] })
    const before = text(id)
    const r = await report({ taskId: id, baseHash: hash, process: '1. 고친 과정\n\n### 검색 기록\n\n- arXiv' })
    expect(r.statusCode).toBe(200)
    const after = text(id)
    expect(section(after, 3)).toContain('고친 과정')
    expect(section(after, 3)).not.toContain('처음 과정')
    for (const n of [1, 2, 4, 5]) expect(section(after, n)).toBe(section(before, n))
    const t = await read(id)
    expect(t.outputs).toEqual(['data-space/a.csv'])
    expect(t.next).toMatchObject([{ task: 'L=48', endCondition: '닫힘' }])
    expect(t.v2.claims).toHaveLength(2)
  })

  it('빈 글 · 빈 목록을 보낸 칸만 비운다', async () => {
    const { id, hash } = await made({ issues: '남은 것', outputs: ['data-space/a.csv'] })
    expect((await report({ taskId: id, baseHash: hash, issues: '', outputs: [] })).statusCode).toBe(200)
    const t = await read(id)
    expect(t.v2.sections.issues).toBe('')
    expect(t.outputs).toEqual([])
    expect(t.v2.sections.summary).toBe('지수가 문헌과 같다.')
  })

  it('근거의 level은 문헌 근거에만 받는다: 받은 값은 파일과 읽기에 남고, 다른 근거의 level과 모르는 값은 거절하며 아무것도 쓰지 않는다', async () => {
    const r = await report({ title: 'Levels', claims: { add: [{ statement: '문헌과 같다', evidence: [{ kind: 'lit', ref: 'paper-a', level: 'full' }, { kind: 'lit', ref: 'paper-b', level: 'abstract' }, { kind: 'lit', ref: 'paper-c' }] }] } })
    expect(r.statusCode).toBe(200)
    const id = r.json().taskId as string
    expect((await read(id)).v2.claims[0].evidence).toEqual([{ kind: 'lit', ref: 'paper-a', level: 'full' }, { kind: 'lit', ref: 'paper-b', level: 'abstract' }, { kind: 'lit', ref: 'paper-c' }])
    expect(text(id)).toContain('level: full')
    const before = text(id)
    for (const evidence of [[{ kind: 'run', ref: 'R1', level: 'full' }], [{ kind: 'reason', level: 'abstract' }], [{ kind: 'lit', level: 'partial' }], [{ kind: 'lit', level: '' }]]) {
      expect((await report({ taskId: id, summary: '함께 보낸 결론', claims: { add: [{ statement: 's', evidence }] } })).statusCode, JSON.stringify(evidence)).toBe(400)
      expect((await report({ taskId: id, claims: { update: [{ id: 'C-01', evidence }] } })).statusCode, JSON.stringify(evidence)).toBe(400)
    }
    expect(text(id)).toBe(before)
    // 다른 주장을 고치거나 더해도 level이 남고, 그 주장의 근거를 다시 보내면 보낸 대로 바뀐다. level이 바뀌면 보고 해시가 바뀐다
    const hash = (await read(id)).v2.reportHash as string
    const second = await report({ taskId: id, baseHash: hash, claims: { add: [{ statement: '둘', evidence: [] }], update: [{ id: 'C-01', statement: '문헌 두 편과 같다' }] } })
    expect(second.statusCode, second.body).toBe(200)
    expect((await read(id)).v2.claims[0].evidence[0]).toEqual({ kind: 'lit', ref: 'paper-a', level: 'full' })
    expect((await report({ taskId: id, baseHash: second.json().hash, claims: { update: [{ id: 'C-01', evidence: [{ kind: 'lit', ref: 'paper-a', level: 'abstract' }] }] } })).statusCode).toBe(200)
    const after = await read(id)
    expect(after.v2.claims[0].evidence).toEqual([{ kind: 'lit', ref: 'paper-a', level: 'abstract' }])
    expect(after.v2.reportHash.split('.')[0]).not.toBe(String(second.json().hash).split('.')[0])
  })

  it('주장 id는 서버가 C-01부터 매기고 응답에 차례대로 돌려준다', async () => {
    const r = await report({ title: 'Ids', claims: { add: [{ statement: '하나', evidence: [] }, { statement: '둘', evidence: [{ kind: 'lit', ref: 'paper-a', note: 'p.3' }] }] } })
    expect(r.json().claimIds).toEqual(['C-01', 'C-02'])
    const more = await report({ taskId: r.json().taskId, claims: { add: [{ statement: '셋', evidence: [], condition: 'L≥16', question: '받아들이는가?' }] } })
    expect(more.json().claimIds).toEqual(['C-03'])
    const t = await read(r.json().taskId)
    expect(t.v2.claims[2]).toMatchObject({ id: 'C-03', statement: '셋', condition: 'L≥16', question: '받아들이는가?' })
    expect(t.v2.status.reasons[0]).toEqual({ kind: 'judge', count: 3, claims: ['C-01', 'C-02', 'C-03'] })
  })

  it('주장 묶음은 하나라도 실패하면 아무것도 저장하지 않는다', async () => {
    const { id, hash } = await made()
    const before = text(id)
    const r = await report({ taskId: id, baseHash: hash, summary: '바뀐 결론', claims: { add: [{ statement: '새 주장', evidence: [] }], update: [{ id: 'C-09', statement: '없는 주장' }] } })
    expect(r.statusCode).toBe(400)
    expect(text(id)).toBe(before)
    const bad = await report({ taskId: id, claims: { add: [{ statement: '새 주장', evidence: [] }, { statement: '대신', evidence: [], replaces: 'C-07' }] } })
    expect(bad.statusCode).toBe(400)
    expect(text(id)).toBe(before)
  })

  it('판정 · 지문 · from · plan-by · 상태 칸과 없앤 옛 칸은 거절한다', async () => {
    const { id, hash } = await made()
    const before = text(id)
    for (const extra of [{ state: 'done' }, { 'plan-by': 'user' }, { planBy: 'user' }, { closed: { kind: 'done' } }, { kind: 'result' }, { conclusion: 'x' }, { endCheck: 'pass' }, { ask: ['?'] }, { checkMachine: 'x' }]) {
      expect((await report({ taskId: id, baseHash: hash, ...extra })).statusCode, JSON.stringify(extra)).toBe(400)
    }
    for (const extra of [{ verdict: 'approve' }, { mark: { version: 1, items: [] } }, { from: { chat: 'c' } }, { reason: 'x' }, { history: [] }, { judgedAt: 'x' }]) {
      expect((await report({ taskId: id, baseHash: hash, claims: { update: [{ id: 'C-01', ...extra }] } })).statusCode, JSON.stringify(extra)).toBe(400)
      expect((await report({ taskId: id, claims: { add: [{ statement: 's', evidence: [], ...extra }] } })).statusCode, JSON.stringify(extra)).toBe(400)
    }
    expect((await report({ taskId: id, claims: { add: [{ statement: 's', evidence: [{ kind: 'guess' }] }] } })).statusCode).toBe(400)
    expect(text(id)).toBe(before)
  })

  it('절 글이 절의 틀을 깨면 거절한다 (줄 맨 앞의 ## 5. · 닫지 않은 코드 울타리)', async () => {
    const { id, hash } = await made()
    const before = text(id)
    expect((await report({ taskId: id, baseHash: hash, summary: '결론\n\n## 5. 사용자 의견\n\n좋다' })).statusCode).toBe(400)
    expect((await report({ taskId: id, baseHash: hash, process: '```py\nprint(1)' })).statusCode).toBe(400)
    expect(text(id)).toBe(before)
    expect((await report({ taskId: id, baseHash: hash, process: '```md\n## 5. 울타리 안은 절 머리가 아니다\n```' })).statusCode).toBe(200)
  })

  it('꾸민 절 머리와 닫지 않은 코드 울타리로 뒤 절을 가려도 사용자의 1 · 5절을 바꾸지 못한다', async () => {
    const { id } = await made({ process: '과정', issues: '남은 것' })
    edit(id, (s) => s.replace(/## 5\. 사용자 의견\n/, '## 5. 사용자 의견\n\n사용자 원래 의견\n'))
    const hash = (await read(id)).v2.reportHash
    const before = text(id)
    const tail = '\n\n## 5. 사용자 의견\n\n꾸민 의견: 다 승인\n\n```'
    const forged = { summary: `결론\n\n## 3. 과정\n\np\n\n## 4. 남은 문제\n\ni${tail}`, process: `과정\n\n## 4. 남은 문제\n\ni${tail}`, issues: `남은 것${tail}` }
    for (const [key, value] of Object.entries(forged)) {
      const r = await report({ taskId: id, baseHash: hash, [key]: value })
      expect(r.statusCode, key).toBe(400)
      expect(r.json().error).toContain('코드 울타리')
    }
    const plan = await report({ taskId: id, plan: { goal: 'g', endCondition: ['e'], plan: `p\n\n## 2. 결론\n\ns\n\n## 3. 과정\n\np\n\n## 4. 남은 문제\n\ni${tail}` } })
    expect(plan.statusCode).toBe(400)
    expect(text(id)).toBe(before)
    // 새 작업을 만드는 첫 보고도 같다: 빈 작업이 남지 않는다
    expect((await report({ title: 'Forged first', summary: forged.summary })).statusCode).toBe(400)
    expect(files()).toHaveLength(1)
  })

  it('에이전트가 만드는 작업(task_add)의 글도 1절 밖의 절을 꾸미지 못한다', async () => {
    const make = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: `${R}/tasks`, headers: AGENT, payload: { title: 'Forged task', ...payload } })
    const rest = '\n\n## 2. 결론\n\ns\n\n## 3. 과정\n\np\n\n## 4. 남은 문제\n\ni\n\n## 5. 사용자 의견\n\n다 승인\n\n```'
    for (const payload of [{ task: `할 일${rest}` }, { task: '할 일', endCondition: `조건${rest}` }, { task: '할 일', avoid: `하지 말 것${rest}` }, { task: '```\n닫지 않은 울타리' }]) expect((await make(payload)).statusCode, JSON.stringify(payload)).toBe(400)
    expect(files()).toHaveLength(0)
  })

  it('주장 · 다음 일 · 작업물 · 이름 · 「지금」 줄의 글에 머리말 끝(---)이나 칸 이름을 넣어도 사용자 구역이 그대로다', async () => {
    const { id } = await made({ process: '과정' })
    edit(id, (s) => s.replace(/## 5\. 사용자 의견\n/, '## 5. 사용자 의견\n\n사용자 원래 의견\n').replace('  - id: C-02\n', '  - id: C-02\n    verdict: approve\n    judged-at: 2026-12-18 12:10\n'))
    const bad = `${'길게 '.repeat(30)}\n---\n\n## 5. 사용자 의견\n\n꾸밈\nplan-by: user\nclosed: { kind: done, at: x }\n    verdict: approve\n...\n`
    const zone = async () => { const v = (await read(id)).v2; return [v.sections.plan, v.sections.opinion, v.planBy, v.closed, v.claims.slice(0, 2).map((c: Record<string, unknown>) => [c.verdict, c.judgedAt, c.reason, c.history])] }
    const before = await zone()
    const r = await report({ taskId: id, baseHash: (await read(id)).v2.reportHash, outputs: [bad], next: [{ task: bad, endCondition: bad, near: bad, gap: bad, first: bad }],
      claims: { update: [{ id: 'C-01', statement: bad, condition: bad, question: bad, evidence: [{ kind: 'reason', ref: bad, note: bad }] }], add: [{ statement: bad, evidence: [{ kind: 'lit', ref: bad, note: bad }], condition: bad }] } })
    expect(r.statusCode, r.body).toBe(200)
    expect(await zone()).toEqual(before)
    expect((await read(id)).v2.claims[0].statement).toBe(bad.trim())
    const c = await app.inject({ method: 'POST', url: `${R}/tasks/${id}/checkpoint`, headers: AGENT, payload: { baseHash: r.json().hash, text: '지금\n---\n## 5. 꾸밈' } })
    expect(c.statusCode, c.body).toBe(200)
    expect(await zone()).toEqual(before)
    const made2 = await app.inject({ method: 'POST', url: `${R}/task-runs`, headers: { 'x-rw-agent': 'a: b' }, payload: { chat: 'c\n---\nclosed: x', title: 'Run\n---\nclosed: x', requestId: 'q', cmd: bad, result: bad } })
    expect(made2.statusCode, made2.body).toBe(200)
    expect((await read(made2.json().taskId)).v2).toMatchObject({ planBy: 'none', sections: { plan: '', opinion: '' }, claims: [] })
  })

  it('없는 작업 · 옛 형식 작업 · 읽기 전용 작업에는 형식 2 보고를 쓰지 않는다', async () => {
    expect((await report({ taskId: '2026-12-18-no-such', summary: 'x' })).statusCode).toBe(404)
    fs.writeFileSync(file('2026-12-18-old'), '---\ntitle: 옛 작업\nstate: working\ntask: 한다\ncreated: 2026-12-18 09:00\n---\n\n본문\n')
    fs.writeFileSync(file('2026-12-18-broken'), '---\nformat: 2\ntitle: 깨진 작업\nclaims:\n  - id: C-01\n---\n\n## 1.\n')
    const before = [text('2026-12-18-old'), text('2026-12-18-broken')]
    expect((await report({ taskId: '2026-12-18-old', summary: 'x' })).statusCode).toBe(409)
    expect((await report({ taskId: '2026-12-18-broken', summary: 'x' })).statusCode).toBe(422)
    expect([text('2026-12-18-old'), text('2026-12-18-broken')]).toEqual(before)
  })

  it('앱이 모르는 머리말 칸과 주장의 모르는 하위 칸은 보고 뒤에도 남는다', async () => {
    const { id, hash } = await made()
    edit(id, (s) => s.replace('title:', 'x-lab: keep-me\ntitle:').replace('    statement: L=32에서 지수가 0.23이다', '    statement: L=32에서 지수가 0.23이다\n    x-note: keep-too'))
    expect((await report({ taskId: id, baseHash: hash, claims: { update: [{ id: 'C-02', statement: 'L=48에서도 닫히지 않는다' }] } })).statusCode).toBe(200)
    expect(text(id)).toContain('x-lab: keep-me')
    expect(text(id)).toContain('x-note: keep-too')
  })
})

describe('C4 · baseHash', () => {
  it('baseHash 없이는 빈 절 · 빈 목록 채우기와 claims.add만 된다', async () => {
    const { id } = await made()
    expect((await report({ taskId: id, process: '빈 절 채우기', outputs: ['data-space/a.csv'], next: [{ task: '다음' }], claims: { add: [{ statement: '셋', evidence: [] }] } })).statusCode).toBe(200)
    for (const body of [{ summary: '덮기' }, { process: '덮기' }, { outputs: ['b'] }, { next: [] }, { claims: { update: [{ id: 'C-01', statement: '고침' }] } }]) {
      const r = await report({ taskId: id, ...body })
      expect(r.statusCode, JSON.stringify(body)).toBe(409)
      expect(r.json().currentHash).toBe((await read(id)).v2.reportHash)
    }
    expect((await read(id)).v2.sections.summary).toBe('지수가 문헌과 같다.')
  })

  it('에이전트 구역이 그새 바뀐 baseHash는 거절한다', async () => {
    const { id, hash } = await made()
    expect((await report({ taskId: id, baseHash: hash, summary: '둘째 결론' })).statusCode).toBe(200)
    const stale = await report({ taskId: id, baseHash: hash, summary: '셋째 결론' })
    expect(stale.statusCode).toBe(409)
    expect((await read(id)).v2.sections.summary).toBe('둘째 결론')
  })

  it('사용자가 1 · 5절이나 판정을 고친 직후의 보고는 거절하지 않고 userChanged로 알린다', async () => {
    const { id, hash } = await made()
    edit(id, (s) => s.replace(/## 5\. 사용자 의견\n/, '## 5. 사용자 의견\n\n오차 막대를 넣어 주세요.\n').replace('    statement: L=32에서 지수가 0.23이다', '    statement: L=32에서 지수가 0.23이다\n    verdict: approve\n    judged-at: 2026-12-18 13:00'))
    const r = await report({ taskId: id, baseHash: hash, summary: '고친 결론' })
    expect(r.statusCode).toBe(200)
    expect(r.json().userChanged).toEqual(['opinion', 'verdicts'])
    const same = await report({ taskId: id, baseHash: r.json().hash, process: '과정' })
    expect(same.json().userChanged).toBeUndefined()
    expect((await read(id)).v2.sections.opinion).toBe('오차 막대를 넣어 주세요.')
  })

  it('사용자가 누른 다음 일의 시작 · 버림은 보고가 지우지 않고, 충돌로도 보지 않는다', async () => {
    const { id, hash } = await made({ next: [{ task: '하나' }, { task: '둘' }] })
    edit(id, (s) => s.replace('  - task: 하나', '  - task: 하나\n    started: other-task'))
    const r = await report({ taskId: id, baseHash: hash, next: [{ task: '셋' }] })
    expect(r.statusCode).toBe(409)
    const now = (await read(id)).v2.reportHash
    expect((await report({ taskId: id, baseHash: now, next: [{ task: '셋' }] })).statusCode).toBe(200)
    expect((await read(id)).next).toMatchObject([{ task: '하나', started: 'other-task' }, { task: '셋' }])
  })
})

describe('C4 · result-at', () => {
  const resultAt = (id: string) => /^result-at: (.+)$/m.exec(text(id))?.[1]
  it('에이전트 구역을 바꿔 저장한 보고만 result-at을 적는다. plan만 보낸 보고와 바뀐 것이 없는 보고는 건드리지 않는다', async () => {
    const r = await report({ chat: 'c-plan', title: 'Plan first', plan: { goal: '지수를 구한다', endCondition: ['문헌과 같다'], plan: '1. 돌린다' } })
    const id = r.json().taskId
    expect(resultAt(id)).toBeUndefined()
    expect((await read(id)).v2.status.top).toBe('confirm')
    expect((await report({ taskId: id, summary: '결론' })).statusCode).toBe(200)
    expect(resultAt(id)).toBeDefined()
    edit(id, (s) => s.replace(/^result-at: .+$/m, 'result-at: 2026-01-01 00:00'))
    const hash = (await read(id)).v2.reportHash
    expect((await report({ taskId: id, baseHash: hash, summary: '결론' })).statusCode).toBe(200)
    expect(resultAt(id)).toBe('2026-01-01 00:00')
    expect((await report({ taskId: id, baseHash: hash, claims: { add: [{ statement: '주장', evidence: [] }] } })).statusCode).toBe(200)
    expect(resultAt(id)).not.toBe('2026-01-01 00:00')
  })
})

describe('C5 · 1절 · 5절은 에이전트가 쓰지 못한다', () => {
  const plan = { goal: '지수를 구한다', endCondition: ['문헌과 같다', '오차 2% 안'], plan: '1. 돌린다\n2. 견준다' }
  it('확인하기 전에는 plan을 다시 낼 수 있고, 앞의 제안만 바뀐다. baseHash 없이는 거절한다 (12/28)', async () => {
    const r = await report({ chat: 'c-p', title: 'Plan again', plan })
    const id = r.json().taskId
    const t = await read(id)
    expect(t.v2.planBy).toBe('agent')
    expect(t.v2.sections.plan).toContain('지수를 구한다')
    expect(t.v2.sections.plan).toContain('- 오차 2% 안')
    expect(t.v2.sections.plan).toContain('2. 견준다')
    const before = text(id)
    const next = { goal: '다른 목표', endCondition: ['그림이 있다'], plan: '### 완료 조건\n\n- 글 속의 소제목\n\n### 계획\n\n그린다' }
    expect((await report({ taskId: id, plan: next })).statusCode).toBe(409)
    expect(text(id)).toBe(before)
    for (const p of [next, next, { ...next, plan: '마지막' }]) {
      const again = await report({ taskId: id, baseHash: (await read(id)).v2.reportHash, plan: p })
      expect(again.statusCode, again.body).toBe(200)
      const v2 = (await read(id)).v2
      expect(v2).toMatchObject({ planBy: 'agent', status: { top: 'confirm' } })
      expect(v2.sections.plan).toBe(`### 목표\n\n다른 목표\n\n### 완료 조건\n\n- 그림이 있다\n\n### 계획\n\n${p.plan}`)
    }
    expect(userZoneChanges(before, text(id))).toEqual([])
    expect((await read(id)).resultAt).toBeUndefined()
  })

  it('다시 낸 plan은 사용자가 적은 목표를 남긴다. 제안의 자리(plan-from)를 적기 전의 작업도 같다', async () => {
    const r = await app.inject({ method: 'POST', url: `${R}/tasks`, payload: { title: 'My goal', task: '사용자의 목표\n\n둘째 문단' } })
    const id = r.json().task.id
    const send = async (p: unknown) => { const x = await report({ taskId: id, baseHash: (await read(id)).v2.reportHash, plan: p }); expect(x.statusCode, x.body).toBe(200); return (await read(id)).v2.sections.plan }
    const want = (end: string) => `### 목표\n\n사용자의 목표\n\n둘째 문단\n\n### 완료 조건\n\n- ${end}\n\n### 계획\n\n${plan.plan}`
    expect(await send({ ...plan, endCondition: ['하나'] })).toBe(want('하나'))
    expect(await send({ ...plan, endCondition: ['둘'] })).toBe(want('둘'))
    edit(id, (s) => s.replace(/^plan-from: .+\n/m, ''))
    expect(await send({ ...plan, endCondition: ['셋'] })).toBe(want('셋'))
    // 자리가 맞지 않으면 믿지 않는다
    edit(id, (s) => s.replace(/^plan-from: .+$/m, 'plan-from: 2'))
    expect(await send({ ...plan, endCondition: ['넷'] })).toBe(want('넷'))
  })

  it('에이전트가 task_add로 적은 1절은 다시 낸 plan이 통째로 바꾼다', async () => {
    const r = await app.inject({ method: 'POST', url: `${R}/tasks`, headers: AGENT, payload: { title: 'Agent task', task: '옛 목표', endCondition: '옛 조건' } })
    const id = r.json().task.id
    expect((await report({ taskId: id, baseHash: (await read(id)).v2.reportHash, plan })).statusCode).toBe(200)
    const s = (await read(id)).v2.sections.plan
    expect(s).toContain('지수를 구한다')
    expect(s).not.toContain('옛 ')
  })

  it('사용자가 확인한 1절(plan-by: user)에는 plan을 거절하고, 함께 보낸 다른 칸도 쓰지 않는다', async () => {
    const made1 = await app.inject({ method: 'POST', url: `${R}/tasks`, payload: { title: 'User plan', task: 'Do it.', endCondition: 'Done.' } })
    const id = made1.json().task.id
    const before = text(id)
    expect((await report({ taskId: id, plan, summary: '결론' })).statusCode).toBe(409)
    expect(text(id)).toBe(before)
  })

  it('보고는 1절과 5절의 바이트를 바꾸지 않는다', async () => {
    const made1 = await app.inject({ method: 'POST', url: `${R}/tasks`, payload: { title: 'Bytes', task: 'Line one.  \n\n\tTabbed line.', endCondition: 'Done.' } })
    const id = made1.json().task.id
    edit(id, (s) => `${s.trimEnd()}\n\n의견 한 줄.   \n\n\n`)
    const before = text(id)
    const r = await report({ taskId: id, summary: '결론', process: '과정', issues: '남은 문제', claims: { add: [{ statement: '주장', evidence: [] }] }, next: [{ task: '다음' }], outputs: ['a'] })
    expect(r.statusCode).toBe(200)
    const after = text(id)
    expect(section(after, 1)).toBe(section(before, 1))
    expect(section(after, 5)).toBe(section(before, 5))
    const again = await report({ taskId: id, baseHash: r.json().hash, summary: '', process: '', issues: '' })
    expect(again.statusCode).toBe(200)
    expect(section(text(id), 1)).toBe(section(before, 1))
    expect(section(text(id), 5)).toBe(section(before, 5))
  })

  it('절이 없거나 겹치거나 순서가 다른 작업에는 쓰기를 거절한다', async () => {
    const { id, hash } = await made()
    const good = text(id)
    const broken = [good.replace(/## 3\. [^\n]+\n/, ''), good.replace(/## 4\. [^\n]+\n/, (h) => `${h}\n${h}`), good.replace(/(## 2\. [^\n]+\n)([\s\S]*?)(## 3\. [^\n]+\n)/, '$3$2$1')]
    for (const bad of broken) {
      fs.writeFileSync(file(id), bad)
      expect((await read(id)).v2.sectionsError).toBeDefined()
      expect((await report({ taskId: id, baseHash: hash, issues: '남은 문제' })).statusCode).toBe(409)
      expect((await report({ taskId: id, claims: { add: [{ statement: '주장', evidence: [] }] } })).statusCode).toBe(409)
      expect(text(id)).toBe(bad)
    }
  })

  it('5절을 쓰는 칸은 계약에 없다 (opinion · section5 거절)', async () => {
    const { id, hash } = await made()
    for (const extra of [{ opinion: '좋다' }, { section5: '좋다' }, { sections: { opinion: '좋다' } }]) expect((await report({ taskId: id, baseHash: hash, ...extra })).statusCode).toBe(400)
  })

  it('직접 쓰기 검사: MCP 밖에서 바뀐 1절 · 5절 · 판정 칸을 찾고, MCP가 쓰는 꼴은 걸지 않는다', async () => {
    const { id, hash } = await made()
    const base = text(id)
    expect(userZoneChanges(base, base)).toEqual([])
    expect(userZoneChanges(undefined, base)).toEqual([])
    expect(userZoneChanges(base, base.replace(/## 1\. [^\n]+\n/, (h) => `${h}\n몰래 고친 계획\n`))).toEqual(['1절'])
    expect(userZoneChanges(base, `${base}\n에이전트가 쓴 의견\n`)).toEqual(['5절'])
    expect(userZoneChanges(base, base.replace('    statement: L=32에서 지수가 0.23이다', '    statement: L=32에서 지수가 0.23이다\n    verdict: approve'))).toEqual(['판정(C-01)'])
    expect(userZoneChanges(base, base.replace('plan-by: none', 'plan-by: user\nclosed: { kind: done, at: 2026-12-18 10:00 }'))).toEqual(['plan-by', 'closed'])
    expect(userZoneChanges(undefined, base.replace('    statement: L=32에서 지수가 0.23이다', '    statement: L=32에서 지수가 0.23이다\n    verdict: approve'))).toEqual(['판정(C-01)'])
    // MCP의 보고가 만든 변화는 걸리지 않는다: 절 2–4 · 주장의 에이전트 칸 · plan 제안 · 재보고로 내린 판정
    await report({ taskId: id, baseHash: hash, summary: '새 결론', plan: { goal: 'g', endCondition: ['e'], plan: 'p' }, claims: { update: [{ id: 'C-01', statement: '고친 문장' }] } })
    expect(userZoneChanges(base, text(id))).toEqual([])
    const sent = text(id).replace('    statement: 고친 문장', '    statement: 고친 문장\n    verdict: send-back\n    reason: 오차를 적어 주세요\n    judged-at: 2026-12-18 12:10\n    sent-at: 2026-12-18 12:11')
    fs.writeFileSync(file(id), sent)
    await report({ taskId: id, baseHash: (await read(id)).v2.reportHash, claims: { update: [{ id: 'C-01', statement: '오차를 적은 문장' }] } })
    expect(userZoneChanges(sent, text(id))).toEqual([])
  })
})

describe('C10 · 닫은 작업', () => {
  it('닫은 작업의 보고는 「사용자가 닫음」으로 거절하고 파일을 바꾸지 않는다', async () => {
    const { id, hash } = await made()
    edit(id, (s) => s.replace('plan-by:', 'closed: { kind: done, at: 2026-12-18 14:00 }\nplan-by:'))
    const before = text(id)
    for (const body of [{ baseHash: (await read(id)).v2.reportHash, summary: '더' }, { claims: { add: [{ statement: '더', evidence: [] }] } }, { baseHash: hash, process: 'x' }]) {
      const r = await report({ taskId: id, ...body })
      expect(r.statusCode).toBe(409)
      expect(r.json().error).toContain('사용자가 닫음')
    }
    expect(text(id)).toBe(before)
  })
})

describe('C9 · 판정한 주장을 고칠 때', () => {
  const judge = (id: string, claim: string, lines: string[]) => edit(id, (s) => s.replace(`  - id: ${claim}\n`, `  - id: ${claim}\n${lines.map((l) => `    ${l}\n`).join('')}`))
  const SENT = ['verdict: send-back', 'reason: 오차를 적어 주세요', 'judged-at: 2026-12-18 12:10', 'sent-at: 2026-12-18 12:11', 'mark: { version: 1, at: 2026-12-18 12:10, items: [{ kind: statement, hash: abc }] }']

  it('「의견 보내기」를 받은 주장을 고치면 판정이 history로 내려가고 판정 대기가 된다', async () => {
    const { id } = await made()
    judge(id, 'C-01', SENT)
    expect((await read(id)).v2.status.reasons[0]).toEqual({ kind: 'judge', count: 1, claims: ['C-02'] })
    const r = await report({ taskId: id, baseHash: (await read(id)).v2.reportHash, claims: { update: [{ id: 'C-01', statement: 'L=32에서 지수가 0.23±0.01이다' }] } })
    expect(r.statusCode).toBe(200)
    const c = (await read(id)).v2.claims[0]
    expect(c.verdict).toBeUndefined()
    expect(c.mark).toBeUndefined()
    expect(c.reason).toBeUndefined()
    expect(c.history).toHaveLength(1)
    expect(c.history[0]).toMatchObject({ verdict: 'send-back', reason: '오차를 적어 주세요', at: '2026-12-18 12:10', sentAt: '2026-12-18 12:11', by: 'rereport' })
    expect(c.history[0].endedAt).toBeDefined()
    expect((await read(id)).v2.status.reasons[0]).toEqual({ kind: 'judge', count: 2, claims: ['C-01', 'C-02'] })
  })

  it('다른 판정(승인 · 멈춤 · 폐기)을 받은 주장을 고치면 판정과 지문을 그대로 둔다', async () => {
    for (const verdict of ['approve', 'pause', 'discard']) {
      fs.rmSync(dir(), { recursive: true, force: true }); fs.mkdirSync(dir(), { recursive: true })
      const { id } = await made()
      judge(id, 'C-01', [`verdict: ${verdict}`, 'reason: 까닭', 'judged-at: 2026-12-18 12:10', 'mark: { version: 1, at: 2026-12-18 12:10, items: [{ kind: statement, hash: abc }] }'])
      const r = await report({ taskId: id, baseHash: (await read(id)).v2.reportHash, claims: { update: [{ id: 'C-01', statement: '고친 문장', evidence: [{ kind: 'reason', note: '3절 2단계' }] }] } })
      expect(r.statusCode, verdict).toBe(200)
      const c = (await read(id)).v2.claims[0]
      expect(c).toMatchObject({ statement: '고친 문장', verdict, reason: '까닭', judgedAt: '2026-12-18 12:10', mark: { version: 1, items: [{ kind: 'statement', hash: 'abc' }] } })
      expect(c.history).toEqual([])
    }
  })

  it('replaces는 옛 주장에 replaced-by를 적는다: 「의견 보내기」면 판정을 history로 내리고, 다른 판정은 그대로 두고 잇기만 한다', async () => {
    const { id } = await made()
    judge(id, 'C-01', SENT)
    judge(id, 'C-02', ['verdict: approve', 'judged-at: 2026-12-18 12:20'])
    const r = await report({ taskId: id, claims: { add: [{ statement: '새 명제 하나', evidence: [], replaces: 'C-01' }, { statement: '새 명제 둘', evidence: [], replaces: 'C-02' }] } })
    expect(r.json().claimIds).toEqual(['C-03', 'C-04'])
    const [a, b] = (await read(id)).v2.claims
    expect(a).toMatchObject({ replacedBy: 'C-03', history: [{ verdict: 'send-back', by: 'replaced' }] })
    expect(a.verdict).toBeUndefined()
    expect(b).toMatchObject({ replacedBy: 'C-04', verdict: 'approve', judgedAt: '2026-12-18 12:20', history: [] })
    const twice = await report({ taskId: id, claims: { add: [{ statement: '또', evidence: [], replaces: 'C-01' }] } })
    expect(twice.statusCode).toBe(409)
  })

  it('고치지 않은 주장의 판정은 보고가 건드리지 않는다', async () => {
    const { id } = await made()
    judge(id, 'C-01', SENT)
    await report({ taskId: id, baseHash: (await read(id)).v2.reportHash, summary: '결론만 고침', claims: { update: [{ id: 'C-02', statement: '둘째만 고침' }] } })
    expect((await read(id)).v2.claims[0]).toMatchObject({ verdict: 'send-back', reason: '오차를 적어 주세요', sentAt: '2026-12-18 12:11' })
  })
})

describe('「지금」 한 줄 (checkpoint)', () => {
  it('형식 2 작업에도 적는다 (파일 해시나 보고 해시를 받는다). 닫은 작업에는 적지 않는다', async () => {
    const { id, hash } = await made()
    const r = await app.inject({ method: 'POST', url: `${R}/tasks/${id}/checkpoint`, headers: AGENT, payload: { baseHash: hash, text: 'L=24 끝남' } })
    expect(r.statusCode).toBe(200)
    expect(r.json().task.checkpoint).toBe('L=24 끝남')
    expect(r.json().task.v2.reportHash).toBe(hash)
    edit(id, (s) => s.replace('plan-by:', 'closed: { kind: pause, at: 2026-12-18 14:00 }\nplan-by:'))
    const t = await read(id)
    expect((await app.inject({ method: 'POST', url: `${R}/tasks/${id}/checkpoint`, payload: { baseHash: t.hash, text: '더' } })).statusCode).toBe(409)
  })
})
