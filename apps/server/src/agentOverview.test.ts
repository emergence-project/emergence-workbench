// 여러 프로젝트 한눈에: 사용자 차례는 홈의 "확인 필요"(/api/research-issues)와 같은 수, 에이전트 차례는 질문 · 진행 중 맡긴 일 · 할 일
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { awaitsUserReview } from '@rw/core'
import { generateOverview, overviewRow } from './agentOverview.js'
import { isUserTurnRecord, lastAnsweringAgent } from './comments.js'
import { gitTest, syncRepo } from './gitSyncTestkit.js'
import { app, R, repo, tmp, useSampleApp } from './testkit.js'
import { Workbench } from './workbench.js'

useSampleApp()
const rid = R.split('/').pop()!

describe('agent overview', () => {
  it('내가 쓴 질문에 에이전트가 답하면 답하거나 닫기 전까지 사용자 차례다 (12/1 닫기 전까지 점)', async () => {
    const count = async () => ((await app.inject({ method: 'GET', url: '/api/research-issues' })).json() as { records: Record<string, number> }).records[rid] ?? 0
    const turnOf = async (id: string) => ((await app.inject({ method: 'GET', url: '/api/record-turns' })).json() as { turns: { rid: string; id: string; by: string }[] }).turns.find((x) => x.rid === rid && x.id === id)
    const before = await count()
    const ask = async (text: string) => ((await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '질문', title: '프로젝트', text } })).json() as { entry: { id: string } }).entry.id
    const id = await ask('내가 묻는 것')
    // 답이 없으면 에이전트 차례
    expect(await count()).toBe(before)
    expect(await turnOf(id)).toBeUndefined()
    // 에이전트가 답하면 사용자 차례: 알림 종의 by는 답한 에이전트 (계약은 by: string 그대로)
    await app.inject({ method: 'POST', url: `${R}/comments/project/${id}/answers`, payload: { by: 'codex', body: '답입니다' } })
    expect(await count()).toBe(before + 1)
    expect((await turnOf(id))?.by).toBe('codex')
    // 내가 이어 쓰면 다시 에이전트 차례
    await app.inject({ method: 'POST', url: `${R}/comments/project/${id}/reply`, payload: { text: '더 묻습니다' } })
    expect(await count()).toBe(before)
    expect(await turnOf(id)).toBeUndefined()
    // 다시 답하면 사용자 차례, 닫으면 사라진다
    await app.inject({ method: 'POST', url: `${R}/comments/project/${id}/answers`, payload: { by: 'claude', body: '둘째 답' } })
    expect((await turnOf(id))?.by).toBe('claude')
    const file = (await app.inject({ method: 'GET', url: `${R}/comments/project` })).json() as { hash: string }
    const closed = await app.inject({ method: 'PATCH', url: `${R}/comments/project/${id}`, payload: { state: '끝냄', baseHash: file.hash } })
    expect(closed.statusCode).toBe(200)
    expect(await count()).toBe(before)
    expect(await turnOf(id)).toBeUndefined()
  })

  it('차례 규칙: 에이전트가 물은 것은 대기일 때, 내가 쓴 것은 마지막 글이 에이전트의 답일 때', () => {
    const said = (by: string) => ({ by, at: '2026-10-14 10:40', body: '글' })
    expect(isUserTurnRecord({ kind: '질문', by: 'claude', state: '대기', answers: [] })).toBe(true)
    expect(isUserTurnRecord({ kind: '질문', by: 'claude', state: '답함', answers: [said('사용자')] })).toBe(false)
    expect(isUserTurnRecord({ kind: '질문', state: '대기', answers: [] })).toBe(false)
    expect(isUserTurnRecord({ kind: '질문', state: '답함', answers: [said('claude'), said('앱')] })).toBe(true)
    expect(isUserTurnRecord({ kind: '지시', state: '대기', answers: [said('claude'), said('사용자')] })).toBe(false)
    expect(isUserTurnRecord({ kind: '질문', state: '끝냄', answers: [said('claude')] })).toBe(false)
    expect(isUserTurnRecord({ kind: '메모', state: null, answers: [said('claude')] })).toBe(false)
    expect(lastAnsweringAgent({ answers: [said('codex'), said('앱')] })).toBe('codex')
    expect(lastAnsweringAgent({ answers: [said('codex'), said('사용자')] })).toBeUndefined()
  })

  it('counts the user\'s turn exactly like Home and lists the agent\'s turn', async () => {
    await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '질문', title: '프로젝트', text: '답을 기다리는 질문' } })
    await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '질문', title: '프로젝트', text: '에이전트가 사용자에게 묻는 것', by: 'claude' } })
    const issues = (await app.inject({ method: 'GET', url: '/api/research-issues' })).json() as { counts: Record<string, number>; tasks: Record<string, number>; records: Record<string, number> }
    const row = await overviewRow(new Workbench(path.join(repo, 'workbench')))
    expect(row.user.tasks).toBe(issues.tasks[rid])
    expect(row.user.records).toBe(issues.records[rid])
    expect(row.user.records).toBeGreaterThanOrEqual(1)
    // 알림 종의 「답할 것」은 같은 기록을 하나하나 보인다 (11/23)
    const turns = ((await app.inject({ method: 'GET', url: '/api/record-turns' })).json() as { turns: { rid: string; body: string; by: string }[] }).turns.filter((x) => x.rid === rid)
    expect(turns).toHaveLength(issues.records[rid]!)
    expect(turns.map((x) => x.body)).toContain('에이전트가 사용자에게 묻는 것')
    expect(row.user.tasks + row.user.edits + row.user.records + row.user.problems + row.user.reviews).toBe(issues.counts[rid])
    expect(row.agent.questions).toBeGreaterThanOrEqual(1)
    const md = generateOverview([row, { folder: '/x/broken', problem: 'research.yaml | 없음' }], new Date(2026, 9, 15, 9, 5))
    expect(md.split('\n')[0]).toBe('# 프로젝트 한눈에 (2026-10-15 09:05)')
    expect(md).toContain(`| ${row.title} |`)
    expect(md).toContain('답 없는 질문')
    expect(md).toContain('| (읽지 못함) | `/x/broken` | research.yaml / 없음 | | | |')
    // The table names task files 「작업」 like changes_since and the screens (docs/names.yaml: 「맡긴 일」 is the old name)
    const named = generateOverview([{ ...row, user: { ...row.user, tasks: 2, confirm: 1 }, agent: { ...row.agent, working: 3 } }])
    expect(named).toContain('작업 판단 2 · 작업 승인만 1')
    expect(named).toContain('진행 중 작업 3')
    expect(named).not.toContain('맡긴 일')
  })

  it('검토를 기다리는 문서도 레일 수(research-issues)에 든다: 현황 화면의 「검토할 문서」와 같은 셈 (명세 59 덧붙임)', async () => {
    const get = async () => (await app.inject({ method: 'GET', url: '/api/research-issues' })).json() as { counts: Record<string, number>; reviews: Record<string, number> }
    const before = await get()
    const dir = path.join(repo, 'workbench', 'decisions')
    fs.mkdirSync(dir, { recursive: true })
    const doc = path.join(dir, '2026-12-12-badge.md')
    fs.writeFileSync(doc, '---\nstatus: in-review\n---\n# 검토할 결정\n')
    fs.writeFileSync(path.join(dir, '2026-12-12-draft.md'), '---\nstatus: draft\n---\n# 아직 쓰는 결정\n')
    const asked = await get()
    expect(asked.reviews[rid]).toBe((before.reviews[rid] ?? 0) + 1)
    expect(asked.counts[rid]).toBe((before.counts[rid] ?? 0) + 1)
    // 현황 화면이 읽는 검토 문서 목록과 같은 셈
    const info = (await app.inject({ method: 'GET', url: `${R}/project` })).json() as { reviews: { status: string }[] }
    expect(info.reviews.filter((r) => awaitsUserReview(r.status))).toHaveLength(asked.reviews[rid]!)
    const row = await overviewRow(new Workbench(path.join(repo, 'workbench')))
    expect(row.user.reviews).toBe(asked.reviews[rid])
    expect(generateOverview([row])).toContain('검토할 문서')
    // 승인하면 빠진다
    fs.writeFileSync(doc, '---\nstatus: accepted\n---\n# 검토할 결정\n')
    expect((await get()).reviews[rid]).toBe(before.reviews[rid] ?? 0)
  })

  it('저장소가 기본 브랜치가 아닌 브랜치에 있으면 그 브랜치를 읽었다고 알린다 (12/18 피드백: 수가 main과 달랐는데 아무 말이 없었다)', async () => {
    const { mine } = syncRepo(tmp, 'other-branch')
    const table = async () => generateOverview([await overviewRow(new Workbench(path.join(mine, 'workbench')))])
    expect(await table()).not.toContain('브랜치를 읽음')
    // 아직 올리지 않은 브랜치 (추적하는 원격 브랜치가 없다)
    gitTest(mine, 'switch', '-q', '-c', 'claude/code-work')
    expect(await table()).toContain('claude/code-work 브랜치를 읽음 (기본 브랜치 main의 수와 다를 수 있음)')
    // 올린 브랜치
    gitTest(mine, 'push', '-q', '-u', 'origin', 'claude/code-work')
    expect(await table()).toContain('claude/code-work 브랜치를 읽음 (기본 브랜치 main의 수와 다를 수 있음)')
    gitTest(mine, 'switch', '-q', 'main')
    expect(await table()).not.toContain('브랜치를 읽음')
  })

  it('serves the same table at /api/agent-overview', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/agent-overview' })
    expect(res.statusCode).toBe(200)
    expect(res.json().markdown).toContain('| 프로젝트 | 폴더 | 사용자 차례 | 에이전트 차례 | 저장소 | 최근 기록 |')
  })
})

describe('완료 기록 보관 경로 (11/23)', () => {
  it('옮길 것이 없으면 0이고, 옮기고 되돌리는 경로가 계약대로 답한다', async () => {
    const before = (await app.inject({ method: 'GET', url: `${R}/records/archive` })).json() as { files: unknown[]; ready: number; days: number }
    expect(before.days).toBe(90)
    const moved = (await app.inject({ method: 'POST', url: `${R}/records/archive` })).json() as { moved: { target: string; ids: string[] }[] }
    expect(moved.moved.reduce((n, m) => n + m.ids.length, 0)).toBe(before.ready)
    const back = await app.inject({ method: 'POST', url: `${R}/records/archive/restore`, payload: { moves: moved.moved } })
    expect(back.statusCode).toBe(200)
    expect((back.json() as { restored: number }).restored).toBe(before.ready)
  })
})
