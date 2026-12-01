// 고위험 PR은 사용자 승인 없이 어느 길로도 합쳐지지 않는다 (12/1 피드백 「피드백 처리 대화」, highRisk.ts):
// 앱이 저절로 합치는 길(피드백 대화 돌보기) · 하위 대화의 app_merge · 중앙의 답. 고위험이 아닌 PR은 전과 같다
import { DEFAULT_AGENT_SETTINGS, type AgentSettings } from '@rw/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { appBriefFor } from './agentPrompts.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { RISK_MERGE } from './centralRules.js'
import { mergeGuard, type MergeRisk } from './highRisk.js'

const FIX = path.resolve(import.meta.dirname, '../../../fixtures/sandbox-feedback')
const NEW = '2026-10-04 13:05 노트 화면 › 본문'
const GB = 1024 ** 3
const H1 = '1'.repeat(40), H2 = '2'.repeat(40)
const RISK: MergeRisk = { number: 234, head: H1, files: ['apps/server/src/agentPolicy.ts', 'packages/core/src/chat-auto.ts'] }

describe('고위험 PR 합치기', () => {
  const dirs: string[] = []
  const seen: RunInput[] = []
  /** 지금 PR의 까닭 (없으면 고위험이 아님) · 관문을 지난 합치기가 받은 허락 */
  let risk: MergeRisk | undefined
  let merged: (string | undefined)[] = []
  let settings: AgentSettings = { ...DEFAULT_AGENT_SETTINGS, feedback: 'manual', merge: 'green' }
  // [merge] = app_merge를 부른다 (판정이 물으면 카드에서 기다린다)
  const fake: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (input.prompt.includes('[merge]')) {
      const d = await input.canUseTool('mcp__workbench__app_merge', {})
      yield { type: 'text', text: d.allow ? 'merge allowed' : 'merge declined' }
    } else yield { type: 'text', text: '고쳤습니다.\n\n## 보고\n- 바꾼 것: 판정\n- 위치: PR\n- 판단: 고위험이라 합치지 않음\n- 남은 일: 검토' }
    yield { type: 'result', ok: true }
  }
  const make = async () => {
    const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-risk-merge-'))
    dirs.push(dir)
    const fb = path.join(dir, 'feedback')
    fs.cpSync(FIX, fb, { recursive: true })
    const base = sampleAppWork(path.join(dir, 'wt'))
    // 진짜 관문(mergeGuard)을 지나는 가짜 합치기: appWorktree.ts merge와 같은 차례
    const app: AppWork = { ...base, async risk() { return risk }, async merge(_d, _b, o) { mergeGuard(risk, o?.riskOk); merged.push(o?.riskOk); return { number: 234, sha: 'abc1234def' } } }
    const chats = new CentralChats({ dir: path.join(dir, 'chats'), runner: fake, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app, feedback: { dir: fb }, settings: () => settings })
    chats.wakeMs = 5
    chats.memory = async () => ({ free: 0.9, total: 32 * GB })
    const c = chats.talk('시작')
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    return { chats, c }
  }
  const idle = (chats: CentralChats, id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  const texts = (chats: CentralChats, id: string) => chats.get(id).items.flatMap((i) => (i.kind === 'text' ? [i.text] : []))
  const centralPrompts = () => seen.filter((s) => s.central).map((s) => s.prompt)
  const card = (chats: CentralChats, id: string) => chats.get(id).items.filter((i) => i.kind === 'ask' && !i.answer).at(-1)
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); seen.length = 0; risk = undefined; merged = []; settings = { ...DEFAULT_AGENT_SETTINGS, feedback: 'manual', merge: 'green' } })

  it('앱의 자동 길: 피드백 대화의 고위험 PR은 CI가 초록이어도 저절로 합치지 않고, 그 대화에 한 번 적고 중앙을 깨운다. 고위험이 아니면 전처럼 합친다', async () => {
    const { chats, c } = await make()
    const id = chats.handOff(NEW).id
    await idle(chats, id)
    await chats.appSubmit(id, { title: '판정 고침', body: '' })
    risk = RISK
    await chats.tickFeedback()
    await chats.tickFeedback()
    expect(merged).toEqual([])
    expect(chats.get(id).merged).toBeFalsy()
    const lines = texts(chats, id).filter((x) => x.includes('저절로 합치지 않았습니다'))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('#234: apps/server/src/agentPolicy.ts, packages/core/src/chat-auto.ts')
    expect(lines[0]).toContain('독립 검토와 사용자 승인을 기다립니다')
    await vi.waitFor(() => expect(centralPrompts().at(-1)).toContain('touches a high-risk area (#234: apps/server/src/agentPolicy.ts, packages/core/src/chat-auto.ts)'))
    expect(centralPrompts().at(-1)).toContain('the app did not merge it by itself and never will')
    await idle(chats, c.id)
    expect(chats.get(c.id).items.find((i) => i.kind === 'user' && i.auto && i.text.includes('고위험 PR: 검토 · 승인 대기'))).toBeTruthy()
    // 새 커밋을 올리면 그 커밋으로 한 번 더 알린다 (여전히 합치지 않는다)
    risk = { ...RISK, head: H2 }
    await chats.tickFeedback()
    expect(texts(chats, id).filter((x) => x.includes('저절로 합치지 않았습니다'))).toHaveLength(2)
    expect(merged).toEqual([])
    // 고위험 파일을 뺀 PR이 되면 전처럼 설정대로 합친다
    risk = undefined
    await chats.tickFeedback()
    expect(merged).toEqual([undefined])
    expect(chats.get(id).merged).toBe('abc1234def')
    chats.stopAll()
  })

  it('합치기 설정이 「합치지 않음」이면 전처럼 아무것도 하지 않는다 (알림도 없다)', async () => {
    settings = { ...settings, merge: 'never' }
    const { chats } = await make()
    const id = chats.handOff(NEW).id
    await idle(chats, id)
    await chats.appSubmit(id, { title: '판정 고침', body: '' })
    risk = RISK
    await chats.tickFeedback()
    expect(merged).toEqual([])
    expect(texts(chats, id).filter((x) => x.includes('저절로 합치지 않았습니다'))).toEqual([])
    chats.stopAll()
  })

  it('피드백 대화의 app_merge: 고위험이 아니면 전처럼 거절(앱이 합친다), 고위험이면 사용자만 답하는 카드를 열고 사용자가 허락한 커밋만 합친다', async () => {
    const { chats } = await make()
    const id = chats.handOff(NEW).id
    await idle(chats, id)
    await chats.appSubmit(id, { title: '판정 고침', body: '' })
    await expect(chats.appMerge(id)).rejects.toThrow(/합치기 설정대로 앱이 합칩니다/)
    risk = RISK
    // 카드 없이 부른 합치기(길을 바로 부름)는 관문이 막는다
    await expect(chats.appMerge(id)).rejects.toThrow(/사용자 승인 없이 합치지 않습니다/)
    expect(merged).toEqual([])
    chats.send(id, { text: '[merge]' })
    await vi.waitFor(() => expect(chats.get(id).state).toBe('waiting'))
    const a = card(chats, id)!
    expect(a).toMatchObject({ kind: 'ask', tool: 'app_merge', critical: 'merge', once: true })
    expect(a.kind === 'ask' && a.summary).toContain('#234 · apps/server/src/agentPolicy.ts, packages/core/src/chat-auto.ts')
    // 중앙은 대신 답하지 못한다 (허락도 거절도)
    expect(() => chats.answerKid({ id, ask: a.kind === 'ask' ? a.id : '', answer: 'allow' })).toThrow(/크리티컬한 허락\(.*고위험 영역 PR 합치기\)/)
    expect(chats.get(id).state).toBe('waiting')
    // 「늘」로 답해도 기억하지 않는다 (once)
    chats.answer(id, a.kind === 'ask' ? a.id : '', 'always')
    await vi.waitFor(() => expect(texts(chats, id)).toContain('merge allowed'))
    await idle(chats, id)
    expect((await chats.appMerge(id)).number).toBe(234)
    expect(merged).toEqual([H1])
    chats.stopAll()
  })

  it('허락한 뒤에 커밋이 바뀌면 합치지 않고, 다시 부르면 다시 묻는다. 거절하면 합치지 않는다', async () => {
    const { chats, c } = await make()
    const kid = await chats.openKid({ role: 'app', title: '판정', task: '고쳐' })
    await idle(chats, kid.id)
    await chats.appSubmit(kid.id, { title: '판정 고침', body: '' })
    risk = RISK
    chats.send(kid.id, { text: '[merge]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const first = card(chats, kid.id)!
    chats.answer(kid.id, first.kind === 'ask' ? first.id : '', 'deny')
    await vi.waitFor(() => expect(texts(chats, kid.id)).toContain('merge declined'))
    await idle(chats, kid.id)
    await expect(chats.appMerge(kid.id)).rejects.toThrow(/사용자 승인 없이 합치지 않습니다/)
    chats.send(kid.id, { text: '[merge]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const second = card(chats, kid.id)!
    expect(second.kind === 'ask' && second.id).not.toBe(first.kind === 'ask' && first.id)
    chats.answer(kid.id, second.kind === 'ask' ? second.id : '', 'allow')
    await vi.waitFor(() => expect(texts(chats, kid.id)).toContain('merge allowed'))
    await idle(chats, kid.id)
    // 허락한 뒤 새 커밋
    risk = { ...RISK, head: H2 }
    await expect(chats.appMerge(kid.id)).rejects.toThrow(/허락한 뒤에 커밋이 바뀌었습니다/)
    expect(merged).toEqual([])
    chats.send(kid.id, { text: '[merge]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    const third = card(chats, kid.id)!
    chats.answer(kid.id, third.kind === 'ask' ? third.id : '', 'allow')
    await vi.waitFor(() => expect(texts(chats, kid.id).filter((x) => x === 'merge allowed')).toHaveLength(2))
    await idle(chats, kid.id)
    expect((await chats.appMerge(kid.id)).number).toBe(234)
    expect(merged).toEqual([H2])
    await idle(chats, c.id)
    chats.stopAll()
  })

  it('고위험이 아닌 PR의 app_merge는 전과 같다: 묻지 않고 합친다. 파일 목록을 읽지 못하면 사용자에게 묻는다', async () => {
    const { chats } = await make()
    const kid = await chats.openKid({ role: 'app', title: '화면', task: '고쳐' })
    await idle(chats, kid.id)
    await chats.appSubmit(kid.id, { title: '화면 고침', body: '' })
    chats.send(kid.id, { text: '[merge]' })
    await vi.waitFor(() => expect(texts(chats, kid.id)).toContain('merge allowed'))
    await idle(chats, kid.id)
    expect(chats.get(kid.id).items.some((i) => i.kind === 'ask')).toBe(false)
    expect((await chats.appMerge(kid.id)).number).toBe(234)
    expect(merged).toEqual([undefined])
    chats.stopAll()

    const again = await make()
    const k2 = await again.chats.openKid({ role: 'app', title: '화면', task: '고쳐' })
    await idle(again.chats, k2.id)
    await again.chats.appSubmit(k2.id, { title: '화면 고침', body: '' })
    risk = { number: 234, head: H1, files: [], unread: true }
    again.chats.send(k2.id, { text: '[merge]' })
    await vi.waitFor(() => expect(again.chats.get(k2.id).state).toBe('waiting'))
    const a = card(again.chats, k2.id)!
    expect(a.kind === 'ask' && a.summary).toMatch(/바뀐 파일 목록을 다 읽지 못함/)
    expect(a).toMatchObject({ critical: 'merge' })
    again.chats.stopAll()
  })

  it('안내: 피드백 대화는 app_merge를 고위험 PR에만, 승인 뒤에 부른다. 앱 고치기 대화의 안내에도 앱이 막는 방식이 있다', () => {
    const fbBrief = appBriefFor({ branch: 'claude/x', write: 'notes', feedback: true })
    expect(fbBrief).toContain('do not call app_merge. Except a pull request that touches a high-risk area')
    expect(fbBrief).toContain('call app_merge only after you are told the user approved')
    expect(fbBrief).toContain(RISK_MERGE)
    expect(appBriefFor({ branch: 'claude/x', write: 'notes' })).toContain(RISK_MERGE)
    expect(RISK_MERGE).toContain('opens a card that only the user answers')
  })
})
